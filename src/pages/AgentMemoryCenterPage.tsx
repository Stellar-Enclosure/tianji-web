import {isTianquanSessionSnapshot} from '../auth/tianquanSession'
import {SearchOutlined} from '@ant-design/icons'
import {
  DEFAULT_WORKSPACE_PAGE_SIZE,
  useEmbeddedWorkbench,
  WorkspaceEllipsisText,
  WorkspaceList,
  WorkspaceTable,
  type WorkspaceTableColumn,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import {isRunId} from '../api/agent'
import {
  agentMemoryCenterApi,
  type MemoryAccessLogItem,
  type MemoryCenterItem,
  type MemoryCenterOverview,
  type ObservabilityAccessAuditItem,
} from '../api/agentMemoryCenter'
import {useAuth} from '../auth/AuthContext'
import {useTianjiNotify} from '../components/GlobalNotify'
import {RunContextDrawer} from '../components/agent/RunContextDrawer'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const PROFILE_SCOPE = 'user:profile'

const I18N = {
  'zh-CN': {
    title: '记忆中心',
    denied: '当前身份无法访问记忆中心。',
    query: '查询',
    confirmQuery: '确认查询',
    resetQuery: '重置',
    keywordLabel: '记忆内容或主题',
    auditKeyword: '查看人、事由或关联标识',
    viewMemory: '查看记忆',
    closeBtn: '关闭',
    capNotice: '最多返回最近 {count} 条，请缩小查询范围。',
    auditCapNotice: '最多显示最近 {count} 条审计记录。',
    overviewFailed: '读取记忆概览失败。',
    retry: '重试',
    tabProfile: '我的画像',
    tabAgent: '按 Agent',
    tabLogs: '访问与门禁日志',
    tabAuditTrail: '谁查看过我的内容',
    profileSwitchLabel: '允许各智能体读取与写入我的通用画像',
    agentFilterPlaceholder: '全部 Agent 私有作用域',
    actionFilterPlaceholder: '全部动作',
    refresh: '刷新',
    colContent: '记忆内容',
    colScope: '作用域',
    colKind: '类型',
    colTopic: '主题键',
    colRevision: '修订',
    colSource: '来源轮次',
    colRecallStats: '召回统计',
    colUpdatedAt: '更新时间',
    colActions: '操作',
    editBtn: '编辑',
    forgetBtn: '遗忘',
    forgetConfirm: '确认立即擦除该条记忆及其向量索引？擦除后下一轮对话立即不再召回。',
    confirmOk: '确认遗忘',
    cancelBtn: '取消',
    saveBtn: '保存修订',
    editModalTitle: '修订记忆内容',
    editInputLabel: '记忆文本',
    emptyMemories: '当前作用域下暂无有效长期记忆',
    emptyLogs: '暂无记忆访问或门禁拦截记录',
    saveSuccess: '记忆内容已修订并重建向量索引',
    saveFailed: '修订记忆失败，请检查是否包含敏感凭据或个人隐私信息。',
    forgetSuccess: '已遗忘并擦除该条记忆',
    forgetFailed: '遗忘记忆失败，请稍后重试。',
    toggleSuccessOn: '已开启跨 Agent 个人通用画像',
    toggleSuccessOff: '已关闭跨 Agent 个人通用画像，后续抽取将仅保存在对应 Agent 私有记忆中',
    toggleFailed: '更新画像开关失败，请重试。',
    recallCountFmt: '{count} 次',
    neverRecalled: '未召回',
    colLogTime: '时间',
    colLogAction: '动作',
    colLogReason: '原因码',
    colLogAgent: 'Agent',
    colLogScope: '作用域',
    colLogRun: '关联运行',
    viewRunContext: '查看上下文',
    emptyAuditTrail: '暂无管理员或审计人员查看过您的上下文或记忆内容',
    colAuditTime: '查看时间',
    colAuditViewer: '查看人账号',
    colAuditKind: '查看类型',
    colAuditTarget: '关联运行 / 作用域',
    colAuditReason: '审计事由',
  },
  'en-US': {
    title: 'Memory Center',
    denied: 'Your current identity cannot access the memory center.',
    query: 'Search',
    confirmQuery: 'Apply Search',
    resetQuery: 'Reset',
    keywordLabel: 'Memory text or topic',
    auditKeyword: 'Viewer, reason or related ID',
    viewMemory: 'View Memory',
    closeBtn: 'Close',
    capNotice: 'Up to {count} recent entries are returned. Narrow the search for more specific results.',
    auditCapNotice: 'Up to {count} recent audit records are displayed.',
    overviewFailed: 'Unable to load the memory overview.',
    retry: 'Retry',
    tabProfile: 'My Profile',
    tabAgent: 'By Agent',
    tabLogs: 'Access & Gate Logs',
    tabAuditTrail: 'Who Viewed My Content',
    profileSwitchLabel: 'Allow Agents to read & write my shared profile',
    agentFilterPlaceholder: 'All Agent-private scopes',
    actionFilterPlaceholder: 'All actions',
    refresh: 'Refresh',
    colContent: 'Memory Text',
    colScope: 'Scope',
    colKind: 'Kind',
    colTopic: 'Topic Key',
    colRevision: 'Rev',
    colSource: 'Source Run',
    colRecallStats: 'Recall Stats',
    colUpdatedAt: 'Updated At',
    colActions: 'Actions',
    editBtn: 'Edit',
    forgetBtn: 'Forget',
    forgetConfirm: 'Permanently erase this memory and its vector embedding? It will stop being recalled immediately.',
    confirmOk: 'Forget',
    cancelBtn: 'Cancel',
    saveBtn: 'Save Revision',
    editModalTitle: 'Edit Memory Text',
    editInputLabel: 'Memory Text',
    emptyMemories: 'No active long-term memories in this scope',
    emptyLogs: 'No memory access or safety-gate events recorded yet',
    saveSuccess: 'Memory updated and re-indexed',
    saveFailed: 'Failed to update memory. Ensure no secrets or PII are included.',
    forgetSuccess: 'Memory forgotten and redacted',
    forgetFailed: 'Failed to forget memory. Please retry.',
    toggleSuccessOn: 'Cross-Agent personal profile enabled',
    toggleSuccessOff: 'Cross-Agent personal profile disabled',
    toggleFailed: 'Failed to update profile sharing preference.',
    recallCountFmt: '{count} recalls',
    neverRecalled: 'Never recalled',
    colLogTime: 'Time',
    colLogAction: 'Action',
    colLogReason: 'Reason',
    colLogAgent: 'Agent',
    colLogScope: 'Scope',
    colLogRun: 'Run',
    viewRunContext: 'View Context',
    emptyAuditTrail: 'No admin or auditor has inspected your context or memory content',
    colAuditTime: 'Time',
    colAuditViewer: 'Viewer',
    colAuditKind: 'Resource Kind',
    colAuditTarget: 'Target Run / Scope',
    colAuditReason: 'Audit Reason',
  },
} as const satisfies BilingualDictionary

const ACTION_COLORS: Record<string, string> = {
  INJECT: 'cyan',
  OVERRIDDEN_BY_AGENT: 'orange',
  AUTO_CREATE: 'green',
  CORRECT: 'blue',
  FORGET: 'volcano',
  EXPIRE: 'default',
  DROP_GATE: 'red',
  DOWNGRADE_TO_AGENT: 'gold',
  USER_UNDO: 'purple',
  PROFILE_TOGGLE: 'geekblue',
}

const PAGE = 'tianji.page.memoryCenter'
const MEMORY_LIMIT = 500
const LOG_LIMIT = 200
const AUDIT_LIMIT = 200

type MemoryTab = 'profile' | 'agent' | 'logs' | 'audit-trail'
type SearchCriteria = Readonly<{keyword: string; action?: string; scopeId?: string; runId: string}>
type Rows =
  | {kind: 'memory'; items: readonly MemoryCenterItem[]; limitReached: boolean}
  | {kind: 'logs'; items: readonly MemoryAccessLogItem[]; limitReached: boolean}
  | {kind: 'audit'; items: readonly ObservabilityAccessAuditItem[]; limitReached: boolean}

type ReadResult<T> = {key: string; value: T} | {key: string; error: unknown}
type Mutation = 'toggle' | 'edit' | 'forget'

const EMPTY_CRITERIA: SearchCriteria = {keyword: '', runId: ''}
const emptyRows: readonly never[] = []
const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === 'AbortError'

function readAgentScope(scope: string | null): string | undefined {
  return scope && scope.startsWith('agent:') && scope.length > 6 && scope.length <= 128 ? scope : undefined
}

async function readRows(
  tenant: string, tab: MemoryTab, criteria: SearchCriteria, signal: AbortSignal,
): Promise<Rows> {
  if (tab === 'logs') {
    const items = await agentMemoryCenterApi.listAccessLogs(tenant, {
      action: criteria.action, runId: criteria.runId.trim() || undefined, limit: LOG_LIMIT,
    }, signal)
    return {kind: 'logs', items, limitReached: items.length >= LOG_LIMIT}
  }
  if (tab === 'audit-trail') {
    const items = await agentMemoryCenterApi.listAuditTrail(tenant, AUDIT_LIMIT, signal)
    return {kind: 'audit', items, limitReached: items.length >= AUDIT_LIMIT}
  }
  const scopeId = tab === 'profile' ? PROFILE_SCOPE : criteria.scopeId
  const allItems = await agentMemoryCenterApi.listItems(tenant, {
    state: 'ACTIVE', scopeId, keyword: criteria.keyword.trim() || undefined, limit: MEMORY_LIMIT,
  }, signal)
  const items = allItems.filter(row => tab === 'profile'
    ? row.scopeId === PROFILE_SCOPE
    : row.scopeId.startsWith('agent:') && (!scopeId || row.scopeId === scopeId))
  return {kind: 'memory', items, limitReached: allItems.length >= MEMORY_LIMIT}
}

export default function AgentMemoryCenterPage() {
  const {status, authorization, allows} = useAuth('agent')
  const {t} = useTianjiPageI18n('memoryCenter', I18N)
  if (status !== 'ready' || !authorization || !allows(PAGE)) {
    return <Alert type="warning" showIcon title={t('denied')} />
  }
  const {identity, binding} = authorization
  return <MemoryCenterContent key={JSON.stringify([
    identity.issuer, identity.tenantId, identity.subject, identity.resource, binding.requestEpoch,
  ])} tenant={identity.tenantId} />
}

function MemoryCenterContent({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const {t} = useTianjiPageI18n('memoryCenter', I18N)
  const [searchParams, setSearchParams] = useSearchParams()
  const [criteriaByTab, setCriteriaByTab] = useState<Partial<Record<MemoryTab, SearchCriteria>>>({})
  const rawTab = searchParams.get('tab')
  const activeTab: MemoryTab =
    rawTab === 'agent' || rawTab === 'logs' || rawTab === 'audit-trail' ? rawTab : 'profile'
  const scopeId = readAgentScope(searchParams.get('scope'))

  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'profile') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next, {replace: true})
  }

  const handleScopeChange = (nextScope: string | undefined) => {
    const next = new URLSearchParams(searchParams)
    if (nextScope) next.set('scope', nextScope)
    else next.delete('scope')
    setSearchParams(next, {replace: true})
  }

  const tabItems: {key: MemoryTab; label: string}[] = [
    {key: 'profile', label: t('tabProfile')},
    {key: 'agent', label: t('tabAgent')},
    {key: 'logs', label: t('tabLogs')},
    {key: 'audit-trail', label: t('tabAuditTrail')},
  ]

  return (
    <section className="workspace-list-page" aria-label={t('title')}>
      {!embedded && <div className="page-heading"><Typography.Title level={2}>{t('title')}</Typography.Title></div>}
      <Tabs
        activeKey={activeTab}
        onChange={handleTabChange}
        destroyOnHidden
        styles={{
          root: {flex: '1 1 0%', minHeight: 0, overflow: 'hidden'},
          body: {height: '100%', minHeight: 0, overflow: 'hidden'},
          content: {height: '100%', minHeight: 0},
          header: {marginBottom: 8},
        }}
        items={tabItems.map(tab => ({
          ...tab,
          style: {height: '100%', minHeight: 0, display: tab.key === activeTab ? 'flex' : undefined, flexDirection: 'column'},
          children: tab.key === activeTab ? (
            <MemoryTabWorkspace
              key={tab.key}
              tenant={tenant}
              tab={tab.key}
              label={tab.label}
              scopeId={scopeId}
              onScopeChange={handleScopeChange}
              criteria={criteriaByTab[tab.key] ?? EMPTY_CRITERIA}
              onCriteriaChange={next => setCriteriaByTab(prev => ({...prev, [tab.key]: next}))}
            />
          ) : null,
        }))}
      />
    </section>
  )
}

function MemoryTabWorkspace({
  tenant, tab, label, scopeId, onScopeChange, criteria, onCriteriaChange,
}: {
  tenant: string; tab: MemoryTab; label: string; scopeId?: string;
  onScopeChange: (scope: string | undefined) => void; criteria: SearchCriteria;
  onCriteriaChange: (criteria: SearchCriteria) => void;
}) {
  const {allows, authorization} = useAuth('agent')
  const [notify, notifyContext] = useTianjiNotify()
  const {locale, t} = useTianjiPageI18n('memoryCenter', I18N)
  const [draft, setDraft] = useState<SearchCriteria | null>(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [loadedRows, setLoadedRows] = useState<ReadResult<Rows>>()
  const [loadedOverview, setLoadedOverview] = useState<ReadResult<MemoryCenterOverview>>()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_WORKSPACE_PAGE_SIZE)
  const [editingItem, setEditingItem] = useState<MemoryCenterItem | null>(null)
  const [editingText, setEditingText] = useState('')
  const [viewedItem, setViewedItem] = useState<MemoryCenterItem | null>(null)
  const [contextRunId, setContextRunId] = useState<string>()
  const [mutation, setMutation] = useState<Mutation>()
  const mutationController = useRef<AbortController | null>(null)

  const memoryTab = tab === 'profile' || tab === 'agent'
  const activeCriteria = useMemo(() => ({...criteria, scopeId: tab === 'agent' ? scopeId : undefined}), [criteria, scopeId, tab])
  const requestKey = JSON.stringify([tab, activeCriteria, reloadTick])
  const overviewKey = String(reloadTick)
  const rowResult = loadedRows?.key === requestKey ? loadedRows : undefined
  const overviewResult = loadedOverview?.key === overviewKey ? loadedOverview : undefined
  const overview = overviewResult && 'value' in overviewResult ? overviewResult.value : undefined
  const rows = rowResult && 'value' in rowResult ? rowResult.value : undefined
  const loadError = rowResult && 'error' in rowResult ? rowResult.error : null
  const overviewError = overviewResult && 'error' in overviewResult ? overviewResult.error : null
  const canEdit = allows('tianji.button.memoryCenter.edit')
  const canForget = allows('tianji.button.memoryCenter.forget')
  const canToggle = allows('tianji.button.memoryCenter.toggleProfile')
  const canViewContext = allows('tianji.page.runDetail')
    && (!isTianquanSessionSnapshot(authorization?.snapshot) || allows('tianji.button.memoryCenter.viewContext'))

  const triggerReload = useCallback(() => setReloadTick(v => v + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    void readRows(tenant, tab, activeCriteria, controller.signal).then(
      value => { if (!controller.signal.aborted) setLoadedRows({key: requestKey, value}) },
      error => { if (!controller.signal.aborted && !isAbort(error)) setLoadedRows({key: requestKey, error}) },
    )
    return () => controller.abort()
  }, [tenant, tab, activeCriteria, requestKey])

  useEffect(() => {
    if (!memoryTab) return
    const controller = new AbortController()
    void agentMemoryCenterApi.getOverview(tenant, controller.signal).then(
      value => { if (!controller.signal.aborted) setLoadedOverview({key: overviewKey, value}) },
      error => { if (!controller.signal.aborted && !isAbort(error)) setLoadedOverview({key: overviewKey, error}) },
    )
    return () => controller.abort()
  }, [tenant, memoryTab, overviewKey])

  useEffect(() => () => { mutationController.current?.abort() }, [])

  const runMutation = useCallback(async (
    kind: Mutation, operation: (signal: AbortSignal) => Promise<string>, errorMessage: string,
  ) => {
    if (mutationController.current) return
    const controller = new AbortController()
    mutationController.current = controller
    setMutation(kind)
    try {
      const successMessage = await operation(controller.signal)
      if (controller.signal.aborted) return
      notify.success(successMessage)
      if (kind === 'edit') {
        setEditingItem(null)
        setEditingText('')
      }
      triggerReload()
    } catch {
      if (!controller.signal.aborted) notify.error(errorMessage)
    } finally {
      if (mutationController.current === controller) {
        mutationController.current = null
        if (!controller.signal.aborted) setMutation(undefined)
      }
    }
  }, [notify, triggerReload])

  const handleToggle = (checked: boolean) => {
    if (!canToggle || !overview) return
    void runMutation('toggle', async signal => {
      const res = await agentMemoryCenterApi.setProfilePreference(tenant, checked, signal)
      return res.profileEnabled ? t('toggleSuccessOn') : t('toggleSuccessOff')
    }, t('toggleFailed'))
  }

  const handleConfirmEdit = () => {
    if (!canEdit || !editingItem || !editingText.trim()) return
    void runMutation('edit', async signal => {
      await agentMemoryCenterApi.updateItem(tenant, editingItem.scopeId, editingItem.memoryId, editingText.trim(), signal)
      return t('saveSuccess')
    }, t('saveFailed'))
  }

  const handleForget = useCallback((item: MemoryCenterItem) => {
    if (!canForget) return
    void runMutation('forget', async signal => {
      await agentMemoryCenterApi.forgetItem(tenant, item.scopeId, item.memoryId, signal)
      return t('forgetSuccess')
    }, t('forgetFailed'))
  }, [canForget, runMutation, t, tenant])

  const formatter = useMemo(() => new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }), [locale])
  const renderTime = useCallback((value: string) => {
    const date = new Date(value)
    return <WorkspaceEllipsisText value={Number.isNaN(date.valueOf()) ? value : formatter.format(date)}
      tooltip={value} />
  }, [formatter])

  const contextAction = useCallback((runId: string | null) => (
    canViewContext && runId && isRunId(runId)
      ? <Button type="link" size="small" onClick={() => setContextRunId(runId)}>{t('viewRunContext')}</Button>
      : null
  ), [canViewContext, t])

  const agentScopeOptions = useMemo(() => {
    const options = (overview?.agentScopes ?? []).map(s => ({value: s.scopeId, label: `${s.agentKey} (${s.activeCount})`}))
    if (scopeId && !options.some(option => option.value === scopeId)) {
      return [...options, {value: scopeId, label: scopeId}]
    }
    return options
  }, [overview, scopeId])

  const memoryColumns = useMemo<WorkspaceTableColumn<MemoryCenterItem>[]>(() => [
    {title: t('colContent'), dataIndex: 'text', fieldType: 'text', width: 360,
      render: (value: string | null) => <WorkspaceEllipsisText value={value} tooltip={value ?? undefined} />},
    {title: t('colScope'), dataIndex: 'scopeId', fieldType: 'enum', width: 180},
    {title: t('colKind'), dataIndex: 'kind', fieldType: 'enum', width: 120,
      render: (kind: string) => <Tag style={{margin: 0}}>{kind}</Tag>},
    {title: t('colTopic'), dataIndex: 'topicKey', fieldType: 'text', width: 130, code: true},
    {title: t('colRevision'), dataIndex: 'revision', fieldType: 'number', width: 78, align: 'right',
      render: (revision: number) => `v${revision}`},
    {title: t('colLogAgent'), dataIndex: 'sourceAgentKey', fieldType: 'text', width: 190},
    {title: t('colSource'), dataIndex: 'sourceRunId', fieldType: 'text', width: 180, code: true},
    {title: t('colRecallStats'), dataIndex: 'recallCount', fieldType: 'number', width: 140, align: 'right',
      render: (_: unknown, row) => (
        <WorkspaceEllipsisText value={row.recallCount > 0 ? t('recallCountFmt', {count: row.recallCount}) : t('neverRecalled')}
          tooltip={row.recalledByAgents.length ? row.recalledByAgents.join(', ') : undefined} />
      )},
    {title: t('colUpdatedAt'), dataIndex: 'updatedAt', fieldType: 'datetime', width: 190, render: renderTime},
    {title: t('colActions'), key: 'actions', isAction: true, width: 290,
      render: (_: unknown, row) => (
        <>
          <Button type="link" size="small" onClick={() => setViewedItem(row)}>{t('viewMemory')}</Button>
          {contextAction(row.sourceRunId)}
          {canEdit && <Button type="link" size="small" disabled={!!mutation} onClick={() => {
            setEditingItem(row)
            setEditingText(row.text ?? '')
          }}>{t('editBtn')}</Button>}
          {canForget && <Popconfirm title={t('forgetConfirm')} okText={t('confirmOk')} cancelText={t('cancelBtn')}
            disabled={!!mutation} onConfirm={() => handleForget(row)}>
            <Button type="link" size="small" danger disabled={!!mutation}>{t('forgetBtn')}</Button>
          </Popconfirm>}
        </>
      )},
  ], [canEdit, canForget, contextAction, handleForget, mutation, renderTime, t])

  const logColumns = useMemo<WorkspaceTableColumn<MemoryAccessLogItem>[]>(() => [
    {title: t('colLogTime'), dataIndex: 'createdAt', fieldType: 'datetime', width: 190, render: renderTime},
    {title: t('colLogAction'), dataIndex: 'action', fieldType: 'enum', width: 190,
      render: (action: string) => <Tag color={ACTION_COLORS[action] ?? 'default'} style={{margin: 0}}>{action}</Tag>},
    {title: t('colLogReason'), dataIndex: 'reasonCode', fieldType: 'text', width: 200, code: true},
    {title: t('colLogAgent'), dataIndex: 'agentKey', fieldType: 'text', width: 220},
    {title: t('colLogScope'), dataIndex: 'scopeId', fieldType: 'text', width: 180},
    {title: t('colLogRun'), dataIndex: 'runId', fieldType: 'text', width: 180, code: true},
    {title: t('colActions'), isAction: true, key: 'actions', width: 120,
      render: (_: unknown, row) => contextAction(row.runId)},
  ], [contextAction, renderTime, t])

  const auditColumns = useMemo<WorkspaceTableColumn<ObservabilityAccessAuditItem>[]>(() => [
    {title: t('colAuditTime'), dataIndex: 'createdAt', fieldType: 'datetime', width: 190, render: renderTime},
    {title: t('colAuditViewer'), dataIndex: 'viewerSubject', fieldType: 'text', width: 170},
    {title: t('colAuditKind'), dataIndex: 'resourceKind', fieldType: 'enum', width: 190,
      render: (kind: string) => <Tag color={kind === 'CONTEXT_CONTENT' ? 'volcano' : 'purple'} style={{margin: 0}}>{kind}</Tag>},
    {title: t('colAuditTarget'), dataIndex: 'targetRunId', fieldType: 'text', width: 240,
      render: (_: unknown, row) => <WorkspaceEllipsisText value={row.targetRunId ?? row.targetScopeId}
        tooltip={[row.targetRunId, row.targetScopeId, row.targetMemoryId].filter(Boolean).join(' / ')} />},
    {title: t('colAuditReason'), dataIndex: 'reason', fieldType: 'text', width: 320,
      render: (reason: string) => <WorkspaceEllipsisText value={reason} tooltip={reason} />},
    {title: t('colActions'), isAction: true, key: 'actions', width: 120,
      render: (_: unknown, row) => contextAction(row.targetRunId)},
  ], [contextAction, renderTime, t])

  const auditRows = useMemo(() => {
    if (rows?.kind !== 'audit') return emptyRows
    const keyword = criteria.keyword.trim().toLowerCase()
    return !keyword ? rows.items : rows.items.filter(row => [
      row.viewerSubject, row.reason, row.resourceKind, row.targetRunId, row.targetScopeId, row.targetMemoryId,
    ].some(value => value?.toLowerCase().includes(keyword)))
  }, [rows, criteria.keyword])

  const total = rows?.kind === 'audit' ? auditRows.length : rows?.items.length ?? 0
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)))
  const start = (currentPage - 1) * pageSize
  const slice = <T,>(items: readonly T[]) => items.slice(start, start + pageSize)

  const table = tab === 'logs' ? (
    <WorkspaceTable<MemoryAccessLogItem> rowKey="logId" columns={logColumns}
      locale={{emptyText: t('emptyLogs')}} selectable={false}
      dataSource={slice(rows?.kind === 'logs' ? rows.items : emptyRows)} />
  ) : tab === 'audit-trail' ? (
    <WorkspaceTable<ObservabilityAccessAuditItem> rowKey="auditId" columns={auditColumns}
      locale={{emptyText: t('emptyAuditTrail')}} selectable={false} dataSource={slice(auditRows)} />
  ) : (
    <WorkspaceTable<MemoryCenterItem> rowKey={r => JSON.stringify([r.scopeId, r.memoryId])} columns={memoryColumns}
      locale={{emptyText: t('emptyMemories')}} selectable={false}
      dataSource={slice(rows?.kind === 'memory' ? rows.items : emptyRows)} />
  )

  const queryCount = [criteria.keyword.trim(), criteria.action, criteria.runId.trim(), tab === 'agent' ? scopeId : undefined]
    .filter(Boolean).length
  const confirmQuery = () => {
    if (!draft) return
    setPage(1)
    onCriteriaChange({keyword: draft.keyword.trim(), action: draft.action, runId: draft.runId.trim()})
    if (tab === 'agent') onScopeChange(draft.scopeId)
    setDraft(null)
  }
  const cap = tab === 'logs' ? LOG_LIMIT : tab === 'audit-trail' ? AUDIT_LIMIT : MEMORY_LIMIT

  return (
    <>
      {notifyContext}
      {memoryTab && !!overviewError && <Alert type="error" showIcon title={t('overviewFailed')}
        action={<Button size="small" onClick={triggerReload}>{t('retry')}</Button>} />}
      <WorkspaceList
        ariaLabel={label}
        onRefresh={triggerReload}
        refreshLabel={t('refresh')}
        preserveTableOnEmpty
        actions={(
          <Space wrap>
            <Button icon={<SearchOutlined />} type={queryCount ? 'primary' : 'default'}
              onClick={() => setDraft(activeCriteria)}>
              {t('query')}{queryCount > 0 ? ` (${queryCount})` : ''}
            </Button>
            {tab === 'profile' && overview && <Space wrap>
              <Switch
                aria-label={t('profileSwitchLabel')}
                checked={overview.profileEnabled}
                loading={mutation === 'toggle'}
                disabled={!canToggle || !!mutation}
                onChange={handleToggle}
              />
              <Typography.Text>{t('profileSwitchLabel')}</Typography.Text>
            </Space>}
          </Space>
        )}
        pageState={{loading: !rowResult, error: loadError, empty: total === 0, onRetry: triggerReload}}
        table={table}
        pagination={{
          mode: 'page', current: currentPage, pageSize, total,
          onChange: (nextPage, nextSize) => {setPage(nextSize === pageSize ? nextPage : 1); setPageSize(nextSize)},
        }}
        footer={rows?.limitReached ? <Typography.Text type="secondary">
          {t(tab === 'audit-trail' ? 'auditCapNotice' : 'capNotice', {count: cap})}
        </Typography.Text> : undefined}
      />
      <Modal
        open={draft !== null}
        title={t('query')}
        destroyOnHidden
        onCancel={() => setDraft(null)}
        footer={[
          <Button key="reset" onClick={() => setDraft(EMPTY_CRITERIA)}>{t('resetQuery')}</Button>,
          <Button key="cancel" onClick={() => setDraft(null)}>{t('cancelBtn')}</Button>,
          <Button key="search" type="primary" onClick={confirmQuery}>{t('confirmQuery')}</Button>,
        ]}
      >
        {draft && <Form layout="vertical" onFinish={confirmQuery}>
          {tab === 'agent' && <Form.Item label={t('colScope')} htmlFor="memory-query-scope">
            <Select<string> id="memory-query-scope" allowClear
              placeholder={t('agentFilterPlaceholder')} value={draft.scopeId}
              options={agentScopeOptions} onChange={value => setDraft({...draft, scopeId: value})} />
          </Form.Item>}
          {tab === 'logs' ? <>
            <Form.Item label={t('colLogAction')} htmlFor="memory-query-action">
              <Select<string> id="memory-query-action" allowClear
                placeholder={t('actionFilterPlaceholder')} value={draft.action}
                options={Object.keys(ACTION_COLORS).map(action => ({value: action, label: action}))}
                onChange={value => setDraft({...draft, action: value})} />
            </Form.Item>
            <Form.Item label={t('colLogRun')} htmlFor="memory-query-run">
              <Input id="memory-query-run" maxLength={128} allowClear value={draft.runId}
                onChange={event => setDraft({...draft, runId: event.target.value})} />
            </Form.Item>
          </> : <Form.Item label={t(tab === 'audit-trail' ? 'auditKeyword' : 'keywordLabel')} htmlFor="memory-query-keyword">
            <Input id="memory-query-keyword" maxLength={200} allowClear value={draft.keyword}
              onChange={event => setDraft({...draft, keyword: event.target.value})}
              onPressEnter={confirmQuery} />
          </Form.Item>}
        </Form>}
      </Modal>
      <Modal
        open={viewedItem !== null}
        title={t('viewMemory')}
        onCancel={() => setViewedItem(null)}
        footer={<Button onClick={() => setViewedItem(null)}>{t('closeBtn')}</Button>}
        destroyOnHidden
      >
        <Typography.Paragraph style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '55vh', overflowY: 'auto'}}>
          {viewedItem?.text ?? '—'}
        </Typography.Paragraph>
      </Modal>
      <Modal
        open={editingItem !== null && canEdit}
        title={t('editModalTitle')}
        okText={t('saveBtn')}
        cancelText={t('cancelBtn')}
        confirmLoading={mutation === 'edit'}
        okButtonProps={{disabled: !editingText.trim() || !canEdit || (!!mutation && mutation !== 'edit')}}
        cancelButtonProps={{disabled: mutation === 'edit'}}
        destroyOnHidden
        onCancel={() => { if (mutation !== 'edit') {setEditingItem(null); setEditingText('')} }}
        onOk={handleConfirmEdit}
      >
        <Input.TextArea aria-label={t('editInputLabel')} rows={6} maxLength={2000} showCount
          readOnly={mutation === 'edit'} value={editingText} onChange={event => setEditingText(event.target.value)} />
      </Modal>
      <RunContextDrawer runId={canViewContext ? contextRunId : undefined} onClose={() => setContextRunId(undefined)} />
    </>
  )
}
