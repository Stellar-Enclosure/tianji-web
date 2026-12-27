import type {StellarWindowRuntimeConfig} from '@stellar-enclosure/stellar-enclosure-web-shared'

declare global {
  interface Window {
    __STELLAR_CONFIG__?: StellarWindowRuntimeConfig
  }
}

export function runtimePermissionScope(namespace: string | undefined, environment: string | undefined) {
  return {
    namespace: window.__STELLAR_CONFIG__?.permissionNamespace ?? namespace ?? '',
    environment: window.__STELLAR_CONFIG__?.permissionEnvironment ?? environment ?? '',
  }
}
