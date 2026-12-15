import {App as AntdApp, notification} from 'antd'
import type {NotificationInstance} from 'antd/es/notification/interface'
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
  type ReactNode,
} from 'react'

export type NotifyLevel = 'success' | 'info' | 'warning' | 'error'

export interface NotifyOptions {
  readonly key?: string
  readonly title: string
  readonly description?: ReactNode
  readonly actions?: ReactNode
  readonly duration?: number | false | null
}

export interface TianjiNotifyApi {
  readonly open: (level: NotifyLevel, options: NotifyOptions | string) => void
  readonly success: (options: NotifyOptions | string) => void
  readonly info: (options: NotifyOptions | string) => void
  readonly warning: (options: NotifyOptions | string) => void
  readonly error: (options: NotifyOptions | string) => void
  readonly close: (key: string) => void
}

const TianjiNotifyContext = createContext<TianjiNotifyApi | null>(null)

function normalizeOptions(input: NotifyOptions | string): NotifyOptions {
  return typeof input === 'string' ? {title: input} : input
}

function buildApi(instance: NotificationInstance): TianjiNotifyApi {
  const open = (level: NotifyLevel, raw: NotifyOptions | string) => {
    const opts = normalizeOptions(raw)
    const defaultDuration = level === 'error' || level === 'warning' ? 6 : 4
    const resolvedDuration = opts.duration === undefined
      ? defaultDuration
      : (opts.duration === null || opts.duration === 0 ? false : opts.duration)
    instance[level]({
      key: opts.key,
      title: opts.title,
      description: opts.description,
      actions: opts.actions,
      placement: 'topRight',
      duration: resolvedDuration,
      showProgress: typeof resolvedDuration === 'number' && resolvedDuration > 0,
      pauseOnHover: true,
    })
  }
  return {
    open,
    success: opts => open('success', opts),
    info: opts => open('info', opts),
    warning: opts => open('warning', opts),
    error: opts => open('error', opts),
    close: key => instance.destroy(key),
  }
}

export function TianjiNotifyProvider({children}: PropsWithChildren) {
  const appCtx = AntdApp.useApp()
  const hasAppNotification = Boolean(appCtx?.notification && typeof appCtx.notification.open === 'function')
  const [fallbackApi, fallbackHolder] = notification.useNotification({
    placement: 'topRight',
    maxCount: 4,
  })
  const activeInstance = hasAppNotification ? appCtx.notification : fallbackApi
  const api = useMemo(() => buildApi(activeInstance), [activeInstance])

  return (
    <TianjiNotifyContext.Provider value={api}>
      {!hasAppNotification && fallbackHolder}
      {children}
    </TianjiNotifyContext.Provider>
  )
}

/**
 * Returns the global Ant Design notification API (`success` / `info` / `warning` / `error`),
 * plus an automatic local contextHolder fallback when a component is rendered standalone in tests.
 */
export function useTianjiNotify(): readonly [TianjiNotifyApi, ReactNode] {
  const ctx = useContext(TianjiNotifyContext)
  const [localInstance, localHolder] = notification.useNotification({
    placement: 'topRight',
    maxCount: 4,
  })
  const fallback = useMemo(() => buildApi(localInstance), [localInstance])
  if (ctx) {
    return [ctx, null] as const
  }
  return [fallback, localHolder] as const
}

export interface SyncedNotifySpec {
  readonly level: NotifyLevel
  readonly signature: string
  readonly title: string
  readonly description?: ReactNode
  readonly actions?: ReactNode
  readonly duration?: number | false | null
}

/**
 * Synchronizes a declarative state condition (such as `formError`, `recovery`, or `message`)
 * with an Ant Design Notification toast so state transitions pop/update/close cleanly without
 * rendering inline Alert blocks inside the page flow.
 */
export function useSyncNotify(logicalKey: string, spec: SyncedNotifySpec | null, notify: TianjiNotifyApi): void {
  const instanceId = useId()
  const noticeKey = `${logicalKey}:${instanceId}`
  const lastSignatureRef = useRef<string | null>(null)
  const latestSpecRef = useRef<SyncedNotifySpec | null>(spec)
  const notifyRef = useRef<TianjiNotifyApi>(notify)
  useLayoutEffect(() => {
    latestSpecRef.current = spec
    notifyRef.current = notify
  })

  const signature = spec ? `${spec.level}::${spec.signature}` : null
  const close = useCallback(() => {
    if (lastSignatureRef.current !== null) {
      lastSignatureRef.current = null
      notifyRef.current.close(noticeKey)
    }
  }, [noticeKey])

  useLayoutEffect(() => {
    const current = latestSpecRef.current
    if (!current || !signature) {
      close()
      return
    }
    notifyRef.current.open(current.level, {
      key: noticeKey,
      title: current.title,
      description: current.description,
      actions: current.actions,
      duration: current.duration,
    })
    lastSignatureRef.current = signature
  }, [close, noticeKey, signature])

  useLayoutEffect(() => () => {
    if (lastSignatureRef.current !== null) {
      notifyRef.current.close(noticeKey)
    }
  }, [noticeKey])
}
