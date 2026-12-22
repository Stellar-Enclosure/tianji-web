import {act, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {buildTianjiCatalogPages} from '../workbench/routes'
import {
  clearTianjiI18nCache,
  LOCALE_CHANGE_EVENT,
  LOCALE_STORAGE_KEY,
  useTianjiLocale,
  useTianjiPageI18n,
  type BilingualDictionary,
  type TianshuLocaleConnection,
  type TianshuLocaleHost,
} from './tianshuI18n'

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() { return store.size },
    clear: () => { store.clear() },
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => { store.delete(key) },
    setItem: (key: string, value: string) => { store.set(key, String(value)) },
  }
}

const SAMPLE_DICT = {
  'zh-CN': {
    title: '流程设计',
    greeting: '你好，{name}',
    commonRefresh: '刷新',
  },
  'en-US': {
    title: 'Process Design',
    greeting: 'Hello, {name}',
    commonRefresh: 'Refresh',
  },
} as const satisfies BilingualDictionary

function LocaleHarness() {
  const {locale, isEn, setLocale, toggleLocale} = useTianjiLocale()
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="isEn">{String(isEn)}</span>
      <button type="button" onClick={() => setLocale('en-US')}>to-en</button>
      <button type="button" onClick={toggleLocale}>toggle</button>
    </div>
  )
}

function PageI18nHarness({pageCode = 'processDefinitions'}: {pageCode?: string}) {
  const {locale, t} = useTianjiPageI18n(pageCode, SAMPLE_DICT)
  return (
    <div>
      <span data-testid="page-locale">{locale}</span>
      <span data-testid="page-title">{t('title')}</span>
      <span data-testid="page-greeting">{t('greeting', {name: 'Tianji'})}</span>
      <span data-testid="page-common">{t('commonRefresh')}</span>
    </div>
  )
}

describe('tianshuI18n', () => {
  let memoryStorage: Storage

  beforeEach(() => {
    memoryStorage = createMemoryStorage()
    Object.defineProperty(window, 'localStorage', {value: memoryStorage, configurable: true, writable: true})
    clearTianjiI18nCache()
    delete (window as Window & {$wujie?: unknown}).$wujie
  })

  afterEach(() => {
    memoryStorage.clear()
    clearTianjiI18nCache()
    delete (window as Window & {$wujie?: unknown}).$wujie
    vi.restoreAllMocks()
  })

  it('defaults to zh-CN, persists locale changes to localStorage, and reacts to stellar:locale-change', () => {
    render(<LocaleHarness />)
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(screen.getByTestId('isEn')).toHaveTextContent('false')

    act(() => {
      window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT, {detail: 'en-US'}))
    })
    expect(screen.getByTestId('locale')).toHaveTextContent('en-US')
    expect(screen.getByTestId('isEn')).toHaveTextContent('true')

    act(() => {
      screen.getByText('toggle').click()
    })
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh-CN')
  })

  it('connects window.$wujie.props.tianshuLocaleHost and handles Portal changeLocale', async () => {
    let activeConnection: TianshuLocaleConnection | undefined
    const disconnect = vi.fn()
    const host: TianshuLocaleHost = {
      getPreferredLocale: () => 'en-US',
      connect: vi.fn(connection => {
        activeConnection = connection
        return disconnect
      }),
    }
    ;(window as Window & {$wujie?: {props?: {tianshuLocaleHost?: TianshuLocaleHost}}}).$wujie = {
      props: {tianshuLocaleHost: host},
    }

    const {unmount} = render(<LocaleHarness />)
    expect(screen.getByTestId('locale')).toHaveTextContent('en-US')
    expect(host.connect).toHaveBeenCalled()
    expect(activeConnection?.locale).toBe('en-US')

    await act(async () => {
      const ok = await activeConnection?.changeLocale('zh-CN')
      expect(ok).toBe(true)
    })
    expect(screen.getByTestId('locale')).toHaveTextContent('zh-CN')
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh-CN')

    unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('fetches live remote overrides in one call, caches for 30s, and falls back gracefully on error', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en-US')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        success: true,
        code: 0,
        data: {
          locale: 'en-US',
          defaultLocale: 'zh-CN',
          pages: {
            common: {commonRefresh: 'Reload Now'},
            processDefinitions: {title: 'Live Process Studio'},
          },
          elements: {},
        },
      }), {status: 200, headers: {'Content-Type': 'application/json'}}),
    )

    const {unmount} = render(<PageI18nHarness pageCode="processDefinitions" />)
    // Immediately renders fallback without flicker
    expect(screen.getByTestId('page-greeting')).toHaveTextContent('Hello, Tianji')

    await waitFor(() => {
      expect(screen.getByTestId('page-title')).toHaveTextContent('Live Process Studio')
      expect(screen.getByTestId('page-common')).toHaveTextContent('Reload Now')
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      '/tianshu/api/v1/tianshu/i18n/runtime/pages?pageCodes=common,processDefinitions&locale=en-US&appCode=tianji',
    )

    // Re-mounting within 30s hits the in-memory cache without a second network request
    unmount()
    render(<PageI18nHarness pageCode="processDefinitions" />)
    expect(screen.getByTestId('page-title')).toHaveTextContent('Live Process Studio')
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Network failure falls back gracefully to local dictionary
    clearTianjiI18nCache()
    fetchSpy.mockRejectedValueOnce(new Error('network down'))
    render(<PageI18nHarness pageCode="otherPage" />)
    expect(screen.getAllByTestId('page-title').at(-1)).toHaveTextContent('Process Design')
  })

  it('exposes the same correlation list and lookup dialog for a correlation-only grant', () => {
    const pages = buildTianjiCatalogPages({allows: key => key === 'tianji.page.processCorrelations'})
    expect(pages.map(({pageId, pattern}) => ({pageId, pattern}))).toEqual([
      {pageId: 'tianji.page.processCorrelations', pattern: '/operations/process-correlations'},
    ])
  })

  it('builds localized workbench catalog pages for both zh-CN and en-US', () => {
    const checker = {allows: () => true}
    const zhPages = buildTianjiCatalogPages(checker, 'zh-CN')
    const enPages = buildTianjiCatalogPages(checker, 'en-US')

    expect(zhPages[0].pageId).toBe('tianji.page.dashboard')
    expect(enPages[0].pageId).toBe('tianji.page.dashboard')
    expect(zhPages.some(page => page.pageId === 'tianji.page.processCorrelations')).toBe(false)
    expect(zhPages.find(page => page.pageId === 'tianji.page.processInstances')?.label).toBe('流程实例')
    expect(enPages.find(page => page.pageId === 'tianji.page.cases')?.label).toBe('Case Plan Items')
    expect(zhPages.find(page => page.pageId === 'tianji.page.defs')).toEqual(expect.objectContaining({
      pageId: 'tianji.page.defs',
      label: '流程设计',
      groupLabel: '编排设计',
    }))
    expect(enPages.find(page => page.pageId === 'tianji.page.defs')).toEqual(expect.objectContaining({
      pageId: 'tianji.page.defs',
      label: 'Process Design',
      groupLabel: 'Orchestration Design',
    }))
  })
})
