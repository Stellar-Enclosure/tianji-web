import type {PermissionSnapshot} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {
  CANCEL,
  CASE_PLAN_ITEM_ACT,
  CASE_READ,
  PROCESS_CANCEL,
  PROCESS_DATA_READ,
  PROCESS_DIAGNOSTIC_READ,
  PROCESS_NODE_RETRY,
  PROCESS_OBSERVE,
  PROCESS_READ,
  PROCESS_RELEASE_ACTIVATE,
  PROCESS_RELEASE_PUBLISH,
  PROCESS_RELEASE_READ,
  PROCESS_START,
  PROCESS_WORKER_RECOVER,
  READ,
} from '../permissions/permissions'

export const TIANQUAN_SESSION_ISSUER = 'https://tianquan.stellar.internal/session'
export const TIANQUAN_TOKEN_KEY = 'stellar.tianquan.access_token'
export const TIANQUAN_SESSION_HINT_KEY = 'stellar.tianquan.session_active'
const CSRF_HEADER = 'X-Tianquan-Requested-By'
const CSRF_HEADER_VALUE = 'stellar-web'

export const TIANQUAN_TIANJI_PERMS = [
  READ,
  CANCEL,
  CASE_READ,
  CASE_PLAN_ITEM_ACT,
  PROCESS_READ,
  PROCESS_WORKER_RECOVER,
  PROCESS_RELEASE_READ,
  PROCESS_RELEASE_PUBLISH,
  PROCESS_RELEASE_ACTIVATE,
  PROCESS_OBSERVE,
  PROCESS_DATA_READ,
  PROCESS_DIAGNOSTIC_READ,
  PROCESS_NODE_RETRY,
  PROCESS_START,
  PROCESS_CANCEL,
] as const

export interface StellarTianquanAuthBridge {
  readonly getAccessToken: () => string | null
  readonly ensureFreshAccessToken: (signal?: AbortSignal) => Promise<string | null>
  readonly getTenantCode: () => string
}

interface HostAwareWindow extends Window {
  __STELLAR_TIANQUAN_AUTH__?: StellarTianquanAuthBridge
  __POWERED_BY_WUJIE__?: boolean
  __WUJIE_RAW_WINDOW__?: HostAwareWindow
}

let tianquanSessionActive = false
let standaloneAccessToken: string | null = null
let standaloneExpiresAtMs: number | null = null
let standaloneRefreshInFlight: Promise<string | null> | null = null
let standaloneRefreshTimer: ReturnType<typeof setTimeout> | undefined

export function setTianquanSessionActive(active: boolean): void {
  tianquanSessionActive = active
}

export function isTianquanSessionActive(): boolean {
  return tianquanSessionActive
}

export function tianquanApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_BASE_PATH ?? import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')
  const prefix = configured === '' || configured === '/' ? '' : configured
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('https://')) {
    return `${window.location.origin}${prefix}`
  }
  const host = typeof window !== 'undefined' && window.location?.host ? window.location.host : 'tianji.stellar.internal'
  return `https://${host}${prefix}`
}

function parseJwtExpMs(token: string): number | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const parsed = JSON.parse(atob(padded)) as {exp?: unknown}
    return typeof parsed.exp === 'number' && Number.isFinite(parsed.exp) ? parsed.exp * 1000 : null
  } catch {
    return null
  }
}

function findHostBridge(): StellarTianquanAuthBridge | null {
  if (typeof window === 'undefined') return null
  const win = window as HostAwareWindow
  if (win.__STELLAR_TIANQUAN_AUTH__) return win.__STELLAR_TIANQUAN_AUTH__
  try {
    if (win.parent && win.parent !== window) {
      const parentBridge = (win.parent as HostAwareWindow).__STELLAR_TIANQUAN_AUTH__
      if (parentBridge) return parentBridge
    }
  } catch {
    // Ignore cross-origin parent restrictions
  }
  try {
    const rawParent = win.__WUJIE_RAW_WINDOW__?.parent as HostAwareWindow | undefined
    if (rawParent?.__STELLAR_TIANQUAN_AUTH__) return rawParent.__STELLAR_TIANQUAN_AUTH__
  } catch {
    // Ignore sandbox restrictions
  }
  return null
}

function setStandaloneToken(token: string, expiresInSec?: number): void {
  if (standaloneRefreshTimer !== undefined) {
    clearTimeout(standaloneRefreshTimer)
    standaloneRefreshTimer = undefined
  }
  standaloneAccessToken = token
  standaloneExpiresAtMs =
    parseJwtExpMs(token) ?? (typeof expiresInSec === 'number' && expiresInSec > 0 ? Date.now() + expiresInSec * 1000 : null)
  try {
    localStorage.removeItem(TIANQUAN_TOKEN_KEY)
    localStorage.setItem(TIANQUAN_SESSION_HINT_KEY, '1')
  } catch {
    // Ignore storage restrictions
  }
  if (standaloneExpiresAtMs) {
    const delayMs = Math.max(15_000, standaloneExpiresAtMs - Date.now() - 60_000)
    standaloneRefreshTimer = setTimeout(() => {
      void ensureTianquanAccessToken()
    }, delayMs)
  }
}

export function clearStandaloneTianquanToken(): void {
  if (standaloneRefreshTimer !== undefined) {
    clearTimeout(standaloneRefreshTimer)
    standaloneRefreshTimer = undefined
  }
  standaloneAccessToken = null
  standaloneExpiresAtMs = null
  try {
    localStorage.removeItem(TIANQUAN_TOKEN_KEY)
    localStorage.removeItem(TIANQUAN_SESSION_HINT_KEY)
  } catch {
    // Ignore storage restrictions
  }
}

export function readTianquanAccessToken(): string | null {
  const bridge = findHostBridge()
  if (bridge) {
    const hostToken = bridge.getAccessToken()
    if (hostToken) return hostToken
  }
  try {
    const direct = localStorage.getItem(TIANQUAN_TOKEN_KEY)
    if (direct && direct.trim()) {
      setStandaloneToken(direct.trim())
      return standaloneAccessToken
    }
  } catch {
    // Ignore storage restrictions
  }
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      const parentStored = window.parent.localStorage.getItem(TIANQUAN_TOKEN_KEY)
      if (parentStored && parentStored.trim()) {
        window.parent.localStorage.removeItem(TIANQUAN_TOKEN_KEY)
        setStandaloneToken(parentStored.trim())
        return standaloneAccessToken
      }
    }
  } catch {
    // Ignore cross-origin parent restrictions
  }
  try {
    if (localStorage.getItem(TIANQUAN_SESSION_HINT_KEY) !== '1') {
      standaloneAccessToken = null
      standaloneExpiresAtMs = null
      return null
    }
  } catch {
    // Ignore storage restrictions
  }
  return standaloneAccessToken
}

export async function ensureTianquanAccessToken(signal?: AbortSignal): Promise<string | null> {
  const bridge = findHostBridge()
  if (bridge) {
    const fresh = await bridge.ensureFreshAccessToken(signal)
    if (fresh) return fresh
  }
  const current = readTianquanAccessToken()
  if (current && (!standaloneExpiresAtMs || standaloneExpiresAtMs - Date.now() > 30_000)) {
    return current
  }
  if (typeof window !== 'undefined' && (window as HostAwareWindow).__POWERED_BY_WUJIE__) {
    return current
  }
  let hasHint = Boolean(current)
  if (!hasHint) {
    try {
      hasHint = localStorage.getItem(TIANQUAN_SESSION_HINT_KEY) === '1'
    } catch {
      hasHint = false
    }
  }
  if (!hasHint) return null
  if (standaloneRefreshInFlight) return standaloneRefreshInFlight
  const p = (async (): Promise<string | null> => {
    try {
      const resp = await globalThis.fetch('/tianquan/api/v1/tianquan/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          [CSRF_HEADER]: CSRF_HEADER_VALUE,
        },
        signal,
      })
      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          clearStandaloneTianquanToken()
        }
        return null
      }
      const json = (await resp.json()) as {
        success?: boolean
        data?: {accessToken?: string; expiresIn?: number}
      }
      const nextToken = json.data?.accessToken?.trim()
      if (!json.success || !nextToken) {
        clearStandaloneTianquanToken()
        return null
      }
      setStandaloneToken(nextToken, json.data?.expiresIn)
      return nextToken
    } catch {
      return current
    }
  })().finally(() => {
    if (standaloneRefreshInFlight === p) standaloneRefreshInFlight = null
  })
  standaloneRefreshInFlight = p
  return p
}

export function isTianquanSessionSnapshot(snapshot?: PermissionSnapshot | null): boolean {
  return snapshot?.issuer === TIANQUAN_SESSION_ISSUER
}
