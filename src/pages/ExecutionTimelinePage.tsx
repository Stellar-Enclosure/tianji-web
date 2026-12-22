import {SearchOutlined} from '@ant-design/icons'
import {
  ApiError,
  WorkspaceList,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Form, Input, Modal, Space, Typography} from 'antd'
import {useLayoutEffect, useMemo, useRef, useState, type FormEvent} from 'react'
import {Link} from 'react-router-dom'
import {agentApi, type AgentRun, type AgentRunPage} from '../api/agent'
import {processAutomationApi, type AutomationInstanceDTO} from '../api/processAutomation'
import {isProcessInstanceId} from '../api/processWorkerFailures'
import {processAgentOutcomesApi, type ProcessAgentOutcome, type ProcessAgentOutcomePage} from '../api/processAgentOutcomes'
import {processMigrationPreflightApi, type ProcessMigrationPreflight, type ProcessMigrationPreflightStatus, type ProcessMigrationTarget} from '../api/processMigrationPreflight'
import {isProcessReleaseVersion, processReleasesApi} from '../api/processReleases'
import {isProcessStartReceiptQuery, processStartReceiptsApi, type ProcessStartReceipt, type ProcessStartReceiptQuery} from '../api/processStartReceipts'
import {isProcessCorrelationId, isProcessCorrelationQuery, isProcessCorrelationUtc, processCorrelationsApi,
  type ProcessCorrelationPage, type ProcessCorrelationQuery, type ProcessCorrelationReceipt,
  type ProcessInstanceSnapshot} from '../api/processCorrelations'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'
import {getRunStatusOptions, StatusTag} from './AgentRunsPage'

const INSTANCES = 'tianji.page.processInstances'
const PAGE = 'tianji.page.processCorrelations'
const PROCESS_INSTANCE_PAGE = 'tianji.page.processInstance'
const AGENT_PAGE = 'tianji.page.runs'
const AGENT_DETAIL = 'tianji.page.runDetail'
const RELEASE_PAGE = 'tianji.page.processReleases'
const TIME_EXAMPLE = '2026-11-05T00:00:00Z'

const I18N = {
  'zh-CN': {
    title: '流程实例',
    instanceDenied: '当前身份无权查询该流程实例。', correlationDenied: '当前身份无权查询该流程关联。',
    startDenied: '当前身份无权查询该启动回执。', instanceUnavailable: '流程实例服务暂不可用，请稍后重试。',
    byInstance: '按实例查询', byCorrelation: '按关联查询', queryInstance: '查询实例',
    instanceLabel: '流程实例标识', invalidInstance: '请输入有效的流程实例标识。',
    deniedLookup: '当前身份不能查找流程实例。', emptyInstance: '按实例标识查询流程运行',
    instanceNotFound: '未找到可见的流程实例，请核对实例标识。',
    colDefinition: '定义标识', colState: '状态', retry: '重试', lastDay: '最近 24 小时',
    denied: '当前身份不能访问此页面。',
    invalidUtc: '请输入有效的 UTC 时间。',
    invalidWindow: '请输入有效且不超过 31 天的 UTC 查询时间窗。',
    invalidCorrelationId: '请输入有效的关联标识。',
    loadingList: '正在查询流程实例',
    errNextPage: '暂时无法读取下一页，请重新查询关联。',
    errListFailed: '暂时无法读取流程关联回执。',
    errDetailNotFound: '当前无法读取该流程实例详情。',
    errDetailFailed: '暂时无法读取流程实例详情。',
    colInstanceId: '流程实例标识',
    colReleaseVersion: '发布版本',
    colSubmittedAt: '提交时间',
    colActions: '操作',
    viewDetail: '查看详情',
    correlationIdLabel: '关联标识',
    correlationIdPlaceholder: '输入关联标识',
    fromLabel: '开始时间（UTC，含）',
    toLabel: '结束时间（UTC，不含）',
    queryBtn: '查询关联',
    resetBtn: '重置',
    sourceStartReceipt: '来源：Process START 回执',
    correlationIdField: '关联标识：{id}',
    observedAtLabel: '观察时间：',
    emptyPage: '当前时间窗无流程启动回执',
    emptyLegacyReceipts: '当前时间窗无 V1 启动回执。查询 V2 流程请使用「按实例查询」。',
    emptyPrompt: '按实例标识或关联标识查询流程运行',
    loadingDetail: '正在读取流程实例详情',
    detailCardTitle: '流程实例详情',
    sourceInstanceSnapshot: '来源：Process 实例快照',
    instanceIdField: '流程实例标识：{id}',
    viewInstance: '查看流程实例',
    definitionKeyField: '定义标识：{key}',
    releaseVersionField: '发布版本：{version}',
    businessKeyField: '业务标识：{key}',
    statusField: '状态：{status}',
    submittedAtLabel: '提交时间：',
    finishedAtLabel: '结束时间：',
    unrecorded: '未记录',
    startReceiptCardTitle: '核对 START 回执',
    startReceiptHint: '输入原 START 命令标识和已独立留存的请求摘要。',
    startCommandLabel: 'START 命令标识',
    startDigestLabel: '原请求 SHA-256',
    startQueryBtn: '查询 START 回执',
    startLoading: '正在查询 START 回执',
    startInvalid: '请输入有效的 START 命令标识和 64 位小写 SHA-256。',
    startFailed: '当前无法查询 START 回执。',
    startUnobservedTitle: '未观察到匹配的已应用 START 回执。',
    startUnobservedDesc: '原请求的执行结果仍未知。',
    startSourceApplied: '来源：Process 已应用 START 回执',
    startReceiptInstanceId: '回执实例标识：{id}',
    startReceiptRecordedAt: '回执记录时间：',
    preflightCardTitle: '单实例迁移预检',
    preflightHint: '结构预检只检查当前实例与目标发布。',
    preflightTargetLabel: '预检目标发布版本',
    preflightInvalidTarget: '目标发布版本无效。',
    preflightReadReleaseBtn: '读取目标发布摘要',
    preflightRunBtn: '运行迁移预检',
    preflightReadFailed: '当前无法读取目标发布。',
    preflightRunFailed: '当前无法读取迁移预检结果。',
    preflightTargetManifest: '目标清单 SHA-256：{sha}',
    preflightReleasePair: '来源发布：{source} → 目标发布：{target}',
    preflightActivity: '校验活动：{id}',
    pfValidatedOnly: '仅原生结构校验通过',
    pfInstanceNotLive: '实例当前不可预检',
    pfTargetUnavailable: '目标发布不可用',
    pfTargetPinMismatch: '目标发布摘要不匹配',
    pfReleasePairUnsupported: '该版本组合不受支持',
    pfShapeUnsupported: '流程结构不受支持',
    pfActiveEvidenceUnsafe: '当前实例证据不足',
    pfNativeRejected: '原生结构校验未通过',
    ownerAgentTitle: '同关联标识的当前身份 Agent 运行',
    ownerAgentSource: '来源：Agent 运行记录',
    ownerAgentHint: '按同一标识和时间窗独立查询当前身份的运行记录。',
    ownerAgentQueryBtn: '查询同关联标识的 Agent 运行',
    ownerAgentLoading: '正在查询当前身份的 Agent 运行',
    ownerAgentAuthErr: '当前无法读取 Agent 运行。',
    ownerAgentLoadErr: '暂时无法读取 Agent 运行。',
    ownerAgentNextErr: '暂时无法读取下一页 Agent 运行，请重新查询。',
    colAgentRunId: 'Agent 运行标识',
    colRunStatus: '运行状态',
    colCreatedAt: '创建时间',
    ownerAgentEmpty: '当前时间窗无同关联标识的 Agent 运行',
    ownerAgentNextBtn: '下一页 Agent 运行',
    outcomeCardTitle: '流程侧 Agent 结果',
    outcomeSource: '来源：Process 本地调度与结果收件记录',
    outcomeHint: '收件处理状态与已记录的 Agent 终态分别显示。',
    outcomeQueryBtn: '查询流程侧 Agent 结果',
    outcomeLoading: '正在查询流程侧 Agent 结果',
    outcomeAuthErr: '当前身份无法读取流程侧 Agent 结果。',
    outcomeNotFoundErr: '当前无法读取此流程的 Agent 结果。',
    outcomeLoadErr: '暂时无法读取此流程的 Agent 结果。',
    outcomeCursorErr: '流程侧 Agent 结果分页已失效，请重新查询。',
    outcomeObservedAt: '结果观察时间：',
    outcomeEmpty: '此流程暂无本地 Agent 结果记录',
    outcomeNextBtn: '下一页流程侧 Agent 结果',
    colActivityId: '活动标识',
    colDispatchState: '调度状态',
    colInboxState: '收件处理状态',
    colTerminalStatus: '已记录的 Agent 终态',
    colDispatchRecordedAt: '调度记录时间',
    colReceivedAt: '收件时间',
    colDecidedAt: '决定时间',
  },
  'en-US': {
    title: 'Process Instances',
    instanceDenied: 'You do not have permission to read this instance.', correlationDenied: 'Access to this process correlation was denied.',
    startDenied: 'Access to this START receipt was denied.', instanceUnavailable: 'The instance service is temporarily unavailable. Please retry later.',
    byInstance: 'Find by instance', byCorrelation: 'Find by correlation', queryInstance: 'Look Up Instance',
    instanceLabel: 'Process Instance ID', invalidInstance: 'Please enter a valid process instance ID.',
    deniedLookup: 'Current identity cannot look up process instances.', emptyInstance: 'Find a process by instance ID',
    instanceNotFound: 'No matching process instance is visible. Check the instance ID.',
    colDefinition: 'Definition key', colState: 'Status', retry: 'Retry', lastDay: 'Last 24 hours',
    denied: 'Current identity cannot access this page.',
    invalidUtc: 'Please enter a valid UTC timestamp.',
    invalidWindow: 'Please enter a valid UTC time window not exceeding 31 days.',
    invalidCorrelationId: 'Please enter a valid correlation ID.',
    loadingList: 'Loading process instances',
    errNextPage: 'Temporarily unable to load next page. Please query again.',
    errListFailed: 'Temporarily unable to read process correlation receipts.',
    errDetailNotFound: 'Unable to read this process instance details.',
    errDetailFailed: 'Temporarily unable to read process instance details.',
    colInstanceId: 'Process Instance ID',
    colReleaseVersion: 'Release Version',
    colSubmittedAt: 'Submitted At',
    colActions: 'Actions',
    viewDetail: 'Details',
    correlationIdLabel: 'Correlation ID',
    correlationIdPlaceholder: 'Enter correlation ID',
    fromLabel: 'Start Time (UTC, inclusive)',
    toLabel: 'End Time (UTC, exclusive)',
    queryBtn: 'Query Correlations',
    resetBtn: 'Reset',
    sourceStartReceipt: 'Source: Process START receipts',
    correlationIdField: 'Correlation ID: {id}',
    observedAtLabel: 'Observed At: ',
    emptyPage: 'No process start receipts in this time window',
    emptyLegacyReceipts: 'No V1 start receipts in this time window. For V2 processes, use Find by instance.',
    emptyPrompt: 'Find a process by instance or correlation ID',
    loadingDetail: 'Loading process instance details',
    detailCardTitle: 'Process Instance Details',
    sourceInstanceSnapshot: 'Source: Process instance snapshot',
    instanceIdField: 'Process Instance ID: {id}',
    viewInstance: 'View Process Instance',
    definitionKeyField: 'Definition Key: {key}',
    releaseVersionField: 'Release Version: {version}',
    businessKeyField: 'Business Key: {key}',
    statusField: 'Status: {status}',
    submittedAtLabel: 'Submitted At: ',
    finishedAtLabel: 'Finished At: ',
    unrecorded: 'Not recorded',
    startReceiptCardTitle: 'Verify START Receipt',
    startReceiptHint: 'Enter the original START command ID and independently retained request digest.',
    startCommandLabel: 'START Command ID',
    startDigestLabel: 'Original Request SHA-256',
    startQueryBtn: 'Query START Receipt',
    startLoading: 'Querying START receipt',
    startInvalid: 'Please enter a valid START command ID and 64-character lowercase SHA-256.',
    startFailed: 'Unable to query START receipt.',
    startUnobservedTitle: 'No matching APPLIED START receipt observed.',
    startUnobservedDesc: 'Execution outcome of the original request remains unknown.',
    startSourceApplied: 'Source: Process APPLIED START receipt',
    startReceiptInstanceId: 'Receipt Instance ID: {id}',
    startReceiptRecordedAt: 'Recorded At: ',
    preflightCardTitle: 'Single-Instance Migration Preflight',
    preflightHint: 'Structural preflight checks only the current instance against the target release.',
    preflightTargetLabel: 'Target Release Version',
    preflightInvalidTarget: 'Invalid target release version.',
    preflightReadReleaseBtn: 'Load Target Digest',
    preflightRunBtn: 'Run Migration Preflight',
    preflightReadFailed: 'Unable to read target release.',
    preflightRunFailed: 'Unable to read migration preflight result.',
    preflightTargetManifest: 'Target Manifest SHA-256: {sha}',
    preflightReleasePair: 'Source Release: {source} → Target Release: {target}',
    preflightActivity: 'Checked Activity: {id}',
    pfValidatedOnly: 'Native structural check passed only',
    pfInstanceNotLive: 'Instance is not live for preflight',
    pfTargetUnavailable: 'Target release unavailable',
    pfTargetPinMismatch: 'Target release digest mismatch',
    pfReleasePairUnsupported: 'Release pair not supported',
    pfShapeUnsupported: 'Process shape not supported',
    pfActiveEvidenceUnsafe: 'Insufficient active instance evidence',
    pfNativeRejected: 'Native structural check rejected',
    ownerAgentTitle: 'Owner Agent Runs with Same Correlation ID',
    ownerAgentSource: 'Source: Agent run records',
    ownerAgentHint: 'Queries the current identity\'s Agent runs independently using the same ID and window.',
    ownerAgentQueryBtn: 'Query Matching Agent Runs',
    ownerAgentLoading: 'Querying matching Agent runs',
    ownerAgentAuthErr: 'Unable to read Agent runs.',
    ownerAgentLoadErr: 'Temporarily unable to read Agent runs.',
    ownerAgentNextErr: 'Temporarily unable to load next page of Agent runs. Please query again.',
    colAgentRunId: 'Agent Run ID',
    colRunStatus: 'Run Status',
    colCreatedAt: 'Created At',
    ownerAgentEmpty: 'No matching Agent runs in this time window',
    ownerAgentNextBtn: 'Next Page of Agent Runs',
    outcomeCardTitle: 'Process-Side Agent Outcomes',
    outcomeSource: 'Source: Process local dispatch and inbox records',
    outcomeHint: 'Inbox processing state and recorded Agent terminal status are displayed separately.',
    outcomeQueryBtn: 'Query Process-Side Agent Outcomes',
    outcomeLoading: 'Querying process-side Agent outcomes',
    outcomeAuthErr: 'Current identity cannot read process-side Agent outcomes.',
    outcomeNotFoundErr: 'Unable to read Agent outcomes for this process.',
    outcomeLoadErr: 'Temporarily unable to read Agent outcomes for this process.',
    outcomeCursorErr: 'Agent outcomes pagination expired. Please query again.',
    outcomeObservedAt: 'Observed At: ',
    outcomeEmpty: 'No local Agent outcome records for this process',
    outcomeNextBtn: 'Next Page of Agent Outcomes',
    colActivityId: 'Activity ID',
    colDispatchState: 'Dispatch State',
    colInboxState: 'Inbox State',
    colTerminalStatus: 'Recorded Agent Terminal Status',
    colDispatchRecordedAt: 'Dispatch Recorded At',
    colReceivedAt: 'Received At',
    colDecidedAt: 'Decided At',
  },
} as const satisfies BilingualDictionary

type LookupForm = Pick<ProcessCorrelationQuery, 'correlationId' | 'fromInclusive' | 'toExclusive'>
type InstanceRow = Pick<AutomationInstanceDTO, 'instanceId' | 'definitionKey' | 'releaseVersion' | 'state' | 'submittedAt'>
type Search = {instanceId: string} | ProcessCorrelationQuery
type ListState = {phase: 'idle' | 'loading'}
  | {phase: 'forbidden'; byId: boolean}
  | {phase: 'instance'; query: {instanceId: string}; row?: InstanceRow}
  | {phase: 'page'; query: ProcessCorrelationQuery; page: ProcessCorrelationPage}
  | {phase: 'error'; message: string; query: Search}
type DetailState = {phase: 'idle' | 'loading'}
  | {phase: 'snapshot'; snapshot: ProcessInstanceSnapshot; selection: number}
  | {phase: 'error'; message: string}
type PendingRead = {kind: 'list' | 'detail'; controller: AbortController}
type AgentListState = {phase: 'idle' | 'loading'}
  | {phase: 'page'; page: AgentRunPage}
  | {phase: 'error'; message: string}
type ProcessAgentOutcomeState = {phase: 'idle' | 'loading'}
  | {phase: 'page'; page: ProcessAgentOutcomePage}
  | {phase: 'error'; message: string}
type ProcessAgentOutcomeRow = ProcessAgentOutcome & {rowIndex: number}

function LocalTime({value}: {value: string}) {
  return <time dateTime={value} title={value}>{new Date(value).toLocaleString()}</time>
}

const validation = (valid: (value: unknown) => boolean, message: string) =>
  ({validator: (_: unknown, value: unknown) => valid(value)
    ? Promise.resolve() : Promise.reject(new Error(message))})

function authFailed(failure: unknown) {
  return failure instanceof ApiError && (failure.status === 401 || failure.status === 403
    || failure.status === 409 && failure.code === 'TIANJI_TENANT_CONTEXT_CHANGED')
}

export default function ExecutionTimelinePage({instances = false}: {instances?: boolean}) {
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processCorrelations', I18N)
  if (status !== 'ready' || !authorization || !allows(instances ? INSTANCES : PAGE)) {
    return <Alert type="warning" showIcon title={t(instances ? 'deniedLookup' : 'denied')} />
  }
  const {identity, binding} = authorization
  const byInstance = allows(INSTANCES) && allows(PROCESS_INSTANCE_PAGE)
  const byCorrelation = allows(PAGE)
  return <ProcessCorrelationLookup
    key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject, binding.requestEpoch, byInstance, byCorrelation])}
    tenant={identity.tenantId} byInstance={byInstance} byCorrelation={byCorrelation} />
}

function ProcessCorrelationLookup({tenant, byInstance, byCorrelation}: {
  tenant: string; byInstance: boolean; byCorrelation: boolean
}) {
  const {embedded} = useEmbeddedWorkbench()
  const {allows} = useAuth()
  const {t} = useTianjiPageI18n('processCorrelations', I18N)
  const currentAllows = useRef(allows)
  const [dialog, setDialog] = useState<'instance' | 'correlation' | 'start'>()
  const [form] = Form.useForm<LookupForm>()
  const [instanceForm] = Form.useForm<{instanceId: string}>()
  const [lastQuery, setLastQuery] = useState<LookupForm>()
  const [previousPages, setPreviousPages] = useState<ProcessCorrelationQuery[]>([])
  const [lastId, setLastId] = useState('')
  const [list, setList] = useState<ListState>({phase: 'idle'})
  const [detail, setDetail] = useState<DetailState>({phase: 'idle'})
  const [agentWindow, setAgentWindow] = useState<LookupForm>()
  const read = useRef<PendingRead | null>(null)
  const sequence = useRef(0)

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])
  useLayoutEffect(() => () => {
    sequence.current += 1
    read.current?.controller.abort()
    read.current = null
  }, [])

  const recentDay = () => {
    const now = Date.now()
    form.setFieldsValue({fromInclusive: new Date(now - 86_400_000).toISOString(), toExclusive: new Date(now).toISOString()})
  }

  const beginRead = (kind: PendingRead['kind'], resource = PAGE) => {
    read.current?.controller.abort()
    const controller = new AbortController()
    const request = ++sequence.current
    read.current = {kind, controller}
    return {
      signal: controller.signal,
      generation: request,
      isCurrent: () => !controller.signal.aborted && sequence.current === request && currentAllows.current(resource),
      finish: () => { if (read.current?.controller === controller) read.current = null },
    }
  }

  const load = async (query: Search, trail: ProcessCorrelationQuery[] = []) => {
    const byId = 'instanceId' in query
    if (byId ? !byInstance || !currentAllows.current(PROCESS_INSTANCE_PAGE) || !isProcessInstanceId(query.instanceId)
      : !byCorrelation || !currentAllows.current(PAGE) || !isProcessCorrelationQuery(query)) return
    const request = beginRead('list', byId ? PROCESS_INSTANCE_PAGE : PAGE)
    setDialog(undefined)
    setPreviousPages(trail)
    setList({phase: 'loading'})
    setDetail({phase: 'idle'})
    if (byId || !query.cursor) setAgentWindow(undefined)
    try {
      if (byId) {
        setLastId(query.instanceId)
        const {instanceId, definitionKey, releaseVersion, state, submittedAt} =
          await processAutomationApi.get(tenant, query.instanceId, request.signal)
        if (request.isCurrent()) setList({phase: 'instance', query, row: {instanceId, definitionKey, releaseVersion, state, submittedAt}})
      } else {
        const {correlationId, fromInclusive, toExclusive} = query
        const criteria = {correlationId, fromInclusive, toExclusive}
        setLastQuery(criteria)
        const page = await processCorrelationsApi.list(tenant, query, request.signal)
        if (request.isCurrent()) {
          setList({phase: 'page', query, page})
          setAgentWindow(criteria)
        }
      }
    } catch (failure) {
      if (!request.isCurrent()) return
      if (authFailed(failure)) {
        setList(failure instanceof ApiError && failure.status === 403 ? {phase: 'forbidden', byId} : {phase: 'idle'})
        setAgentWindow(undefined)
        return
      }
      const status = failure instanceof ApiError ? failure.status : undefined
      if (byId && failure instanceof ApiError && status === 404 && failure.code === 'TIANJI_RESOURCE_NOT_FOUND') {
        setList({phase: 'instance', query})
        return
      }
      const detailKey = status === 503 ? 'instanceUnavailable' : 'errDetailFailed'
      const message = byId ? t(detailKey) : t(query.cursor ? 'errNextPage' : 'errListFailed')
      setList({phase: 'error', message, query})
    } finally {
      request.finish()
    }
  }

  const submit = (fields: LookupForm) => {
    if (!isProcessCorrelationQuery(fields)) {
      form.setFields([{name: 'toExclusive', errors: [t('invalidWindow')]}])
      form.focusField('toExclusive')
      return
    }
    void load(fields)
  }

  const next = () => {
    if (list.phase !== 'page' || list.page.nextCursor === null) return
    void load({...list.query, cursor: list.page.nextCursor}, [...previousPages, list.query])
  }

  const previous = () => {
    const query = previousPages.at(-1)
    if (query) void load(query, previousPages.slice(0, -1))
  }

  const openDetail = async (receipt: ProcessCorrelationReceipt) => {
    if (list.phase !== 'page' || !list.page.items.includes(receipt)
      || read.current?.kind === 'list' || !currentAllows.current(PAGE)) return
    const request = beginRead('detail')
    setDetail({phase: 'loading'})
    try {
      const snapshot = await processCorrelationsApi.detail(tenant, list.query.correlationId, receipt, request.signal)
      if (request.isCurrent()) setDetail({phase: 'snapshot', snapshot, selection: request.generation})
    } catch (failure) {
      if (!request.isCurrent()) return
      if (authFailed(failure)) {
        setList(failure instanceof ApiError && failure.status === 403 ? {phase: 'forbidden', byId: true} : {phase: 'idle'})
        setDetail({phase: 'idle'})
        setAgentWindow(undefined)
        return
      }
      setDetail({phase: 'error', message: failure instanceof ApiError && failure.status === 404
        ? t('errDetailNotFound') : t('errDetailFailed')})
    } finally {
      request.finish()
    }
  }

  const openDetailRef = useRef(openDetail)
  useLayoutEffect(() => { openDetailRef.current = openDetail })

  const columns: WorkspaceTableColumn<ProcessCorrelationReceipt>[] = useMemo(() => [
    {title: t('colInstanceId'), dataIndex: 'instanceId', fieldType: 'text', code: true, width: 220},
    {title: t('colReleaseVersion'), dataIndex: 'releaseVersion', fieldType: 'text', mono: true, width: 160},
    {
      title: t('colSubmittedAt'),
      dataIndex: 'submittedAt',
      key: 'submittedAt',
      fieldType: 'datetime',
      width: 220,
      render: (_, row) => <LocalTime value={row.submittedAt} />,
    },
    {
      title: t('colActions'),
      key: 'actions',
      isAction: true,
      width: 110,
      render: (_, row) => (
        <Button size="small" type="link" onClick={() => void openDetailRef.current(row)}>{t('viewDetail')}</Button>
      ),
    },
  ], [t])

  const receiptItems = useMemo(() => (list.phase === 'page' ? [...list.page.items] : []), [list])
  const refreshQuery = 'query' in list ? list.query : undefined
  const showAside = detail.phase !== 'idle' || (agentWindow && allows(AGENT_PAGE))
  const close = () => setDialog(undefined)

  return (
    <section aria-labelledby={embedded ? undefined : 'process-correlations-title'}
      aria-label={embedded ? t('title') : undefined} className="workspace-list-page">
      {!embedded && <div className="page-heading">
        <Typography.Title id="process-correlations-title" level={2}>{t('title')}</Typography.Title>
      </div>}
      <div className="workspace-split-body">
        <div className="workspace-split-main" style={{gap: 8}}>
          {list.phase === 'loading' && <div role="status">{t('loadingList')}</div>}
          {list.phase === 'forbidden' && <Alert type="warning" showIcon title={t(list.byId ? 'instanceDenied' : 'correlationDenied')} />}
          {list.phase === 'error' && <Alert type="warning" showIcon title={list.message}
            action={<Button onClick={() => void load(list.query, previousPages)}>{t('retry')}</Button>} />}
          <WorkspaceList
            ariaLabel={t('title')}
            preserveTableOnEmpty
            showRefresh={!!refreshQuery}
            onRefresh={refreshQuery ? () => load(refreshQuery, previousPages) : undefined}
            actions={<Space wrap>
              {byInstance && <Button type="primary" icon={<SearchOutlined aria-hidden="true" />}
                onClick={() => setDialog('instance')}>{t('byInstance')}</Button>}
              {byCorrelation && <>
                <Button type={byInstance ? 'default' : 'primary'} icon={<SearchOutlined aria-hidden="true" />}
                  onClick={() => setDialog('correlation')}>{t('byCorrelation')}</Button>
                <Button onClick={() => setDialog('start')}>{t('startReceiptCardTitle')}</Button>
              </>}
            </Space>}
            footer={list.phase === 'page' ? <Space wrap size="middle">
              <Typography.Text type="secondary">{t('sourceStartReceipt')}</Typography.Text>
              <Typography.Text>{t('correlationIdField', {id: list.page.correlationId})}</Typography.Text>
              <Typography.Text>{t('observedAtLabel')}<LocalTime value={list.page.observedAt} /></Typography.Text>
            </Space> : undefined}
            pagination={list.phase === 'page' && (list.page.nextCursor !== null || previousPages.length > 0)
              ? {mode: 'cursor', hasMore: list.page.nextCursor !== null, pageSize: 20, onNext: next,
                  hasPrevious: previousPages.length > 0, onPrevious: previous} : undefined}
            pageState={{loading: false, error: null, empty: false}}
            table={list.phase === 'instance'
              ? <WorkspaceTable<InstanceRow> key="instance" rowKey="instanceId" dataSource={list.row ? [list.row] : []}
                locale={{emptyText: t('instanceNotFound')}} columns={[
                  {title: t('colInstanceId'), dataIndex: 'instanceId', fieldType: 'text', code: true, width: 220},
                  {title: t('colDefinition'), dataIndex: 'definitionKey', fieldType: 'text', strong: true, width: 190},
                  {title: t('colState'), dataIndex: 'state', fieldType: 'enum', width: 130},
                  {title: t('colReleaseVersion'), dataIndex: 'releaseVersion', fieldType: 'text', width: 140},
                  {title: t('colSubmittedAt'), dataIndex: 'submittedAt', fieldType: 'datetime', width: 190,
                    render: (_, row) => <LocalTime value={row.submittedAt} />},
                  {title: t('colActions'), key: 'actions', isAction: true, width: 145, render: (_, row) =>
                    <Link to={'/process-instances/' + encodeURIComponent(row.instanceId)}>{t('viewInstance')}</Link>},
                ]} />
              : <WorkspaceTable<ProcessCorrelationReceipt> key="receipts" rowKey="instanceId" rowNumberOffset={previousPages.length * 20}
                  loading={list.phase === 'loading'} dataSource={receiptItems} columns={columns}
                  locale={{emptyText: list.phase === 'page' ? t(byInstance ? 'emptyLegacyReceipts' : 'emptyPage') : list.phase === 'idle'
                    ? t(byCorrelation ? 'emptyPrompt' : 'emptyInstance') : null}} />}
          />
        </div>
        {showAside && <aside className="workspace-split-aside">
          {detail.phase === 'loading' && <div role="status">{t('loadingDetail')}</div>}
          {detail.phase === 'error' && <Alert type="warning" showIcon title={detail.message} />}
          {detail.phase === 'snapshot' && <Card variant="borderless" className="surface-card" title={t('detailCardTitle')}>
            <Space orientation="vertical" className="full-width">
              <Typography.Text type="secondary">{t('sourceInstanceSnapshot')}</Typography.Text>
              <Typography.Text>{t('instanceIdField', {id: detail.snapshot.instanceId})}</Typography.Text>
              {allows(PROCESS_INSTANCE_PAGE) && <Link to={'/process-instances/' + encodeURIComponent(detail.snapshot.instanceId)}>
                {t('viewInstance')}
              </Link>}
              <Typography.Text>{t('definitionKeyField', {key: detail.snapshot.definitionKey})}</Typography.Text>
              <Typography.Text>{t('releaseVersionField', {version: detail.snapshot.releaseVersion})}</Typography.Text>
              <Typography.Text>{t('businessKeyField', {key: detail.snapshot.businessKey})}</Typography.Text>
              <Typography.Text>{t('statusField', {status: detail.snapshot.status})}</Typography.Text>
              <Typography.Text>{t('submittedAtLabel')}<LocalTime value={detail.snapshot.submittedAt} /></Typography.Text>
              <Typography.Text>{t('finishedAtLabel')}{detail.snapshot.finishedAt === null
                ? t('unrecorded') : <LocalTime value={detail.snapshot.finishedAt} />}</Typography.Text>
            </Space>
          </Card>}
          {detail.phase === 'snapshot' && <ProcessAgentOutcomeLookup key={detail.selection}
            tenant={tenant} instanceId={detail.snapshot.instanceId}
            isSelectionCurrent={() => sequence.current === detail.selection && currentAllows.current(PAGE)} />}
          {detail.phase === 'snapshot' && allows(RELEASE_PAGE) && <ProcessMigrationPreflightLookup key={`preflight-${detail.selection}`}
            tenant={tenant} instance={detail.snapshot}
            isSelectionCurrent={() => sequence.current === detail.selection && currentAllows.current(PAGE)
              && currentAllows.current(RELEASE_PAGE)} />}
          {agentWindow && allows(AGENT_PAGE) && <OwnerAgentCorrelationLookup key={JSON.stringify(agentWindow)} tenant={tenant} query={agentWindow} />}
        </aside>}
      </div>
      {dialog === 'instance' && <Modal open title={t('byInstance')} okText={t('queryInstance')}
        onOk={() => instanceForm.submit()} onCancel={close}>
        <Form form={instanceForm} layout="vertical" clearOnDestroy initialValues={{instanceId: lastId}}
          onFinish={(values: {instanceId: string}) => void load(values)}>
          <Form.Item name="instanceId" label={t('instanceLabel')} validateTrigger="onSubmit"
            rules={[validation(isProcessInstanceId, t('invalidInstance'))]}>
            <Input maxLength={255} autoComplete="off" />
          </Form.Item>
        </Form>
      </Modal>}
      {dialog === 'correlation' && <Modal open title={t('byCorrelation')} okText={t('queryBtn')}
        onOk={() => form.submit()} onCancel={close}
        footer={(_, {OkBtn, CancelBtn}) => <Space wrap>
          <Button onClick={() => form.setFieldsValue({correlationId: '', fromInclusive: '', toExclusive: ''})}>{t('resetBtn')}</Button>
          <CancelBtn /><OkBtn />
        </Space>}>
        <Form form={form} layout="vertical" clearOnDestroy onFinish={submit}
          initialValues={lastQuery ?? {correlationId: '', fromInclusive: '', toExclusive: ''}}>
          <Form.Item name="correlationId" label={t('correlationIdLabel')} validateTrigger="onSubmit"
            rules={[validation(isProcessCorrelationId, t('invalidCorrelationId'))]}>
            <Input maxLength={128} autoComplete="off" placeholder={t('correlationIdPlaceholder')} />
          </Form.Item>
          <Form.Item name="fromInclusive" label={t('fromLabel')} validateTrigger="onSubmit"
            rules={[validation(isProcessCorrelationUtc, t('invalidUtc'))]}>
            <Input maxLength={27} autoComplete="off" placeholder={TIME_EXAMPLE} />
          </Form.Item>
          <Form.Item name="toExclusive" label={t('toLabel')} validateTrigger="onSubmit"
            rules={[validation(isProcessCorrelationUtc, t('invalidUtc'))]}>
            <Input maxLength={27} autoComplete="off" placeholder={TIME_EXAMPLE} />
          </Form.Item>
          <Button size="small" onClick={recentDay}>{t('lastDay')}</Button>
        </Form>
      </Modal>}
      {dialog === 'start' && <Modal open title={t('startReceiptCardTitle')} footer={null} onCancel={close}>
        <ProcessStartReceiptLookup tenant={tenant} isCurrent={() => currentAllows.current(PAGE)} />
      </Modal>}
    </section>
  )
}

type StartReceiptState = {phase: 'idle' | 'loading' | 'unobserved'}
  | {phase: 'receipt'; receipt: ProcessStartReceipt}
  | {phase: 'error'; message: string}

function ProcessStartReceiptLookup({tenant, isCurrent}: {tenant: string; isCurrent: () => boolean}) {
  const {t} = useTianjiPageI18n('processCorrelations', I18N)
  const [query, setQuery] = useState<ProcessStartReceiptQuery>({commandId: '', requestSha256: ''})
  const [state, setState] = useState<StartReceiptState>({phase: 'idle'})
  const pending = useRef<AbortController | null>(null)

  useLayoutEffect(() => () => {
    pending.current?.abort()
    pending.current = null
  }, [])

  const edit = (name: keyof ProcessStartReceiptQuery, value: string) => {
    pending.current?.abort()
    pending.current = null
    setQuery(previous => ({...previous, [name]: value}))
    setState({phase: 'idle'})
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending.current || !isCurrent()) return
    if (!isProcessStartReceiptQuery(query)) {
      setState({phase: 'error', message: t('startInvalid')})
      return
    }
    const request = new AbortController()
    pending.current = request
    setState({phase: 'loading'})
    const acceptsResult = () => pending.current === request && !request.signal.aborted && isCurrent()
    try {
      const receipt = await processStartReceiptsApi.get(tenant, query, request.signal)
      if (acceptsResult()) setState({phase: 'receipt', receipt})
    } catch (failure) {
      if (!acceptsResult()) return
      if (failure instanceof ApiError && failure.status === 403) setState({phase: 'error', message: t('startDenied')})
      else if (authFailed(failure)) setState({phase: 'idle'})
      else if (failure instanceof ApiError && failure.status === 404) setState({phase: 'unobserved'})
      else setState({phase: 'error', message: t('startFailed')})
    } finally {
      if (pending.current === request) pending.current = null
    }
  }

  return <form onSubmit={submit}>
      <Space orientation="vertical" className="full-width">
        <Typography.Text type="secondary">{t('startReceiptHint')}</Typography.Text>
        <label htmlFor="start-receipt-command">{t('startCommandLabel')}</label>
        <Input id="start-receipt-command" autoComplete="off" maxLength={128} value={query.commandId}
          onChange={event => edit('commandId', event.target.value)} />
        <label htmlFor="start-receipt-digest">{t('startDigestLabel')}</label>
        <Input id="start-receipt-digest" autoComplete="off" maxLength={64} value={query.requestSha256}
          onChange={event => edit('requestSha256', event.target.value)} />
        <Button htmlType="submit" loading={state.phase === 'loading'} disabled={state.phase === 'loading'}>{t('startQueryBtn')}</Button>
        {state.phase === 'loading' && <span role="status">{t('startLoading')}</span>}
        {state.phase === 'error' && <Alert type="warning" showIcon title={state.message} />}
        {state.phase === 'unobserved' && <Alert type="info" showIcon title={t('startUnobservedTitle')}
          description={t('startUnobservedDesc')} />}
        {state.phase === 'receipt' && <>
          <Typography.Text type="secondary">{t('startSourceApplied')}</Typography.Text>
          <Typography.Text>{t('startReceiptInstanceId', {id: state.receipt.instanceId})}</Typography.Text>
          <Typography.Text>{t('startReceiptRecordedAt')}<LocalTime value={state.receipt.recordedAt} /></Typography.Text>
        </>}
      </Space>
  </form>
}

function ProcessMigrationPreflightLookup({tenant, instance, isSelectionCurrent}: {
  tenant: string
  instance: ProcessInstanceSnapshot
  isSelectionCurrent: () => boolean
}) {
  const {t} = useTianjiPageI18n('processCorrelations', I18N)
  const [version, setVersion] = useState('')
  const [pin, setPin] = useState<ProcessMigrationTarget>()
  const [report, setReport] = useState<ProcessMigrationPreflight>()
  const [loading, setLoading] = useState<'release' | 'preflight'>()
  const [error, setError] = useState<string>()
  const pending = useRef<AbortController | null>(null)

  const preflightLabels: Record<ProcessMigrationPreflightStatus, string> = useMemo(() => ({
    NATIVE_STRUCTURE_VALIDATED_ONLY: t('pfValidatedOnly'),
    INSTANCE_NOT_LIVE: t('pfInstanceNotLive'),
    TARGET_UNAVAILABLE: t('pfTargetUnavailable'),
    TARGET_PIN_MISMATCH: t('pfTargetPinMismatch'),
    RELEASE_PAIR_UNSUPPORTED: t('pfReleasePairUnsupported'),
    SHAPE_UNSUPPORTED: t('pfShapeUnsupported'),
    ACTIVE_EVIDENCE_UNSAFE: t('pfActiveEvidenceUnsafe'),
    NATIVE_REJECTED: t('pfNativeRejected'),
  }), [t])

  useLayoutEffect(() => () => {
    pending.current?.abort()
    pending.current = null
  }, [])

  const reset = (value: string) => {
    pending.current?.abort()
    pending.current = null
    setVersion(value)
    setPin(undefined)
    setReport(undefined)
    setLoading(undefined)
    setError(undefined)
  }
  const current = (request: AbortController) =>
    pending.current === request && !request.signal.aborted && isSelectionCurrent()
  const finish = (request: AbortController) => {
    if (pending.current !== request) return
    pending.current = null
    if (!request.signal.aborted && isSelectionCurrent()) setLoading(undefined)
  }

  const readRelease = async () => {
    if (pending.current || !isSelectionCurrent()) return
    if (!isProcessReleaseVersion(version)) {
      setError(t('preflightInvalidTarget'))
      return
    }
    const request = new AbortController()
    pending.current = request
    setLoading('release')
    setPin(undefined)
    setReport(undefined)
    setError(undefined)
    try {
      const release = await processReleasesApi.get(tenant, version, request.signal)
      if (current(request)) setPin({instanceId: instance.instanceId, sourceReleaseVersion: instance.releaseVersion,
        targetReleaseVersion: release.releaseVersion, expectedTargetManifestSha256: release.manifestSha256})
    } catch (failure) {
      if (current(request) && !authFailed(failure)) setError(t('preflightReadFailed'))
    } finally {
      finish(request)
    }
  }

  const runPreflight = async () => {
    if (pending.current || !pin || pin.targetReleaseVersion !== version || !isSelectionCurrent()) return
    const request = new AbortController()
    pending.current = request
    setLoading('preflight')
    setReport(undefined)
    setError(undefined)
    try {
      const result = await processMigrationPreflightApi.get(tenant, pin, request.signal)
      if (current(request)) setReport(result)
    } catch (failure) {
      if (current(request) && !authFailed(failure)) setError(t('preflightRunFailed'))
    } finally {
      finish(request)
    }
  }

  return <Card title={t('preflightCardTitle')} variant="borderless" className="surface-card">
    <Space orientation="vertical" className="full-width">
      <Typography.Text type="secondary">{t('preflightHint')}</Typography.Text>
      <label htmlFor="migration-target-release">{t('preflightTargetLabel')}</label>
      <Input id="migration-target-release" value={version} onChange={event => reset(event.target.value)} />
      <Space>
        <Button onClick={() => void readRelease()} loading={loading === 'release'}
          disabled={loading !== undefined}>{t('preflightReadReleaseBtn')}</Button>
        {pin && <Button onClick={() => void runPreflight()} loading={loading === 'preflight'}
          disabled={loading !== undefined}>{t('preflightRunBtn')}</Button>}
      </Space>
      {pin && <Typography.Text>{t('preflightTargetManifest', {sha: pin.expectedTargetManifestSha256})}</Typography.Text>}
      {error && <Alert type="warning" showIcon title={error} />}
      {report && <>
        <Typography.Text strong>{preflightLabels[report.status]}</Typography.Text>
        <Typography.Text>{t('preflightReleasePair', {source: report.sourceReleaseVersion, target: report.targetReleaseVersion})}</Typography.Text>
        {report.activityId && <Typography.Text>{t('preflightActivity', {id: report.activityId})}</Typography.Text>}
        <Typography.Text>{t('observedAtLabel')}<LocalTime value={report.observedAt} /></Typography.Text>
      </>}
    </Space>
  </Card>
}

function OwnerAgentCorrelationLookup({tenant, query}: {tenant: string; query: LookupForm}) {
  const {allows} = useAuth()
  const {isEn, t} = useTianjiPageI18n('processCorrelations', I18N)
  const [state, setState] = useState<AgentListState>({phase: 'idle'})
  const pending = useRef<AbortController | null>(null)

  useLayoutEffect(() => () => {
    pending.current?.abort()
    pending.current = null
  }, [])

  const load = async (cursor?: string) => {
    if (pending.current || !allows(AGENT_PAGE)) return
    const controller = new AbortController()
    pending.current = controller
    const isCurrent = () => pending.current === controller && !controller.signal.aborted && allows(AGENT_PAGE)
    setState({phase: 'loading'})
    try {
      const page = await agentApi.listByCorrelation(tenant, cursor === undefined ? query : {...query, cursor}, controller.signal)
      if (isCurrent()) setState({phase: 'page', page})
    } catch (failure) {
      if (!isCurrent()) return
      setState({phase: 'error', message: authFailed(failure) ? t('ownerAgentAuthErr')
        : cursor === undefined ? t('ownerAgentLoadErr') : t('ownerAgentNextErr')})
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  const canReadAgentDetail = allows(AGENT_DETAIL)
  const columns: WorkspaceTableColumn<AgentRun>[] = useMemo(() => [
    {
      title: t('colAgentRunId'),
      dataIndex: 'runId',
      fieldType: 'text',
      width: 180,
      render: (_, run) => canReadAgentDetail
        ? <Link to={'/runs/' + encodeURIComponent(run.runId)}>{run.runId}</Link> : run.runId,
    },
    {
      title: t('colRunStatus'),
      dataIndex: 'status',
      key: 'status',
      fieldType: 'enum',
      filterOptions: getRunStatusOptions(isEn),
      width: 120,
      render: (_, run) => <StatusTag status={run.status} />,
    },
    {
      title: t('colCreatedAt'),
      dataIndex: 'createdAt',
      key: 'createdAt',
      fieldType: 'datetime',
      width: 210,
      render: (_, run) => <LocalTime value={run.createdAt} />,
    },
  ], [canReadAgentDetail, isEn, t])
  const nextCursor = state.phase === 'page' ? state.page.nextCursor : null

  return <Card variant="borderless" className="surface-card" title={t('ownerAgentTitle')}>
    <Space orientation="vertical" className="full-width">
      <Typography.Text type="secondary">{t('ownerAgentSource')}</Typography.Text>
      <Typography.Text type="secondary">{t('ownerAgentHint')}</Typography.Text>
      <Button disabled={state.phase === 'loading'} onClick={() => void load()}>{t('ownerAgentQueryBtn')}</Button>
      {state.phase === 'loading' && <div role="status">{t('ownerAgentLoading')}</div>}
      {state.phase === 'error' && <Alert type="warning" showIcon title={state.message} />}
      {state.phase === 'page' && <WorkspaceTable<AgentRun> rowKey="runId" dataSource={[...state.page.items]}
        columns={columns} locale={{emptyText: t('ownerAgentEmpty')}} />}
      {nextCursor !== null && <Button onClick={() => void load(nextCursor)}>{t('ownerAgentNextBtn')}</Button>}
    </Space>
  </Card>
}

function ProcessAgentOutcomeLookup({tenant, instanceId, isSelectionCurrent}: {
  tenant: string; instanceId: string; isSelectionCurrent: () => boolean
}) {
  const {t} = useTianjiPageI18n('processCorrelations', I18N)
  const [state, setState] = useState<ProcessAgentOutcomeState>({phase: 'idle'})
  const pending = useRef<AbortController | null>(null)

  useLayoutEffect(() => () => {
    pending.current?.abort()
    pending.current = null
  }, [])

  const load = async (cursor?: string) => {
    if (pending.current || !isSelectionCurrent()) return
    const controller = new AbortController()
    pending.current = controller
    const isCurrent = () => pending.current === controller && !controller.signal.aborted && isSelectionCurrent()
    setState({phase: 'loading'})
    try {
      const page = await processAgentOutcomesApi.list(tenant, instanceId, cursor, controller.signal)
      if (isCurrent()) setState({phase: 'page', page})
    } catch (failure) {
      if (!isCurrent()) return
      let message = t('outcomeLoadErr')
      if (authFailed(failure)) message = t('outcomeAuthErr')
      else if (failure instanceof ApiError && failure.status === 404) message = t('outcomeNotFoundErr')
      else if (cursor !== undefined && failure instanceof ApiError && failure.status === 400) {
        message = t('outcomeCursorErr')
      }
      setState({phase: 'error', message})
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  const columns: WorkspaceTableColumn<ProcessAgentOutcomeRow>[] = useMemo(() => [
    {title: t('colActivityId'), dataIndex: 'activityId', fieldType: 'text', width: 150},
    {title: t('colDispatchState'), dataIndex: 'dispatchState', fieldType: 'enum', width: 140},
    {title: t('colInboxState'), dataIndex: 'inboxState', fieldType: 'enum', width: 140},
    {
      title: t('colTerminalStatus'),
      dataIndex: 'terminalStatus',
      fieldType: 'enum',
      width: 160,
      render: (_, row) => row.terminalStatus ?? t('unrecorded'),
    },
    {
      title: t('colDispatchRecordedAt'),
      dataIndex: 'dispatchRecordedAt',
      key: 'dispatchRecordedAt',
      fieldType: 'datetime',
      width: 210,
      render: (_, row) => <LocalTime value={row.dispatchRecordedAt} />,
    },
    {
      title: t('colReceivedAt'),
      dataIndex: 'receivedAt',
      key: 'receivedAt',
      fieldType: 'datetime',
      width: 210,
      render: (_, row) => row.receivedAt === null ? t('unrecorded') : <LocalTime value={row.receivedAt} />,
    },
    {
      title: t('colDecidedAt'),
      dataIndex: 'decidedAt',
      key: 'decidedAt',
      fieldType: 'datetime',
      width: 210,
      render: (_, row) => row.decidedAt === null ? t('unrecorded') : <LocalTime value={row.decidedAt} />,
    },
  ], [t])
  const nextCursor = state.phase === 'page' ? state.page.nextCursor : null

  return <Card variant="borderless" className="surface-card" title={t('outcomeCardTitle')}>
    <Space orientation="vertical" className="full-width">
      <Typography.Text type="secondary">{t('outcomeSource')}</Typography.Text>
      <Typography.Text type="secondary">{t('outcomeHint')}</Typography.Text>
      <Button disabled={state.phase === 'loading'} onClick={() => void load()}>{t('outcomeQueryBtn')}</Button>
      {state.phase === 'loading' && <div role="status">{t('outcomeLoading')}</div>}
      {state.phase === 'error' && <Alert type="warning" showIcon title={state.message} />}
      {state.phase === 'page' && <>
        <Typography.Text>{t('outcomeObservedAt')}<LocalTime value={state.page.observedAt} /></Typography.Text>
        <WorkspaceTable<ProcessAgentOutcomeRow> rowKey="rowIndex" dataSource={state.page.items.map((row, rowIndex) => ({...row, rowIndex}))}
          columns={columns} locale={{emptyText: t('outcomeEmpty')}} />
      </>}
      {nextCursor !== null && <Button onClick={() => void load(nextCursor)}>{t('outcomeNextBtn')}</Button>}
    </Space>
  </Card>
}
