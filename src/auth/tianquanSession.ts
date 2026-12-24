import {
  clearStandaloneTianquanToken,
  ensureTianquanAccessToken,
  readTianquanAccessToken,
  resetTianquanSessionForTest,
  TIANQUAN_SESSION_HINT_KEY,
  TIANQUAN_SESSION_ISSUER,
  TIANQUAN_TOKEN_KEY,
  type StellarTianquanAuthBridge,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import type {PermissionSnapshot} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'

export {
  clearStandaloneTianquanToken,
  ensureTianquanAccessToken,
  readTianquanAccessToken,
  resetTianquanSessionForTest,
  TIANQUAN_SESSION_HINT_KEY,
  TIANQUAN_SESSION_ISSUER,
  TIANQUAN_TOKEN_KEY,
  type StellarTianquanAuthBridge,
}

let tianquanSessionActive = false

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

export function isTianquanSessionSnapshot(snapshot?: PermissionSnapshot | null): boolean {
  return snapshot?.issuer === TIANQUAN_SESSION_ISSUER
}
