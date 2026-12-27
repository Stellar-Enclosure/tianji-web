import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {AuthProvider, useAuth} from './AuthContext'
import {gatewayAuth} from './gatewayAuth'
import {
  BFF_AUTH_LOGOUT_PATH,
  BFF_AUTH_ME_PATH,
  resetTianquanSessionForTest,
  TIANQUAN_SESSION_ISSUER,
  type StellarTianquanAuthBridge,
} from './tianquanSession'
import {requestJson} from '../api/client'

function AuthProbe() {
  const {status, authorization, allows, login, logout} = useAuth()
  if (status === 'loading') return <div>loading</div>
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="issuer">{authorization?.identity.issuer ?? 'none'}</span>
      <span data-testid="tenant">{authorization?.identity.tenantId ?? 'none'}</span>
      <span data-testid="can-defs">{String(allows('tianji.page.processDefinitions'))}</span>
      <span data-testid="can-edit">{String(allows('tianji.button.processDraftEditor.save'))}</span>
      <span data-testid="can-publish">{String(allows('tianji.button.processDraftEditor.publish'))}</span>
      <span data-testid="can-runs">{String(allows('tianji.page.runs'))}</span>
      <button type="button" onClick={() => login('/runs')}>login</button>
      <button type="button" onClick={() => void logout()}>logout</button>
    </div>
  )
}

describe('Tianji zero-token BFF session', () => {
  beforeEach(() => {
    gatewayAuth.invalidate()
  })

  afterEach(() => {
    delete (window as Window & {__STELLAR_TIANQUAN_AUTH__?: StellarTianquanAuthBridge}).__STELLAR_TIANQUAN_AUTH__
    cleanup()
    resetTianquanSessionForTest()
    gatewayAuth.invalidate()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('authenticates via GET /bff/auth/me + same-origin data-scope with X-CSRF: 1 and routes API requests without Authorization headers', async () => {
    vi.stubEnv('VITE_BASE_PATH', '/tianji/')
    const redirectToLogin = vi.fn()
    ;(window as Window & {__STELLAR_TIANQUAN_AUTH__?: StellarTianquanAuthBridge}).__STELLAR_TIANQUAN_AUTH__ = {
      getTenantCode: () => 'control',
      redirectToLogin,
    }

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const headers = new Headers(init?.headers)
      expect(headers.has('Authorization')).toBe(false)
      expect(headers.get('X-CSRF')).toBe('1')
      expect(init?.credentials).toBe('same-origin')

      if (url === BFF_AUTH_ME_PATH) {
        return new Response(JSON.stringify({
          success: true,
          data: {
            tenantId: 1,
            tenantCode: 'control',
            superAdmin: true,
            userId: 100,
            username: 'admin',
            subscribedApps: ['tianji'],
          },
        }), {status: 200, headers: {'Content-Type': 'application/json'}})
      }
      if (url === '/tianquan/api/v1/tianquan/me/data-scope?appCode=tianji') {
        return new Response(JSON.stringify({
          success: true,
          data: {
            tenantId: 1,
            username: 'admin',
            pageCodes: ['tianji.page.defs', 'tianji.page.runs'],
            actionCodes: ['tianji:proc:edit', 'tianji:proc:publish'],
          },
        }), {status: 200, headers: {'Content-Type': 'application/json'}})
      }
      if (url === '/tianji/api/tianji/v1/agent-runs') {
        expect(headers.get('X-Egon-Tianji-Tenant')).toBe('1')
        return new Response(JSON.stringify({items: []}), {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        })
      }
      if (url === BFF_AUTH_LOGOUT_PATH) {
        expect(init?.method).toBe('POST')
        return new Response(JSON.stringify({success: true}), {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        })
      }
      return new Response('not found', {status: 404})
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('ready')
    })
    expect(screen.getByTestId('issuer').textContent).toBe(TIANQUAN_SESSION_ISSUER)
    expect(screen.getByTestId('tenant').textContent).toBe('1')
    expect(screen.getByTestId('can-defs').textContent).toBe('true')
    expect(screen.getByTestId('can-runs').textContent).toBe('true')

    const result = await requestJson<{items: unknown[]}>('/api/tianji/v1/agent-runs', '1')
    expect(result.items).toEqual([])

    fireEvent.click(screen.getByRole('button', {name: 'login'}))
    expect(redirectToLogin).toHaveBeenCalledWith('/tianji/runs')

    fireEvent.click(screen.getByRole('button', {name: 'logout'}))
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([url]) => String(url) === BFF_AUTH_LOGOUT_PATH)).toBe(true)
    })
    expect(screen.getByTestId('status').textContent).toBe('signed-out')
  })

  it('grants only scoped definitions and editing without publishing or unrelated agent access', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      expect(new Headers(init?.headers).has('Authorization')).toBe(false)
      const data = url === BFF_AUTH_ME_PATH
        ? {tenantId: 1, username: 'editor', subscribedApps: ['tianji']}
        : url.endsWith('/me/data-scope?appCode=tianji')
          ? {tenantId: 1, username: 'editor', pageCodes: ['tianji.page.defs'], actionCodes: ['tianji:proc:edit']}
          : undefined
      return new Response(JSON.stringify({success: Boolean(data), data}), {status: data ? 200 : 404})
    }))
    render(<AuthProvider><AuthProbe /></AuthProvider>)
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ready'))
    expect(screen.getByTestId('can-defs').textContent).toBe('true')
    expect(screen.getByTestId('can-edit').textContent).toBe('true')
    expect(screen.getByTestId('can-publish').textContent).toBe('false')
    expect(screen.getByTestId('can-runs').textContent).toBe('false')
  })

  it('keeps the BFF console session ready when a business endpoint returns 403', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === BFF_AUTH_ME_PATH) {
        return new Response(JSON.stringify({
          success: true,
          data: {
            tenantId: 1,
            tenantCode: 'control',
            superAdmin: true,
            userId: 100,
            username: 'admin',
            subscribedApps: ['tianji'],
          },
        }), {status: 200, headers: {'Content-Type': 'application/json'}})
      }
      if (url.endsWith('/me/data-scope?appCode=tianji')) {
        return new Response(JSON.stringify({
          success: true,
          data: {
            tenantId: 1,
            username: 'admin',
            pageCodes: ['tianji.page.defs', 'tianji.page.runs'],
            actionCodes: ['tianji:proc:edit', 'tianji:proc:publish'],
          },
        }), {status: 200, headers: {'Content-Type': 'application/json'}})
      }
      if (url.endsWith('/api/tianji/v2/process-definitions/orderFlow/drafts')) {
        return new Response(JSON.stringify({code: 'TIANJI_PERMISSION_DENIED'}), {
          status: 403,
          headers: {'Content-Type': 'application/json'},
        })
      }
      return new Response('not found', {status: 404})
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('ready')
    })

    await act(async () => {
      await expect(
        requestJson('/api/tianji/v2/process-definitions/orderFlow/drafts', '1', {
          method: 'POST',
          body: JSON.stringify({title: 'Draft', commandId: 'cmd-1'}),
        }, 200),
      ).rejects.toMatchObject({status: 403, code: 'TIANJI_PERMISSION_DENIED'})
    })

    expect(screen.getByTestId('status').textContent).toBe('ready')
    expect(screen.getByTestId('can-defs').textContent).toBe('true')
  })
})
