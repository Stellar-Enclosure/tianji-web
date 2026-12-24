import {act, cleanup, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {AuthProvider, useAuth} from './AuthContext'
import {gatewayAuth} from './gatewayAuth'
import {
  isTianquanSessionActive,
  resetTianquanSessionForTest,
  setTianquanSessionActive,
  TIANQUAN_SESSION_ISSUER,
  TIANQUAN_TOKEN_KEY,
} from './tianquanSession'
import {requestJson} from '../api/client'

function AuthProbe() {
  const {status, authorization, allows} = useAuth()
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
    </div>
  )
}

const storage = new Map<string, string>()
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value) },
  removeItem: (key: string) => { storage.delete(key) },
  clear: () => { storage.clear() },
  key: (index: number) => Array.from(storage.keys())[index] ?? null,
  get length() { return storage.size },
}

describe('Tianji Tianquan session bridge', () => {
  beforeEach(() => {
    storage.clear()
    vi.stubGlobal('localStorage', mockLocalStorage)
    setTianquanSessionActive(false)
  })

  afterEach(() => {
    cleanup()
    storage.clear()
    resetTianquanSessionForTest()
    setTianquanSessionActive(false)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('authenticates via Tianquan session token and routes API requests with bearer token', async () => {
    localStorage.setItem(TIANQUAN_TOKEN_KEY, 'tq_tianji_test_token')
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/tianquan/api/v1/tianquan/me/permissions') {
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer tq_tianji_test_token')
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
      if (url.endsWith('/me/data-scope?appCode=tianji')) return new Response(JSON.stringify({success: true, data: {tenantId: 1, username: 'admin', pageCodes: ['tianji.page.defs', 'tianji.page.runs'], actionCodes: ['tianji:proc:edit', 'tianji:proc:publish']}}), {status: 200})
      if (url.endsWith('/api/tianji/v1/agent-runs')) {
        const headers = new Headers(init?.headers)
        expect(headers.get('Authorization')).toBe('Bearer tq_tianji_test_token')
        expect(headers.get('X-Egon-Tianji-Tenant')).toBe('1')
        return new Response(JSON.stringify({items: []}), {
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
    expect(isTianquanSessionActive()).toBe(true)

    const result = await requestJson<{items: unknown[]}>('/api/tianji/v1/agent-runs', '1')
    expect(result.items).toEqual([])
  })

  it('grants only scoped definitions and editing without publishing or unrelated agent access', async () => {
    localStorage.setItem(TIANQUAN_TOKEN_KEY, 'tq_tianji_test_token')
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const data = url.endsWith('/me/permissions')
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

  it.each([false, true])('keeps the Tianquan console session ready when a business endpoint returns 403 (dualResources=%s)', async (dual) => {
    vi.spyOn(gatewayAuth, 'usesDualResources').mockReturnValue(dual)
    localStorage.setItem(TIANQUAN_TOKEN_KEY, 'tq_tianji_test_token')
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === '/tianquan/api/v1/tianquan/me/permissions') {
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
      if (url.endsWith('/me/data-scope?appCode=tianji')) return new Response(JSON.stringify({success: true, data: {tenantId: 1, username: 'admin', pageCodes: ['tianji.page.defs', 'tianji.page.runs'], actionCodes: ['tianji:proc:edit', 'tianji:proc:publish']}}), {status: 200})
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
    expect(isTianquanSessionActive()).toBe(true)
  })
})
