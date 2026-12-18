import {ApiError, WorkspaceList, WorkspaceTable, type WorkspaceTableColumn} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {allowsSnapshotRequirement} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {Alert, Button, Descriptions, Empty, Input, Modal, Space, Tag, Typography} from 'antd'
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {isRunId} from '../api/agent'
import {processAutomationApi, type NodeExecutionDTO, type NodeExecutionPageDTO, type NodeRetryCommand} from '../api/processAutomation'
import {gatewayAuth} from '../auth/gatewayAuth'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const PAGE = 'tianji.page.processInstance'
const RETRY = 'tianji.button.processNode.retry'
const KNOWN_RETRY_BLOCKS = new Set(['TIANJI_NODE_RETRY_BLOCKED', 'TIANJI_PROCESS_VERSION_CONFLICT'])
const EMPTY_CURSOR_TRAIL: readonly (string | undefined)[] = []
const DATA_READ = {mode: 'ALL', codes: ['TIANJI_PROCESS_DATA_READ']} as const
const DIAGNOSTIC_READ = {mode: 'ALL', codes: ['TIANJI_PROCESS_DIAGNOSTIC_READ']} as const
const TERMINAL = new Set<NodeExecutionDTO['state']>(['COMPLETED', 'FAILED', 'TIMED_OUT', 'CANCELLED'])

const I18N = {
  'zh-CN': {
    denied: '当前身份不能观察此流程实例。',
    heading: '节点执行',
    pinnedRelease: '执行版本固定为 {version}',
    staleTag: '实例观察结果可能已过期',
    loading: '正在读取节点执行记录',
    loadError: '暂时无法读取节点执行记录。',
    reloadNodes: '重新读取节点',
    empty: '暂无节点执行记录',
    colNode: '节点',
    colOccurrence: '发生序号',
    colAttempt: '尝试',
    colKind: '类型',
    colState: '状态',
    colStartedAt: '开始时间（UTC）',
    colDeadlineAt: '截止时间（UTC）',
    retryUnconfirmedTitle: '重试结果尚未确认',
    retryOriginalTarget: '原请求对应 {nodeId} · {occurrenceId} · 尝试 {attempt}',
    retrySameBtn: '使用同一请求重试',
    retryStateChangedTitle: '节点恢复状态已变化',
    reloadCurrentNode: '重新读取当前节点',
    selectedDetailAria: '所选节点执行详情',
    selectedHeading: '{nodeId} · {occurrenceId} · 尝试 {attempt}',
    descState: '执行状态',
    descKind: '类型',
    descVersion: '执行版本',
    descInputSha: '输入摘要',
    descOutputSchemaSha: '输出结构摘要',
    descSideEffect: '副作用状态',
    descErrorCode: '执行代码',
    descDeadline: '截止时间',
    nodeOutputTitle: '节点输出',
    noNodeOutput: '该节点没有已记录的输出。',
    noDataPerm: '无数据读取权限',
    nodeObsUnavailable: '节点观察结果暂不可用',
    noDataPermDesc: '当前身份可以查看节点状态和摘要，但不能读取节点输出。',
    staleOutputDesc: '重新读取实例并确认状态后，才可读取本次节点输出。',
    viewAgentRun: '查看 Agent 执行',
    linkedReceiptsTitle: '关联事件回执',
    unknownSideEffectAlert: '副作用结果未知，需核验后恢复',
    maxAttemptsReached: '已达到节点尝试次数上限。',
    retryNodeBtn: '重试节点',
    retryModalTitle: '安排节点重试',
    retryModalOk: '确认安排重试',
    retryModalCancel: '返回',
    retryModalWarning: '仅在业务副作用已核验后安排新尝试。截止时间不会延长流程期限。',
    retryModalStale: '节点执行状态或版本已变化，请返回并重新确认重试。',
    reasonLabel: '恢复原因',
    receiptRefLabel: '业务回执定位（可选）',
    receiptRefHint: '此定位仅供服务端查询核验，不代表副作用已成功。',
    errInvalidReason: '请填写有效的恢复原因和业务回执定位。',
    errNoNewAttempt: '服务端没有确认新的节点尝试，请使用原请求核验。',
    errRetryRejected: '服务端拒绝了本次恢复请求。请先重新读取当前节点状态，再决定是否使用修正后的回执定位重新安排。',
    errRetryUnknown: '重试结果尚未确认，请使用同一请求核验结果。',
    sideEffectNone: '无副作用',
    sideEffectConfirmed: '已确认',
    sideEffectUnknown: '未知',
    stateScheduled: '已安排',
    stateRunning: '运行中',
    stateWaiting: '等待中',
    stateResultAccepted: '已接收结果',
    stateWaitRecovery: '等待恢复核验',
    stateCompleted: '已完成',
    stateFailed: '失败',
    stateTimedOut: '已超时',
    stateCancelled: '已取消',
    kindHuman: '人工任务',
    kindService: '服务任务',
    kindRule: '规则',
    kindAgent: 'Agent',
    kindEventWait: '事件等待',
    kindTimer: '计时器',
    kindSubprocess: '子流程',
    kindLoop: '循环',
    kindMultiInstance: '多实例',
    kindAndJoin: '并行汇合',
  },
  'en-US': {
    denied: 'Current identity cannot observe this process instance.',
    heading: 'Node Executions',
    pinnedRelease: 'Pinned release version: {version}',
    staleTag: 'Instance observation may be stale',
    loading: 'Loading node executions',
    loadError: 'Temporarily unable to load node executions.',
    reloadNodes: 'Reload Nodes',
    empty: 'No node execution records',
    colNode: 'Node',
    colOccurrence: 'Occurrence',
    colAttempt: 'Attempt',
    colKind: 'Kind',
    colState: 'State',
    colStartedAt: 'Started At (UTC)',
    colDeadlineAt: 'Deadline (UTC)',
    retryUnconfirmedTitle: 'Retry Outcome Unconfirmed',
    retryOriginalTarget: 'Original request: {nodeId} · {occurrenceId} · Attempt {attempt}',
    retrySameBtn: 'Retry with Same Request',
    retryStateChangedTitle: 'Node Recovery State Changed',
    reloadCurrentNode: 'Reload Current Node',
    selectedDetailAria: 'Selected node execution details',
    selectedHeading: '{nodeId} · {occurrenceId} · Attempt {attempt}',
    descState: 'Execution State',
    descKind: 'Kind',
    descVersion: 'Version',
    descInputSha: 'Input Digest',
    descOutputSchemaSha: 'Output Schema Digest',
    descSideEffect: 'Side-Effect State',
    descErrorCode: 'Error Code',
    descDeadline: 'Deadline',
    nodeOutputTitle: 'Node Output',
    noNodeOutput: 'No recorded output for this node.',
    noDataPerm: 'No data read permission',
    nodeObsUnavailable: 'Node observation temporarily unavailable',
    noDataPermDesc: 'Current identity can view node status and digests, but cannot read node output.',
    staleOutputDesc: 'Reload the instance and confirm state before reading this node output.',
    viewAgentRun: 'View Agent Execution',
    linkedReceiptsTitle: 'Linked Event Receipts',
    unknownSideEffectAlert: 'Side-effect outcome is unknown; verify before recovery',
    maxAttemptsReached: 'Maximum node attempt limit reached.',
    retryNodeBtn: 'Retry Node',
    retryModalTitle: 'Schedule Node Retry',
    retryModalOk: 'Confirm Retry',
    retryModalCancel: 'Back',
    retryModalWarning: 'Schedule a new attempt only after verifying business side effects. Deadlines will not extend the process deadline.',
    retryModalStale: 'Node execution state or version changed. Go back and confirm again.',
    reasonLabel: 'Recovery Reason',
    receiptRefLabel: 'Business Receipt Ref (Optional)',
    receiptRefHint: 'Used only for server verification; does not imply side effect succeeded.',
    errInvalidReason: 'Please enter a valid recovery reason and business receipt reference.',
    errNoNewAttempt: 'Server did not confirm a new node attempt. Verify using the original request.',
    errRetryRejected: 'Server rejected this recovery request. Reload the current node state before rescheduling with a corrected receipt ref.',
    errRetryUnknown: 'Retry outcome is unconfirmed. Verify using the same request.',
    sideEffectNone: 'No side effect',
    sideEffectConfirmed: 'Confirmed',
    sideEffectUnknown: 'Unknown',
    stateScheduled: 'Scheduled',
    stateRunning: 'Running',
    stateWaiting: 'Waiting',
    stateResultAccepted: 'Result Accepted',
    stateWaitRecovery: 'Awaiting Recovery',
    stateCompleted: 'Completed',
    stateFailed: 'Failed',
    stateTimedOut: 'Timed Out',
    stateCancelled: 'Cancelled',
    kindHuman: 'Human Task',
    kindService: 'Service Task',
    kindRule: 'Rule',
    kindAgent: 'Agent',
    kindEventWait: 'Event Wait',
    kindTimer: 'Timer',
    kindSubprocess: 'Subprocess',
    kindLoop: 'Loop',
    kindMultiInstance: 'Multi-Instance',
    kindAndJoin: 'Parallel Join',
  },
} as const satisfies BilingualDictionary

export type ProcessNodeExecutionPanelProps = Readonly<{
  instanceId: string
  releaseVersion: string
  nodeId?: string
  occurrenceId?: string
  attempt?: number
  refreshToken: number
  stale?: boolean
  onRowsChange: (rows: readonly NodeExecutionDTO[]) => void
  onSelectionChange?: (selected?: NodeExecutionDTO) => void
  onUserSelection?: (selected: NodeExecutionDTO) => void
  onReceiptSelect?: (receiptId: string) => void
  onRefresh: () => void
}>

type PendingRetry = Readonly<{command: NodeRetryCommand; row: NodeExecutionDTO}>
type RetryState = 'idle' | 'sending' | 'unknown'
type CachedPage = Readonly<{refreshToken: number; nodeId?: string; readTrigger: number; cursor?: string; page: NodeExecutionPageDTO}>

function isDataReadable(authorization: ReturnType<typeof useAuth>['authorization']): boolean {
  return !!authorization && allowsSnapshotRequirement(authorization.snapshot, authorization.binding, DATA_READ)
}

function isDiagnosticReadable(authorization: ReturnType<typeof useAuth>['authorization']): boolean {
  return !!authorization && allowsSnapshotRequirement(authorization.snapshot, authorization.binding, DIAGNOSTIC_READ)
}

function selectionKey(row: NodeExecutionDTO): string {
  return [row.nodeId, row.occurrenceId, row.attempt].join('/')
}

function matchSelection(rows: readonly NodeExecutionDTO[], nodeId?: string, occurrenceId?: string,
                        attempt?: number): NodeExecutionDTO | undefined {
  if (!nodeId) return undefined
  const candidates = rows.filter(row => row.nodeId === nodeId
    && (occurrenceId === undefined || row.occurrenceId === occurrenceId)
    && (attempt === undefined || row.attempt === attempt))
  return candidates[0]
}

function redactNode(row: NodeExecutionDTO): NodeExecutionDTO {
  return {...row, errorCode: null, agentRunId: null, output: null, eventReceiptIds: [], availableActions: []}
}

function UtcTime({value}: {value: string}) {
  return <time dateTime={value} title={value}>{value} UTC</time>
}

export function ProcessNodeExecutionPanel(props: ProcessNodeExecutionPanelProps) {
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processNodeExecution', I18N)
  const canObserve = status === 'ready' && !!authorization && allows(PAGE)
  if (!canObserve || !authorization) return <Alert type="warning" showIcon message={t('denied')} />
  const {identity, binding} = authorization
  const key = JSON.stringify([identity.issuer, identity.subject, identity.tenantId, binding.requestEpoch,
    canObserve, props.instanceId, props.releaseVersion])
  return <NodeExecutionObservation key={key} {...props} tenant={identity.tenantId} epoch={binding.requestEpoch} />
}

function NodeExecutionObservation({
  instanceId, releaseVersion, nodeId, occurrenceId, attempt, refreshToken, stale = false,
  onRowsChange, onSelectionChange, onUserSelection, onReceiptSelect, onRefresh, tenant, epoch,
}: ProcessNodeExecutionPanelProps & {tenant: string; epoch: number}) {
  const {allows, authorization} = useAuth('process')
  const {t} = useTianjiPageI18n('processNodeExecution', I18N)
  const canRetryPermission = allows(PAGE) && allows(RETRY)
  const dataReadable = isDataReadable(authorization)
  const diagnosticReadable = isDiagnosticReadable(authorization) && allows('tianji.page.runDetail')
  const currentAllows = useRef(allows)
  const request = useRef<AbortController | null>(null)
  const retryRequest = useRef<AbortController | null>(null)
  const alive = useRef(false)
  const retryFence = useRef(false)
  const sequence = useRef(0)
  const selectedKeyRef = useRef<string | undefined>(undefined)
  const rowsCallback = useRef(onRowsChange)
  const selectionCallback = useRef(onSelectionChange)
  const userSelectionCallback = useRef(onUserSelection)
  const receiptCallback = useRef(onReceiptSelect)
  const refreshCallback = useRef(onRefresh)
  const pagesRef = useRef<readonly CachedPage[]>([])
  const [pages, setPages] = useState<readonly CachedPage[]>([])
  const [paging, setPaging] = useState<Readonly<{
    refreshToken: number; nodeId?: string; cursor?: string; previous: readonly (string | undefined)[]
  }>>({
    refreshToken, nodeId, previous: [],
  })
  const [readTrigger, setReadTrigger] = useState(0)
  const currentPaging = paging.refreshToken === refreshToken && paging.nodeId === nodeId
  const cursor = currentPaging ? paging.cursor : undefined
  const cursorTrail = currentPaging ? paging.previous : EMPTY_CURSOR_TRAIL
  const currentPage = pages.find(page => page.refreshToken === refreshToken && page.nodeId === nodeId
    && page.readTrigger === readTrigger
    && currentPageKey(refreshToken, nodeId, page.cursor, readTrigger)
      === currentPageKey(refreshToken, nodeId, cursor, readTrigger))
  const visibleRows = useMemo(() => [...cursorTrail, cursor].flatMap(pageCursor =>
    pages.find(page => page.refreshToken === refreshToken && page.nodeId === nodeId && page.readTrigger === readTrigger
      && currentPageKey(refreshToken, nodeId, page.cursor, readTrigger)
        === currentPageKey(refreshToken, nodeId, pageCursor, readTrigger))?.page.items ?? []),
  [cursor, cursorTrail, nodeId, pages, readTrigger, refreshToken])
  const nextCursor = currentPage?.page.nextCursor ?? null
  const activePageKey = currentPageKey(refreshToken, nodeId, cursor, readTrigger)
  const [errorPageKey, setErrorPageKey] = useState<string>()
  const pageState = errorPageKey === activePageKey ? 'error' : currentPage ? 'loaded' : 'loading'
  const [selectedKey, setSelectedKey] = useState<string>()
  const [retryTarget, setRetryTarget] = useState<Pick<NodeExecutionDTO, 'nodeExecutionRef' | 'version'>>()
  const [reason, setReason] = useState('')
  const [businessReceiptRef, setBusinessReceiptRef] = useState('')
  const [reasonError, setReasonError] = useState<string>()
  const [pendingRetry, setPendingRetry] = useState<PendingRetry>()
  const [retryState, setRetryState] = useState<RetryState>('idle')
  const [retryError, setRetryError] = useState<string>()
  const [retryNeedsRefresh, setRetryNeedsRefresh] = useState(false)

  const stateLabels: Record<NodeExecutionDTO['state'], string> = useMemo(() => ({
    SCHEDULED: t('stateScheduled'),
    RUNNING: t('stateRunning'),
    WAITING: t('stateWaiting'),
    RESULT_ACCEPTED: t('stateResultAccepted'),
    WAIT_RECOVERY: t('stateWaitRecovery'),
    COMPLETED: t('stateCompleted'),
    FAILED: t('stateFailed'),
    TIMED_OUT: t('stateTimedOut'),
    CANCELLED: t('stateCancelled'),
  }), [t])

  const kindLabels: Record<NodeExecutionDTO['kind'], string> = useMemo(() => ({
    HUMAN: t('kindHuman'),
    SERVICE: t('kindService'),
    RULE: t('kindRule'),
    AGENT: t('kindAgent'),
    EVENT_WAIT: t('kindEventWait'),
    TIMER: t('kindTimer'),
    SUBPROCESS: t('kindSubprocess'),
    LOOP: t('kindLoop'),
    MULTI_INSTANCE: t('kindMultiInstance'),
    AND_JOIN: t('kindAndJoin'),
  }), [t])

  const sideEffectLabel = (outcome: NodeExecutionDTO['sideEffectOutcome']): string => {
    switch (outcome) {
      case 'NONE': return t('sideEffectNone')
      case 'CONFIRMED': return t('sideEffectConfirmed')
      case 'UNKNOWN': return t('sideEffectUnknown')
    }
  }

  const outputText = (row: NodeExecutionDTO): string =>
    row.output === null ? t('noNodeOutput') : JSON.stringify(row.output, null, 2)

  const isCurrent = useCallback((controller: AbortController, current: number) =>
    alive.current && !controller.signal.aborted && gatewayAuth.context.epoch === epoch
      && sequence.current === current && currentAllows.current(PAGE), [epoch])

  useLayoutEffect(() => {
    rowsCallback.current([])
    selectionCallback.current?.(undefined)
    alive.current = true
    return () => {
      alive.current = false
      sequence.current += 1
      request.current?.abort()
      retryRequest.current?.abort()
      request.current = null
      retryRequest.current = null
    }
  }, [])
  useLayoutEffect(() => {
    pagesRef.current = pages
    rowsCallback.current = onRowsChange
    selectionCallback.current = onSelectionChange
    userSelectionCallback.current = onUserSelection
    receiptCallback.current = onReceiptSelect
    refreshCallback.current = onRefresh
    currentAllows.current = allows
  }, [allows, onRowsChange, onReceiptSelect, onRefresh, onSelectionChange, onUserSelection, pages])

  useEffect(() => {
    const key = currentPageKey(refreshToken, nodeId, cursor, readTrigger)
    if (pagesRef.current.some(page => page.refreshToken === refreshToken
        && page.nodeId === nodeId && page.readTrigger === readTrigger
        && currentPageKey(refreshToken, nodeId, page.cursor, readTrigger) === key)) return
    if (errorPageKey === key) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const current = ++sequence.current
    const query = {...(nodeId ? {nodeId} : {}), ...(cursor ? {cursor} : {}), limit: 100}
    void processAutomationApi.listNodeExecutions(tenant, instanceId, query, controller.signal).then(page => {
      if (!isCurrent(controller, current)) return
      if (page.releaseVersion !== releaseVersion) {
        setErrorPageKey(key)
        rowsCallback.current([])
        selectionCallback.current?.(undefined)
        return
      }
      const updatedPages = [...pagesRef.current.filter(entry => entry.refreshToken === refreshToken
        && entry.nodeId === nodeId && entry.readTrigger === readTrigger
        && currentPageKey(refreshToken, nodeId, entry.cursor, readTrigger) !== key),
      {refreshToken, nodeId, readTrigger, cursor, page}]
      pagesRef.current = updatedPages
      setPages(updatedPages)
      setErrorPageKey(undefined)
      setRetryNeedsRefresh(false)
      setRetryError(undefined)
      const rows = [...cursorTrail, cursor].flatMap(pageCursor =>
        updatedPages.find(entry => entry.refreshToken === refreshToken && entry.nodeId === nodeId
          && entry.readTrigger === readTrigger
          && currentPageKey(refreshToken, nodeId, entry.cursor, readTrigger)
            === currentPageKey(refreshToken, nodeId, pageCursor, readTrigger))
          ?.page.items ?? [])
      rowsCallback.current(rows)
      selectionCallback.current?.(matchSelection(rows, nodeId, occurrenceId, attempt)
        ?? rows.find(row => selectionKey(row) === selectedKeyRef.current))
    }).catch(failure => {
      if (!isCurrent(controller, current)) return
      setErrorPageKey(key)
      if (failure instanceof ApiError && failure.status === 503) {
        const safePages = pagesRef.current.filter(page => page.nodeId === nodeId)
          .map(page => ({...page, refreshToken, readTrigger,
            page: {...page.page, items: page.page.items.map(redactNode)}}))
        pagesRef.current = safePages
        setPages(safePages)
        const rows = [...cursorTrail, cursor].flatMap(pageCursor =>
          safePages.find(page => currentPageKey(refreshToken, nodeId, page.cursor, readTrigger)
            === currentPageKey(refreshToken, nodeId, pageCursor, readTrigger))?.page.items ?? [])
        rowsCallback.current(rows)
        selectionCallback.current?.(matchSelection(rows, nodeId, occurrenceId, attempt))
      } else {
        pagesRef.current = []
        setPages([])
        rowsCallback.current([])
        selectionCallback.current?.(undefined)
      }
    }).finally(() => {
      if (request.current === controller) request.current = null
    })
    return () => {
      controller.abort()
      if (request.current === controller) request.current = null
    }
  }, [attempt, cursor, cursorTrail, epoch, errorPageKey, instanceId, isCurrent, nodeId, readTrigger,
    occurrenceId, refreshToken, releaseVersion, tenant])

  useEffect(() => {
    selectionCallback.current?.(matchSelection(visibleRows, nodeId, occurrenceId, attempt)
      ?? visibleRows.find(row => selectionKey(row) === selectedKey))
  }, [attempt, nodeId, occurrenceId, selectedKey, visibleRows])

  const selectedRow = useMemo(() =>
    matchSelection(visibleRows, nodeId, occurrenceId, attempt)
      ?? visibleRows.find(row => selectionKey(row) === selectedKey),
  [attempt, nodeId, occurrenceId, selectedKey, visibleRows])

  const selectRow = (row: NodeExecutionDTO) => {
    selectedKeyRef.current = selectionKey(row)
    setSelectedKey(selectionKey(row))
    selectionCallback.current?.(row)
    userSelectionCallback.current?.(row)
  }

  const canRetry = !!selectedRow && canRetryPermission && !stale && pageState === 'loaded' && retryState === 'idle'
    && !pendingRetry && !retryNeedsRefresh && selectedRow.state === 'WAIT_RECOVERY' && selectedRow.availableActions.includes('RETRY')
    && selectedRow.attempt < 10
  const retryTargetIsCurrent = retryTarget !== undefined && canRetry
    && retryTarget.nodeExecutionRef === selectedRow?.nodeExecutionRef && retryTarget.version === selectedRow.version

  const createRetryIntent = (row: NodeExecutionDTO | undefined): PendingRetry | undefined => {
    if (!row || !canRetryPermission || stale || row.state !== 'WAIT_RECOVERY'
        || !row.availableActions.includes('RETRY') || row.attempt >= 10 || !globalThis.crypto?.randomUUID) return undefined
    const trimmed = reason.trim()
    if (!trimmed || trimmed.length > 512 || /[\p{Cc}\p{Surrogate}]/u.test(trimmed)
        || businessReceiptRef.length > 255 || /[\p{Cc}\p{Surrogate}]/u.test(businessReceiptRef)) {
      setReasonError(t('errInvalidReason'))
      return undefined
    }
    return {row, command: {
      commandId: 'retry-' + globalThis.crypto.randomUUID(), nodeExecutionRef: row.nodeExecutionRef,
      expectedVersion: row.version, reason: trimmed, businessReceiptRef: businessReceiptRef || null,
    }}
  }

  const submitRetry = async (existing?: PendingRetry) => {
    if (!alive.current || !tenant || !canRetryPermission || stale || retryFence.current || retryState === 'sending') return
    const intent = existing ?? (retryTargetIsCurrent ? createRetryIntent(selectedRow) : undefined)
    if (!intent) return
    retryFence.current = true
    setRetryError(undefined)
    setRetryState('sending')
    setPendingRetry(intent)
    setRetryTarget(undefined)
    const controller = new AbortController()
    retryRequest.current = controller
    try {
      const result = await processAutomationApi.retryNode(tenant, instanceId, intent.command, controller.signal)
      if (!alive.current || controller.signal.aborted || gatewayAuth.context.epoch !== epoch
          || !currentAllows.current(PAGE) || !currentAllows.current(RETRY)) return
      if (result.state !== 'SCHEDULED' || result.instanceId !== instanceId
          || result.occurrenceId !== intent.row.occurrenceId || result.attempt !== intent.row.attempt + 1
          || result.nodeExecutionRef === intent.row.nodeExecutionRef) {
        setRetryState('unknown')
        setRetryError(t('errNoNewAttempt'))
        return
      }
      setPendingRetry(undefined)
      setRetryState('idle')
      setRetryError(undefined)
      setReason('')
      setBusinessReceiptRef('')
      if (currentAllows.current(PAGE) && currentAllows.current(RETRY)) refreshCallback.current()
    } catch (failure) {
      if (!alive.current || controller.signal.aborted || gatewayAuth.context.epoch !== epoch
          || !currentAllows.current(PAGE) || !currentAllows.current(RETRY)) return
      if (failure instanceof ApiError && failure.status === 409 && KNOWN_RETRY_BLOCKS.has(failure.code)) {
        setPendingRetry(undefined)
        setRetryState('idle')
        setRetryNeedsRefresh(true)
        setRetryError(t('errRetryRejected'))
      } else {
        setRetryState('unknown')
        setRetryError(t('errRetryUnknown'))
      }
    } finally {
      if (retryRequest.current === controller) retryRequest.current = null
      retryFence.current = false
    }
  }

  const columns: WorkspaceTableColumn<NodeExecutionDTO>[] = useMemo(() => [
    {
      title: t('colNode'),
      dataIndex: 'nodeId',
      fieldType: 'text',
      width: 160,
      render: (value: string, row) => (
        <Button size="small" type="link" onClick={() => selectRow(row)} aria-pressed={selectedRow === row}>{value}</Button>
      ),
    },
    {title: t('colOccurrence'), dataIndex: 'occurrenceId', fieldType: 'text', mono: true, width: 130},
    {title: t('colAttempt'), dataIndex: 'attempt', fieldType: 'number', align: 'right', mono: true, width: 80},
    {
      title: t('colKind'),
      dataIndex: 'kind',
      fieldType: 'enum',
      filterOptions: (Object.keys(kindLabels) as NodeExecutionDTO['kind'][]).map(value => ({
        value,
        label: kindLabels[value],
      })),
      width: 110,
      render: (kind: NodeExecutionDTO['kind']) => kindLabels[kind],
    },
    {
      title: t('colState'),
      dataIndex: 'state',
      fieldType: 'enum',
      filterOptions: (Object.keys(stateLabels) as NodeExecutionDTO['state'][]).map(value => ({
        value,
        label: stateLabels[value],
      })),
      width: 130,
      render: (state: NodeExecutionDTO['state']) => (
        <Tag color={state === 'WAIT_RECOVERY' ? 'warning' : TERMINAL.has(state) ? 'default' : 'processing'} style={{margin: 0}}>
          {stateLabels[state]}
        </Tag>
      ),
    },
    {
      title: t('colStartedAt'),
      dataIndex: 'startedAt',
      fieldType: 'datetime',
      width: 220,
      render: (value: string) => <UtcTime value={value} />,
    },
    {
      title: t('colDeadlineAt'),
      dataIndex: 'deadlineAt',
      fieldType: 'datetime',
      width: 220,
      render: (value: string) => <UtcTime value={value} />,
    },
  ], [kindLabels, selectedRow, stateLabels, t])

  const goPrevious = () => {
    if (cursorTrail.length === 0) return
    const previous = cursorTrail.at(-1)
    const nextTrail = cursorTrail.slice(0, -1)
    const rows = [...nextTrail, previous].flatMap(pageCursor =>
      pagesRef.current.find(page => page.refreshToken === refreshToken && page.nodeId === nodeId
        && page.readTrigger === readTrigger
        && currentPageKey(refreshToken, nodeId, page.cursor, readTrigger)
          === currentPageKey(refreshToken, nodeId, pageCursor, readTrigger))
        ?.page.items ?? [])
    setPaging({refreshToken, nodeId, cursor: previous, previous: nextTrail})
    rowsCallback.current(rows)
    selectionCallback.current?.(matchSelection(rows, nodeId, occurrenceId, attempt)
      ?? rows.find(row => selectionKey(row) === selectedKeyRef.current))
  }
  const goNext = () => {
    if (!nextCursor) return
    setPaging({refreshToken, nodeId, cursor: nextCursor, previous: [...cursorTrail, cursor]})
  }

  return <section aria-labelledby="process-node-execution-heading" className="page-stack">
    <header className="page-heading">
      <div>
        <Typography.Title level={4} id="process-node-execution-heading">{t('heading')}</Typography.Title>
        <Typography.Text type="secondary">{t('pinnedRelease', {version: releaseVersion})}</Typography.Text>
      </div>
      {stale && <Tag color="warning">{t('staleTag')}</Tag>}
    </header>

    {pageState === 'loading' && <div role="status">{t('loading')}</div>}
    {pageState === 'error' && <Alert type="error" showIcon title={t('loadError')}
      action={<Button onClick={() => { setErrorPageKey(undefined); setReadTrigger(value => value + 1) }}>{t('reloadNodes')}</Button>} />}
    {pageState === 'loaded' && currentPage?.page.items.length === 0 && visibleRows.length === 0
      && <Empty description={t('empty')} />}
    {currentPage && (
      <WorkspaceList
        ariaLabel={t('heading')}
        preserveTableOnEmpty
        pageState={{loading: false, error: null, empty: false}}
        pagination={{
          mode: 'cursor',
          hasMore: Boolean(nextCursor),
          hasPrevious: cursorTrail.length > 0,
          loadingMore: pageState === 'loading',
          onNext: goNext,
          onPrevious: goPrevious,
        }}
        table={(
          <WorkspaceTable<NodeExecutionDTO>
            rowKey={selectionKey}
            dataSource={[...currentPage.page.items]}
            columns={columns}
            rowClassName={row => selectionKey(row) === selectedKey
              || row === selectedRow ? 'process-node-row-selected' : ''}
          />
        )}
      />
    )}
    {retryError && pendingRetry && <Alert type="warning" showIcon title={t('retryUnconfirmedTitle')}
      description={<Space orientation="vertical"><span>{retryError}</span><span>
        {t('retryOriginalTarget', {nodeId: pendingRetry.row.nodeId, occurrenceId: pendingRetry.row.occurrenceId, attempt: pendingRetry.row.attempt})}
      </span>
      {retryState === 'unknown' && <Button onClick={() => void submitRetry(pendingRetry)}
        disabled={stale || !canRetryPermission}>{t('retrySameBtn')}</Button>}</Space>} />}
    {retryNeedsRefresh && <Alert type="warning" showIcon title={t('retryStateChangedTitle')}
      description={retryError}
      action={<Button onClick={() => { setErrorPageKey(undefined); setReadTrigger(value => value + 1) }}>
        {t('reloadCurrentNode')}
      </Button>} />}

    {selectedRow && <section aria-label={t('selectedDetailAria')} className="surface-card">
      <Typography.Title level={5}>{t('selectedHeading', {nodeId: selectedRow.nodeId, occurrenceId: selectedRow.occurrenceId, attempt: selectedRow.attempt})}</Typography.Title>
      <Descriptions size="small" column={{xs: 1, sm: 2}}>
        <Descriptions.Item label={t('descState')}>{stateLabels[selectedRow.state]}</Descriptions.Item>
        <Descriptions.Item label={t('descKind')}>{kindLabels[selectedRow.kind]}</Descriptions.Item>
        <Descriptions.Item label={t('descVersion')}><Typography.Text code>{selectedRow.version}</Typography.Text></Descriptions.Item>
        <Descriptions.Item label={t('descInputSha')}><Typography.Text code>{selectedRow.inputSha256}</Typography.Text></Descriptions.Item>
        <Descriptions.Item label={t('descOutputSchemaSha')}><Typography.Text code>{selectedRow.outputSchemaSha256}</Typography.Text></Descriptions.Item>
        <Descriptions.Item label={t('descSideEffect')}>{sideEffectLabel(selectedRow.sideEffectOutcome)}</Descriptions.Item>
        {selectedRow.errorCode && <Descriptions.Item label={t('descErrorCode')}>{selectedRow.errorCode}</Descriptions.Item>}
        <Descriptions.Item label={t('descDeadline')}><UtcTime value={selectedRow.deadlineAt} /></Descriptions.Item>
      </Descriptions>

      {dataReadable && !stale && pageState === 'loaded'
        ? <div><Typography.Text strong>{t('nodeOutputTitle')}</Typography.Text><pre className="process-node-output">{outputText(selectedRow)}</pre></div>
        : <Alert type="info" showIcon title={!dataReadable ? t('noDataPerm')
          : stale ? t('staleTag') : t('nodeObsUnavailable')}
          description={!dataReadable ? t('noDataPermDesc')
            : t('staleOutputDesc')} />}
      {selectedRow.kind === 'AGENT' && selectedRow.agentRunId && isRunId(selectedRow.agentRunId)
        && diagnosticReadable && !stale && pageState === 'loaded'
        && <p><Link to={'/runs/' + encodeURIComponent(selectedRow.agentRunId)}>{t('viewAgentRun')}</Link></p>}
      {selectedRow.eventReceiptIds.length > 0 && <div>
        <Typography.Text strong>{t('linkedReceiptsTitle')}</Typography.Text>
        <Space wrap>{selectedRow.eventReceiptIds.map(receiptId => <Button key={receiptId} type="link"
          onClick={() => receiptCallback.current?.(receiptId)}>{receiptId}</Button>)}</Space>
      </div>}
      {selectedRow.state === 'WAIT_RECOVERY' && selectedRow.sideEffectOutcome === 'UNKNOWN'
        && <Alert type="warning" showIcon title={t('unknownSideEffectAlert')} />}
      {selectedRow.attempt === 10 && selectedRow.state === 'WAIT_RECOVERY'
        && <Typography.Text type="secondary">{t('maxAttemptsReached')}</Typography.Text>}
      {canRetry && <Button onClick={() => {
        setReasonError(undefined)
        setRetryTarget({nodeExecutionRef: selectedRow.nodeExecutionRef, version: selectedRow.version})
      }}>{t('retryNodeBtn')}</Button>}
    </section>}

    <Modal title={t('retryModalTitle')} open={retryTarget !== undefined} okText={t('retryModalOk')} cancelText={t('retryModalCancel')}
      confirmLoading={retryState === 'sending'} onCancel={() => setRetryTarget(undefined)}
      okButtonProps={{disabled: !retryTargetIsCurrent}}
      onOk={() => void submitRetry()}>
      <Space orientation="vertical" className="full-width">
        <Alert type="warning" showIcon title={t('retryModalWarning')} />
        {retryTarget && !retryTargetIsCurrent && <Alert type="warning" showIcon
          title={t('retryModalStale')} />}
        <label htmlFor="node-retry-reason">{t('reasonLabel')}</label>
        <Input.TextArea id="node-retry-reason" aria-label={t('reasonLabel')} maxLength={512} value={reason}
          onChange={event => { setReason(event.target.value); setReasonError(undefined) }} />
        {reasonError && <Alert type="error" title={reasonError} />}
        <label htmlFor="node-business-receipt-ref">{t('receiptRefLabel')}</label>
        <Input id="node-business-receipt-ref" aria-label={t('receiptRefLabel')} maxLength={255}
          value={businessReceiptRef} onChange={event => setBusinessReceiptRef(event.target.value)} />
        <Typography.Text type="secondary">{t('receiptRefHint')}</Typography.Text>
      </Space>
    </Modal>
  </section>
}

function currentPageKey(refreshToken: number, nodeId: string | undefined, cursor?: string, readTrigger = 0): string {
  return JSON.stringify([refreshToken, nodeId ?? null, cursor ?? null, readTrigger])
}
