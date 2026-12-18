import {useCallback, useEffect, useMemo, useState, useSyncExternalStore} from 'react'
import {readTianquanAccessToken} from '../auth/tianquanSession'

export type TianjiLocale = 'zh-CN' | 'en-US'

export const LOCALE_STORAGE_KEY = 'stellar.portal.tianshu.locale'
export const LOCALE_CHANGE_EVENT = 'stellar:locale-change'

const SUPPORTED_LOCALES: readonly TianjiLocale[] = ['zh-CN', 'en-US']
const CACHE_TTL_MS = 30_000
const TIANSHU_RUNTIME_PAGES_PATH = '/tianshu/api/v1/tianshu/i18n/runtime/pages'

export interface TianshuLocaleConnection {
  readonly locale: string
  readonly locales: readonly string[]
  readonly changeLocale: (locale: string) => Promise<boolean>
}

export interface TianshuLocaleHost {
  readonly getPreferredLocale: () => string | undefined
  readonly connect: (connection: TianshuLocaleConnection) => () => void
}

interface WujieLocaleWindow extends Window {
  $wujie?: {props?: {tianshuLocaleHost?: TianshuLocaleHost}}
  __WUJIE?: {props?: {tianshuLocaleHost?: TianshuLocaleHost}}
  __WUJIE_RAW_WINDOW__?: Window
}

export type BilingualDictionary<K extends string = string> = Readonly<{
  'zh-CN': Readonly<Record<K, string>>
  'en-US': Readonly<Record<K, string>>
}>

export type I18nParams = Readonly<Record<string, string | number>>

export interface TianjiLocaleState {
  readonly locale: TianjiLocale
  readonly isEn: boolean
  readonly setLocale: (next: TianjiLocale) => void
  readonly toggleLocale: () => void
}

export interface TianjiPageI18n<K extends string> extends TianjiLocaleState {
  readonly messages: Readonly<Record<K, string>>
  readonly t: (key: K, params?: I18nParams) => string
}

interface CacheEntry {
  readonly overrides: Readonly<Record<string, string>>
  readonly expiresAt: number
}

interface RuntimePagesEnvelope {
  readonly success?: boolean
  readonly data?: {
    readonly locale?: string
    readonly defaultLocale?: string
    readonly pages?: Record<string, Record<string, unknown>>
    readonly elements?: Record<string, unknown>
  }
}

export function normalizeLocale(raw: unknown): TianjiLocale {
  return typeof raw === 'string' && raw.trim().toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN'
}

export function getWujieLocaleHost(): TianshuLocaleHost | undefined {
  if (typeof window === 'undefined') return undefined
  const win = window as WujieLocaleWindow
  return win.$wujie?.props?.tianshuLocaleHost ?? win.__WUJIE?.props?.tianshuLocaleHost
}

function getSafeParentWindow(): Window | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    if (window.parent && window.parent !== window) return window.parent
  } catch {
    // ignore cross-origin parent
  }
  try {
    const rawParent = (window as WujieLocaleWindow).__WUJIE_RAW_WINDOW__?.parent
    if (rawParent && rawParent !== window) return rawParent
  } catch {
    // ignore cross-origin raw parent
  }
  return undefined
}

export function readStoredLocale(): TianjiLocale {
  try {
    const hostPreferred = getWujieLocaleHost()?.getPreferredLocale()
    if (hostPreferred && hostPreferred.trim()) {
      return normalizeLocale(hostPreferred)
    }
  } catch {
    // ignore bridge errors
  }
  try {
    const own = typeof window !== 'undefined' ? window.localStorage.getItem(LOCALE_STORAGE_KEY) : null
    if (own && own.trim()) return normalizeLocale(own)
  } catch {
    // ignore storage errors
  }
  try {
    const parentWin = getSafeParentWindow()
    const parentVal = parentWin?.localStorage.getItem(LOCALE_STORAGE_KEY)
    if (parentVal && parentVal.trim()) return normalizeLocale(parentVal)
  } catch {
    // cross-origin parent ignored safely
  }
  return 'zh-CN'
}

export function applyStoredLocale(next: TianjiLocale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, next)
  } catch {
    // ignore storage errors
  }
  try {
    document.documentElement.lang = next
    window.dispatchEvent(new CustomEvent<TianjiLocale>(LOCALE_CHANGE_EVENT, {detail: next}))
  } catch {
    // ignore non-DOM environments
  }
  try {
    const parentWin = getSafeParentWindow()
    if (parentWin) {
      parentWin.localStorage.setItem(LOCALE_STORAGE_KEY, next)
      parentWin.dispatchEvent(new CustomEvent<TianjiLocale>(LOCALE_CHANGE_EVENT, {detail: next}))
    }
  } catch {
    // cross-origin parent ignored safely
  }
}

// Module-level store so all components stay synchronously in lockstep and
// only one window/parent/host bridge subscription is active at a time.
let currentLocale: TianjiLocale = readStoredLocale()
const localeListeners = new Set<() => void>()
let detachRuntimeListeners: (() => void) | undefined
let disconnectHostBridge: (() => void) | undefined
let connectedHostRef: TianshuLocaleHost | undefined
let connectedHostLocale: TianjiLocale | undefined

function notifyLocaleListeners(): void {
  localeListeners.forEach(listener => listener())
}

function updateLocaleInMemory(next: TianjiLocale): void {
  if (currentLocale === next) return
  currentLocale = next
  syncHostBridge()
  notifyLocaleListeners()
}

function setGlobalLocale(next: TianjiLocale): void {
  const normalized = normalizeLocale(next)
  currentLocale = normalized
  applyStoredLocale(normalized)
  syncHostBridge()
  notifyLocaleListeners()
}

function syncHostBridge(): void {
  if (localeListeners.size === 0) {
    disconnectHostBridge?.()
    disconnectHostBridge = undefined
    connectedHostRef = undefined
    connectedHostLocale = undefined
    return
  }
  const host = getWujieLocaleHost()
  if (!host) {
    disconnectHostBridge?.()
    disconnectHostBridge = undefined
    connectedHostRef = undefined
    connectedHostLocale = undefined
    return
  }
  if (connectedHostRef === host && connectedHostLocale === currentLocale) return
  disconnectHostBridge?.()
  connectedHostRef = host
  connectedHostLocale = currentLocale
  try {
    disconnectHostBridge = host.connect({
      locale: currentLocale,
      locales: SUPPORTED_LOCALES,
      changeLocale: async (requested: string) => {
        const normalized = normalizeLocale(requested)
        setGlobalLocale(normalized)
        return true
      },
    })
  } catch {
    disconnectHostBridge = undefined
  }
}

function attachRuntimeListeners(): void {
  if (detachRuntimeListeners || typeof window === 'undefined') return
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== LOCALE_STORAGE_KEY) return
    updateLocaleInMemory(readStoredLocale())
  }
  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail
    updateLocaleInMemory(detail !== undefined && detail !== null ? normalizeLocale(detail) : readStoredLocale())
  }
  window.addEventListener('storage', handleStorage)
  window.addEventListener(LOCALE_CHANGE_EVENT, handleCustom)

  let removeParentListener: (() => void) | undefined
  const parentWin = getSafeParentWindow()
  if (parentWin) {
    try {
      parentWin.addEventListener(LOCALE_CHANGE_EVENT, handleCustom)
      removeParentListener = () => {
        try {
          parentWin.removeEventListener(LOCALE_CHANGE_EVENT, handleCustom)
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore cross-origin parent
    }
  }

  detachRuntimeListeners = () => {
    window.removeEventListener('storage', handleStorage)
    window.removeEventListener(LOCALE_CHANGE_EVENT, handleCustom)
    removeParentListener?.()
    detachRuntimeListeners = undefined
  }
}

function subscribeLocale(listener: () => void): () => void {
  const isFirst = localeListeners.size === 0
  localeListeners.add(listener)
  if (isFirst) {
    currentLocale = readStoredLocale()
    attachRuntimeListeners()
  }
  syncHostBridge()
  return () => {
    localeListeners.delete(listener)
    if (localeListeners.size === 0) {
      detachRuntimeListeners?.()
      syncHostBridge()
    }
  }
}

function getLocaleSnapshot(): TianjiLocale {
  if (localeListeners.size === 0) {
    currentLocale = readStoredLocale()
  }
  return currentLocale
}

export function useTianjiLocale(): TianjiLocaleState {
  const locale = useSyncExternalStore(subscribeLocale, getLocaleSnapshot, () => 'zh-CN' as TianjiLocale)

  const setLocale = useCallback((next: TianjiLocale) => {
    setGlobalLocale(next)
  }, [])

  const toggleLocale = useCallback(() => {
    setGlobalLocale(currentLocale === 'en-US' ? 'zh-CN' : 'en-US')
  }, [])

  return useMemo(() => ({
    locale,
    isEn: locale === 'en-US',
    setLocale,
    toggleLocale,
  }), [locale, setLocale, toggleLocale])
}

// 30s in-memory runtime override cache + in-flight request deduplication
const runtimeCache = new Map<string, CacheEntry>()
const inFlightRequests = new Map<string, Promise<Readonly<Record<string, string>>>>()

export function clearTianjiI18nCache(): void {
  runtimeCache.clear()
  inFlightRequests.clear()
}

function cacheKeyOf(locale: TianjiLocale, pageCode: string): string {
  return `${locale}::${pageCode}`
}

function readValidCache(locale: TianjiLocale, pageCode: string): Readonly<Record<string, string>> | undefined {
  const entry = runtimeCache.get(cacheKeyOf(locale, pageCode))
  if (!entry) return undefined
  if (Date.now() > entry.expiresAt) {
    runtimeCache.delete(cacheKeyOf(locale, pageCode))
    return undefined
  }
  return entry.overrides
}

function extractOverrides(payload: RuntimePagesEnvelope | null | undefined, pageCode: string): Readonly<Record<string, string>> {
  if (!payload || payload.success === false || !payload.data) return {}
  const merged: Record<string, string> = {}
  const pages = payload.data.pages
  const commonEntries = pages?.common
  if (commonEntries && typeof commonEntries === 'object') {
    for (const [key, value] of Object.entries(commonEntries)) {
      if (typeof value === 'string' && value.length > 0) merged[key] = value
    }
  }
  const pageEntries = pages?.[pageCode]
  if (pageEntries && typeof pageEntries === 'object') {
    for (const [key, value] of Object.entries(pageEntries)) {
      if (typeof value === 'string' && value.length > 0) merged[key] = value
    }
  }
  const elements = payload.data.elements
  if (elements && typeof elements === 'object') {
    const commonPrefix = 'common.'
    const pagePrefix = `${pageCode}.`
    for (const [rawKey, value] of Object.entries(elements)) {
      if (typeof value !== 'string' || value.length === 0) continue
      if (rawKey.startsWith(pagePrefix)) {
        const key = rawKey.slice(pagePrefix.length)
        if (!Object.hasOwn(merged, key)) merged[key] = value
      } else if (rawKey.startsWith(commonPrefix)) {
        const key = rawKey.slice(commonPrefix.length)
        if (!Object.hasOwn(merged, key)) merged[key] = value
      } else if (!Object.hasOwn(merged, rawKey)) {
        merged[rawKey] = value
      }
    }
  }
  return merged
}

async function fetchRuntimePageOverrides(
  locale: TianjiLocale,
  pageCode: string,
): Promise<Readonly<Record<string, string>>> {
  const cached = readValidCache(locale, pageCode)
  if (cached) return cached

  const key = cacheKeyOf(locale, pageCode)
  const existing = inFlightRequests.get(key)
  if (existing) return existing

  const request = (async (): Promise<Readonly<Record<string, string>>> => {
    if (typeof globalThis.fetch !== 'function') {
      return {}
    }
    const url = `${TIANSHU_RUNTIME_PAGES_PATH}?pageCodes=common,${encodeURIComponent(pageCode)}&locale=${encodeURIComponent(locale)}&appCode=tianji`
    const headers: Record<string, string> = {Accept: 'application/json'}
    const token = readTianquanAccessToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
    try {
      const response = await globalThis.fetch(url, {
        method: 'GET',
        headers,
        credentials: 'same-origin',
      })
      if (!response || !response.ok) {
        runtimeCache.set(key, {overrides: {}, expiresAt: Date.now() + CACHE_TTL_MS})
        return {}
      }
      const payload = (await response.json()) as RuntimePagesEnvelope
      const overrides = extractOverrides(payload, pageCode)
      runtimeCache.set(key, {overrides, expiresAt: Date.now() + CACHE_TTL_MS})
      return overrides
    } catch {
      runtimeCache.set(key, {overrides: {}, expiresAt: Date.now() + CACHE_TTL_MS})
      return {}
    }
  })().finally(() => {
    if (inFlightRequests.get(key) === request) {
      inFlightRequests.delete(key)
    }
  })

  inFlightRequests.set(key, request)
  return request
}

export function formatI18nTemplate(template: string, params?: I18nParams): string {
  if (!params) return template
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, token: string) =>
    Object.hasOwn(params, token) ? String(params[token]) : match,
  )
}

const EMPTY_OVERRIDES: Readonly<Record<string, string>> = Object.freeze({})

export function useTianjiPageI18n<K extends string>(
  pageCode: string,
  fallback: BilingualDictionary<K>,
): TianjiPageI18n<K> {
  const localeState = useTianjiLocale()
  const {locale} = localeState
  const [remoteState, setRemoteState] = useState<Readonly<{key: string; overrides: Readonly<Record<string, string>>}>>(() => {
    const cached = readValidCache(locale, pageCode)
    return {key: cacheKeyOf(locale, pageCode), overrides: cached ?? EMPTY_OVERRIDES}
  })

  const currentKey = cacheKeyOf(locale, pageCode)

  useEffect(() => {
    let active = true
    const cached = readValidCache(locale, pageCode)
    if (cached) {
      queueMicrotask(() => {
        if (!active) return
        setRemoteState(prev => (prev.key === currentKey && prev.overrides === cached ? prev : {key: currentKey, overrides: cached}))
      })
      return () => { active = false }
    }
    void fetchRuntimePageOverrides(locale, pageCode).then(overrides => {
      if (!active) return
      setRemoteState(prev => {
        if (Object.keys(overrides).length === 0 && Object.keys(prev.overrides).length === 0 && prev.key === currentKey) {
          return prev
        }
        return {key: currentKey, overrides}
      })
    })
    return () => { active = false }
  }, [currentKey, locale, pageCode])

  const activeOverrides = remoteState.key === currentKey ? remoteState.overrides : (readValidCache(locale, pageCode) ?? EMPTY_OVERRIDES)

  const messages = useMemo(() => {
    const base = fallback[locale]
    if (Object.keys(activeOverrides).length === 0) return base
    const merged = {...base} as Record<K, string>
    for (const key of Object.keys(base) as K[]) {
      const override = activeOverrides[key]
      if (typeof override === 'string' && override.length > 0) {
        merged[key] = override
      }
    }
    return merged as Readonly<Record<K, string>>
  }, [activeOverrides, fallback, locale])

  const t = useCallback((key: K, params?: I18nParams): string => {
    const template = messages[key] ?? fallback[locale][key] ?? String(key)
    return formatI18nTemplate(template, params)
  }, [fallback, locale, messages])

  return useMemo(() => ({
    ...localeState,
    messages,
    t,
  }), [localeState, messages, t])
}
