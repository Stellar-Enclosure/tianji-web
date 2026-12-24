import {
  clearTianshuRuntimeI18nCache,
  getPortalLocaleHost,
  interpolateTianshuText,
  isEnglishLocale,
  normalizePlatformLocale,
  readPlatformLocale,
  TIANSHU_LOCALE_CHANGE_EVENT,
  TIANSHU_LOCALE_STORAGE_KEY,
  usePlatformLocale,
  writePlatformLocale,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {useCallback, useEffect, useMemo, useState} from 'react'
import {readTianquanAccessToken} from '../auth/tianquanSession'

export type TianjiLocale = 'zh-CN' | 'en-US'

export const LOCALE_STORAGE_KEY = TIANSHU_LOCALE_STORAGE_KEY
export const LOCALE_CHANGE_EVENT = TIANSHU_LOCALE_CHANGE_EVENT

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
    readonly pages?: Record<string, Record<string, unknown>>
    readonly elements?: Record<string, unknown>
  }
}

export function normalizeLocale(raw: unknown): TianjiLocale {
  return isEnglishLocale(normalizePlatformLocale(raw)) ? 'en-US' : 'zh-CN'
}

export function getWujieLocaleHost(): TianshuLocaleHost | undefined {
  return getPortalLocaleHost() as TianshuLocaleHost | undefined
}

export function readStoredLocale(): TianjiLocale {
  return normalizeLocale(readPlatformLocale())
}

export function applyStoredLocale(next: TianjiLocale): void {
  writePlatformLocale(normalizeLocale(next))
}

export function useTianjiLocale(): TianjiLocaleState {
  const {locale: rawLocale, setLocale: setSharedLocale, toggleLocale} = usePlatformLocale()
  const locale = normalizeLocale(rawLocale)
  const setLocale = useCallback((next: TianjiLocale) => {
    setSharedLocale(normalizeLocale(next))
  }, [setSharedLocale])
  return useMemo(() => ({
    locale,
    isEn: locale === 'en-US',
    setLocale,
    toggleLocale,
  }), [locale, setLocale, toggleLocale])
}

const runtimeCache = new Map<string, CacheEntry>()
const inFlightRequests = new Map<string, Promise<Readonly<Record<string, string>>>>()

export function clearTianjiI18nCache(): void {
  runtimeCache.clear()
  inFlightRequests.clear()
  clearTianshuRuntimeI18nCache()
}

function cacheKeyOf(locale: TianjiLocale, pageCode: string): string {
  return `${locale}::${pageCode}`
}

function readValidCache(locale: TianjiLocale, pageCode: string): Readonly<Record<string, string>> | undefined {
  const key = cacheKeyOf(locale, pageCode)
  const entry = runtimeCache.get(key)
  if (!entry) return undefined
  if (Date.now() > entry.expiresAt) {
    runtimeCache.delete(key)
    return undefined
  }
  return entry.overrides
}

function extractOverrides(payload: RuntimePagesEnvelope | null | undefined, pageCode: string): Readonly<Record<string, string>> {
  if (!payload || payload.success === false || !payload.data) return {}
  const merged: Record<string, string> = {}
  for (const section of [payload.data.pages?.common, payload.data.pages?.[pageCode]]) {
    if (section && typeof section === 'object') {
      for (const [k, v] of Object.entries(section)) {
        if (typeof v === 'string' && v.length > 0) merged[k] = v
      }
    }
  }
  const elements = payload.data.elements
  if (elements && typeof elements === 'object') {
    const commonPrefix = 'common.'
    const pagePrefix = `${pageCode}.`
    for (const [rawKey, value] of Object.entries(elements)) {
      if (typeof value !== 'string' || value.length === 0) continue
      const key = rawKey.startsWith(pagePrefix)
        ? rawKey.slice(pagePrefix.length)
        : rawKey.startsWith(commonPrefix)
          ? rawKey.slice(commonPrefix.length)
          : rawKey
      if (!Object.hasOwn(merged, key)) merged[key] = value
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
    if (typeof globalThis.fetch !== 'function') return {}
    const url = `${TIANSHU_RUNTIME_PAGES_PATH}?pageCodes=common,${encodeURIComponent(pageCode)}&locale=${encodeURIComponent(locale)}&appCode=tianji`
    const headers: Record<string, string> = {Accept: 'application/json'}
    const token = readTianquanAccessToken()
    if (token) headers.Authorization = `Bearer ${token}`
    try {
      const response = await globalThis.fetch(url, {method: 'GET', headers, credentials: 'same-origin'})
      if (!response?.ok) {
        runtimeCache.set(key, {overrides: {}, expiresAt: Date.now() + CACHE_TTL_MS})
        return {}
      }
      const overrides = extractOverrides((await response.json()) as RuntimePagesEnvelope, pageCode)
      runtimeCache.set(key, {overrides, expiresAt: Date.now() + CACHE_TTL_MS})
      return overrides
    } catch {
      runtimeCache.set(key, {overrides: {}, expiresAt: Date.now() + CACHE_TTL_MS})
      return {}
    }
  })().finally(() => {
    if (inFlightRequests.get(key) === request) inFlightRequests.delete(key)
  })

  inFlightRequests.set(key, request)
  return request
}

export function formatI18nTemplate(template: string, params?: I18nParams): string {
  if (!params) return template
  return interpolateTianshuText(template, params).replace(/\{([A-Za-z0-9_]+)\}/g, (match, token: string) =>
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
  const currentKey = cacheKeyOf(locale, pageCode)
  const [remoteState, setRemoteState] = useState<Readonly<{key: string; overrides: Readonly<Record<string, string>>}>>(() => ({
    key: currentKey,
    overrides: readValidCache(locale, pageCode) ?? EMPTY_OVERRIDES,
  }))

  useEffect(() => {
    let active = true
    const cached = readValidCache(locale, pageCode)
    if (cached) {
      queueMicrotask(() => {
        if (active) setRemoteState(prev => (prev.key === currentKey && prev.overrides === cached ? prev : {key: currentKey, overrides: cached}))
      })
      return () => { active = false }
    }
    void fetchRuntimePageOverrides(locale, pageCode).then(overrides => {
      if (active) {
        setRemoteState(prev =>
          Object.keys(overrides).length === 0 && Object.keys(prev.overrides).length === 0 && prev.key === currentKey
            ? prev
            : {key: currentKey, overrides},
        )
      }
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
      if (typeof override === 'string' && override.length > 0) merged[key] = override
    }
    return merged as Readonly<Record<K, string>>
  }, [activeOverrides, fallback, locale])

  const t = useCallback((key: K, params?: I18nParams): string => {
    return formatI18nTemplate(messages[key] ?? fallback[locale][key] ?? String(key), params)
  }, [fallback, locale, messages])

  return useMemo(() => ({...localeState, messages, t}), [localeState, messages, t])
}
