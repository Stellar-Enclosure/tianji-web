import {runtimePermissionScope} from '../runtimeConfig'
import {createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react'
import {PublicOAuthError, type AuthRequestSnapshot, type PublicOAuthIdentity} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {isPermissionSnapshot, snapshotContext, type PermissionSnapshot,
  type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {isCanonicalTenant, setAuthFailureHandler} from '../api/client'
import {readStoredLocale} from '../i18n/tianshuI18n'
import {allowsTianquanResource, permissionResource, resourceRegistry} from '../permissions/registry'
import {gatewayAuth, permissionPaths, type TianjiResource} from './gatewayAuth'
import {clearAgentEventCheckpoint} from './agentEventCheckpoint'
import {
  ensureTianquanAccessToken,
  isTianquanSessionActive,
  setTianquanSessionActive,
  TIANQUAN_SESSION_ISSUER,
  isTianquanSessionSnapshot,
} from './tianquanSession'

export type Authorization = Readonly<{
  identity: PublicOAuthIdentity
  snapshot: PermissionSnapshot
  binding: PermissionSnapshotContext
}>
type AuthStatus = 'loading' | 'signed-out' | 'forbidden' | 'ready' | 'error' | 'expired'
export type PermissionRefreshes = Partial<Record<TianjiResource, 'needed' | 'expired' | 'checking'>>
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
  permissionRefreshes?: Readonly<PermissionRefreshes>
  refreshPermission?: (resource: TianjiResource) => Promise<void>
  retry: () => Promise<void>
}>

type ScopedAuthorization = Authorization & {permissionEpoch: number}
type Authorizations = Partial<Record<TianjiResource, ScopedAuthorization>>
const AuthContext = createContext<(AuthValue & {authorizations: Authorizations; dualResources: boolean}) | null>(null)
const resourceKinds = ['agent', 'process'] as const
const homePermissions = {agent: ['tianji.page.dashboard', 'tianji.page.runs', 'tianji.page.memoryCenter', 'tianji.page.agentContextOverview'], process: ['tianji.page.processDefinitions',
  'tianji.page.processReleases', 'tianji.page.processInstances', 'tianji.page.cases', 'tianji.page.workerFailures', 'tianji.page.processCorrelations']}
const hasPermission = (resource: string, kind: TianjiResource, authorization?: ScopedAuthorization) => !!authorization
  && authorization.binding.requestEpoch === gatewayAuth.context.epoch
  && authorization.permissionEpoch === gatewayAuth.permissionContext(kind).epoch
  && (isTianquanSessionSnapshot(authorization.snapshot)
    ? allowsTianquanResource(resource, authorization.snapshot, authorization.binding)
    : resourceRegistry.canAccessResource(resource, authorization.snapshot, authorization.binding))
const canOpenConsole = (authorizations: Authorizations, dual: boolean) => dual
  ? resourceKinds.some(kind => homePermissions[kind].some(key => hasPermission(key, kind, authorizations[kind])))
  : hasPermission('tianji.app.console', 'agent', authorizations.agent)
const sameActor = (left: PublicOAuthIdentity, right: PublicOAuthIdentity) => left.issuer === right.issuer
  && left.subject === right.subject && left.tenantId === right.tenantId && left.clientId === right.clientId

async function loadTianquanSessionAuthorizations(
  requestEpoch: number,
  agentPermissionEpoch: number,
  processPermissionEpoch: number,
  signal?: AbortSignal,
): Promise<Authorizations | null> {
  const token = await ensureTianquanAccessToken(signal)
  if (!token) return null
  const resp = await fetch('/tianquan/api/v1/tianquan/me/permissions', {
    headers: {Authorization: `Bearer ${token}`, Accept: 'application/json'},
    signal,
  })
  if (!resp.ok) return null
  const json = (await resp.json()) as {
    success?: boolean
    data?: {
      tenantId?: number
      tenantCode?: string
      superAdmin?: boolean
      userId?: number
      username?: string
      realName?: string
      subscribedApps?: string[]
    }
  }
  const me = json.data
  if (!json.success || !me || !me.tenantId) return null
  const canEnterTianji = Boolean(me.superAdmin) || (me.subscribedApps ?? []).includes('tianji')
  if (!canEnterTianji) return null
  const tenantId = String(me.tenantId)
  if (!isCanonicalTenant(tenantId)) return null
  const subject = (me.username || me.realName || (me.userId ? `user-${me.userId}` : 'user')).trim().slice(0, 256) || 'user'
  let permissionCodes: string[] = []
  try {
    const scopeResponse = await fetch('/tianquan/api/v1/tianquan/me/data-scope?appCode=tianji', {
      headers: {Authorization: `Bearer ${token}`, Accept: 'application/json'}, signal,
    })
    if (scopeResponse.ok && !signal?.aborted) {
      const result = await scopeResponse.json() as {
        success?: boolean
        data?: {tenantId?: number | string; username?: string; pageCodes?: string[]; actionCodes?: string[]}
      }
      const scope = result.data
      if (result.success && scope && String(scope.tenantId) === tenantId && scope.username === subject
          && Array.isArray(scope.pageCodes) && Array.isArray(scope.actionCodes)) {
        permissionCodes = Array.from(new Set([
          ...scope.pageCodes.filter(code => code.startsWith('tianji.page.')),
          ...scope.actionCodes.filter(code => code.startsWith('tianji:')),
        ]))
      }
    }
  } catch {
    // Keep the verified Tianquan actor but grant no permissions when its scope cannot be loaded.
  }
  const expiresAt = Date.now() + 8 * 3600 * 1000
  const {namespace, environment} = runtimePermissionScope(
    import.meta.env.VITE_PERMISSION_NAMESPACE,
    import.meta.env.VITE_PERMISSION_ENVIRONMENT,
  )
  const identity: PublicOAuthIdentity = {
    issuer: TIANQUAN_SESSION_ISSUER,
    subject,
    tenantId,
    clientId: 'tianji-web',
    resource: window.location.origin,
    accessExpiresAt: expiresAt,
  }
  const snapshot: PermissionSnapshot = {
    issuer: TIANQUAN_SESSION_ISSUER,
    subject,
    catalogScope: {
      catalogScopeId: tenantId,
      tenantId,
      businessCode: 'xingyuan',
      applicationCode: 'tianji',
      namespaceCode: namespace || 'default',
      environment: environment || 'test',
    },
    catalogVersion: '1',
    authVersion: '1',
    policyVersion: '1',
    activeRoleContext: {applicationCode: 'tianji', rootRoleIds: ['1'], effectiveRoleIds: ['1']},
    permissionCodes,
    snapshotExpiresAt: new Date(expiresAt).toISOString(),
  }
  const binding = snapshotContext(snapshot, requestEpoch)
  return {
    agent: {identity, snapshot, binding, permissionEpoch: agentPermissionEpoch},
    process: {identity, snapshot, binding, permissionEpoch: processPermissionEpoch},
  }
}

async function loadAuthorization(kind: TianjiResource, identity: PublicOAuthIdentity, session: AuthRequestSnapshot): Promise<ScopedAuthorization> {
  const view = gatewayAuth.permissionContext(kind).capture(session.signal)
  const snapshot = await gatewayAuth.bootstrap<unknown>(permissionPaths[kind], view.signal, kind)
  const {namespace, environment} = runtimePermissionScope(import.meta.env.VITE_PERMISSION_NAMESPACE, import.meta.env.VITE_PERMISSION_ENVIRONMENT)
  if (!namespace || !environment || !isPermissionSnapshot(snapshot)
    || snapshot.issuer !== identity.issuer || snapshot.subject !== identity.subject
    || snapshot.catalogScope.tenantId !== identity.tenantId || snapshot.catalogScope.businessCode !== 'xingyuan'
    || snapshot.catalogScope.applicationCode !== 'tianji' || snapshot.catalogScope.namespaceCode !== namespace
    || snapshot.catalogScope.environment !== environment || Date.parse(snapshot.snapshotExpiresAt) <= Date.now()) {
    throw new Error(readStoredLocale() === 'en-US'
      ? 'Permission scope or identity does not match'
      : '权限范围或登录身份不匹配')
  }
  session.assertCurrent()
  view.assertCurrent()
  return {identity, snapshot, binding: snapshotContext(snapshot, session.epoch), permissionEpoch: view.epoch}
}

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
  const embedded = gatewayAuth.isEmbedded()
  const [authorizations, setAuthorizations] = useState<Authorizations>({})
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [error, setError] = useState<string>()
  const [popupUnavailable, setPopupUnavailable] = useState<TianjiResource>()
  const [permissionRefreshes, setPermissionRefreshes] = useState<PermissionRefreshes>({})
  const sequence = useRef(0)
  const pending = useRef<AbortController | null>(null)
  const pendingLogin = useRef<AbortController | null>(null)
  const scopedRequests = useRef<Partial<Record<TianjiResource, AbortController>>>({})
  const rejectActorChange = useCallback(() => {
    setTianquanSessionActive(false)
    gatewayAuth.invalidate()
    setStatus('error')
    setError(readStoredLocale() === 'en-US'
      ? 'Unable to verify current identity or permission scope. Check connection and configuration, then retry.'
      : '无法验证当前身份或权限范围，请检查连接与配置后重试。')
  }, [])

  const retry = useCallback(async () => {
    setTianquanSessionActive(false)
    gatewayAuth.context.invalidate()
    pending.current?.abort()
    setAuthorizations({})
    setStatus('loading')
    setError(undefined)
    const controller = new AbortController()
    pending.current = controller
    const serial = ++sequence.current
    try {
      const tianquanCaptured = gatewayAuth.context.capture(controller.signal)
      const agentPermEpoch = gatewayAuth.permissionContext('agent').epoch
      const processPermEpoch = gatewayAuth.permissionContext('process').epoch
      try {
        const tianquan = await loadTianquanSessionAuthorizations(
          tianquanCaptured.epoch,
          agentPermEpoch,
          processPermEpoch,
          tianquanCaptured.signal,
        )
        tianquanCaptured.assertCurrent()
        if (tianquan && serial === sequence.current) {
          setTianquanSessionActive(true)
          setAuthorizations(tianquan)
          setStatus(canOpenConsole(tianquan, dualResources) ? 'ready' : 'forbidden')
          return
        }
      } catch (tianquanFailure) {
        if (tianquanFailure instanceof DOMException && tianquanFailure.name === 'AbortError') {
          throw tianquanFailure
        }
        // Fall back to standard OAuth2 gateway auth below
      }
      const [agentResult, processResult] = await Promise.allSettled([gatewayAuth.identity('agent', controller.signal),
        dualResources ? gatewayAuth.identity('process', controller.signal) : undefined])
      if (serial !== sequence.current) return
      const agent = agentResult.status === 'fulfilled' ? agentResult.value : undefined
      const process = processResult.status === 'fulfilled' ? processResult.value : undefined
      const identity = agent ?? process
      if (!identity) {
        if (agentResult.status === 'rejected') throw agentResult.reason
        if (processResult.status === 'rejected') throw processResult.reason
        setStatus('signed-out')
        return
      }
      const captured = gatewayAuth.context.capture(controller.signal)
      if (!isCanonicalTenant(identity.tenantId)) {
        throw new Error(readStoredLocale() === 'en-US' ? 'Trusted tenant context is unavailable' : '可信租户上下文不可用')
      }
      if (agent && process && !sameActor(agent, process)) { rejectActorChange(); return }
      const fingerprints = await recoveryOwnerFingerprints(identity)
      captured.assertCurrent()
      if (serial !== sequence.current) return
      pruneRecoveryPointers(identity.tenantId, fingerprints)
      const result = await Promise.allSettled(resourceKinds.map(async kind => {
        const principal = kind === 'agent' ? agent : process
        return principal && loadAuthorization(kind, principal, captured)
      }))
      captured.assertCurrent()
      if (serial !== sequence.current) return
      const next: Authorizations = {}
      let failure: PromiseRejectedResult | undefined
      for (const [index, entry] of result.entries()) {
        if (entry.status === 'fulfilled') {
          const kind = resourceKinds[index]
          if (entry.value?.permissionEpoch === gatewayAuth.permissionContext(kind).epoch) next[kind] = entry.value
        }
        else failure = entry
      }
      if (!next.agent && !next.process && failure) throw failure.reason
      setAuthorizations(next)
      setStatus(canOpenConsole(next, dualResources) ? 'ready' : 'forbidden')
    } catch (failure) {
      if (controller.signal.aborted || serial !== sequence.current) return
      const status = typeof failure === 'object' && failure !== null && 'status' in failure ? failure.status : undefined
      const code = failure instanceof PublicOAuthError ? failure.code : undefined
      setAuthorizations({})
      if (status === 401 || code === 'AUTHORIZATION_REQUIRED') {
        setStatus('signed-out')
      } else if (status === 403 || code === 'AUTHORIZATION_REJECTED') {
        setStatus('forbidden')
      } else {
        setStatus('error')
        setError(readStoredLocale() === 'en-US'
      ? 'Unable to verify current identity or permission scope. Check connection and configuration, then retry.'
      : '无法验证当前身份或权限范围，请检查连接与配置后重试。')
      }
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [dualResources, rejectActorChange])

  const refreshPermission = useCallback(async (kind: TianjiResource) => {
    const reason = permissionRefreshes[kind]
    if ((reason !== 'needed' && reason !== 'expired') || scopedRequests.current[kind]) return
    const controller = new AbortController()
    scopedRequests.current[kind] = controller
    const view = gatewayAuth.permissionContext(kind).capture(controller.signal)
    const session = gatewayAuth.context.capture(view.signal)
    setPermissionRefreshes(current => ({...current, [kind]: 'checking'}))
    try {
      if (isTianquanSessionActive()) {
        const tianquan = await loadTianquanSessionAuthorizations(
          session.epoch,
          gatewayAuth.permissionContext('agent').epoch,
          gatewayAuth.permissionContext('process').epoch,
          session.signal,
        )
        session.assertCurrent()
        const renewed = tianquan?.[kind]
        if (renewed) {
          setAuthorizations(current => ({...current, [kind]: renewed}))
          setStatus('ready')
          setPermissionRefreshes(current => ({...current, [kind]: undefined}))
        } else {
          setPermissionRefreshes(current => ({...current, [kind]: reason}))
        }
        return
      }
      const [identity, peer] = await Promise.all([gatewayAuth.identity(kind), gatewayAuth.identity(kind === 'agent' ? 'process' : 'agent')])
      session.assertCurrent()
      if (identity && (!isCanonicalTenant(identity.tenantId) || (peer && !sameActor(identity, peer)))) {
        rejectActorChange()
        return
      }
      if (identity) {
        const authorization = await loadAuthorization(kind, identity, session)
        session.assertCurrent()
        setAuthorizations(current => ({...current, [kind]: authorization}))
        setStatus('ready')
      }
      setPermissionRefreshes(current => ({...current, [kind]: undefined}))
    } catch {
      if (!session.signal.aborted) setPermissionRefreshes(current => ({...current, [kind]: reason}))
    } finally {
      if (scopedRequests.current[kind] === controller) delete scopedRequests.current[kind]
    }
  }, [permissionRefreshes, rejectActorChange])

  useEffect(() => {
    let active = true
    const clearScopedRequests = () => {
      for (const controller of Object.values(scopedRequests.current)) controller?.abort()
      scopedRequests.current = {}
    }
    const unsubscribe = gatewayAuth.context.subscribe(() => {
      sequence.current += 1
      pending.current?.abort()
      clearScopedRequests()
      setAuthorizations({})
      setPermissionRefreshes({})
      setStatus(pendingLogin.current && !pendingLogin.current.signal.aborted ? 'loading' : 'signed-out')
    })
    setAuthFailureHandler((failure, resource) => {
      if (failure === 'forbidden' && resource && dualResources) {
        scopedRequests.current[resource]?.abort()
        delete scopedRequests.current[resource]
        setAuthorizations(current => ({...current, [resource]: undefined}))
        setPermissionRefreshes(current => ({...current, [resource]: 'needed'}))
        return
      }
      setAuthorizations({})
      setStatus(failure === 'unauthenticated' ? 'signed-out' : 'forbidden')
      setError(failure === 'tenant-changed'
        ? (readStoredLocale() === 'en-US' ? 'Tenant session changed. Please re-verify.' : '租户会话已变化，请重新验证。')
        : undefined)
    })
    queueMicrotask(() => { if (active) void retry() })
    return () => {
      active = false
      unsubscribe()
      sequence.current += 1
      pending.current?.abort()
      clearScopedRequests()
      pendingLogin.current?.abort()
      setAuthFailureHandler(() => {})
    }
  }, [dualResources, retry])

  const latestExpiresAt = useRef<Partial<Record<TianjiResource, number>>>({})
  const silentRefreshKind = useCallback(async (kind: TianjiResource, expectedEpoch: number, expectedPermissionEpoch: number) => {
    const controller = new AbortController()
    const view = gatewayAuth.permissionContext(kind).capture(controller.signal)
    const session = gatewayAuth.context.capture(view.signal)
    if (session.epoch !== expectedEpoch || view.epoch !== expectedPermissionEpoch) return
    try {
      if (isTianquanSessionActive()) {
        const tianquan = await loadTianquanSessionAuthorizations(
          session.epoch,
          gatewayAuth.permissionContext('agent').epoch,
          gatewayAuth.permissionContext('process').epoch,
          session.signal,
        )
        session.assertCurrent()
        const renewed = tianquan?.[kind]
        if (!renewed) return
        latestExpiresAt.current[kind] = Date.parse(renewed.snapshot.snapshotExpiresAt)
        setAuthorizations(current => ({...current, [kind]: renewed}))
        setPermissionRefreshes(current => current[kind] ? {...current, [kind]: undefined} : current)
        return
      }
      const [identity, peer] = await Promise.all([
        gatewayAuth.identity(kind, session.signal),
        dualResources ? gatewayAuth.identity(kind === 'agent' ? 'process' : 'agent', session.signal) : undefined,
      ])
      session.assertCurrent()
      if (!identity) return
      if (!isCanonicalTenant(identity.tenantId) || (peer && !sameActor(identity, peer))) {
        rejectActorChange()
        return
      }
      const next = await loadAuthorization(kind, identity, session)
      session.assertCurrent()
      latestExpiresAt.current[kind] = Date.parse(next.snapshot.snapshotExpiresAt)
      setAuthorizations(current => ({...current, [kind]: next}))
      setPermissionRefreshes(current => current[kind] ? {...current, [kind]: undefined} : current)
    } catch {
      // If silent renewal fails, the hard expiry timer below will surface the error cleanly.
    }
  }, [dualResources, rejectActorChange])

  useEffect(() => {
    const leadMs = 15_000
    const cleanups = resourceKinds.flatMap(kind => {
      const authorization = authorizations[kind]
      if (!authorization) return []
      const expiresAt = Date.parse(authorization.snapshot.snapshotExpiresAt)
      latestExpiresAt.current[kind] = expiresAt
      const remaining = expiresAt - Date.now()
      let renewing = false
      const triggerSilentRefresh = () => {
        if (renewing || authorization.binding.requestEpoch !== gatewayAuth.context.epoch
          || authorization.permissionEpoch !== gatewayAuth.permissionContext(kind).epoch) return
        renewing = true
        void silentRefreshKind(kind, authorization.binding.requestEpoch, authorization.permissionEpoch).finally(() => { renewing = false })
      }
      const silentDelay = Math.max(1_000, Math.min(remaining - leadMs, 2_147_483_647))
      const silentTimer = setTimeout(triggerSilentRefresh, silentDelay)
      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible' && Date.now() >= expiresAt - leadMs) {
          triggerSilentRefresh()
        }
      }
      document.addEventListener('visibilitychange', onVisibilityChange)
      const deadline = setTimeout(() => {
        if (authorization.binding.requestEpoch !== gatewayAuth.context.epoch
          || authorization.permissionEpoch !== gatewayAuth.permissionContext(kind).epoch
          || Date.now() < (latestExpiresAt.current[kind] ?? 0)) return
        if (!dualResources) {
          gatewayAuth.context.invalidate()
          setStatus('expired')
          return
        }
        gatewayAuth.permissionContext(kind).invalidate()
        scopedRequests.current[kind]?.abort()
        delete scopedRequests.current[kind]
        setAuthorizations(current => ({...current, [kind]: undefined}))
        setPermissionRefreshes(current => ({...current, [kind]: 'expired'}))
      }, Math.max(1, Math.min(remaining, 2_147_483_647)))
      return [() => {
        clearTimeout(silentTimer)
        clearTimeout(deadline)
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }]
    })
    return () => cleanups.forEach(cleanup => cleanup())
  }, [authorizations, dualResources, silentRefreshKind])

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
          setError(readStoredLocale() === 'en-US'
            ? 'Authorization window did not complete. Retry or authorize in this tab.'
            : '授权窗口未完成。可重试或在当前页面授权。')
        } else {
          setError(readStoredLocale() === 'en-US'
            ? 'Unable to complete sign-in. Retry or authorize from the standalone entry.'
            : '无法完成登录。请重试或从独立入口授权。')
        }
      }
    }).finally(() => {
      if (pendingLogin.current === controller) pendingLogin.current = null
    })
  }, [dualResources, retry])
  const logout = useCallback(async (sso = false) => {
    setTianquanSessionActive(false)
    pendingLogin.current?.abort()
    clearAgentEventCheckpoint()
    setPopupUnavailable(undefined)
    const result = gatewayAuth.logout(sso)
    const epoch = gatewayAuth.context.epoch
    const serial = sequence.current
    const isCurrent = () => epoch === gatewayAuth.context.epoch && serial === sequence.current
    try {
      await result
      if (isCurrent()) clearRecoveryPointers()
    } catch {
      if (isCurrent()) {
        setError(readStoredLocale() === 'en-US' ? 'Sign-out did not complete. Please retry.' : '退出操作未完成，请重试。')
      }
    }
  }, [])
  const allows = useCallback((resource: string) => {
    if (resource === 'tianji.app.console') return canOpenConsole(authorizations, dualResources)
    if (resource === 'tianji.page.dashboard' && dualResources) {
      return resourceKinds.some(kind => hasPermission(resource, kind, authorizations[kind]))
    }
    const kind = dualResources ? permissionResource(resource) : 'agent'
    return hasPermission(resource, kind, authorizations[kind])
  }, [authorizations, dualResources])
  const refreshStates = Object.values(permissionRefreshes)
  const visibleStatus = status === 'ready' && !canOpenConsole(authorizations, dualResources)
    ? refreshStates.some(state => state === 'expired' || state === 'checking') ? 'expired' : 'forbidden'
    : status
  const visibleError = error ?? (refreshStates.includes('expired')
    ? (readStoredLocale() === 'en-US' ? 'Some permissions have expired. Please re-verify.' : '部分权限已过期，请重新验证。')
    : undefined)
  const value = useMemo(() => ({status: visibleStatus, authorization: authorizations.agent ?? authorizations.process, authorizations,
    dualResources, error: visibleError, allows, login, logout, retry, popupUnavailable, standaloneUrl: gatewayAuth.standaloneUrl(),
    missingResources: dualResources && !embedded ? resourceKinds.filter(kind => !authorizations[kind] && !permissionRefreshes[kind]) : undefined,
    permissionRefreshes, refreshPermission}),
  [visibleStatus, authorizations, dualResources, embedded, visibleError, allows, login, logout, retry, popupUnavailable, permissionRefreshes, refreshPermission])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (resource?: TianjiResource): AuthValue => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return resource && value.dualResources ? {...value, authorization: value.authorizations[resource]} : value
}
