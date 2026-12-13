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

let tianquanSessionActive = false

export function setTianquanSessionActive(active: boolean): void {
  tianquanSessionActive = active
}

export function isTianquanSessionActive(): boolean {
  return tianquanSessionActive
}

export function tianquanApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_BASE_PATH ?? import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')
  return configured === '' || configured === '/' ? '' : configured
}

export function readTianquanAccessToken(): string | null {
  try {
    const direct = localStorage.getItem(TIANQUAN_TOKEN_KEY)
    if (direct) return direct
  } catch {
    // Ignore storage restrictions
  }
  try {
    if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
      return window.parent.localStorage.getItem(TIANQUAN_TOKEN_KEY)
    }
  } catch {
    // Ignore cross-origin parent restrictions
  }
  return null
}

export function isTianquanSessionSnapshot(snapshot?: PermissionSnapshot | null): boolean {
  return snapshot?.issuer === TIANQUAN_SESSION_ISSUER
}
