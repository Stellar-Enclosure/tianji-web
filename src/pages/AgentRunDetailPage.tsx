import {
  ApiError,
  useEmbeddedWorkbench,
  useWorkbenchLeaveGuard,
  type PublicOAuthIdentity,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Descriptions, Empty, Space, Spin, Tabs, Tag, Typography} from 'antd'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {Link, useParams, useSearchParams} from 'react-router-dom'
import {agentApi, isRunId, isTerminal, type AgentEvent, type AgentResult, type AgentRun, type CancelCommand} from '../api/agent'
import {AgentStreamError, observeAgentRun} from '../api/agentEvents'
import {agentRecoveryApi, type RecoveryDisposition} from '../api/agentRecovery'
import {isProcessCorrelationUtc} from '../api/processCorrelations'
import {useAuth} from '../auth/AuthContext'
import {openAgentEventCheckpoint} from '../auth/agentEventCheckpoint'
import {RunContextObservabilityPanel} from '../components/agent/RunContextObservabilityPanel'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'
import {StatusTag} from './AgentRunsPage'

type VisibleToolEvent = Readonly<{toolKey: string; version: number; state: ToolEventState;
  accounting: 'PENDING' | 'SETTLED' | null}>
type VisibleEvent = Readonly<{eventId: string; sequence: number; type: string; author: string | null;
  occurredAt: string; summary: string; completed: boolean; tool?: VisibleToolEvent | null}>

const TOOL_STATES = {
  REQUESTED: '已记录请求', PREPARED: '已记录准备', DISPATCHING: '已记录派发中',
  AWAITING_APPROVAL: '等待审批', SUCCEEDED: '已报告成功', REJECTED: '已报告拒绝',
  FAILED_KNOWN: '已报告失败', UNKNOWN: '结果未知，需核对', UNAVAILABLE: '工具结果暂不可用',
} as const
type ToolEventState = keyof typeof TOOL_STATES

const TOOL_STATES_EN: Record<ToolEventState, string> = {
  REQUESTED: 'Requested',
  PREPARED: 'Prepared',
  DISPATCHING: 'Dispatching',
  AWAITING_APPROVAL: 'Awaiting Approval',
  SUCCEEDED: 'Reported Succeeded',
  REJECTED: 'Reported Rejected',
  FAILED_KNOWN: 'Reported Failed',
  UNKNOWN: 'Outcome Unknown, Review Required',
  UNAVAILABLE: 'Tool Result Unavailable',
}

const I18N = {
  'zh-CN': {
    breadcrumbRuns: '运行记录',
    breadcrumbDetail: '详情',
    title: '运行详情',
    refreshRun: '刷新运行',
    refresh: '刷新',
    retryCancel: '重试取消请求',
    cancelRun: '取消运行',
    loadingRun: '正在读取运行',
    errServiceUnavailable: '运行服务暂时不可用，请稍后刷新。',
    errNotFound: '运行不存在，或当前身份无权查看。',
    errLoadFailed: '无法读取运行，请检查连接后重试。',
    errInvalidId: '运行标识无效。',
    errCursorExpired: '部分历史事件已过期，可重新读取事件记录。',
    errEventsFailed: '无法读取事件记录，可点击重试。',
    cancelDone: '运行已取消。',
    cancelAccepted: '取消请求已记录，正在等待执行停止。',
    cancelRejected: '取消未被接受，运行可能已经结束。',
    refreshNoticeFailed: '状态更新暂时不可用，可手动刷新。',
    cancelRevisionConflict: '运行状态已变化，请刷新后再决定是否取消。',
    cancelUnknown: '取消结果暂时未知，可重试同一请求或刷新状态。',
    cancelNoCrypto: '当前环境无法生成安全的请求标识。',
    cancelReason: '用户请求取消',
    retryEvents: '重试读取事件',
    continueEvents: '继续读取事件',
    readEvents: '读取事件记录',
    descStatus: '状态',
    descDefinition: 'Agent 定义',
    descVersion: '定义版本',
    descRunId: '运行 ID',
    descCreatedAt: '创建时间',
    descAttempt: '执行次数',
    waitReasonAlert: '等待或核对原因：{reason}',
    outputCardTitle: '执行输出',
    unknownSideEffect: '外部操作结果待核对，请勿直接重复执行。',
    runErrorAlert: '运行错误：{code}',
    usageTitle: '用量与费用',
    usageKind: '用量口径',
    usageActual: '已报告实测',
    usageEstimated: '已报告估算',
    usageUnknown: '用量未知',
    inputTokens: '输入 Token',
    outputTokens: '输出 Token',
    totalTokens: '总 Token',
    unknownValue: '未知',
    costLabel: '费用',
    costUnverifiable: '暂无可核验金额',
    costUnknown: '费用未知',
    noOutput: '暂无输出',
    eventsCardTitle: '事件记录',
    noEvents: '暂无事件',
    clickToReadEvents: '点击读取事件记录',
    toolEventTitle: '工具事件',
    toolTimeUnverified: '工具事件时间未验证',
    toolDetailUnverified: '工具事件详情未验证',
    versionLabel: ' 版本 {version} ',
    accountingSettled: '记账已结算',
    accountingPending: '记账待确认',
    recentEventsCap: '仅展示最近 200 条事件。',
    recoveryTitle: '恢复证据',
    recoveryBtn: '读取恢复证据',
    recoverySource: '来源：Agent 运行账本与本地工具证据',
    recoveryConflict: '运行账本与工具证据不一致，需要人工核对。',
    recoveryNotFound: '当前无法读取该运行的恢复证据。',
    recoveryFailed: '暂时无法读取恢复证据。',
    recObservedAt: '观察时间',
    recLifecycle: '运行状态',
    recReason: '记录原因',
    recEffect: '副作用记录',
    recCoverage: '工具证据覆盖',
    recDispatching: '工具派发中',
    recUnknown: '工具结果未知',
    recUnresolved: '写入结果待核对',
    recLocalReceipt: '本地工具回执',
    flagUnconfirmed: '未能确认',
    flagObserved: '已观察到',
    flagNotObserved: '未观察到',
    tabOverview: '概览与事件',
    tabContext: '上下文',
  },
  'en-US': {
    breadcrumbRuns: 'Agent Runs',
    breadcrumbDetail: 'Details',
    title: 'Run Details',
    refreshRun: 'Refresh Run',
    refresh: 'Refresh',
    retryCancel: 'Retry Cancellation',
    cancelRun: 'Cancel Run',
    loadingRun: 'Loading run details',
    errServiceUnavailable: 'Run service is temporarily unavailable. Please refresh later.',
    errNotFound: 'Run does not exist or current identity cannot view it.',
    errLoadFailed: 'Unable to load run. Check connection and retry.',
    errInvalidId: 'Invalid run ID.',
    errCursorExpired: 'Some historical events have expired. Read events again to reload.',
    errEventsFailed: 'Unable to read event log. Click to retry.',
    cancelDone: 'Run cancelled.',
    cancelAccepted: 'Cancellation requested; waiting for execution to stop.',
    cancelRejected: 'Cancellation was not accepted; the run may have already finished.',
    refreshNoticeFailed: 'Status update is temporarily unavailable. You can refresh manually.',
    cancelRevisionConflict: 'Run state changed. Refresh before deciding whether to cancel.',
    cancelUnknown: 'Cancellation outcome is unknown. Retry the same request or refresh status.',
    cancelNoCrypto: 'Unable to generate a secure request ID in this environment.',
    cancelReason: 'Cancelled by user request',
    retryEvents: 'Retry Reading Events',
    continueEvents: 'Continue Reading Events',
    readEvents: 'Read Event Log',
    descStatus: 'Status',
    descDefinition: 'Agent Definition',
    descVersion: 'Definition Version',
    descRunId: 'Run ID',
    descCreatedAt: 'Created At',
    descAttempt: 'Attempt',
    waitReasonAlert: 'Wait or review reason: {reason}',
    outputCardTitle: 'Execution Output',
    unknownSideEffect: 'External side-effect outcome requires verification. Do not blindly retry.',
    runErrorAlert: 'Run error: {code}',
    usageTitle: 'Usage & Cost',
    usageKind: 'Usage Basis',
    usageActual: 'Reported Actual',
    usageEstimated: 'Reported Estimated',
    usageUnknown: 'Usage Unknown',
    inputTokens: 'Input Tokens',
    outputTokens: 'Output Tokens',
    totalTokens: 'Total Tokens',
    unknownValue: 'Unknown',
    costLabel: 'Cost',
    costUnverifiable: 'No verifiable amount',
    costUnknown: 'Cost Unknown',
    noOutput: 'No output',
    eventsCardTitle: 'Event Log',
    noEvents: 'No events',
    clickToReadEvents: 'Click to read event log',
    toolEventTitle: 'Tool Event',
    toolTimeUnverified: 'Tool event timestamp unverified',
    toolDetailUnverified: 'Tool event details unverified',
    versionLabel: ' v{version} ',
    accountingSettled: 'Accounting settled',
    accountingPending: 'Accounting pending',
    recentEventsCap: 'Showing only the latest 200 events.',
    recoveryTitle: 'Recovery Evidence',
    recoveryBtn: 'Load Recovery Evidence',
    recoverySource: 'Source: Agent run ledger and local tool evidence',
    recoveryConflict: 'Run ledger and tool evidence conflict; manual review is required.',
    recoveryNotFound: 'Unable to load recovery evidence for this run.',
    recoveryFailed: 'Temporarily unable to load recovery evidence.',
    recObservedAt: 'Observed At',
    recLifecycle: 'Run Lifecycle',
    recReason: 'Recorded Reason',
    recEffect: 'Side-Effect Record',
    recCoverage: 'Tool Evidence Coverage',
    recDispatching: 'Tool Dispatching',
    recUnknown: 'Unknown Tool Result',
    recUnresolved: 'Unresolved Write',
    recLocalReceipt: 'Local Tool Receipt',
    flagUnconfirmed: 'Unconfirmed',
    flagObserved: 'Observed',
    flagNotObserved: 'Not Observed',
    tabOverview: 'Overview & Events',
    tabContext: 'Context',
  },
} as const satisfies BilingualDictionary

const TOOL_FIELDS = ['toolRef', 'hostInvocationId', 'state', 'dispatchEpoch', 'accountingState', 'errorCode']
const TOOL_KEY = /^[A-Za-z][A-Za-z0-9_.:-]{0,127}(?![\s\S])/
const TOOL_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?![\s\S])/
const TOOL_HASH = /^[0-9a-f]{64}(?![\s\S])/
const TOOL_ERROR = /^[A-Z][A-Z0-9_]{0,63}(?![\s\S])/

export default function AgentRunDetailPage() {
  const {runId = ''} = useParams()
  const {authorization} = useAuth('agent')
  if (!authorization) return null
  const identity = authorization.identity
  return <AgentRunDetailContent key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject, authorization.binding.requestEpoch, runId])}
    runId={runId} identity={identity} />
}

function AgentRunDetailContent({runId, identity}: {runId: string; identity: PublicOAuthIdentity}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const detailTab = searchParams.get('tab') === 'context' ? 'context' : 'overview'
  const {embedded, active, activeTabKey} = useEmbeddedWorkbench()
  const {isEn, t} = useTianjiPageI18n('runDetail', I18N)
  const tRef = useRef(t)
  useEffect(() => { tRef.current = t }, [t])
  const tenant = identity.tenantId
  const {allows} = useAuth()
  const [run, setRun] = useState<AgentRun>()
  const [result, setResult] = useState<AgentResult>()
  const [events, setEvents] = useState<VisibleEvent[]>([])
  const [partials, setPartials] = useState<Map<string, string>>(new Map())
  const [readingEvents, setReadingEvents] = useState(false)
  const [eventsRead, setEventsRead] = useState(false)
  const [eventNotice, setEventNotice] = useState<string>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [reload, setReload] = useState(0)
  const [cancelPending, setCancelPending] = useState<CancelCommand>()
  const [cancelling, setCancelling] = useState(false)
  const [cancelMessage, setCancelMessage] = useState<string>()
  const mutation = useRef<AbortController | null>(null)
  const refreshSequence = useRef(0)
  const seenSequences = useRef(new Set<number>())
  const lifetime = useRef<AbortController | null>(null)
  const eventRequest = useRef<AbortController | null>(null)

  useWorkbenchLeaveGuard(activeTabKey ?? `tianji:run:${runId}`, {
    dirty: false,
    pendingMutation: cancelling,
  })

  const refresh = useCallback(async (signal: AbortSignal) => {
    const serial = ++refreshSequence.current
    const current = await agentApi.get(tenant, runId, signal)
    if (signal.aborted || serial !== refreshSequence.current) return
    setRun(current)
    if (isTerminal(current.status)) {
      const value = await agentApi.result(tenant, runId, signal)
      if (!signal.aborted && serial === refreshSequence.current) setResult(value)
    }
  }, [runId, tenant])

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    if (!isRunId(runId)) return () => controller.abort()
    // Avoid starting a request during React's development effect replay.
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void refresh(controller.signal).catch(failure => {
        if (controller.signal.aborted || isAbort(failure)) return
        if (failure instanceof ApiError && failure.status === 503) setError(tRef.current('errServiceUnavailable'))
        else if (failure instanceof ApiError && failure.status === 404) setError(tRef.current('errNotFound'))
        else setError(tRef.current('errLoadFailed'))
      })
    })
    return () => {
      controller.abort()
      mutation.current?.abort()
      refreshSequence.current += 1
      if (lifetime.current === controller) lifetime.current = null
    }
  }, [runId, refresh, reload])

  useEffect(() => () => {
    const request = eventRequest.current
    eventRequest.current = null
    request?.abort()
  }, [active])

  const readEvents = async () => {
    if (eventRequest.current || !run || !active) return
    const controller = new AbortController()
    eventRequest.current = controller
    setReadingEvents(true)
    setEventsRead(true)
    setEventNotice(undefined)
    let checkpoint: Awaited<ReturnType<typeof openAgentEventCheckpoint>> | undefined
    try {
      checkpoint = await openAgentEventCheckpoint(identity, runId)
      controller.signal.throwIfAborted()
      await observeAgentRun({tenantId: tenant, runId, afterSequence: checkpoint.read(), signal: controller.signal,
        singleConnection: true, onState: () => {},
        onEvent: event => {
          if (controller.signal.aborted) return
          checkpoint?.advance(event.sequence)
          if (seenSequences.current.has(event.sequence)) return
          seenSequences.current.add(event.sequence)
          setEvents(previous => [...previous, visible(event)].slice(-200))
          if ((event.type === 'TEXT_DELTA' || event.type === 'AGENT_OUTPUT') && typeof event.payload.text === 'string') {
            const author = event.author ?? 'Agent'
            setPartials(previous => {
              if (!previous.has(author) && previous.size >= 8) return previous
              const next = new Map(previous)
              const text = event.payload.text as string
              const combined = event.type === 'AGENT_OUTPUT' ? text : (next.get(author) ?? '') + text
              next.set(author, combined.slice(-8_000))
              return next
            })
          }
        },
      })
    } catch (failure) {
      if (controller.signal.aborted || isAbort(failure)) return
      if (failure instanceof AgentStreamError && failure.code === 'AUTH_CHANGED') return
      if (failure instanceof AgentStreamError && failure.code === 'CURSOR_EXPIRED') {
        checkpoint?.clear()
        setEventNotice(tRef.current('errCursorExpired'))
      } else {
        setEventNotice(tRef.current('errEventsFailed'))
      }
    } finally {
      if (eventRequest.current === controller || eventRequest.current === null) {
        eventRequest.current = null
        setReadingEvents(false)
      }
    }
  }

  const sendCancellation = async (command: CancelCommand) => {
    if (mutation.current) return
    const controller = new AbortController()
    mutation.current = controller
    setCancelling(true)
    setCancelMessage(undefined)
    try {
      const response = await agentApi.cancel(tenant, command, controller.signal)
      if (controller.signal.aborted) return
      setCancelPending(undefined)
      setRun(current => current && response.revision >= current.revision
        ? {...current, status: response.status, revision: response.revision,
          cancelRequested: response.accepted || current.cancelRequested}
        : current)
      setCancelMessage(response.accepted
        ? response.status === 'CANCELLED' ? tRef.current('cancelDone') : tRef.current('cancelAccepted')
        : tRef.current('cancelRejected'))
      if (lifetime.current) {
        const signal = lifetime.current.signal
        void refresh(signal).catch(failure => {
          if (!signal.aborted && !isAbort(failure)) setNotice(tRef.current('refreshNoticeFailed'))
        })
      }
    } catch (failure) {
      if (controller.signal.aborted || isAbort(failure)) return
      if (failure instanceof ApiError && failure.code === 'TIANJI_REVISION_CONFLICT') {
        setCancelPending(undefined)
        setCancelMessage(tRef.current('cancelRevisionConflict'))
        if (lifetime.current) void refresh(lifetime.current.signal).catch(() => {})
      } else {
        setCancelPending(command)
        setCancelMessage(tRef.current('cancelUnknown'))
      }
    } finally {
      if (mutation.current === controller) mutation.current = null
      if (!controller.signal.aborted) setCancelling(false)
    }
  }

  const cancel = () => {
    if (!run || run.runId !== runId || cancelling || mutation.current) return
    if (cancelPending) { void sendCancellation(cancelPending); return }
    if (!globalThis.crypto?.randomUUID) { setCancelMessage(t('cancelNoCrypto')); return }
    const command: CancelCommand = {runId, commandId: crypto.randomUUID(), expectedRevision: run.revision, reason: t('cancelReason')}
    setCancelPending(command)
    void sendCancellation(command)
  }

  const reloadDetails = () => {
    setRun(undefined)
    setResult(undefined)
    setError(undefined)
    setNotice(undefined)
    setReload(value => value + 1)
  }
  const displayError = isRunId(runId) ? error : t('errInvalidId')
  const eventAction = eventNotice ? t('retryEvents') : eventsRead ? t('continueEvents') : t('readEvents')
  const toolStateLabels = isEn ? TOOL_STATES_EN : TOOL_STATES

  return <section aria-labelledby={embedded ? undefined : 'detail-title'} aria-label={embedded ? t('title') : undefined} className="page-stack">
    <div className="page-heading">
      {!embedded && (
        <div><Typography.Text type="secondary"><Link to="/runs">{t('breadcrumbRuns')}</Link> / {t('breadcrumbDetail')}</Typography.Text>
          <Typography.Title id="detail-title" level={2}>{t('title')}</Typography.Title></div>
      )}
      <Space><Button onClick={reloadDetails} aria-label={t('refreshRun')} disabled={cancelling || (!run && !displayError)}>{t('refresh')}</Button>
        {run && run.runId === runId && !isTerminal(run.status) && allows('tianji.button.runDetail.cancel') &&
          <Button danger onClick={cancel} loading={cancelling} disabled={run.cancelRequested && !cancelPending}>
            {cancelPending && cancelMessage ? t('retryCancel') : t('cancelRun')}
          </Button>}</Space>
    </div>
    {displayError && detailTab !== 'context' && <Alert type="error" showIcon message={displayError} />}
    {notice && <Alert type="warning" showIcon message={notice} />}
    {cancelMessage && <Alert type="info" showIcon message={cancelMessage} />}
    {!run && !displayError && <Spin description={t('loadingRun')} />}
    {!run && displayError && detailTab === 'context' && isRunId(runId) && (
      <RunContextObservabilityPanel key={reload} runId={runId} tenant={tenant} active={active} />
    )}
    {run && run.runId === runId && <>
      <Card variant="borderless" className="surface-card">
        <Descriptions column={{xs: 1, sm: 2, lg: 3}} items={[
          {key: 'status', label: t('descStatus'), children: <StatusTag status={run.status} />},
          {key: 'definition', label: t('descDefinition'), children: run.definitionKey},
          {key: 'version', label: t('descVersion'), children: run.definitionVersion},
          {key: 'id', label: t('descRunId'), children: <Typography.Text copyable>{run.runId}</Typography.Text>},
          {key: 'created', label: t('descCreatedAt'), children: new Date(run.createdAt).toLocaleString()},
          {key: 'attempt', label: t('descAttempt'), children: run.attempt},
        ]} />
        {run.waitReason && <Alert type="warning" showIcon message={t('waitReasonAlert', {reason: run.waitReason})} />}
        {run.cancelRequested && !isTerminal(run.status) && <Alert type="info" showIcon message={t('cancelAccepted')} />}
      </Card>
      <Tabs
        activeKey={detailTab}
        onChange={nextKey => {
          const next = new URLSearchParams(searchParams)
          if (nextKey === 'context') next.set('tab', 'context')
          else next.delete('tab')
          setSearchParams(next, {replace: true})
        }}
        items={[
          {
            key: 'overview',
            label: t('tabOverview'),
            children: (
              <div className="page-stack">
                {allows('tianji.page.runDetail') && <RecoveryEvidenceCard key={reload} runId={runId} tenant={tenant} />}
                <div className="detail-grid">
                  <Card title={t('outputCardTitle')} variant="borderless" className="surface-card">
                    {result?.sideEffectOutcome === 'UNKNOWN' && <Alert type="warning" showIcon message={t('unknownSideEffect')} className="form-alert" />}
                    {result?.errorCode && <Alert type="error" showIcon message={t('runErrorAlert', {code: result.errorCode})} className="form-alert" />}
                    {result ? <>
                      <pre className="output-text">{formatOutput(result.output)}</pre>
                      {isTerminal(run.status) && isTerminal(result.status) && result.runId === run.runId &&
                        <Descriptions title={t('usageTitle')} column={{xs: 1, sm: 2}} items={[
                          {key: 'usage-kind', label: t('usageKind'), children: result.usage?.kind === 'ACTUAL' ? t('usageActual')
                            : result.usage?.kind === 'ESTIMATED' ? t('usageEstimated') : t('usageUnknown')},
                          {key: 'input-tokens', label: t('inputTokens'), children: result.usage?.inputTokens ?? t('unknownValue')},
                          {key: 'output-tokens', label: t('outputTokens'), children: result.usage?.outputTokens ?? t('unknownValue')},
                          {key: 'total-tokens', label: t('totalTokens'), children: result.usage?.totalTokens ?? t('unknownValue')},
                          {key: 'cost', label: t('costLabel'), children: result.usage?.costReported ? t('costUnverifiable') : t('costUnknown')},
                        ]} />}
                    </> : partials.size ? [...partials].map(([author, text]) => <div key={author} className="partial-output">
                        <Typography.Text strong>{author}</Typography.Text><pre className="output-text">{text}</pre></div>)
                        : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noOutput')} />}
                  </Card>
                  <Card title={t('eventsCardTitle')} extra={<Button onClick={() => void readEvents()} aria-label={eventAction} loading={readingEvents} disabled={!active || readingEvents}>
                    {eventAction}
                  </Button>} variant="borderless" className="surface-card">
                    {eventNotice && <Alert type="warning" showIcon title={eventNotice} />}
                    {events.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={eventsRead ? t('noEvents') : t('clickToReadEvents')} />
                      : <ol className="event-list">{events.map(event => <li key={event.sequence}>
                        <div><Typography.Text strong>#{event.sequence} {event.tool === undefined ? event.type : t('toolEventTitle')}</Typography.Text>
                          {event.author && <Typography.Text type="secondary"> · {event.author}</Typography.Text>}</div>
                        {event.tool === undefined ? <>
                          <Typography.Text type="secondary">{new Date(event.occurredAt).toLocaleTimeString()}</Typography.Text>
                          {event.summary && <pre className="event-summary">{event.summary}</pre>}
                        </> : <>
                          {isProcessCorrelationUtc(event.occurredAt)
                            ? <Typography.Text type="secondary"><time dateTime={event.occurredAt}>{event.occurredAt} UTC</time></Typography.Text>
                            : <Typography.Text type="secondary">{t('toolTimeUnverified')}</Typography.Text>}
                          {event.tool === null ? <div>{t('toolDetailUnverified')}</div> : <div>
                            <Typography.Text code>{event.tool.toolKey}</Typography.Text>
                            <Typography.Text>{t('versionLabel', {version: event.tool.version})}</Typography.Text>
                            <Tag>{toolStateLabels[event.tool.state]}</Tag>
                            {event.tool.accounting !== null && <Typography.Text type="secondary">
                              {event.tool.accounting === 'SETTLED' ? t('accountingSettled') : t('accountingPending')}
                            </Typography.Text>}
                          </div>}
                        </>}
                      </li>)}</ol>}
                    {events.length >= 200 && <Typography.Text type="secondary">{t('recentEventsCap')}</Typography.Text>}
                  </Card>
                </div>
              </div>
            ),
          },
          {
            key: 'context',
            label: t('tabContext'),
            children: <RunContextObservabilityPanel key={reload} runId={runId} tenant={tenant} active={active} />,
          },
        ]}
      />
    </>}
  </section>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isToolState = (state: unknown): state is ToolEventState =>
  typeof state === 'string' && Object.hasOwn(TOOL_STATES, state)

function toolEvidence(event: AgentEvent): VisibleToolEvent | null {
  if (event.type !== 'TOOL_STARTED' && event.type !== 'TOOL_FINISHED') return null
  const payload = event.payload
  if (!Object.keys(payload).every(key => TOOL_FIELDS.includes(key))
      || !['toolRef', 'hostInvocationId', 'state'].every(key => Object.hasOwn(payload, key))) return null
  const {toolRef, hostInvocationId, state, dispatchEpoch, accountingState, errorCode} = payload
  if (!isRecord(toolRef) || Object.keys(toolRef).length !== 3
      || !['key', 'version', 'contentSha256'].every(key => Object.hasOwn(toolRef, key))
      || typeof toolRef.key !== 'string' || !TOOL_KEY.test(toolRef.key)
      || typeof toolRef.version !== 'number' || !Number.isSafeInteger(toolRef.version) || toolRef.version < 1
      || typeof toolRef.contentSha256 !== 'string' || !TOOL_HASH.test(toolRef.contentSha256)
      || typeof hostInvocationId !== 'string' || !TOOL_UUID.test(hostInvocationId) || !isToolState(state)) return null

  const hasEpoch = Object.hasOwn(payload, 'dispatchEpoch')
  const hasAccounting = Object.hasOwn(payload, 'accountingState')
  const hasError = Object.hasOwn(payload, 'errorCode')
  const accounting = accountingState === 'PENDING' || accountingState === 'SETTLED' ? accountingState : null
  if ((hasEpoch && (typeof dispatchEpoch !== 'number' || !Number.isSafeInteger(dispatchEpoch) || dispatchEpoch < 0))
      || (hasAccounting && accounting === null)
      || (hasError && (typeof errorCode !== 'string' || !TOOL_ERROR.test(errorCode)))) return null

  if (event.type === 'TOOL_STARTED') {
    if (state !== 'REQUESTED' || dispatchEpoch !== 0 || hasAccounting || hasError) return null
  } else if (state === 'UNAVAILABLE') {
    if (hasEpoch || hasAccounting || !hasError) return null
  } else if (state === 'AWAITING_APPROVAL') {
    if (dispatchEpoch !== 0 || accounting !== 'PENDING' || hasError) return null
  } else {
    const terminal = state === 'SUCCEEDED' || state === 'REJECTED' || state === 'FAILED_KNOWN'
    if (state === 'REQUESTED' || accounting === null || (!hasEpoch && !terminal)) return null
  }
  return {toolKey: toolRef.key, version: toolRef.version, state, accounting}
}

const recoveryLifecycleLabelsZh: Record<RecoveryDisposition['lifecycle'], string> = {
  QUEUED: '排队中', ACTIVE: '执行中', STALLED: '需要核对', TERMINAL: '已记录终态', UNVERIFIED: '未核验',
}
const recoveryLifecycleLabelsEn: Record<RecoveryDisposition['lifecycle'], string> = {
  QUEUED: 'Queued', ACTIVE: 'Active', STALLED: 'Review Required', TERMINAL: 'Terminal Recorded', UNVERIFIED: 'Unverified',
}
const recoveryReasonLabelsZh: Record<RecoveryDisposition['reason'], string> = {
  QUEUE_DISCOVERY: '等待调度发现', CURRENT_LEASE: '当前租约有效', CANCEL_REQUESTED: '已记录取消请求',
  DEADLINE_DUE: '运行截止时间已到', LEASE_MISSING: '未找到当前租约', LEASE_EXPIRED: '运行租约已过期',
  AUTHORIZATION_DENIED: '运行授权被拒绝', AUTHORIZATION_UNAVAILABLE: '运行授权不可用',
  FENCE_UNVERIFIED: '执行边界未核验', SUSPENSION_UNVERIFIED: '暂停原因未核验',
  LEGACY_WAIT_UNVERIFIED: '既有等待状态未核验', TERMINAL_RECORDED: '已记录终态',
  SOURCE_UNAVAILABLE: '恢复证据源不可用',
}
const recoveryReasonLabelsEn: Record<RecoveryDisposition['reason'], string> = {
  QUEUE_DISCOVERY: 'Awaiting queue discovery', CURRENT_LEASE: 'Current lease valid', CANCEL_REQUESTED: 'Cancellation requested',
  DEADLINE_DUE: 'Run deadline reached', LEASE_MISSING: 'No active lease found', LEASE_EXPIRED: 'Run lease expired',
  AUTHORIZATION_DENIED: 'Run authorization denied', AUTHORIZATION_UNAVAILABLE: 'Run authorization unavailable',
  FENCE_UNVERIFIED: 'Execution fence unverified', SUSPENSION_UNVERIFIED: 'Suspension reason unverified',
  LEGACY_WAIT_UNVERIFIED: 'Legacy wait state unverified', TERMINAL_RECORDED: 'Terminal state recorded',
  SOURCE_UNAVAILABLE: 'Recovery evidence source unavailable',
}
const recoveryEffectLabelsZh: Record<RecoveryDisposition['agentEffect'], string> = {
  RECORDED_NONE: '运行账本记录为无', RECORDED_CONFIRMED: '运行账本记录为已确认',
  UNKNOWN: '结果未知，需核对', UNVERIFIED: '未核验',
}
const recoveryEffectLabelsEn: Record<RecoveryDisposition['agentEffect'], string> = {
  RECORDED_NONE: 'Ledger recorded none', RECORDED_CONFIRMED: 'Ledger recorded confirmed',
  UNKNOWN: 'Outcome unknown, review required', UNVERIFIED: 'Unverified',
}
const recoveryCoverageLabelsZh: Record<RecoveryDisposition['toolEvidence']['coverage'], string> = {
  COMPLETE: '本地工具证据已读完', TRUNCATED: '本地工具证据已截断', UNAVAILABLE: '本地工具证据不可用',
}
const recoveryCoverageLabelsEn: Record<RecoveryDisposition['toolEvidence']['coverage'], string> = {
  COMPLETE: 'Local tool evidence complete', TRUNCATED: 'Local tool evidence truncated', UNAVAILABLE: 'Local tool evidence unavailable',
}

function RecoveryEvidenceCard({runId, tenant}: {runId: string; tenant: string}) {
  const {isEn, t} = useTianjiPageI18n('runDetail', I18N)
  const pending = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(false)
  const [evidence, setEvidence] = useState<RecoveryDisposition>()
  const [error, setError] = useState<string>()

  useEffect(() => () => pending.current?.abort(), [])

  const recoveryLifecycleLabels = useMemo(() => (isEn ? recoveryLifecycleLabelsEn : recoveryLifecycleLabelsZh), [isEn])
  const recoveryReasonLabels = useMemo(() => (isEn ? recoveryReasonLabelsEn : recoveryReasonLabelsZh), [isEn])
  const recoveryEffectLabels = useMemo(() => (isEn ? recoveryEffectLabelsEn : recoveryEffectLabelsZh), [isEn])
  const recoveryCoverageLabels = useMemo(() => (isEn ? recoveryCoverageLabelsEn : recoveryCoverageLabelsZh), [isEn])
  const evidenceFlag = (value: boolean | null) => value === null ? t('flagUnconfirmed') : value ? t('flagObserved') : t('flagNotObserved')

  const load = async () => {
    if (pending.current) return
    const request = new AbortController()
    pending.current = request
    setLoading(true)
    setEvidence(undefined)
    setError(undefined)
    try {
      const result = await agentRecoveryApi.get(tenant, runId, request.signal)
      if (!request.signal.aborted) setEvidence(result)
    } catch (failure) {
      if (request.signal.aborted || isAbort(failure)) return
      setError(failure instanceof ApiError && failure.status === 404
        ? t('recoveryNotFound') : t('recoveryFailed'))
    } finally {
      if (pending.current === request) pending.current = null
      if (!request.signal.aborted) setLoading(false)
    }
  }

  return <Card title={t('recoveryTitle')} variant="borderless" className="surface-card">
    <Button onClick={() => void load()} loading={loading} disabled={loading}>{t('recoveryBtn')}</Button>
    {error && <Alert type="warning" showIcon message={error} />}
    {evidence && <>
      <Typography.Paragraph type="secondary">{t('recoverySource')}</Typography.Paragraph>
      {evidence.evidenceConflict && <Alert type="warning" showIcon
        message={t('recoveryConflict')} />}
      <Descriptions column={{xs: 1, sm: 2, lg: 3}} items={[
        {key: 'time', label: t('recObservedAt'), children: <time dateTime={evidence.observedAt}>{evidence.observedAt} UTC</time>},
        {key: 'lifecycle', label: t('recLifecycle'), children: recoveryLifecycleLabels[evidence.lifecycle]},
        {key: 'reason', label: t('recReason'), children: recoveryReasonLabels[evidence.reason]},
        {key: 'effect', label: t('recEffect'), children: recoveryEffectLabels[evidence.agentEffect]},
        {key: 'coverage', label: t('recCoverage'), children: recoveryCoverageLabels[evidence.toolEvidence.coverage]},
        {key: 'dispatching', label: t('recDispatching'), children: evidenceFlag(evidence.toolEvidence.hasDispatching)},
        {key: 'unknown', label: t('recUnknown'), children: evidenceFlag(evidence.toolEvidence.hasUnknownResult)},
        {key: 'unresolved', label: t('recUnresolved'), children: evidenceFlag(evidence.toolEvidence.hasUnresolvedWrite)},
        {key: 'receipt', label: t('recLocalReceipt'), children: evidenceFlag(evidence.toolEvidence.hasLocalReceipt)},
      ]} />
    </>}
  </Card>
}

const visible = (event: AgentEvent): VisibleEvent => {
  if (event.type.startsWith('TOOL_')) {
    return {eventId: event.eventId, sequence: event.sequence, type: event.type, author: null,
      occurredAt: event.occurredAt, completed: false, summary: '', tool: toolEvidence(event)}
  }
  const raw = typeof event.payload.text === 'string' ? event.payload.text : JSON.stringify(event.payload)
  return {eventId: event.eventId, sequence: event.sequence, type: event.type, author: event.author, occurredAt: event.occurredAt, completed: event.type === 'RUN_STATUS_CHANGED' && event.payload.status === 'COMPLETED',
    summary: raw.length > 2048 ? `${raw.slice(0, 2048)}…` : raw === '{}' ? '' : raw}
}
const formatOutput = (output: Readonly<Record<string, unknown>>): string =>
  typeof output.text === 'string' ? output.text : JSON.stringify(output, null, 2)
const isAbort = (failure: unknown): boolean => failure instanceof DOMException && failure.name === 'AbortError'
