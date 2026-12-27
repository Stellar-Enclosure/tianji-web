import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {notifyAuthFailure, requestJson, setUnauthorizedHandler} from '../api/client'
import {AuthProvider, useAuth} from './AuthContext'
import {gatewayAuth} from './gatewayAuth'
import {BFF_AUTH_LOGOUT_PATH, BFF_AUTH_ME_PATH, TIANQUAN_SESSION_ISSUER} from './tianquanSession'

function Probe() {
  const auth = useAuth()
  return (
    <div>
      <span data-testid="status">{auth.status}</span>
      <span data-testid="tenant">{auth.authorization?.identity.tenantId ?? ''}</span>
      <span data-testid="can-cancel-run">{String(auth.allows('tianji.button.runDetail.cancel'))}</span>
      <span data-testid="can-read-release">{String(auth.allows('tianji.page.processReleases'))}</span>
      <span>{auth.error}</span>
      <button onClick={() => void auth.retry()}>重新验证</button>
      <button onClick={() => void auth.logout()}>退出登录</button>
    </div>
  )
}

const draftDomain = 'TIANJI_PROCESS_DRAFT_OWNER_V1'
const recoverySlots = [
  ['tianji.process-draft-create.v1', draftDomain],
  ['tianji.process-start.v2', draftDomain],
  ['tianji.process-draft-editor.v1:20:pd-1', draftDomain],
  ['tianji.process-activation.v1:20:orders', 'TIANJI_PROCESS_ACTIVATION_OWNER_V1'],
  ['tianji.process-instance-cancel.v1:20:pi-1', 'TIANJI_PROCESS_CANCEL_OWNER_V1'],
] as const

async function storePointers(actor: {issuer: string; subject: string; tenantId: string} = {
  issuer: TIANQUAN_SESSION_ISSUER,
  subject: 'subject-20',
  tenantId: '20',
}) {
  for (const [key, domain] of recoverySlots) {
    const bytes = new TextEncoder().encode(JSON.stringify([domain, actor.issuer, actor.subject]))
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    const actorFingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    sessionStorage.setItem(key, JSON.stringify({tenantId: actor.tenantId, actorFingerprint}))
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((fulfill) => {
    resolve = fulfill
  })
  return {promise, resolve}
}

interface SessionFixtureOptions {
  readonly meStatus?: number
  readonly tenantId?: string | number
  readonly username?: string
  readonly subscribedApps?: readonly string[]
  readonly sessionExpiresAt?: string
  readonly scopeStatus?: number
  readonly scopeTenantId?: string | number
  readonly scopeUsername?: string
  readonly pageCodes?: readonly string[]
  readonly actionCodes?: readonly string[]
  readonly onDataScope?: () => Promise<Response> | Response
}

function createBffFetch(getOptions: () => SessionFixtureOptions = () => ({})) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const headers = new Headers(init?.headers)
    expect(headers.has('Authorization')).toBe(false)
    const opts = getOptions()
    const tenantId = opts.tenantId ?? '20'
    const username = opts.username ?? 'subject-20'

    if (url === BFF_AUTH_ME_PATH) {
      expect(init?.credentials).toBe('same-origin')
      expect(headers.get('X-CSRF')).toBe('1')
      if (opts.meStatus && opts.meStatus !== 200) {
        return Response.json({success: false}, {status: opts.meStatus})
      }
      return Response.json({
        success: true,
        data: {
          tenantId,
          tenantCode: 'test1',
          superAdmin: false,
          username,
          displayName: username,
          subscribedApps: opts.subscribedApps ?? ['tianji'],
          ...(opts.sessionExpiresAt ? {sessionExpiresAt: opts.sessionExpiresAt} : {}),
        },
      })
    }
    if (url === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianji') {
      expect(init?.credentials).toBe('same-origin')
      expect(headers.get('X-CSRF')).toBe('1')
      if (opts.onDataScope) {
        return opts.onDataScope()
      }
      if (opts.scopeStatus && opts.scopeStatus !== 200) {
        return Response.json({success: false}, {status: opts.scopeStatus})
      }
      return Response.json({
        success: true,
        data: {
          tenantId: opts.scopeTenantId ?? tenantId,
          username: opts.scopeUsername ?? username,
          pageCodes: opts.pageCodes ?? ['tianji.page.runs'],
          actionCodes: opts.actionCodes ?? [],
        },
      })
    }
    if (url === BFF_AUTH_LOGOUT_PATH) {
      expect(init?.method).toBe('POST')
      expect(init?.credentials).toBe('same-origin')
      expect(headers.get('X-CSRF')).toBe('1')
      return Response.json({success: true})
    }
    if (url.includes('/tianshu/api/v1/tianshu/i18n/runtime/pages')) {
      return Response.json({success: true, data: {pages: {}, elements: {}}})
    }
    throw new Error(`Unexpected URL: ${url}`)
  })
}

describe('authenticated BFF tenant context', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.stubEnv('VITE_PERMISSION_NAMESPACE', 'default')
    vi.stubEnv('VITE_PERMISSION_ENVIRONMENT', 'local')
    vi.stubGlobal('fetch', createBffFetch())
  })

  afterEach(() => {
    gatewayAuth.invalidate()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    sessionStorage.clear()
  })

  it('accepts only the matching verified permission view and clears it on context change', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(screen.getByTestId('tenant')).toHaveTextContent('20')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('true')
    act(() => gatewayAuth.context.invalidate())
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    expect(screen.getByTestId('tenant')).toHaveTextContent('')
  })

  it('silently renews session permissions before expiry and falls back to expired status when renewal fails', async () => {
    vi.useFakeTimers()
    let scopeCalls = 0
    vi.stubGlobal('fetch', createBffFetch(() => ({
      sessionExpiresAt: new Date(Date.now() + 30_000).toISOString(),
      onDataScope: () => {
        scopeCalls += 1
        if (scopeCalls === 3) {
          throw new Error('network error')
        }
        return Response.json({
          success: true,
          data: {
            tenantId: '20',
            username: 'subject-20',
            pageCodes: ['tianji.page.processReleases'],
            actionCodes: [],
          },
        })
      },
    })))

    render(<AuthProvider><Probe /></AuthProvider>)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000)
    })
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
    expect(scopeCalls).toBe(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('expired')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
  })

  it('rejects a permission scope from another tenant', async () => {
    vi.stubGlobal('fetch', createBffFetch(() => ({scopeTenantId: '21'})))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('error')).toBeInTheDocument()
    expect(screen.getByTestId('tenant')).toHaveTextContent('')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
  })

  it('does not restore an old snapshot after the session changes during bootstrap', async () => {
    let finish: ((value: Response) => void) | undefined
    vi.stubGlobal('fetch', createBffFetch(() => ({
      onDataScope: () => new Promise<Response>((resolve) => {
        finish = resolve
      }),
    })))
    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(finish).toBeDefined())
    act(() => gatewayAuth.context.invalidate())
    await act(async () => {
      finish?.(Response.json({
        success: true,
        data: {tenantId: '20', username: 'subject-20', pageCodes: ['tianji.page.runs'], actionCodes: []},
      }))
      await Promise.resolve()
    })
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    expect(screen.getByTestId('tenant')).toHaveTextContent('')
  })

  it('clears authorization and blocks actions on an expected-tenant mismatch', async () => {
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(() => gatewayAuth.authority('21')).toThrow(expect.objectContaining({status: 409}))
    act(() => notifyAuthFailure('tenant-changed'))
    expect(screen.getByTestId('status')).toHaveTextContent('forbidden')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
  })

  it('immediately signs out and triggers unauthorizedHandler when an API call returns 401', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    const baseFetch = createBffFetch()
    vi.stubGlobal('fetch', vi.fn<typeof fetch>((input, init) => {
      if (String(input) === '/tianji/api/tianji/v1/agent-runs') {
        return Promise.resolve(Response.json({code: 'NOT_LOGGED_IN'}, {status: 401}))
      }
      return baseFetch(input, init)
    }))

    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()

    await act(async () => {
      await expect(requestJson('/api/tianji/v1/agent-runs', '20')).rejects.toMatchObject({status: 401})
    })
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('admits a Process-only snapshot and invalidates its permission with the request epoch', async () => {
    vi.stubGlobal('fetch', createBffFetch(() => ({pageCodes: ['tianji.page.processReleases']})))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('true')
    expect(screen.getByTestId('can-cancel-run')).toHaveTextContent('false')
    act(() => gatewayAuth.context.invalidate())
    expect(screen.getByTestId('can-read-release')).toHaveTextContent('false')
  })

  it('prunes the old actor recovery pointers before data-scope bootstrap even when the new actor has no APP access', async () => {
    await storePointers()
    sessionStorage.setItem('tianji.process-start.v2-unrelated', 'keep')
    sessionStorage.setItem('tianji.process-draft-editor.v1:20:broken', '{')
    const pointersAtBootstrap: (string | null)[] = []
    vi.stubGlobal('fetch', createBffFetch(() => ({
      username: 'other-subject',
      onDataScope: () => {
        pointersAtBootstrap.push(...recoverySlots.map(([key]) => sessionStorage.getItem(key)))
        return Response.json({
          success: true,
          data: {tenantId: '20', username: 'other-subject', pageCodes: [], actionCodes: ['tianji:proc:edit']},
        })
      },
    })))

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('forbidden')).toBeInTheDocument()
    expect(pointersAtBootstrap).toEqual(recoverySlots.map(() => null))
    expect(sessionStorage.getItem('tianji.process-draft-editor.v1:20:broken')).toBeNull()
    expect(sessionStorage.getItem('tianji.process-start.v2-unrelated')).toBe('keep')
  })

  it('prunes recovery pointers after a tenant-only replacement identity even if permissions fail to load', async () => {
    await storePointers()
    vi.stubGlobal('fetch', createBffFetch(() => ({
      tenantId: '21',
      onDataScope: () => Promise.reject(new Error('network unavailable')),
    })))

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('error')).toBeInTheDocument()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('keeps recovery pointers intact when the returned tenant is not canonical', async () => {
    await storePointers()
    const onDataScope = vi.fn()
    vi.stubGlobal('fetch', createBffFetch(() => ({
      tenantId: '0020',
      onDataScope,
    })))

    render(<AuthProvider><Probe /></AuthProvider>)

    expect(await screen.findByText('error')).toBeInTheDocument()
    expect(onDataScope).not.toHaveBeenCalled()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()
  })

  it('preserves same-actor pointers across revalidation and temporary authentication failures', async () => {
    await storePointers()
    let meStatus = 200
    vi.stubGlobal('fetch', createBffFetch(() => ({meStatus})))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    const prior = recoverySlots.map(([key]) => sessionStorage.getItem(key))
    expect(prior.every(Boolean)).toBe(true)

    act(() => notifyAuthFailure('tenant-changed'))
    expect(screen.getByTestId('status')).toHaveTextContent('forbidden')

    meStatus = 401
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('signed-out')).toBeInTheDocument()
    expect(recoverySlots.map(([key]) => sessionStorage.getItem(key))).toEqual(prior)

    meStatus = 200
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('ready')).toBeInTheDocument()
    expect(recoverySlots.map(([key]) => sessionStorage.getItem(key))).toEqual(prior)
  })

  it('discards a stale fingerprint calculation before pruning current pointers', async () => {
    await storePointers()
    const digest = crypto.subtle.digest.bind(crypto.subtle)
    const oldDigests: {promise: Promise<ArrayBuffer>; complete: (result: ArrayBuffer) => void; result: Promise<ArrayBuffer>}[] = []
    const hash = vi.spyOn(crypto.subtle, 'digest').mockImplementation((algorithm, data) => {
      const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data)
      if (!new TextDecoder().decode(bytes).includes('stale-actor')) return digest(algorithm, data)
      const delayed = deferred<ArrayBuffer>()
      oldDigests.push({promise: delayed.promise, complete: delayed.resolve, result: digest(algorithm, data)})
      return delayed.promise
    })

    let firstMe = true
    const onDataScope = vi.fn(() => Response.json({
      success: true,
      data: {tenantId: '20', username: 'subject-20', pageCodes: ['tianji.page.runs'], actionCodes: []},
    }))
    vi.stubGlobal('fetch', createBffFetch(() => {
      const username = firstMe ? 'stale-actor' : 'subject-20'
      firstMe = false
      return {username, onDataScope}
    }))

    render(<AuthProvider><Probe /></AuthProvider>)
    await waitFor(() => expect(hash).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('ready')).toBeInTheDocument()
    await act(async () => {
      await Promise.all(oldDigests.map(async (pending) => pending.complete(await pending.result)))
      await Promise.all(oldDigests.map((pending) => pending.promise))
    })
    expect(screen.getByTestId('status')).toHaveTextContent('ready')
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()
    expect(onDataScope).toHaveBeenCalledTimes(1)
  })

  it('clears only registered recovery pointers after a successful BFF logout', async () => {
    await storePointers()
    sessionStorage.setItem('portal.navigation', 'keep')
    const fetchMock = createBffFetch()
    vi.stubGlobal('fetch', fetchMock)

    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '退出登录'}))

    await waitFor(() => expect(recoverySlots.every(([key]) => sessionStorage.getItem(key) === null)).toBe(true))
    expect(fetchMock.mock.calls.some(([url]) => String(url) === BFF_AUTH_LOGOUT_PATH)).toBe(true)
    expect(screen.getByTestId('status')).toHaveTextContent('signed-out')
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).toBeNull()
    expect(sessionStorage.getItem('portal.navigation')).toBe('keep')
  })

  it('preserves pointers after logout fails or completes after a newer session', async () => {
    await storePointers()
    const completion = deferred<void>()
    vi.spyOn(gatewayAuth, 'logout')
      .mockImplementationOnce(async () => {
        gatewayAuth.invalidate()
        throw new Error('logout failed')
      })
      .mockImplementationOnce(() => {
        gatewayAuth.invalidate()
        return completion.promise
      })
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '退出登录'}))
    expect(await screen.findByText('退出操作未完成，请重试。')).toBeInTheDocument()
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()

    fireEvent.click(screen.getByRole('button', {name: '退出登录'}))
    fireEvent.click(screen.getByRole('button', {name: '重新验证'}))
    expect(await screen.findByText('ready')).toBeInTheDocument()
    await act(async () => {
      completion.resolve()
      await completion.promise
    })
    for (const [key] of recoverySlots) expect(sessionStorage.getItem(key)).not.toBeNull()
  })
})
