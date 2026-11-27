import {runtimePermissionScope} from '../runtimeConfig'
import {createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react'
import {PublicOAuthError, type PublicOAuthIdentity} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {isPermissionSnapshot, snapshotContext, type PermissionSnapshot,
  type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {isCanonicalTenant, setAuthFailureHandler} from '../api/client'
import {permissionResource, resourceRegistry} from '../permissions/registry'
import {gatewayAuth, permissionPaths, type TianjiResource} from './gatewayAuth'
import {clearAgentEventCheckpoint} from './agentEventCheckpoint'

export type Authorization = Readonly<{
  identity: PublicOAuthIdentity
  snapshot: PermissionSnapshot
  binding: PermissionSnapshotContext
}>
type AuthStatus = 'loading' | 'signed-out' | 'forbidden' | 'ready' | 'error'
type AuthValue = Readonly<{
  status: AuthStatus
  authorization?: Authorization
  error?: string
  allows: (resource: string) => boolean
  login: (returnTo?: string, resource?: TianjiResource, redirect?: boolean) => void
  logout: (sso?: boolean) => Promise<void>
  standaloneUrl?: string
  missingResources?: readonly TianjiResource[]
  popupUnavailable?: TianjiResource
  retry: () => Promise<void>
}>

type Authorizations = Partial<Record<TianjiResource, Authorization>>
const AuthContext = createContext<(AuthValue & {authorizations: Authorizations; dualResources: boolean}) | null>(null)
const resourceKinds = ['agent', 'process'] as const
const homePermissions = {agent: ['tianji.page.runs'], process: ['tianji.page.processDefinitions',
  'tianji.page.processReleases', 'tianji.page.processInstances', 'tianji.page.cases']}
const hasPermission = (resource: string, authorization?: Authorization) => !!authorization
  && authorization.binding.requestEpoch === gatewayAuth.context.epoch
  && resourceRegistry.canAccessResource(resource, authorization.snapshot, authorization.binding)
const canOpenConsole = (authorizations: Authorizations, dual: boolean) => dual
  ? resourceKinds.some(kind => homePermissions[kind].some(key => hasPermission(key, authorizations[kind])))
  : hasPermission('tianji.app.console', authorizations.agent)
const sameActor = (left: PublicOAuthIdentity, right: PublicOAuthIdentity) => left.issuer === right.issuer
  && left.subject === right.subject && left.tenantId === right.tenantId && left.clientId === right.clientId

const draftOwnerDomain = 'TIANJI_PROCESS_DRAFT_OWNER_V1'
const recoveryKeyDomains = [
  ['tianji.process-draft-create.v1', draftOwnerDomain],
  ['tianji.process-start.v2', draftOwnerDomain],
  ['tianji.process-draft-editor.v1:', draftOwnerDomain],
  ['tianji.process-activation.v1:', 'TIANJI_PROCESS_ACTIVATION_OWNER_V1'],
  ['tianji.process-instance-cancel.v1:', 'TIANJI_PROCESS_CANCEL_OWNER_V1'],
] as const

function storedRecoverySlots(storage: Storage) {
  const slots: {key: string; domain: string}[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key === null) continue
    const match = recoveryKeyDomains.find(([scope]) => scope.endsWith(':') ? key.startsWith(scope) : key === scope)
    if (match) slots.push({key, domain: match[1]})
  }
  return slots
}

async function recoveryOwnerFingerprints(identity: PublicOAuthIdentity) {
  try {
    const domains = new Set(storedRecoverySlots(sessionStorage).map(slot => slot.domain))
    const encoder = new TextEncoder()
    const digests = await Promise.allSettled(Array.from(domains, async domain => {
      const bytes = encoder.encode(JSON.stringify([domain, identity.issuer, identity.subject]))
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      return [domain, fingerprint] as const
    }))
    return new Map(digests.flatMap(result => result.status === 'fulfilled' ? [result.value] : []))
  } catch {
    // Authentication still works when the browser cannot inspect recovery storage.
    return new Map<string, string>()
  }
}

function parseRecoveryOwner(raw: string | null) {
  if (raw === null) return undefined
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value === 'object' && value !== null && 'tenantId' in value && 'actorFingerprint' in value
        && typeof value.tenantId === 'string' && typeof value.actorFingerprint === 'string'
        && /^[0-9a-f]{64}$/.test(value.actorFingerprint)) {
      return {tenantId: value.tenantId, actorFingerprint: value.actorFingerprint}
    }
  } catch {
    // A malformed slot cannot identify a replay owner.
  }
  return undefined
}

function pruneRecoveryPointers(tenantId: string, fingerprints: ReadonlyMap<string, string>) {
  try {
    for (const {key, domain} of storedRecoverySlots(sessionStorage)) {
      const owner = parseRecoveryOwner(sessionStorage.getItem(key))
      const fingerprint = fingerprints.get(domain)
      if (!owner || owner.tenantId !== tenantId || (fingerprint !== undefined && owner.actorFingerprint !== fingerprint)) {
        sessionStorage.removeItem(key)
      }
    }
  } catch {
    // The operation pages check recovery storage before sending commands.
  }
}

function clearRecoveryPointers() {
  try {
    for (const {key} of storedRecoverySlots(sessionStorage)) sessionStorage.removeItem(key)
  } catch {
    // Storage permissions do not affect revocation of the in-memory authorization.
  }
}

export function AuthProvider({children}: {children: ReactNode}) {
  const dualResources = gatewayAuth.usesDualResources()
  const [authorizations, setAuthorizations] = useState<Authorizations>({})
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [error, setError] = useState<string>()
  const [popupUnavailable, setPopupUnavailable] = useState<TianjiResource>()
  const sequence = useRef(0)
  const pending = useRef<AbortController | null>(null)
  const pendingLogin = useRef<AbortController | null>(null)
  const loggingOut = useRef(false)

  const retry = useCallback(async () => {
    gatewayAuth.context.invalidate()
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    const serial = ++sequence.current
    setAuthorizations({})
    setStatus('loading')
    setError(undefined)
    try {
      const [agent, process] = await Promise.all([gatewayAuth.identity(),
        dualResources ? gatewayAuth.identity('process') : undefined])
      if (serial !== sequence.current) return
      const identity = agent ?? process
      if (!identity) { setStatus('signed-out'); return }
      const captured = gatewayAuth.context.capture(controller.signal)
      if (!isCanonicalTenant(identity.tenantId) || (agent && process && !sameActor(agent, process))) {
        throw new Error('可信租户上下文不可用')
      }
      const fingerprints = await recoveryOwnerFingerprints(identity)
      captured.assertCurrent()
      if (serial !== sequence.current) return
      pruneRecoveryPointers(identity.tenantId, fingerprints)
      const result = await Promise.allSettled(resourceKinds.map(async kind => {
        const principal = kind === 'agent' ? agent : process
        if (!principal) return undefined
        const snapshot = await gatewayAuth.bootstrap<unknown>(permissionPaths[kind], captured.signal, kind)
        const {namespace, environment} = runtimePermissionScope(import.meta.env.VITE_PERMISSION_NAMESPACE, import.meta.env.VITE_PERMISSION_ENVIRONMENT)
        if (!namespace || !environment || !isPermissionSnapshot(snapshot)
          || snapshot.issuer !== principal.issuer || snapshot.subject !== principal.subject
          || snapshot.catalogScope.tenantId !== principal.tenantId || snapshot.catalogScope.businessCode !== 'xingyuan'
          || snapshot.catalogScope.applicationCode !== 'tianji' || snapshot.catalogScope.namespaceCode !== namespace
          || snapshot.catalogScope.environment !== environment || Date.parse(snapshot.snapshotExpiresAt) <= Date.now()) {
          throw new Error('权限范围或登录身份不匹配')
        }
        return {identity: principal, snapshot, binding: snapshotContext(snapshot, captured.epoch)}
      }))
      captured.assertCurrent()
      if (serial !== sequence.current) return
      const next: Authorizations = {}
      let failure: PromiseRejectedResult | undefined
      for (const [index, entry] of result.entries()) {
        if (entry.status === 'fulfilled') next[resourceKinds[index]] = entry.value
        else failure = entry
      }
      if (!next.agent && !next.process && failure) throw failure.reason
      setAuthorizations(next)
      setStatus(canOpenConsole(next, dualResources) ? 'ready' : 'forbidden')
    } catch (failure) {
      if (controller.signal.aborted || serial !== sequence.current) return
      setAuthorizations({})
      if ((failure instanceof PublicOAuthError && failure.code === 'AUTHORIZATION_REQUIRED')
        || (typeof failure === 'object' && failure !== null && 'status' in failure && failure.status === 401)) {
        setStatus('signed-out')
      } else {
        setStatus('error')
        setError('无法验证当前身份或权限范围，请检查连接与配置后重试。')
      }
    }
  }, [dualResources])

  useEffect(() => {
    let active = true
    const unsubscribe = gatewayAuth.context.subscribe(() => {
      sequence.current += 1
      pending.current?.abort()
      setAuthorizations({})
      setStatus(pendingLogin.current && !pendingLogin.current.signal.aborted ? 'loading' : 'signed-out')
    })
    const unsubscribeSessions = gatewayAuth.subscribeSessions(() => {
      if (!dualResources || pendingLogin.current || loggingOut.current) return
      const epoch = gatewayAuth.context.epoch
      queueMicrotask(() => {
        if (active && epoch === gatewayAuth.context.epoch && !pendingLogin.current && !loggingOut.current) void retry()
      })
    })
    setAuthFailureHandler(failure => {
      setAuthorizations({})
      setStatus(failure === 'unauthenticated' ? 'signed-out' : 'forbidden')
      setError(failure === 'tenant-changed' ? '租户会话已变化，请重新验证。' : undefined)
    })
    queueMicrotask(() => { if (active) void retry() })
    return () => {
      active = false
      unsubscribe()
      unsubscribeSessions()
      sequence.current += 1
      pending.current?.abort()
      pendingLogin.current?.abort()
      setAuthFailureHandler(() => {})
    }
  }, [dualResources, retry])

  useEffect(() => {
    const expiries = Object.values(authorizations).flatMap(authorization => authorization
      ? [Date.parse(authorization.snapshot.snapshotExpiresAt)] : [])
    if (expiries.length === 0) return
    const delay = Math.max(1, Math.min(Math.min(...expiries) - Date.now(), 2_147_483_647))
    const timer = setTimeout(() => {
      if (dualResources) void retry()
      else gatewayAuth.context.invalidate()
    }, delay)
    return () => clearTimeout(timer)
  }, [authorizations, dualResources, retry])

  const login = useCallback((returnTo = '/', resource: TianjiResource = 'agent', redirect = false) => {
    pendingLogin.current?.abort()
    const controller = new AbortController()
    pendingLogin.current = controller
    const epoch = gatewayAuth.context.epoch
    const kind = dualResources ? resource : 'agent'
    setError(undefined)
    setPopupUnavailable(undefined)
    void gatewayAuth.login(returnTo, controller.signal, kind, redirect).then(async () => {
      const identity = await gatewayAuth.identity(kind)
      if (identity && !controller.signal.aborted) await retry()
    }).catch(failure => {
      if (!controller.signal.aborted) {
        if (dualResources && gatewayAuth.context.epoch !== epoch) void retry()
        if (failure instanceof PublicOAuthError && failure.code === 'POPUP_UNAVAILABLE' && !gatewayAuth.standaloneUrl()) {
          setPopupUnavailable(kind)
          setError('授权窗口未完成。可重试或在当前页面授权。')
        } else setError('无法完成登录。请重试或从独立入口授权。')
      }
    }).finally(() => {
      if (pendingLogin.current === controller) pendingLogin.current = null
    })
  }, [dualResources, retry])
  const logout = useCallback(async (sso = false) => {
    pendingLogin.current?.abort()
    clearAgentEventCheckpoint()
    setPopupUnavailable(undefined)
    loggingOut.current = true
    const result = gatewayAuth.logout(sso)
    loggingOut.current = false
    const epoch = gatewayAuth.context.epoch
    const serial = sequence.current
    const isCurrent = () => epoch === gatewayAuth.context.epoch && serial === sequence.current
    try {
      await result
      if (isCurrent()) clearRecoveryPointers()
    } catch {
      if (isCurrent()) setError('退出操作未完成，请重试。')
    }
  }, [])
  const allows = useCallback((resource: string) => resource === 'tianji.app.console'
    ? canOpenConsole(authorizations, dualResources)
    : hasPermission(resource, authorizations[dualResources ? permissionResource(resource) : 'agent']), [authorizations, dualResources])
  const value = useMemo(() => ({status, authorization: authorizations.agent ?? authorizations.process, authorizations,
    dualResources, error, allows, login, logout, retry, popupUnavailable, standaloneUrl: gatewayAuth.standaloneUrl(),
    missingResources: dualResources ? resourceKinds.filter(kind => !authorizations[kind]) : undefined}),
  [status, authorizations, dualResources, error, allows, login, logout, retry, popupUnavailable])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (resource?: TianjiResource): AuthValue => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return resource && value.dualResources ? {...value, authorization: value.authorizations[resource]} : value
}
