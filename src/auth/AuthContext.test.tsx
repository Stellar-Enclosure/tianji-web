import {webcrypto} from 'node:crypto'
import type {PublicOAuthRegistration} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {notifyAuthFailure, requestJson} from '../api/client'
import {identity, snapshot} from '../test/fixtures'
import {AuthProvider, useAuth} from './AuthContext'
import {createTianjiAuth, gatewayAuth, permissionPaths} from './gatewayAuth'

function Probe() {
  const auth = useAuth()
  return <div><span data-testid="status">{auth.status}</span>
    <span data-testid="tenant">{auth.authorization?.identity.tenantId ?? ''}</span>
    <span data-testid="can-cancel-run">{String(auth.allows('tianji.button.runDetail.cancel'))}</span>
    <span data-testid="can-read-release">{String(auth.allows('tianji.page.processReleases'))}</span>
    <span>{auth.error}</span>
    {auth.permissionRefreshes?.process && <button onClick={() => void auth.refreshPermission?.('process')}>重新验证流程权限</button>}
    <button onClick={() => void auth.retry()}>重新验证</button>
    <button onClick={() => void auth.logout()}>退出登录</button></div>
}

const releaseRead = 'TIANJI_PROCESS_RELEASE_READ'
const draftDomain = 'TIANJI_PROCESS_DRAFT_OWNER_V1'
const recoverySlots = [
  ['tianji.process-draft-create.v1', draftDomain],
  ['tianji.process-start.v2', draftDomain],
  ['tianji.process-draft-editor.v1:20:pd-1', draftDomain],
  ['tianji.process-activation.v1:20:orders', 'TIANJI_PROCESS_ACTIVATION_OWNER_V1'],
  ['tianji.process-instance-cancel.v1:20:pi-1', 'TIANJI_PROCESS_CANCEL_OWNER_V1'],
] as const

async function storePointers(actor = identity()) {
  for (const [key, domain] of recoverySlots) {
    const bytes = new TextEncoder().encode(JSON.stringify([domain, actor.issuer, actor.subject]))
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const actorFingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
    sessionStorage.setItem(key, JSON.stringify({tenantId: actor.tenantId, actorFingerprint}))
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(fulfill => { resolve = fulfill })
  return {promise, resolve}
}

describe('authenticated tenant context', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.stubEnv('VITE_PERMISSION_NAMESPACE', 'default')
    vi.stubEnv('VITE_PERMISSION_ENVIRONMENT', 'local')
    vi.spyOn(gatewayAuth, 'identity').mockResolvedValue(identity())
    vi.spyOn(gatewayAuth, 'bootstrap').mockResolvedValue(snapshot())
  })
  afterEach(() => { gatewayAuth.context.invalidate(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); sessionStorage.clear() })

  it('accepts only the matching verified permission view and clears it on context change', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(screen.getByTestId('tenant')).toHaveTextContent('20')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')
    act(() => gatewayAuth.context.invalidate())
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    expect(screen.getByTestId('tenant')).toHaveTextContent('')
  })

  it('silently renews an embedded resource before expiry and falls back to expired prompt when renewal fails', async () => {
    vi.useFakeTimers()
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(true)
    vi.spyOn(gatewayAuth, 'isEmbedded').mockReturnValue(true)
    let processCalls = 0
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(async <T,>(path: string) => {
      if (path === permissionPaths.agent) return snapshot() as T
      processCalls += 1
      if (processCalls === 3) throw new Error('network error')
      return {...snapshot('20', [releaseRead]), snapshotExpiresAt: new Date(Date.now() + 30_000).toISOString()} as T
    })
    render(<AuthProvider><Probe /></AuthProvider>)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')

    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
    expect(screen.queryByText('部分权限已过期，请重新验证。')).not.toBeInTheDocument()
    expect(processCalls).toBe(2)

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000) })
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')
    expect(screen.getByText('部分权限已过期，请重新验证。')).toBeInTheDocument()

    await act(async () => { fireEvent.click(screen.getByRole('button', {name: '重新验证流程权限'})) })
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
    expect(gatewayAuth.bootstrap).toHaveBeenLastCalledWith(permissionPaths.process, expect.any(AbortSignal), 'process')
  })

  it('rejects a permission snapshot from another tenant', async () => {
    vi.mocked(gatewayAuth.bootstrap).mockResolvedValue(snapshot('21'))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('error')).toBeInTheDocument()
    expect(screen.getByTestId('tenant')).toHaveTextContent('')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
  })

  it('does not restore an old snapshot after the session changes during bootstrap', async () => {
    let finish: ((value: unknown) => void) | undefined
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(finish).toBeDefined())
    act(() => gatewayAuth.context.invalidate())
    await act(async () => { finish?.(snapshot()); await Promise.resolve() })
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    expect(screen.getByTestId('tenant')).toHaveTextContent('')
  })

  it('clears authorization and blocks actions on an expected-tenant mismatch', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    act(() => notifyAuthFailure('tenant-changed'))
    expect(screen.getByTestId('status')).toHaveTextContent('forbidden')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
  })

  it('admits a Process-only snapshot and invalidates its permission with the request epoch', async () => {
    vi.mocked(gatewayAuth.bootstrap).mockResolvedValue(snapshot('20', [releaseRead]))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
    act(() => gatewayAuth.context.invalidate())
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
  })

  it('uses the owning Resource snapshot even when the other snapshot contains the same grants', async () => {
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(true)
    vi.mocked(gatewayAuth.identity).mockImplementation(async resource => ({...identity(), resource: resource === 'process'
      ? 'https://tianji.example.invalid/process-identity' : 'https://tianji.example.invalid/api'}))
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(async <T,>(path: string) =>
      (path === permissionPaths.agent ? snapshot('20', ['TIANJI_AGENT_READ', 'TIANJI_AGENT_CANCEL', releaseRead])
        : snapshot('20', ['TIANJI_AGENT_READ'])) as T)

    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
    expect(gatewayAuth.bootstrap).toHaveBeenCalledWith(permissionPaths.agent, expect.any(AbortSignal), 'agent')
    expect(gatewayAuth.bootstrap).toHaveBeenCalledWith(permissionPaths.process, expect.any(AbortSignal), 'process')
  })

  it('clears both permission views before bootstrap when the two Resources resolve to different actors', async () => {
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(true)
    vi.mocked(gatewayAuth.identity).mockImplementation(async resource => resource === 'process'
      ? {...identity(), subject: 'different-user'} : identity())
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('error')).toBeInTheDocument()
    expect(gatewayAuth.bootstrap).not.toHaveBeenCalled()
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
  })

  it.each([
    ['agent', '/api/tianji/v1/agent-runs', 'can-cancel-run', 'can-read-release'],
    ['process', '/api/tianji/v1/process-releases/v1', 'can-read-release', 'can-cancel-run'],
  ] as const)('clears only %s permissions on a business 403 without replaying the request', async (kind, path, denied, peer) => {
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(true)
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(async <T,>(name: string) =>
      (name === permissionPaths.agent ? snapshot() : snapshot('20', [releaseRead])) as T)
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({code: 'TIANJI_PERMISSION_DENIED'}, {status: 403}))
    vi.stubGlobal('fetch', fetcher)
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(screen.getByTestId(denied)).toHaveTextContent('true')
    expect(screen.getByTestId(peer)).toHaveTextContent('true')
    const failedRequest = gatewayAuth.permissionContext(kind).capture()
    const peerRequest = gatewayAuth.permissionContext(kind === 'agent' ? 'process' : 'agent').capture()
    const session = gatewayAuth.context.capture()

    await act(async () => {
      await expect(requestJson(path, '20')).rejects.toMatchObject({status: 403, code: 'TIANJI_PERMISSION_DENIED'})
    })
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    expect(screen.getByTestId(denied)).toHaveTextContent('false')
    expect(screen.getByTestId(peer)).toHaveTextContent('true')
    expect(failedRequest.signal.aborted).toBe(true)
    expect(peerRequest.signal.aborted).toBe(false)
    expect(session.signal.aborted).toBe(false)
    expect(gatewayAuth.bootstrap).toHaveBeenCalledTimes(2)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('revalidates the denied Resource only once per action and preserves the peer across snapshot 403', async () => {
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(true)
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(async <T,>(path: string) =>
      (path === permissionPaths.agent ? snapshot() : snapshot('20', [releaseRead])) as T)
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('ready')
    act(() => notifyAuthFailure('forbidden', 'process'))
    vi.mocked(gatewayAuth.bootstrap).mockRejectedValueOnce({status: 403})
    await act(async () => { fireEvent.click(screen.getByRole('button', {name: '重新验证流程权限'})) })
    expect(gatewayAuth.bootstrap).toHaveBeenCalledTimes(3)
    expect(gatewayAuth.bootstrap).toHaveBeenLastCalledWith(permissionPaths.process, expect.any(AbortSignal), 'process')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')

    const completion = deferred<unknown>()
    vi.mocked(gatewayAuth.bootstrap).mockReturnValueOnce(completion.promise)
    const button = screen.getByRole('button', {name: '重新验证流程权限'})
    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(gatewayAuth.bootstrap).toHaveBeenCalledTimes(4))
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')
    await act(async () => { completion.resolve(snapshot('20', [releaseRead])); await completion.promise })
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')
    expect(screen.queryByRole('button', {name: '重新验证流程权限'})).toBeNull()
  })

  it('rejects a Resource refresh that completes after global invalidation', async () => {
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(true)
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(async <T,>(path: string) =>
      (path === permissionPaths.agent ? snapshot() : snapshot('20', [releaseRead])) as T)
    render(<AuthProvider><Probe /></AuthProvider>)
    await screen.findByText('ready')
    act(() => notifyAuthFailure('forbidden', 'process'))
    const completion = deferred<unknown>()
    vi.mocked(gatewayAuth.bootstrap).mockReturnValueOnce(completion.promise)
    fireEvent.click(screen.getByRole('button', {name: '重新验证流程权限'}))
    await waitFor(() => expect(gatewayAuth.bootstrap).toHaveBeenCalledTimes(3))
    const signal = vi.mocked(gatewayAuth.bootstrap).mock.lastCall?.[1]
    act(() => notifyAuthFailure('tenant-changed'))
    expect(signal?.aborted).toBe(true)
    await act(async () => { completion.resolve(snapshot('20', [releaseRead])); await completion.promise })
    expect(screen.getByTestId('status')).toHaveTextContent('forbidden')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
  })

  it('prunes the old actor’s recovery pointers before bootstrap even when the new actor has no APP access', async () => {
    await storePointers()
    sessionStorage.setItem('tianji.process-start.v2-unrelated', 'keep')
    sessionStorage.setItem('tianji.process-draft-editor.v1:20:broken', '{')
    const nextActor = {...identity(), subject: 'other-subject'}
    vi.mocked(gatewayAuth.identity).mockResolvedValue(nextActor)
    const pointersAtBootstrap: (string | null)[] = []
    vi.mocked(gatewayAuth.bootstrap).mockImplementation(async <T,>() => {
      pointersAtBootstrap.push(...recoverySlots.map(([key]) => sessionStorage.getItem(key)))
      return {...snapshot('20', ['TIANJI_PROCESS_NODE_RETRY']), subject: nextActor.subject} as T
    })

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('forbidden')).toBeInTheDocument()
    expect(pointersAtBootstrap).toEqual(recoverySlots.map(() => null))
    expect(sessionStorage.getItem('tianji.process-draft-editor.v1:20:broken')).toBeNull()
    expect(sessionStorage.getItem('tianji.process-start.v2-unrelated')).toBe('keep')
  })

  it('prunes recovery pointers after a tenant-only replacement identity even if permissions fail to load', async () => {
    await storePointers()
    const nextActor = {...identity(), tenantId: '21'}
    vi.mocked(gatewayAuth.identity).mockResolvedValue(nextActor)
    vi.mocked(gatewayAuth.bootstrap).mockRejectedValue(new Error('network unavailable'))

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('error')).toBeInTheDocument()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('keeps recovery pointers intact when the returned tenant is not canonical', async () => {
    await storePointers()
    vi.mocked(gatewayAuth.identity).mockResolvedValue({...identity(), tenantId: '0020'})

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('error')).toBeInTheDocument()
    expect(gatewayAuth.bootstrap).not.toHaveBeenCalled()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()
  })

  it('preserves same-actor pointers across revalidation and temporary authentication failures', async () => {
    await storePointers()
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    const prior = recoverySlots.map(([key]) => sessionStorage.getItem(key))
    expect(prior.every(Boolean)).toBe(true)
    act(() => notifyAuthFailure('tenant-changed'))
    expect(screen.getByTestId('status')).toHaveTextContent('forbidden')
    vi.mocked(gatewayAuth.identity).mockRejectedValueOnce({status: 401})
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('signed-out')).toBeInTheDocument()
    expect(recoverySlots.map(([key]) => sessionStorage.getItem(key))).toEqual(prior)

    vi.mocked(gatewayAuth.identity).mockResolvedValue({
      ...identity(), accessExpiresAt: identity().accessExpiresAt + 120_000,
    })
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(recoverySlots.map(([key]) => sessionStorage.getItem(key))).toEqual(prior)
  })

  it('discards a stale fingerprint calculation before pruning current pointers', async () => {
    const current = identity()
    const stale = {...current, subject: 'stale-actor'}
    await storePointers(current)
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    const oldDigests: {promise: Promise<ArrayBuffer>; complete: (result: ArrayBuffer) => void; result: Promise<ArrayBuffer>}[] = []
    const hash = vi.spyOn(crypto.subtle, 'digest').mockImplementation((algorithm, data) => {
      const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)
      if (!new TextDecoder().decode(bytes).includes(stale.subject)) return digest(algorithm, data)
      const delayed = deferred<ArrayBuffer>()
      oldDigests.push({promise: delayed.promise, complete: delayed.resolve, result: digest(algorithm, data)})
      return delayed.promise
    })
    vi.mocked(gatewayAuth.identity).mockResolvedValueOnce(stale)
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(hash).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('ready')).toBeInTheDocument()
    await act(async () => {
      await Promise.all(oldDigests.map(async pending => pending.complete(await pending.result)))
      await Promise.all(oldDigests.map(pending => pending.promise))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()
    expect(gatewayAuth.bootstrap).toHaveBeenCalledTimes(1)
  })

  it('clears only registered recovery pointers after a successful local logout', async () => {
    await storePointers()
    sessionStorage.setItem('portal.navigation', 'keep')
    vi.spyOn(gatewayAuth, 'logout').mockImplementation(async () => {
      gatewayAuth.context.invalidate()
    })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '退出登录'}))

    await waitFor(() => expect(recoverySlots.every(([key]) => sessionStorage.getItem(key) === null)).toBe(true))
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).toBeNull()
    expect(sessionStorage.getItem('portal.navigation')).toBe('keep')
  })

  it('preserves pointers after logout fails or completes after a newer session', async () => {
    await storePointers()
    const completion = deferred<void>()
    vi.spyOn(gatewayAuth, 'logout')
      .mockImplementationOnce(async () => { gatewayAuth.context.invalidate(); throw new Error('logout failed') })
      .mockImplementationOnce(() => { gatewayAuth.context.invalidate(); return completion.promise })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '退出登录'}))
    expect(await screen.findByText('退出操作未完成，请重试。')).toBeInTheDocument()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()

    fireEvent.click(screen.getByRole('button', {name: '退出登录'}))
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('ready')).toBeInTheDocument()
    await act(async () => { completion.resolve(); await completion.promise })
    expect(screen.queryByText('本地会话已关闭，远端退出状态尚未确认。')).not.toBeInTheDocument()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()
  })
})

const webOrigin = 'https://tianji.example.invalid'
const base = '/console/'
const resource = webOrigin + '/resource'
const registration = (tenantId: string): PublicOAuthRegistration => {
  const issuer = 'https://identity.example.invalid/tenants/' + tenantId
  const id = 'tianji-' + tenantId
  return {id, tenantId, clientId: id, issuer, resource, apiBaseUrl: webOrigin, scopes: ['openid', 'tianji:read'],
    redirectUri: webOrigin + base + 'auth/oidc/callback/' + id,
    popupRedirectUri: webOrigin + base + 'auth/oidc/popup/' + id,
    authorizationEndpoint: issuer + '/oauth2/authorize', tokenEndpoint: issuer + '/oauth2/token',
    jwksUri: issuer + '/.well-known/jwks.json', browserBound: false}
}
const tenant = registration('20')
const otherTenant = registration('21')
const config = JSON.stringify({webOrigin, activeResource: tenant.id, resource, apiBaseUrl: webOrigin,
  registrations: [tenant, otherTenant]})
const encodeJwtPart = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

async function mockTokenIssuer(fetcher: ReturnType<typeof vi.fn<typeof fetch>>) {
  const algorithm = 'RSASSA-PKCS1-v1_5'
  const keys = await webcrypto.subtle.generateKey({name: algorithm, modulusLength: 2048, hash: 'SHA-256',
    publicExponent: new Uint8Array([1, 0, 1])}, true, ['verify', 'sign'])
  const publicKey = {...await webcrypto.subtle.exportKey('jwk', keys.publicKey), alg: 'RS256', kid: 'test-key'}
  const now = Math.floor(Date.now() / 1000)
  const sign = async (typ: 'JWT' | 'at+jwt', registration: PublicOAuthRegistration, claims: object) => {
    const content = encodeJwtPart({alg: 'RS256', typ, kid: 'test-key'}) + '.'
      + encodeJwtPart({iss: registration.issuer, sub: 'verified-user', iat: now, exp: now + 300, ...claims})
    const signature = await webcrypto.subtle.sign(algorithm, keys.privateKey, new TextEncoder().encode(content))
    return content + '.' + Buffer.from(signature).toString('base64url')
  }
  return async (authorization: URL, registration: PublicOAuthRegistration, audience = registration.resource, subject = 'verified-user') => {
    const id_token = await sign('JWT', registration, {sub: subject, aud: [registration.clientId], nonce: authorization.searchParams.get('nonce')})
    const access_token = await sign('at+jwt', registration, {sub: subject, aud: [audience], tenant_id: registration.tenantId,
      client_id: registration.clientId, principal_type: 'USER', scope_context: 'TENANT', scope: registration.scopes.join(' ')})
    fetcher.mockResolvedValueOnce(Response.json({id_token, access_token, token_type: 'Bearer', expires_in: 300}))
      .mockResolvedValueOnce(Response.json({keys: [publicKey]}))
    return access_token
  }
}

const callbackFor = (authorization: URL, registration = tenant) => {
  const callback = new URL(registration.redirectUri)
  callback.search = new URLSearchParams({state: authorization.searchParams.get('state')!, code: 'test-one-use-code'}).toString()
  return callback.href
}

it('uses the installed SDK for PKCE, signed Resource authorization and direct permission bootstrap', async () => {
  sessionStorage.clear()
  const fetcher = vi.fn<typeof fetch>()
  const navigate = vi.fn<(url: string) => void>()
  const options = {crypto: webcrypto as unknown as Crypto, sessionStorage, fetch: fetcher, navigate,
    replaceLocation: vi.fn<(url: string) => void>()}
  const browser = {location: {origin: webOrigin}} as Window
  const create = () => createTianjiAuth(config, base, browser, options)
  const start = create()
  const issue = await mockTokenIssuer(fetcher)

  await start.login('/runs/run-1')
  const authorization = new URL(navigate.mock.lastCall![0])
  expect(authorization.origin + authorization.pathname).toBe(tenant.authorizationEndpoint)
  expect(authorization.searchParams.get('code_challenge_method')).toBe('S256')
  expect(authorization.searchParams.get('resource')).toBe(resource)
  const accessToken = await issue(authorization, tenant)

  const reloaded = create()
  const callback = callbackFor(authorization)
  const finishing = reloaded.completeCallback(callback, false)
  expect(reloaded.completeCallback(callback, false)).toBe(finishing)
  await expect(finishing).resolves.toBe('/runs/run-1')
  await expect(reloaded.identity()).resolves.toMatchObject({tenantId: '20', subject: 'verified-user', resource})
  expect(options.replaceLocation).toHaveBeenCalledWith(tenant.redirectUri)
  await expect(reloaded.completeCallback(callback, false)).rejects.toMatchObject({code: 'INVALID_CALLBACK'})
  expect(() => reloaded.authority('21')).toThrow(expect.objectContaining({status: 409}))
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([tenant.tokenEndpoint, tenant.jwksUri])

  const permissionPath = '/api/v1/authorization/effective-permissions'
  fetcher.mockResolvedValueOnce(Response.json({success: true, data: {subject: 'verified-user'}}))
  await expect(reloaded.bootstrap(permissionPath)).resolves.toEqual({subject: 'verified-user'})
  const [url, request] = fetcher.mock.lastCall!
  expect(url).toBe(webOrigin + permissionPath)
  expect(request?.credentials).toBe('omit')
  expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer ' + accessToken)
  const oldRequest = reloaded.context.capture()
  await reloaded.logout(true)
  expect(oldRequest.signal.aborted).toBe(true)
  expect(navigate.mock.lastCall![0]).toBe(tenant.issuer + '/logout')

  await reloaded.login('/')
  const second = new URL(navigate.mock.lastCall![0])
  await issue(second, tenant, webOrigin + '/other-resource')
  await expect(reloaded.completeCallback(callbackFor(second), false)).rejects.toMatchObject({code: 'INVALID_TOKEN'})
  await expect(reloaded.identity()).resolves.toBeUndefined()
  expect(sessionStorage.length).toBe(0)
})

it('keeps independent signed Agent and Process sessions, callbacks and snapshot requests in the installed SDK', async () => {
  sessionStorage.clear()
  const fetcher = vi.fn<typeof fetch>()
  const navigate = vi.fn<(url: string) => void>()
  const agent = {...tenant, resource: webOrigin + '/api', scopes: ['openid', 'tianji:agent:read']}
  const processId = agent.id + '-process'
  const process = {...agent, id: processId, resource: webOrigin + '/process-identity', scopes: ['openid', 'tianji:process:read'],
    redirectUri: agent.redirectUri + '-process', popupRedirectUri: agent.popupRedirectUri + '-process'}
  const options = {crypto: webcrypto as unknown as Crypto, sessionStorage, fetch: fetcher, navigate,
    replaceLocation: vi.fn<(url: string) => void>()}
  const popup = {location: {replace: vi.fn<(url: string) => void>()}, close: vi.fn(), closed: false}
  const browser = Object.assign(new EventTarget(), {origin: webOrigin, location: {origin: webOrigin},
    open: vi.fn<() => typeof popup | null>(() => popup)})
  const dualConfig = {webOrigin, activeResource: agent.id, resource: agent.resource, processResource: process.resource,
    apiBaseUrl: webOrigin, registrations: [agent, process]}
  const issue = await mockTokenIssuer(fetcher)
  expect(() => createTianjiAuth(JSON.stringify({...dualConfig, registrations: [agent, {...process, clientId: 'wrong-client'}]}),
    base, browser as unknown as Window, options)).toThrow('INVALID_CONFIGURATION')
  const auth = createTianjiAuth(JSON.stringify(dualConfig), base, browser as unknown as Window, options)

  await auth.login('/runs')
  const first = new URL(navigate.mock.lastCall![0])
  await expect(auth.completeCallback(callbackFor(first, process), false)).rejects.toMatchObject({code: 'INVALID_CALLBACK'})
  expect(fetcher).not.toHaveBeenCalled()
  const agentToken = await issue(first, agent)
  await expect(auth.completeCallback(callbackFor(first, agent), false)).resolves.toBe('/runs')
  expect(() => auth.authority('20', 'process')).toThrow('AUTHORIZATION_REQUIRED')

  const secondLogin = auth.login('/process-instances', undefined, 'process')
  await vi.waitFor(() => expect(popup.location.replace).toHaveBeenCalledOnce())
  const second = new URL(popup.location.replace.mock.lastCall![0])
  expect(second.searchParams.get('resource')).toBe(process.resource)
  expect(second.searchParams.get('redirect_uri')).toBe(process.popupRedirectUri)
  expect(second.searchParams.get('scope')).toBe(process.scopes.join(' '))
  const processToken = await issue(second, process)
  browser.dispatchEvent(Object.assign(new Event('message'), {origin: webOrigin, source: popup, data: {
    type: 'stellar.public-oauth.code.v1', state: second.searchParams.get('state'), code: 'process-one-use-code', rejected: false,
  }}))
  await secondLogin
  expect(navigate).toHaveBeenCalledOnce()
  expect(auth.authority('20', 'agent').authorizationHeader()).toBe('Bearer ' + agentToken)
  expect(auth.authority('20', 'process').authorizationHeader()).toBe('Bearer ' + processToken)
  expect(() => auth.authority('21', 'process')).toThrow(expect.objectContaining({status: 409}))
  await expect(auth.bootstrap(permissionPaths.agent, undefined, 'process')).rejects.toMatchObject({code: 'INVALID_CONFIGURATION'})

  for (const [kind, token] of [['agent', agentToken], ['process', processToken]] as const) {
    fetcher.mockResolvedValueOnce(Response.json({success: true, data: {subject: 'verified-user'}}))
    await expect(auth.bootstrap(permissionPaths[kind], undefined, kind)).resolves.toEqual({subject: 'verified-user'})
    const [url, request] = fetcher.mock.lastCall!
    expect(url).toBe(webOrigin + permissionPaths[kind])
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer ' + token)
  }

  browser.open.mockReturnValueOnce(null)
  await expect(auth.login('/process-instances', undefined, 'process')).rejects.toMatchObject({code: 'POPUP_UNAVAILABLE'})
  expect(navigate).toHaveBeenCalledOnce()
  await auth.login('/process-instances', undefined, 'process', true)
  const redirected = new URL(navigate.mock.lastCall![0])
  expect(redirected.searchParams.get('resource')).toBe(process.resource)
  expect(redirected.searchParams.get('redirect_uri')).toBe(process.redirectUri)

  const inFlight = auth.context.capture()
  await auth.logout()
  expect(inFlight.signal.aborted).toBe(true)
  await expect(auth.identity('agent')).resolves.toBeUndefined()
  await expect(auth.identity('process')).resolves.toBeUndefined()
})

it('never opens an authorization popup from an unconfigured Portal origin', async () => {
  const open = vi.fn().mockReturnValue(null)
  const browser = {origin: webOrigin, location: {origin: webOrigin}, open, __POWERED_BY_WUJIE__: true,
    $wujie: {props: {resourceContext: {issuer: otherTenant.issuer, tenantId: '21', resource}}}}
  const auth = createTianjiAuth(config, base, browser as unknown as Window, {crypto: webcrypto as unknown as Crypto})
  expect(auth.standaloneUrl()).toBe(webOrigin + base)
  await expect(auth.login('/')).rejects.toMatchObject({code: 'INVALID_CONFIGURATION'})
  expect(open).not.toHaveBeenCalled()

  browser.$wujie.props.resourceContext.resource = webOrigin + '/other-resource'
  await expect(auth.login('/')).rejects.toMatchObject({code: 'INVALID_CONFIGURATION'})
  expect(open).not.toHaveBeenCalled()
  browser.$wujie.props.resourceContext.resource = resource
  browser.origin = 'https://different-portal.example.invalid'
  await expect(auth.login('/')).rejects.toMatchObject({code: 'INVALID_CONFIGURATION'})
  expect(open).not.toHaveBeenCalled()
})
