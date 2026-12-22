import {SearchOutlined} from '@ant-design/icons'
import {
  DEFAULT_WORKSPACE_PAGE_SIZE,
  DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
  WorkspaceEllipsisText,
  WorkspaceList,
  WorkspaceOverflowTags,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {permissionContextKey} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {
  Alert,
  AutoComplete,
  Button,
  Descriptions,
  Form,
  Input,
  Modal,
  Segmented,
  Space,
  Tag,
  Typography,
} from 'antd'
import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {useSearchParams} from 'react-router-dom'
import type {MemoryCenterItem} from '../api/agentMemoryCenter'
import {
  agentObservabilityAdminApi,
  type AgentContextSummaryRow,
  type AgentsObservabilitySummary,
  type DesensitizedObservedTurn,
} from '../api/agentObservabilityAdmin'
import type {TurnContextContent} from '../api/agentContext'
import {useAuth} from '../auth/AuthContext'
import {ContextContentView} from '../components/agent/ContextContentView'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const I18N = {
  'zh-CN': {
    title: 'Agent 上下文与记忆',
    denied: '当前身份无权访问此页面。',
    query: '查询',
    applyQuery: '应用查询',
    reset: '重置',
    queryTitle: '查询轮次',
    invalidAgentKey: 'Agent 标识不能超过 128 个字符。',
    boundedTurns: '最近最多 {limit} 轮',
    viewTurns: '轮次明细',
    viewAgents: 'Agent 汇总',
    viewAgentTurns: '查看轮次',
    kpiTotalTurns: '近期轮次总数',
    kpiCompactions: '滚动摘要压缩',
    kpiMemoryRecalls: '记忆命中轮次',
    kpiMemoryWrites: '自动记住条数',
    kpiGateDrops: '安全门禁拦截',
    filterAgentPlaceholder: '全部 Agent',
    emptyAgents: '权限范围内暂无上下文运行数据',
    emptyTurns: '暂无匹配轮次明细',
    colAgent: 'Agent',
    colTurns: '轮次数',
    colUsers: '去重用户',
    colTokens: '输入 Token (均值 / P95)',
    colCacheRatio: '缓存命中率',
    colTrimCompaction: '裁剪 / 压缩',
    colMemoryStats: '记忆 (命中 / 写入 / 拦截)',
    colZones: 'Z0-Z5 均值分布',
    colLastTurn: '最近运行',
    colTime: '时间',
    colPseudonym: '匿名用户',
    colModel: '模型',
    colRunId: '运行标识',
    colChatId: '会话标识',
    colEstimatedInput: '预估输入 Token',
    colActualInput: '实际输入 Token',
    colCachedTokens: '缓存 Token',
    colOutputTokens: '输出 Token',
    colWindow: '窗口上限',
    colTrimCount: '裁剪数',
    colSummaryRev: '摘要修订',
    colTurnMemory: '注入 / 写入',
    colContentAvailable: '上下文正文',
    contentAvailable: '已留存',
    contentUnavailable: '未留存或过期',
    turnZones: '分区 Token',
    colActions: '审计操作',
    btnInspectContent: '审计正文',
    btnAuditMemories: '审计记忆',
    noAuditPrivilege: '未授予正文审计权限',
    modalInspectContentTitle: '审计查看脱敏上下文正文',
    modalInspectMemoryTitle: '审计查看用户当前全部有效长期记忆',
    reasonLabel: '审计事由（至少 8 个字符，将写入不可篡改审计表并向目标用户展示）',
    reasonPlaceholder: '请输入工单号或线上排障事由，至少 8 个字符',
    reasonTooShort: '审计事由至少需要 8 个有效字符',
    submitInspect: '提交事由并查看',
    closeBtn: '关闭',
    inspectFailed: '审计查看失败，请确认权限范围与事由格式。',
    emptyAuditedMemories: '该用户当前无有效长期记忆条目',
    colMemScope: '作用域',
    colMemKind: '类型',
    colMemTopic: '主题键',
    colMemText: '记忆内容',
    colMemUpdated: '更新时间',
    noContent: '—',
  },
  'en-US': {
    title: 'Agent Context & Memory',
    denied: 'The current identity cannot access this page.',
    query: 'Search',
    applyQuery: 'Apply Search',
    reset: 'Reset',
    queryTitle: 'Search Turns',
    invalidAgentKey: 'Agent ID must not exceed 128 characters.',
    boundedTurns: 'Up to {limit} recent turns',
    viewTurns: 'Turn Details',
    viewAgents: 'Agent Summary',
    viewAgentTurns: 'View Turns',
    kpiTotalTurns: 'Recent Turns',
    kpiCompactions: 'Compactions',
    kpiMemoryRecalls: 'Memory Recall Hits',
    kpiMemoryWrites: 'Auto-Written Memories',
    kpiGateDrops: 'Safety Gate Drops',
    filterAgentPlaceholder: 'All Agents',
    emptyAgents: 'No Agent turn context records within current data scope',
    emptyTurns: 'No matching desensitized turns',
    colAgent: 'Agent',
    colTurns: 'Turns',
    colUsers: 'Distinct Users',
    colTokens: 'Input Tokens (Avg / P95)',
    colCacheRatio: 'Cache Hit Ratio',
    colTrimCompaction: 'Trims / Compactions',
    colMemoryStats: 'Memory (Hits / Writes / Drops)',
    colZones: 'Z0-Z5 Avg Tokens',
    colLastTurn: 'Last Turn',
    colTime: 'Time',
    colPseudonym: 'User Pseudonym',
    colModel: 'Model',
    colRunId: 'Run ID',
    colChatId: 'Chat ID',
    colEstimatedInput: 'Estimated Input Tokens',
    colActualInput: 'Actual Input Tokens',
    colCachedTokens: 'Cached Tokens',
    colOutputTokens: 'Output Tokens',
    colWindow: 'Window Limit',
    colTrimCount: 'Trims',
    colSummaryRev: 'Summary Rev',
    colTurnMemory: 'Injected / Written',
    colContentAvailable: 'Context Content',
    contentAvailable: 'Retained',
    contentUnavailable: 'Not Captured or Expired',
    turnZones: 'Zone Tokens',
    colActions: 'Audited Actions',
    btnInspectContent: 'Audit Content',
    btnAuditMemories: 'Audit Memory',
    noAuditPrivilege: 'Opt-in audit permission not granted',
    modalInspectContentTitle: 'Audited Context Content Inspection',
    modalInspectMemoryTitle: 'Audited Inspection of All Current Active User Memories',
    reasonLabel: 'Audit Reason (at least 8 chars; recorded immutably and visible to user)',
    reasonPlaceholder: 'Enter incident ticket or troubleshooting justification (min 8 chars)',
    reasonTooShort: 'Audit reason must be at least 8 characters',
    submitInspect: 'Record Audit & View',
    closeBtn: 'Close',
    inspectFailed: 'Audited inspection failed. Check RBAC3 grant and data scope.',
    emptyAuditedMemories: 'No active long-term memories for this user',
    colMemScope: 'Scope',
    colMemKind: 'Kind',
    colMemTopic: 'Topic',
    colMemText: 'Memory Text',
    colMemUpdated: 'Updated At',
    noContent: '—',
  },
} as const satisfies BilingualDictionary

const ZONE_KEYS = ['Z0', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const
const TURN_LIMIT = 200
const PAGE = 'tianji.page.agentContextOverview'

type OverviewView = 'turns' | 'agents'
type InspectionTarget = {
  requestKey: string
  mode: 'CONTENT' | 'MEMORY'
  row: DesensitizedObservedTurn
}
type OverviewResult =
  | {key: string; summary: AgentsObservabilitySummary; turns: readonly DesensitizedObservedTurn[]}
  | {key: string; error: unknown}

export default function AgentContextOverviewPage() {
  const {status, authorization, allows} = useAuth('agent')
  const {t} = useTianjiPageI18n('agentContextOverview', I18N)
  const [searchParams] = useSearchParams()
  if (status !== 'ready' || !authorization || !allows(PAGE)) {
    return <Alert type="warning" showIcon title={t('denied')} />
  }

  const key = JSON.stringify([
    permissionContextKey(authorization.binding),
    authorization.identity.resource,
    [...authorization.snapshot.permissionCodes].sort(),
    searchParams.get('agentKey') || undefined,
  ])
  return <AgentContextWorkspace key={key} tenant={authorization.identity.tenantId} />
}

function AgentContextWorkspace({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const {t, locale} = useTianjiPageI18n('agentContextOverview', I18N)
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedAgent = searchParams.get('agentKey') || undefined
  const [view, setView] = useState<OverviewView>('turns')
  const [queryOpen, setQueryOpen] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const [result, setResult] = useState<OverviewResult>()
  const [inspection, setInspection] = useState<InspectionTarget>()
  const pageKey = JSON.stringify([view, selectedAgent])
  const requestKey = JSON.stringify([selectedAgent, reloadTick])
  const [pagination, setPagination] = useState({
    key: pageKey, current: 1, pageSize: DEFAULT_WORKSPACE_PAGE_SIZE,
  })

  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void Promise.all([
        agentObservabilityAdminApi.getAgentsSummary(tenant, controller.signal),
        agentObservabilityAdminApi.listRuns(tenant, {agentKey: selectedAgent, limit: TURN_LIMIT}, controller.signal),
      ]).then(([summary, turns]) => {
        if (!controller.signal.aborted) setResult({key: requestKey, summary, turns})
      }).catch(error => {
        if (!controller.signal.aborted) setResult({key: requestKey, error})
      })
    })
    return () => controller.abort()
  }, [tenant, selectedAgent, requestKey])

  const current = result?.key === requestKey ? result : undefined
  const data = current && 'summary' in current ? current : undefined
  const summary = data?.summary
  const turns = data?.turns ?? []
  const agents = summary?.agents ?? []
  const canInspectContent = summary?.canInspectContextContent === true
  const canAuditMemories = summary?.canAuditMemories === true
  const total = view === 'turns' ? turns.length : agents.length
  const {pageSize} = pagination
  const currentPage = Math.min(pagination.key === pageKey ? pagination.current : 1, Math.max(1, Math.ceil(total / pageSize)))
  const offset = (currentPage - 1) * pageSize

  const refresh = () => {
    setInspection(undefined)
    setReloadTick(v => v + 1)
  }

  const applyAgent = (agentKey?: string) => {
    setQueryOpen(false)
    setInspection(undefined)
    setView('turns')
    setPagination(prev => ({...prev, current: 1}))
    if (agentKey === selectedAgent) {
      refresh()
      return
    }
    const next = new URLSearchParams(searchParams)
    if (agentKey) next.set('agentKey', agentKey)
    else next.delete('agentKey')
    setSearchParams(next, {replace: true})
  }

  const formatTime = (time?: string | null) => time
    ? <time dateTime={time} title={time}>{new Date(time).toLocaleString(locale)}</time> : '—'
  const renderZones = (zones: Readonly<Record<string, number>>) => (
    <WorkspaceOverflowTags
      items={ZONE_KEYS.filter(zone => (zones[zone] ?? 0) > 0).map(zone => ({
        key: zone, label: `${zone}: ${zones[zone]}`,
      }))}
      maxVisible={3}
    />
  )

  const agentColumns: WorkspaceTableColumn<AgentContextSummaryRow>[] = [
    {title: t('colAgent'), dataIndex: 'agentKey', fieldType: 'text', code: true, width: 220},
    {title: t('colTurns'), dataIndex: 'turnCount', fieldType: 'number', align: 'right', width: 100},
    {title: t('colUsers'), dataIndex: 'distinctUsers', fieldType: 'number', align: 'right', width: 100},
    {
      title: t('colTokens'), key: 'tokens', width: 180, align: 'right',
      render: (_, row) => `${row.avgInputTokens} / ${row.p95InputTokens}`,
    },
    {
      title: t('colCacheRatio'), dataIndex: 'cachedTokensRatio', fieldType: 'number', align: 'right', width: 120,
      render: (ratio: number) => `${(ratio * 100).toFixed(1)}%`,
    },
    {
      title: t('colTrimCompaction'), key: 'trimCompaction', width: 140, align: 'right',
      render: (_, row) => `${row.trimTurnCount} / ${row.compactionTurnCount}`,
    },
    {
      title: t('colMemoryStats'), key: 'memoryStats', width: 170, align: 'right',
      render: (_, row) => `${row.recalledMemoryHits} / ${row.autoWrittenCount} / ${row.gateDropCount}`,
    },
    {title: t('colZones'), key: 'zones', width: 250, render: (_, row) => renderZones(row.avgZones)},
    {
      title: t('colLastTurn'), dataIndex: 'lastTurnAt', fieldType: 'datetime', width: 190,
      render: (time: string | null) => formatTime(time),
    },
    {
      title: t('colActions'), key: 'actions', isAction: true, width: 100,
      render: (_, row) => <Button type="link" size="small" onClick={() => applyAgent(row.agentKey)}>{t('viewAgentTurns')}</Button>,
    },
  ]

  const turnColumns: WorkspaceTableColumn<DesensitizedObservedTurn>[] = [
    {title: t('colTime'), dataIndex: 'createdAt', fieldType: 'datetime', width: 170, render: (time: string) => formatTime(time)},
    {title: t('colAgent'), dataIndex: 'agentKey', fieldType: 'text', code: true, width: 200},
    {title: t('colPseudonym'), dataIndex: 'userPseudonym', fieldType: 'text', width: 120},
    {
      title: t('colContentAvailable'), dataIndex: 'contentAvailable', fieldType: 'enum', width: 140,
      filterOptions: [
        {value: true, label: t('contentAvailable')},
        {value: false, label: t('contentUnavailable')},
      ],
      render: (available: boolean) => (
        <Tag color={available ? 'success' : 'default'} style={{margin: 0}}>
          {t(available ? 'contentAvailable' : 'contentUnavailable')}
        </Tag>
      ),
    },
    {
      title: t('colTurnMemory'), key: 'turnMemory', width: 110, align: 'right',
      render: (_, row) => `${row.recalledCount} / ${row.autoWrittenCount}`,
    },
    {title: t('colTrimCount'), dataIndex: 'trimCount', fieldType: 'number', align: 'right', width: 90},
    {title: t('colSummaryRev'), dataIndex: 'summaryRevision', fieldType: 'number', align: 'right', width: 110},
    {title: t('colActualInput'), dataIndex: 'actualInputTokens', fieldType: 'number', align: 'right', width: 150},
    {title: t('colEstimatedInput'), dataIndex: 'estimatedInputTokens', fieldType: 'number', align: 'right', width: 150},
    {title: t('colCachedTokens'), dataIndex: 'cachedTokens', fieldType: 'number', align: 'right', width: 125},
    {title: t('colOutputTokens'), dataIndex: 'outputTokens', fieldType: 'number', align: 'right', width: 125},
    {title: t('colWindow'), dataIndex: 'windowTokens', fieldType: 'number', align: 'right', width: 125},
    {title: t('turnZones'), key: 'zones', width: 250, render: (_, row) => renderZones(row.zones)},
    {title: t('colRunId'), dataIndex: 'runId', fieldType: 'text', code: true, width: 180},
    {title: t('colChatId'), dataIndex: 'chatId', fieldType: 'text', code: true, width: 180},
    {title: t('colModel'), dataIndex: 'modelAlias', fieldType: 'text', width: 150},
    {
      title: t('colActions'), key: 'actions', isAction: true, width: 205,
      render: (_, row) => {
        if (!canInspectContent && !canAuditMemories) return <Typography.Text type="secondary">{t('noAuditPrivilege')}</Typography.Text>
        return <>
          {canInspectContent && row.contentAvailable && (
            <Button type="link" size="small" onClick={() => setInspection({requestKey, mode: 'CONTENT', row})}>{t('btnInspectContent')}</Button>
          )}
          {canAuditMemories && (
            <Button type="link" size="small" onClick={() => setInspection({requestKey, mode: 'MEMORY', row})}>{t('btnAuditMemories')}</Button>
          )}
        </>
      },
    },
  ]

  return (
    <section className="workspace-list-page" aria-label={embedded ? t('title') : undefined} aria-labelledby={embedded ? undefined : 'agent-context-title'}>
      {!embedded && <div className="page-heading" style={{flex: '0 0 auto'}}>
        <Typography.Title id="agent-context-title" level={2}>{t('title')}</Typography.Title>
      </div>}
      {view === 'agents' && summary && <Space wrap size="large" style={{flex: '0 0 auto'}}>
        <Typography.Text>{t('kpiTotalTurns')} <strong>{summary.totalTurns}</strong></Typography.Text>
        <Typography.Text>{t('kpiCompactions')} <strong>{summary.totalCompactions}</strong></Typography.Text>
        <Typography.Text>{t('kpiMemoryRecalls')} <strong>{summary.totalMemoryRecalls}</strong></Typography.Text>
        <Typography.Text>{t('kpiMemoryWrites')} <strong>{summary.totalMemoryWrites}</strong></Typography.Text>
        <Typography.Text>{t('kpiGateDrops')} <strong>{summary.totalGateDrops}</strong></Typography.Text>
      </Space>}
      <WorkspaceList
        ariaLabel={t(view === 'turns' ? 'viewTurns' : 'viewAgents')}
        onRefresh={refresh}
        preserveTableOnEmpty
        actions={<Space wrap>
          <Segmented<OverviewView>
            value={view}
            options={[
              {value: 'turns', label: t('viewTurns')},
              {value: 'agents', label: t('viewAgents')},
            ]}
            onChange={v => { setView(v); setInspection(undefined) }}
          />
          {view === 'turns' && <>
            <Button icon={<SearchOutlined aria-hidden="true" />} onClick={() => setQueryOpen(true)}>{t('query')}</Button>
            {selectedAgent && <Tag closable onClose={event => { event.preventDefault(); applyAgent() }}>
              <WorkspaceEllipsisText value={selectedAgent} maxWidth={200} />
            </Tag>}
          </>}
        </Space>}
        pageState={{
          loading: !current,
          error: current && 'error' in current ? current.error : null,
          empty: total === 0,
          onRetry: refresh,
        }}
        table={view === 'turns' ? (
          <WorkspaceTable<DesensitizedObservedTurn>
            key={pageKey}
            rowKey="runId"
            dataSource={turns.slice(offset, offset + pageSize)}
            columns={turnColumns}
            locale={{emptyText: t('emptyTurns')}}
          />
        ) : (
          <WorkspaceTable<AgentContextSummaryRow>
            key={pageKey}
            rowKey="agentKey"
            dataSource={agents.slice(offset, offset + pageSize)}
            columns={agentColumns}
            locale={{emptyText: t('emptyAgents')}}
          />
        )}
        pagination={{
          mode: 'page',
          current: currentPage,
          pageSize,
          total,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          onChange: (page, size) => setPagination({key: pageKey, current: page, pageSize: size}),
        }}
        footer={view === 'turns' && <Typography.Text type="secondary">{t('boundedTurns', {limit: TURN_LIMIT})}</Typography.Text>}
      />

      {queryOpen && <AgentTurnQueryModal
        key={selectedAgent ?? ''}
        selectedAgent={selectedAgent}
        agents={agents}
        onApply={applyAgent}
        onCancel={() => setQueryOpen(false)}
      />}
      {inspection?.requestKey === requestKey && (inspection.mode === 'CONTENT' ? canInspectContent : canAuditMemories) && (
        <AuditInspectionModal
          key={JSON.stringify([inspection.mode, inspection.row.runId])}
          tenant={tenant}
          target={inspection}
          onClose={() => setInspection(undefined)}
        />
      )}
    </section>
  )
}

function AgentTurnQueryModal({selectedAgent, agents, onApply, onCancel}: {
  selectedAgent?: string
  agents: readonly AgentContextSummaryRow[]
  onApply: (agentKey?: string) => void
  onCancel: () => void
}) {
  const {t} = useTianjiPageI18n('agentContextOverview', I18N)
  const [draft, setDraft] = useState(selectedAgent ?? '')
  const invalid = draft.trim().length > 128

  return <Modal
    open
    title={t('queryTitle')}
    onCancel={onCancel}
    footer={[
      <Button key="reset" onClick={() => setDraft('')}>{t('reset')}</Button>,
      <Button key="cancel" onClick={onCancel}>{t('closeBtn')}</Button>,
      <Button key="apply" type="primary" disabled={invalid} onClick={() => onApply(draft.trim() || undefined)}>{t('applyQuery')}</Button>,
    ]}
  >
    <Form layout="vertical" onFinish={() => { if (!invalid) onApply(draft.trim() || undefined) }}>
      <Form.Item label={t('colAgent')} htmlFor="context-query-agent" validateStatus={invalid ? 'error' : undefined} help={invalid ? t('invalidAgentKey') : undefined}>
        <AutoComplete
          id="context-query-agent"
          aria-label={t('colAgent')}
          value={draft}
          onChange={value => setDraft(value ?? '')}
          allowClear
          placeholder={t('filterAgentPlaceholder')}
          options={agents.map(agent => ({value: agent.agentKey, label: `${agent.agentKey} (${agent.turnCount})`}))}
          filterOption={(input, option) => (option?.value ?? '').toLowerCase().includes(input.toLowerCase())}
        />
      </Form.Item>
    </Form>
  </Modal>
}

function AuditInspectionModal({tenant, target, onClose}: {
  tenant: string
  target: InspectionTarget
  onClose: () => void
}) {
  const {t, locale} = useTianjiPageI18n('agentContextOverview', I18N)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string>()
  const [submitting, setSubmitting] = useState(false)
  const [content, setContent] = useState<TurnContextContent>()
  const [memories, setMemories] = useState<readonly MemoryCenterItem[]>()
  const request = useRef<AbortController | null>(null)
  const settled = content !== undefined || memories !== undefined

  useLayoutEffect(() => () => request.current?.abort(), [])

  const close = () => {
    request.current?.abort()
    onClose()
  }
  const submit = async () => {
    if (request.current || settled) return
    const trimmed = reason.trim()
    if (trimmed.length < 8) { setError(t('reasonTooShort')); return }
    const controller = new AbortController()
    request.current = controller
    setSubmitting(true)
    setError(undefined)
    try {
      if (target.mode === 'CONTENT') {
        const value = await agentObservabilityAdminApi.inspectRunContent(tenant, target.row.runId, trimmed, controller.signal)
        if (controller.signal.aborted) return
        if (value.runId !== target.row.runId) throw new Error('Unexpected run ID')
        setContent(value)
      } else {
        const value = await agentObservabilityAdminApi.inspectRunMemories(tenant, target.row.runId, trimmed, undefined, controller.signal)
        if (controller.signal.aborted) return
        if (value.runId !== target.row.runId) throw new Error('Unexpected run ID')
        setMemories(value.items)
      }
    } catch {
      if (!controller.signal.aborted) setError(t('inspectFailed'))
    } finally {
      if (!controller.signal.aborted) setSubmitting(false)
      if (request.current === controller) request.current = null
    }
  }

  const renderText = (value: string | null) => <pre style={{margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 260, overflowY: 'auto'}}>{value || t('noContent')}</pre>
  const memoryColumns: WorkspaceTableColumn<MemoryCenterItem>[] = [
    {title: t('colMemScope'), dataIndex: 'scopeId', fieldType: 'text', width: 180},
    {title: t('colMemKind'), dataIndex: 'kind', fieldType: 'text', width: 110},
    {title: t('colMemTopic'), dataIndex: 'topicKey', fieldType: 'text', width: 130},
    {title: t('colMemText'), dataIndex: 'text', fieldType: 'text', width: 260},
    {
      title: t('colMemUpdated'), dataIndex: 'updatedAt', fieldType: 'datetime', width: 175,
      render: (time: string) => <time dateTime={time} title={time}>{new Date(time).toLocaleString(locale)}</time>,
    },
  ]

  return <Modal
    open
    width={target.mode === 'MEMORY' ? 1040 : 900}
    title={t(target.mode === 'CONTENT' ? 'modalInspectContentTitle' : 'modalInspectMemoryTitle')}
    onCancel={close}
    footer={[
      <Button key="close" onClick={close}>{t('closeBtn')}</Button>,
      !settled && <Button key="submit" type="primary" loading={submitting} onClick={() => void submit()}>{t('submitInspect')}</Button>,
    ]}
  >
    <Space orientation="vertical" size="middle" style={{width: '100%'}}>
      <Descriptions size="small" column={1}>
        <Descriptions.Item label={t('colRunId')}><Typography.Text copyable>{target.row.runId}</Typography.Text></Descriptions.Item>
        <Descriptions.Item label={t('colChatId')}><Typography.Text copyable>{target.row.chatId}</Typography.Text></Descriptions.Item>
        <Descriptions.Item label={t('colAgent')}>{target.row.agentKey}</Descriptions.Item>
        <Descriptions.Item label={t('colPseudonym')}>{target.row.userPseudonym}</Descriptions.Item>
      </Descriptions>
      {!settled && <Form layout="vertical" onFinish={() => void submit()}>
        <Form.Item label={t('reasonLabel')} htmlFor="context-audit-reason" validateStatus={error ? 'error' : undefined} help={error}>
          <Input.TextArea
            id="context-audit-reason"
            aria-label={t('reasonLabel')}
            rows={3}
            disabled={submitting}
            maxLength={500}
            showCount
            placeholder={t('reasonPlaceholder')}
            value={reason}
            onChange={event => { setReason(event.target.value); setError(undefined) }}
          />
        </Form.Item>
      </Form>}
      {content && <ContextContentView content={content} />}
      {memories && <WorkspaceTable<MemoryCenterItem>
        rowKey={row => `${row.scopeId}:${row.memoryId}`}
        selectable={false}
        columns={memoryColumns}
        dataSource={[...memories]}
        locale={{emptyText: t('emptyAuditedMemories')}}
        scroll={{y: 400}}
        expandable={{expandedRowRender: row => renderText(row.text), rowExpandable: row => !!row.text}}
      />}
    </Space>
  </Modal>
}
