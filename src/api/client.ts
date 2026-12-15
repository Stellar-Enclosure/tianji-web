import {ApiError, createHttpClient, PublicOAuthError, type ResourceRequestAuthority} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {gatewayAuth, type TianjiResource} from '../auth/gatewayAuth'
import {ensureTianquanAccessToken, isTianquanSessionActive, readTianquanAccessToken, setTianquanSessionActive, tianquanApiBaseUrl} from '../auth/tianquanSession'

export const TENANT_HEADER = 'X-Egon-Tianji-Tenant'
export const isCanonicalTenant = (value: string): boolean => /^[1-9][0-9]{0,18}$/.test(value)
  && BigInt(value) <= 9_223_372_036_854_775_807n
export type AuthFailure = 'unauthenticated' | 'forbidden' | 'tenant-changed'
type AuthFailureHandler = (failure: AuthFailure, resource?: TianjiResource) => void
let authFailureHandler: AuthFailureHandler = () => {}

export const setAuthFailureHandler = (handler: AuthFailureHandler): void => { authFailureHandler = handler }
export const notifyAuthFailure = (failure: AuthFailure, resource?: TianjiResource): void => {
  if (failure === 'forbidden' && resource && gatewayAuth.usesDualResources()) {
    gatewayAuth.permissionContext(resource).invalidate()
    authFailureHandler(failure, resource)
    return
  }
  if (failure === 'tenant-changed') gatewayAuth.invalidate()
  else if (failure === 'forbidden') gatewayAuth.context.invalidate()
  authFailureHandler(failure)
}

const fetchResponse: typeof fetch = (...args) => globalThis.fetch(...args)
const agentRoutes = new Set([
  'v1/agent-runs', 'v1/agent-sessions', 'v1/memories', 'v1/agent-process-dispatches', 'v1/agent-checkpoints',
  'v2/agent-definitions', 'v2/agent-process-dispatches',
])
const processRoutes = new Set([
  'v1/cases', 'v1/process-instances', 'v1/process-instance-correlations', 'v1/process-start-receipts',
  'v1/process-releases', 'v2/process-instances', 'v2/process-definitions', 'v2/process-drafts',
  'v2/process-groups', 'v2/process-model-validations', 'v2/process-releases', 'v2/process-event-receipts',
])

function apiResource(path: string): TianjiResource {
  const pathname = path.split('?')[0]
  const family = /^\/api\/tianji\/(v[12]\/[a-z-]+)(?:\/|$)/.exec(pathname)?.[1]
  if (family) {
    if (agentRoutes.has(family)) return 'agent'
    if (processRoutes.has(family)) return 'process'
  }
  throw new ApiError('无法识别 API 的授权范围', 0, 'INVALID_API_ROUTE', {retryable: false})
}

export const createTianjiTransport = (tenantId: string, resource: TianjiResource, timeout?: number, fetcher: typeof fetch = fetchResponse) => {
  if (isTianquanSessionActive()) {
    const context = gatewayAuth.usesDualResources() ? gatewayAuth.permissionContext(resource) : gatewayAuth.context
    const apiBaseUrl = tianquanApiBaseUrl()
    const authority: ResourceRequestAuthority = {
      apiBaseUrl,
      resource: typeof window !== 'undefined' && window.location.origin.startsWith('https://')
        ? window.location.origin
        : apiBaseUrl,
      context,
      beforeRequest: async (signal) => {
        await ensureTianquanAccessToken(signal)
      },
      authorizationHeader: () => {
        const token = readTianquanAccessToken()
        if (!token) throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
        return `Bearer ${token}`
      },
      invalidate: () => {
        setTianquanSessionActive(false)
        context.invalidate()
      },
    }
    const tianquanFetcher: typeof fetch = async (input, options) => {
      const target =
        typeof input === 'string' &&
        typeof window !== 'undefined' &&
        window.location?.protocol === 'http:' &&
        input.startsWith(`https://${window.location.host}`)
          ? `${window.location.origin}${input.slice(`https://${window.location.host}`.length)}`
          : input
      const response = await fetcher(target, options)
      if (response.status === 401) {
        const refreshed = await ensureTianquanAccessToken(options?.signal ?? undefined)
        options?.signal?.throwIfAborted()
        if (refreshed) {
          void response.body?.cancel()
          const retryHeaders = new Headers(options?.headers)
          retryHeaders.set('Authorization', `Bearer ${refreshed}`)
          return fetcher(target, {...options, headers: retryHeaders})
        }
      }
      return response
    }
    return createHttpClient({
      baseUrl: authority.apiBaseUrl,
      authority,
      timeout,
      fetch: tianquanFetcher,
      onAuthError: status => {
        if (status === 401) notifyAuthFailure('unauthenticated', resource)
      },
    })
  }
  const authority = gatewayAuth.authority(tenantId, resource)
  const fetchWithRecovery: typeof fetch = async (input, options) => {
    const response = await fetcher(input, options)
    if (response.status === 401 && gatewayAuth.recoverUnauthorized) {
      const recovered = await gatewayAuth.recoverUnauthorized(resource, options?.signal ?? undefined)
      options?.signal?.throwIfAborted()
      if (recovered) {
        void response.body?.cancel()
        const retryHeaders = new Headers(options?.headers)
        retryHeaders.set('Authorization', gatewayAuth.authority(tenantId, resource).authorizationHeader())
        return fetcher(input, {...options, headers: retryHeaders})
      }
    }
    return response
  }
  return createHttpClient({baseUrl: authority.apiBaseUrl, authority, timeout, fetch: fetchWithRecovery,
    onAuthError: status => notifyAuthFailure(status === 401 ? 'unauthenticated' : 'forbidden', resource)})
}

export const requestJson = async <T>(
  path: string, tenantId: string, init: RequestInit = {}, expectedStatus?: number,
): Promise<T> => {
  if (!isCanonicalTenant(tenantId)) throw new Error('可信租户上下文不可用')
  const headers = new Headers(init.headers)
  headers.set(TENANT_HEADER, tenantId)
  let actualStatus = 0
  try {
    const client = createTianjiTransport(tenantId, apiResource(path), undefined, expectedStatus === undefined ? fetchResponse : async (...args) => {
      const response = await fetchResponse(...args)
      actualStatus = response.status
      return response
    })
    const result = await client.request<T>(path, {...init, headers})
    if (expectedStatus !== undefined && actualStatus !== expectedStatus) {
      throw new ApiError('服务返回的 HTTP 状态不符合接口约定', actualStatus, 'INVALID_RESPONSE', {retryable: false})
    }
    return result
  } catch (failure) {
    if (failure instanceof PublicOAuthError && failure.code === 'AUTHORIZATION_REQUIRED') {
      notifyAuthFailure('unauthenticated')
      throw new ApiError('需要为当前资源重新授权', 401, failure.code, {retryable: false})
    }
    if (failure instanceof ApiError && failure.status === 409 && failure.code === 'TIANJI_TENANT_CONTEXT_CHANGED') {
      notifyAuthFailure('tenant-changed')
    }
    throw failure
  }
}
