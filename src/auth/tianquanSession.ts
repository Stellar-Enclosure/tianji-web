import {
  BFF_AUTH_LOGIN_PATH,
  BFF_AUTH_LOGOUT_PATH,
  BFF_AUTH_ME_PATH,
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
  TIANQUAN_SESSION_ISSUER,
  buildBffLoginUrl,
  findTianquanHostBridge,
  getStellarCsrfHeaders,
  inspectTianquanSessionProfile,
  isEmbeddedInPortal,
  loadTianquanSessionProfile,
  logoutTianquanSession,
  readRuntimeApiPrefix,
  redirectToBffLogin,
  resetTianquanSessionForTest,
  subscribeTianquanSessionEvents,
  type LogoutTianquanSessionOptions,
  type PublicOAuthIdentity,
  type StellarSessionIdentity,
  type StellarTianquanAuthBridge,
  type TianquanProfileInspectionResult,
  type TianquanSessionProfile,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import type {PermissionSnapshot} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'

export {
  BFF_AUTH_LOGIN_PATH,
  BFF_AUTH_LOGOUT_PATH,
  BFF_AUTH_ME_PATH,
  STELLAR_CSRF_HEADER,
  STELLAR_CSRF_HEADER_VALUE,
  TIANQUAN_SESSION_ISSUER,
  buildBffLoginUrl,
  findTianquanHostBridge,
  getStellarCsrfHeaders,
  inspectTianquanSessionProfile,
  isEmbeddedInPortal,
  loadTianquanSessionProfile,
  logoutTianquanSession,
  readRuntimeApiPrefix,
  redirectToBffLogin,
  resetTianquanSessionForTest,
  subscribeTianquanSessionEvents,
  type LogoutTianquanSessionOptions,
  type PublicOAuthIdentity,
  type StellarSessionIdentity,
  type StellarTianquanAuthBridge,
  type TianquanProfileInspectionResult,
  type TianquanSessionProfile,
}

export function resolveTianjiApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_BASE_PATH ?? import.meta.env.BASE_URL ?? '').trim()
  const defaultBase = configured && configured !== '/' ? configured : '/tianji'
  return readRuntimeApiPrefix(defaultBase)
}

export function withTianjiBasePath(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const base = (import.meta.env.VITE_BASE_PATH ?? import.meta.env.BASE_URL ?? '/').replace(/\/+$/, '')
  if (!base || base === '/' || normalizedPath === base || normalizedPath.startsWith(`${base}/`)) {
    return normalizedPath
  }
  return `${base}${normalizedPath}`
}

export function isTianquanSessionSnapshot(snapshot?: PermissionSnapshot | null): boolean {
  return snapshot?.issuer === TIANQUAN_SESSION_ISSUER
}
