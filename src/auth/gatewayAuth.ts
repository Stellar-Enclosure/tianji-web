import {ApiError, AuthRequestContext, createPublicOAuthClient, PublicOAuthError, relayPublicOAuthPopupCode,
  type PublicOAuthClientOptions, type PublicOAuthIdentity, type PublicOAuthRegistration,
  type ResourceRequestAuthority} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {runtimeOAuthConfig} from '../runtimeConfig'

export const LOGIN_CALLBACK = '/auth/oidc/callback/:registrationId'
export const POPUP_CALLBACK = '/auth/oidc/popup/:registrationId'
const PLATFORM_KEY = 'tianji'
export type TianjiResource = 'agent' | 'process'
export const permissionPaths = {
  agent: '/api/v1/authorization/effective-permissions',
  process: '/api/tianji/v1/authorization/effective-permissions',
} as const

interface TianjiRegistration extends PublicOAuthRegistration {
  readonly embeddedPopupRedirectUri?: string
}

interface TianjiOAuthConfig {
  readonly webOrigin: string
  readonly embeddedOrigin?: string
  readonly resource: string
  readonly processResource?: string
  readonly apiBaseUrl: string
  readonly activeResource: string
  readonly registrations: readonly TianjiRegistration[]
}

type PortalProps = {readonly embedded?: boolean; readonly resourceContext?: {readonly resource: string; readonly issuer: string; readonly tenantId: string; readonly subject?: string}}
type Runtime = Window & {$wujie?: {props?: PortalProps}; __POWERED_BY_WUJIE__?: boolean}

const invalid = () => new PublicOAuthError('INVALID_CONFIGURATION')
const required = <T,>(value: T | undefined): T => {
  if (value === undefined) throw invalid()
  return value
}
const sameRealm = (left: PublicOAuthRegistration, right: PublicOAuthRegistration) => left.issuer === right.issuer
  && left.tenantId === right.tenantId && left.clientId === right.clientId
const matchesIdentity = (registration: PublicOAuthRegistration, identity: PublicOAuthIdentity) =>
  registration.issuer === identity.issuer && registration.tenantId === identity.tenantId
  && registration.clientId === identity.clientId && registration.resource === identity.resource

function readConfig(text: string | undefined, base: string): TianjiOAuthConfig | undefined {
  if (!text) return undefined
  try {
    const config = JSON.parse(text) as TianjiOAuthConfig
    const {webOrigin, embeddedOrigin, resource, processResource, apiBaseUrl, registrations, activeResource} = config
    const origin = new URL(webOrigin)
    if (origin.origin !== webOrigin || origin.protocol !== 'https:' || !Array.isArray(registrations)) throw invalid()
    if (embeddedOrigin !== undefined) {
      const portalOrigin = new URL(embeddedOrigin)
      if (portalOrigin.origin !== embeddedOrigin || portalOrigin.protocol !== 'https:') throw invalid()
    }
    if (processResource !== undefined && (processResource !== webOrigin + '/process-identity'
      || resource !== webOrigin + '/api')) throw invalid()
    const agents = registrations.filter(registration => registration.resource === resource)
    if (!agents.some(registration => registration.id === activeResource)
      || new Set(agents.map(registration => registration.tenantId)).size !== agents.length) throw invalid()
    if (processResource !== undefined) {
      const processes = registrations.filter(registration => registration.resource === processResource)
      if (processes.length !== agents.length || agents.some(agent => processes.filter(process => sameRealm(agent, process)).length !== 1)) {
        throw invalid()
      }
    }
    const path = (route: string, id: string) => webOrigin + base + route.slice(1).replace(':registrationId', encodeURIComponent(id))
    const embeddedPopupPath = (id: string) => `${embeddedOrigin}/auth/oidc/child-popup/${PLATFORM_KEY}/${encodeURIComponent(id)}`
    for (const registration of registrations) {
      if ((registration.resource !== resource && registration.resource !== processResource) || registration.apiBaseUrl !== apiBaseUrl
        || registration.redirectUri !== path(LOGIN_CALLBACK, registration.id)
        || (registration.popupRedirectUri !== undefined && registration.popupRedirectUri !== path(POPUP_CALLBACK, registration.id))
        || (registration.embeddedPopupRedirectUri !== undefined
          && (!embeddedOrigin || registration.embeddedPopupRedirectUri !== embeddedPopupPath(registration.id)))) throw invalid()
    }
    return config
  } catch { throw invalid() }
}

export function createTianjiAuth(text: string | undefined, base: string,
  browser: Runtime, options: Omit<PublicOAuthClientOptions, 'registrations' | 'activeResource'> = {}) {
  const config = readConfig(text, base)
  const context = new AuthRequestContext()
  const permissionContexts = {agent: new AuthRequestContext(), process: new AuthRequestContext()}
  context.subscribe(() => {
    permissionContexts.agent.invalidate()
    permissionContexts.process.invalidate()
  })
  const embedded = () => browser.__POWERED_BY_WUJIE__ === true || browser.$wujie?.props?.embedded === true
  const usePortalSession = Boolean(config?.embeddedOrigin && embedded() && browser.origin === config.embeddedOrigin)
  const effectiveRegistrations = config?.registrations.map(registration => {
    const {embeddedPopupRedirectUri, ...baseRegistration} = registration
    if (usePortalSession && embeddedPopupRedirectUri && config.embeddedOrigin) {
      return {
        ...baseRegistration,
        redirectUri: `${config.embeddedOrigin}/auth/oidc/child-callback/${PLATFORM_KEY}/${encodeURIComponent(registration.id)}`,
        popupRedirectUri: embeddedPopupRedirectUri,
      }
    }
    return baseRegistration
  })
  const client = config && effectiveRegistrations && createPublicOAuthClient({...options, registrations: effectiveRegistrations, activeResource: config.activeResource,
    browserWindow: options.browserWindow ?? browser})
  const agents = config?.registrations.filter(registration => registration.resource === config.resource) ?? []
  const listeners = new Set<() => void>()
  let selected = config?.activeResource
  let embeddedAgent: string | undefined
  let lastSubject: string | undefined
  let callback: {readonly url: string; readonly popup: boolean; readonly result: Promise<string | undefined>} | undefined
  for (const registration of config?.registrations ?? []) {
    client?.authority(registration.id).context.subscribe(() => {
      context.invalidate()
      listeners.forEach(listener => listener())
    })
  }
  const activeAgent = () => {
    if (!config) return undefined
    if (!embedded()) return browser.location.origin === config.webOrigin ? agents.find(agent => agent.id === selected) : undefined
    const hint = browser.$wujie?.props?.resourceContext
    const agent = hint?.resource === config.resource
      ? agents.find(registration => registration.issuer === hint.issuer && registration.tenantId === hint.tenantId)
      : undefined
    if (embeddedAgent !== agent?.id) {
      if (embeddedAgent) client?.logout()
      embeddedAgent = agent?.id
      if (agent) client?.selectResource(agent.id)
    }
    return agent
  }
  const selection = (resource: TianjiResource) => {
    const agent = activeAgent()
    if (!agent || resource === 'agent' || config?.processResource === undefined) return agent
    return config.registrations.find(reg => reg.resource === config.processResource && sameRealm(agent, reg))
  }
  const identity = (resource: TianjiResource) => {
    const registration = selection(resource)
    return registration ? client?.identity(registration.id) : undefined
  }
  const authorizeEmbedded = async (registration: TianjiRegistration, signal?: AbortSignal) => {
    const subject = browser.$wujie?.props?.resourceContext?.subject
    if (!client || !usePortalSession || !registration.embeddedPopupRedirectUri || !subject) throw invalid()
    client.selectResource(registration.id)
    const renewed = await client.authorizeSilently(registration.id, signal, subject)
    lastSubject = renewed.subject
    return renewed
  }
  const invalidate = () => {
    callback = undefined
    lastSubject = undefined
    if (client) client.logout()
    else context.invalidate()
  }

  return {
    context,
    isEmbedded: embedded,
    permissionContext: (resource: TianjiResource) => permissionContexts[resource],
    usesDualResources: () => config?.processResource !== undefined,
    subscribeSessions: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    identity: async (resource: TianjiResource = 'agent', signal?: AbortSignal) => {
      const registration = selection(resource)
      const current = registration ? (embedded() ? await authorizeEmbedded(registration, signal) : client?.identity(registration.id)) : undefined
      if (current) lastSubject = current.subject
      return current
    },
    recoverUnauthorized: async (resource: TianjiResource = 'agent', signal?: AbortSignal): Promise<boolean> => {
      const registration = selection(resource)
      if (!client || !registration) return false
      const expectedSubject = embedded()
        ? browser.$wujie?.props?.resourceContext?.subject
        : lastSubject ?? client.identity(registration.id)?.subject
      if (!expectedSubject) return false
      try {
        const renewed = await client.authorizeSilently(registration.id, signal, expectedSubject)
        lastSubject = renewed.subject
        return true
      } catch (error) {
        if (error instanceof PublicOAuthError && error.code === 'AUTHORITY_UNAVAILABLE') {
          throw new ApiError('授权服务暂不可用，请稍后重试', 503, 'AUTHORITY_UNAVAILABLE', {retryable: true})
        }
        return false
      }
    },
    authority: (expectedTenant: string, resource: TianjiResource = 'agent'): ResourceRequestAuthority => {
      const registration = selection(resource)
      const principal = registration && client?.identity(registration.id)
      const subject = embedded() ? browser.$wujie?.props?.resourceContext?.subject : principal?.subject
      if (!client || !registration || !subject) throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
      if (registration.tenantId !== expectedTenant) {
        throw new ApiError('可信租户上下文已变化', 409, 'TIANJI_TENANT_CONTEXT_CHANGED', {retryable: false})
      }
      const grant = client.authority(registration.id)
      const requestContext = config?.processResource !== undefined ? permissionContexts[resource] : context
      const captured = requestContext.capture()
      return {...grant, context: requestContext, authorizationHeader: () => {
        captured.assertCurrent()
        if (selection(resource)?.id !== registration.id || client.identity(registration.id)?.subject !== subject) {
          throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
        }
        return grant.authorizationHeader()
      }}
    },
    bootstrap: async <T,>(path: string, signal?: AbortSignal, resource: TianjiResource = 'agent'): Promise<T> => {
      const registration = selection(resource)
      if (!client || !registration || (!embedded() && !client.identity(registration.id))) throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
      if (path !== permissionPaths[resource]) throw invalid()
      return client.bootstrap<T>(path, registration.id, signal)
    },
    standaloneUrl: () => embedded() && config ? config.webOrigin + base : undefined,
    login: async (returnTo: string, signal?: AbortSignal, resource: TianjiResource = 'agent', redirect = false) => {
      const registration = required(selection(resource))
      const oauth = required(client)
      if (embedded()) {
        if (redirect) throw new PublicOAuthError('AUTHORIZATION_REQUIRED')
        await authorizeEmbedded(registration, signal)
        return
      }
      oauth.selectResource(registration.id)
      if (!redirect && config?.processResource !== undefined && (identity('agent') || identity('process'))) {
        if (browser.origin !== config.webOrigin) throw new PublicOAuthError('POPUP_UNAVAILABLE')
        await oauth.authorizeInPopup(registration.id, signal)
        return
      }
      signal?.throwIfAborted()
      await oauth.login(returnTo)
    },
    completeCallback: (url: string, popup: boolean): Promise<string | undefined> => {
      if (callback?.url === url && callback.popup === popup) return callback.result
      const result = (async () => {
        if (embedded() || !config || browser.location.origin !== config.webOrigin) throw invalid()
        const address = new URL(url)
        const registered = config.registrations.find(reg => (popup ? reg.popupRedirectUri : reg.redirectUri) === address.origin + address.pathname)
        if (!registered) throw new PublicOAuthError('INVALID_CALLBACK')
        if (popup) {
          relayPublicOAuthPopupCode(required(registered.popupRedirectUri), browser)
          return undefined
        }
        const completed = await required(client).completeRedirect(url)
        if (!matchesIdentity(registered, completed.identity)) throw new PublicOAuthError('INVALID_TOKEN')
        selected = required(agents.find(agent => sameRealm(agent, registered))).id
        lastSubject = completed.identity.subject
        required(client).enableSilentRenewal(registered.id)
        return completed.returnTo
      })()
      callback = {url, popup, result}
      const release = () => { if (callback?.result === result) callback = undefined }
      void result.then(release, release)
      return result
    },
    invalidate,
    logout: async (sso = false) => {
      callback = undefined
      lastSubject = undefined
      if (client) client.logout({sso})
      else context.invalidate()
    },
  }
}

export const gatewayAuth = createTianjiAuth(runtimeOAuthConfig(import.meta.env.VITE_TIANJI_OAUTH_CONFIG), import.meta.env.BASE_URL, window, {
  fetch: (...args) => globalThis.fetch(...args),
  replaceLocation: url => window.history.replaceState(window.history.state, '', url),
})
