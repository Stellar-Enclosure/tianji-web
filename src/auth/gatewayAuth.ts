import {
  ApiError,
  AuthRequestContext,
  isEmbeddedInPortal,
  logoutTianquanSession,
  redirectToBffLogin,
  type LogoutTianquanSessionOptions,
  type ResourceRequestAuthority,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {resolveTianjiApiBaseUrl, withTianjiBasePath} from './tianquanSession'

export type TianjiResource = 'agent' | 'process'

export function createTianjiAuth() {
  const context = new AuthRequestContext()
  const permissionContexts: Readonly<Record<TianjiResource, AuthRequestContext>> = {
    agent: new AuthRequestContext(),
    process: new AuthRequestContext(),
  }
  let activeTenantId: string | undefined

  context.subscribe(() => {
    activeTenantId = undefined
    permissionContexts.agent.invalidate()
    permissionContexts.process.invalidate()
  })

  const invalidate = () => {
    activeTenantId = undefined
    context.invalidate()
  }

  return {
    context,
    isEmbedded: () => isEmbeddedInPortal(),
    permissionContext: (resource: TianjiResource) => permissionContexts[resource],
    hasActiveTenant: () => activeTenantId !== undefined,
    setActiveTenant: (tenantId: string | undefined) => {
      activeTenantId = tenantId
    },
    authority: (expectedTenant: string, resource: TianjiResource = 'agent'): ResourceRequestAuthority => {
      if (activeTenantId !== undefined && activeTenantId !== expectedTenant) {
        throw new ApiError('可信租户上下文已变化', 409, 'TIANJI_TENANT_CONTEXT_CHANGED', {retryable: false})
      }
      const apiBaseUrl = resolveTianjiApiBaseUrl()
      return {
        apiBaseUrl,
        resource: typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}${apiBaseUrl}/${resource}`
          : `${apiBaseUrl}/${resource}`,
        context,
        invalidate,
      }
    },
    login: (returnTo = '/') => {
      redirectToBffLogin(withTianjiBasePath(returnTo))
    },
    invalidate,
    logout: async (options?: LogoutTianquanSessionOptions) => {
      invalidate()
      await logoutTianquanSession({redirectToLogin: true, ...options})
    },
  }
}

export const gatewayAuth = createTianjiAuth()
