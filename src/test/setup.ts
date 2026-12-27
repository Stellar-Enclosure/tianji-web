import '@testing-library/jest-dom/vitest'
import {cleanup, configure} from '@testing-library/react'
import {webcrypto} from 'node:crypto'
import {afterEach, beforeEach, vi} from 'vitest'
import {setUnauthorizedHandler} from '../api/client'
import {gatewayAuth} from '../auth/gatewayAuth'
import {resetTianquanSessionForTest} from '../auth/tianquanSession'

configure({asyncUtilTimeout: 10000})

beforeEach(() => {
  setUnauthorizedHandler(vi.fn())
})

afterEach(() => {
  cleanup()
  resetTianquanSessionForTest()
  gatewayAuth.setActiveTenant(undefined)
  setUnauthorizedHandler()
  vi.restoreAllMocks()
})

if (!globalThis.crypto?.randomUUID) Object.defineProperty(globalThis, 'crypto', {value: webcrypto})
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class ResizeObserver {
    observe(): void { }
    unobserve(): void { }
    disconnect(): void { }
  }
}
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList
}
