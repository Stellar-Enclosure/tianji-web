import {runtimePermissionScope} from '../runtimeConfig'
import {createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react'
import type {PublicOAuthIdentity} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {snapshotContext, type PermissionSnapshot, type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {isCanonicalTenant, setAuthFailureHandler} from '../api/client'
import {readStoredLocale} from '../i18n/tianshuI18n'
import {allowsTianquanResource, resourceRegistry} from '../permissions/registry'
import {gatewayAuth, type TianjiResource} from './gatewayAuth'
import {clearAgentEventCheckpoint} from './agentEventCheckpoint'
import {
  getStellarCsrfHeaders,
  inspectTianquanSessionProfile,
  isTianquanSessionSnapshot,
  subscribeTianquanSessionEvents,
  TIANQUAN_SESSION_ISSUER,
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
  logout: () => Promise<void>
  retry: () => Promise<void>
}>

const AuthContext = createContext<AuthValue | null>(null)

const hasPermission = (resource: string, authorization?: Authorization) =>
  !!authorization
  && authorization.binding.requestEpoch === gatewayAuth.context.epoch
  && (isTianquanSessionSnapshot(authorization.snapshot)
    ? allowsTianquanResource(resource, authorization.snapshot, authorization.binding)
    : resourceRegistry.canAccessResource(resource, authorization.snapshot, authorization.binding))

const canOpenConsole = (authorization?: Authorization) =>
  hasPermission('tianji.app.console', authorization)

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
    const match = recoveryKeyDomains.find(([scope]) => (scope.endsWith(':') ? key.startsWith(scope) : key === scope))
    if (match) slots.push({key, domain: match[1]})
  }
  return slots
}

async function recoveryOwnerFingerprints(identity: PublicOAuthIdentity) {
  try {
    const domains = new Set(storedRecoverySlots(sessionStorage).map((slot) => slot.domain))
    const encoder = new TextEncoder()
    const digests = await Promise.allSettled(Array.from(domains, async (domain) => {
      const bytes = encoder.encode(JSON.stringify([domain, identity.issuer, identity.subject]))
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
      return [domain, fingerprint] as const
    }))
    return new Map(digests.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])))
  } catch {
    return new Map<string, string>()
  }
}

function parseRecoveryOwner(raw: string | null) {
  if (raw === null) return undefined
  try {
    const value: unknown = JSON.parse(raw)
    if (
      typeof value === 'object'
      && value !== null
      && 'tenantId' in value
      && 'actorFingerprint' in value
      && typeof value.tenantId === 'string'
      && typeof value.actorFingerprint === 'string'
      && /^[0-9a-f]{64}$/.test(value.actorFingerprint)
    ) {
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

type SessionBootstrapResult =
  | {readonly kind: 'ready'; readonly authorization: Authorization}
  | {readonly kind: 'signed-out'}
  | {readonly kind: 'forbidden'}

async function loadBffSessionAuthorization(
  requestEpoch: number,
  isCurrentRequest: () => boolean,
  signal?: AbortSignal,
): Promise<SessionBootstrapResult> {
  const inspection = await inspectTianquanSessionProfile({appCode: 'tianji', signal})
  signal?.throwIfAborted()
  if (inspection.status === 'unauthenticated') {
    return {kind: 'signed-out'}
  }
  if (inspection.status === 'forbidden' || !inspection.profile) {
    return {kind: 'forbidden'}
  }
  const me = inspection.profile
  const tenantId = me.tenantId
  if (!isCanonicalTenant(tenantId)) {
    throw new Error(readStoredLocale() === 'en-US' ? 'Trusted tenant context is unavailable' : '可信租户上下文不可用')
  }
  const subject = (me.username || me.displayName || (me.userId ? `user-${me.userId}` : 'user')).trim().slice(0, 256) || 'user'
  const parsedExpiry = me.sessionExpiresAt ? Date.parse(me.sessionExpiresAt) : Number.NaN
  const expiresAt = Number.isFinite(parsedExpiry) && parsedExpiry > Date.now()
    ? parsedExpiry
    : Date.now() + 8 * 3600 * 1000
  const identity: PublicOAuthIdentity = {
    issuer: TIANQUAN_SESSION_ISSUER,
    subject,
    tenantId,
    ...(me.tenantCode ? {tenantCode: me.tenantCode} : {}),
    clientId: 'tianji-web',
    resource: window.location.origin,
    accessExpiresAt: expiresAt,
    username: me.username,
    displayName: me.displayName,
  }

  const fingerprints = await recoveryOwnerFingerprints(identity)
  signal?.throwIfAborted()
  if (!isCurrentRequest()) {
    throw new DOMException('Authentication request was superseded', 'AbortError')
  }
  pruneRecoveryPointers(identity.tenantId, fingerprints)

  const scopeResponse = await fetch('/tianquan/api/v1/tianquan/me/data-scope?appCode=tianji', {
    method: 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...getStellarCsrfHeaders(),
    },
    signal,
  })
  signal?.throwIfAborted()
  if (scopeResponse.status === 401) {
    return {kind: 'signed-out'}
  }
  if (scopeResponse.status === 403) {
    return {kind: 'forbidden'}
  }
  if (!scopeResponse.ok) {
    throw new Error(readStoredLocale() === 'en-US' ? 'Permission scope is unavailable' : '当前应用权限不可用')
  }
  const result = (await scopeResponse.json()) as {
    success?: boolean
    data?: {tenantId?: number | string; username?: string; pageCodes?: string[]; actionCodes?: string[]}
  }
  const scope = result.data
  if (
    !result.success
    || !scope
    || String(scope.tenantId) !== tenantId
    || scope.username !== me.username
    || !Array.isArray(scope.pageCodes)
    || !Array.isArray(scope.actionCodes)
  ) {
    throw new Error(readStoredLocale() === 'en-US'
      ? 'Permission scope or identity does not match'
      : '权限范围或登录身份不匹配')
  }
  const permissionCodes = Array.from(new Set([
    ...scope.pageCodes.filter((code) => typeof code === 'string' && code.startsWith('tianji.page.')),
    ...scope.actionCodes.filter((code) => typeof code === 'string' && code.startsWith('tianji:')),
  ]))
  const {namespace, environment} = runtimePermissionScope(
    import.meta.env.VITE_PERMISSION_NAMESPACE,
    import.meta.env.VITE_PERMISSION_ENVIRONMENT,
  )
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
    kind: 'ready',
    authorization: {identity, snapshot, binding},
  }
}

export function AuthProvider({children}: {children: ReactNode}) {
  const [authorization, setAuthorization] = useState<Authorization>()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [error, setError] = useState<string>()
  const sequence = useRef(0)
  const pending = useRef<AbortController | null>(null)
  const activeSessionRef = useRef(false)

  const retry = useCallback(async () => {
    gatewayAuth.invalidate()
    pending.current?.abort()
    setAuthorization(undefined)
    setStatus('loading')
    setError(undefined)
    const controller = new AbortController()
    pending.current = controller
    activeSessionRef.current = true
    const serial = ++sequence.current
    const captured = gatewayAuth.context.capture(controller.signal)
    try {
      const outcome = await loadBffSessionAuthorization(
        captured.epoch,
        () => serial === sequence.current && captured.epoch === gatewayAuth.context.epoch && !captured.signal.aborted,
        captured.signal,
      )
      captured.assertCurrent()
      if (serial !== sequence.current) return
      if (outcome.kind === 'signed-out') {
        setAuthorization(undefined)
        setStatus('signed-out')
        return
      }
      if (outcome.kind === 'forbidden') {
        setAuthorization(undefined)
        setStatus('forbidden')
        return
      }
      gatewayAuth.setActiveTenant(outcome.authorization.identity.tenantId)
      setAuthorization(outcome.authorization)
      setStatus(canOpenConsole(outcome.authorization) ? 'ready' : 'forbidden')
    } catch (failure) {
      if (
        controller.signal.aborted
        || serial !== sequence.current
        || (failure instanceof DOMException && failure.name === 'AbortError')
      ) {
        return
      }
      const httpStatus = typeof failure === 'object' && failure !== null && 'status' in failure ? failure.status : undefined
      setAuthorization(undefined)
      if (httpStatus === 401) {
        setStatus('signed-out')
      } else if (httpStatus === 403) {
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
  }, [])

  useEffect(() => {
    let active = true
    const unsubscribe = gatewayAuth.context.subscribe(() => {
      activeSessionRef.current = false
      sequence.current += 1
      pending.current?.abort()
      setAuthorization(undefined)
      setStatus('signed-out')
    })
    const unsubscribeSessionEvents = subscribeTianquanSessionEvents((event) => {
      if (event.type === 'LOGGED_OUT') {
        if (activeSessionRef.current) {
          gatewayAuth.invalidate()
        }
      } else if (event.type === 'SESSION_UPDATED') {
        void retry()
      }
    })
    setAuthFailureHandler((failure) => {
      if (failure === 'forbidden') {
        // Business-endpoint 403 denotes action-level permission denial; retain verified BFF session.
        return
      }
      setAuthorization(undefined)
      setStatus(failure === 'unauthenticated' ? 'signed-out' : 'forbidden')
      setError(failure === 'tenant-changed'
        ? (readStoredLocale() === 'en-US' ? 'Tenant session changed. Please re-verify.' : '租户会话已变化，请重新验证。')
        : undefined)
    })
    queueMicrotask(() => {
      if (active) void retry()
    })
    return () => {
      active = false
      unsubscribe()
      unsubscribeSessionEvents()
      sequence.current += 1
      pending.current?.abort()
      setAuthFailureHandler(() => {})
    }
  }, [retry])

  const latestExpiresAt = useRef<number>(0)
  const silentRefresh = useCallback(async (expectedEpoch: number, expectedSerial: number) => {
    const controller = new AbortController()
    const session = gatewayAuth.context.capture(controller.signal)
    if (session.epoch !== expectedEpoch || expectedSerial !== sequence.current) return
    try {
      const outcome = await loadBffSessionAuthorization(
        session.epoch,
        () => expectedSerial === sequence.current && session.epoch === gatewayAuth.context.epoch && !session.signal.aborted,
        session.signal,
      )
      session.assertCurrent()
      if (expectedSerial !== sequence.current || outcome.kind !== 'ready') return
      gatewayAuth.setActiveTenant(outcome.authorization.identity.tenantId)
      latestExpiresAt.current = Date.parse(outcome.authorization.snapshot.snapshotExpiresAt)
      setAuthorization(outcome.authorization)
      setStatus(canOpenConsole(outcome.authorization) ? 'ready' : 'forbidden')
    } catch {
      // If silent renewal fails, the hard expiry timer below will surface the error cleanly.
    }
  }, [])

  useEffect(() => {
    if (!authorization) return
    const leadMs = 15_000
    const expectedEpoch = authorization.binding.requestEpoch
    const expectedSerial = sequence.current
    const expiresAt = Date.parse(authorization.snapshot.snapshotExpiresAt)
    latestExpiresAt.current = expiresAt
    const remaining = expiresAt - Date.now()
    let renewing = false
    const triggerSilentRefresh = () => {
      if (renewing || expectedSerial !== sequence.current || expectedEpoch !== gatewayAuth.context.epoch) return
      renewing = true
      void silentRefresh(expectedEpoch, expectedSerial).finally(() => {
        renewing = false
      })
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
      if (
        expectedSerial !== sequence.current
        || expectedEpoch !== gatewayAuth.context.epoch
        || Date.now() < latestExpiresAt.current
      ) {
        return
      }
      gatewayAuth.invalidate()
      setStatus('expired')
    }, Math.max(1, Math.min(remaining, 2_147_483_647)))
    return () => {
      clearTimeout(silentTimer)
      clearTimeout(deadline)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [authorization, silentRefresh])

  const login = useCallback((returnTo = '/') => {
    setError(undefined)
    gatewayAuth.login(returnTo)
  }, [])

  const logout = useCallback(async () => {
    clearAgentEventCheckpoint()
    const logoutTask = gatewayAuth.logout()
    const epochAfterInvalidate = gatewayAuth.context.epoch
    const serialAfterInvalidate = sequence.current
    const isCurrent = () => epochAfterInvalidate === gatewayAuth.context.epoch && serialAfterInvalidate === sequence.current
    try {
      await logoutTask
      if (isCurrent()) clearRecoveryPointers()
    } catch {
      if (isCurrent()) {
        setError(readStoredLocale() === 'en-US' ? 'Sign-out did not complete. Please retry.' : '退出操作未完成，请重试。')
      }
    }
  }, [])

  const allows = useCallback((resource: string) => {
    if (resource === 'tianji.app.console') return canOpenConsole(authorization)
    return hasPermission(resource, authorization)
  }, [authorization])

  const visibleStatus = status === 'ready' && !canOpenConsole(authorization)
    ? 'forbidden'
    : status

  const value = useMemo(
    () => ({
      status: visibleStatus,
      authorization,
      error,
      allows,
      login,
      logout,
      retry,
    }),
    [visibleStatus, authorization, error, allows, login, logout, retry],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth: (resource?: TianjiResource) => AuthValue = () => {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}
