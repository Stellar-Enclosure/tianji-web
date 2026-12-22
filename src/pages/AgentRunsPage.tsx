import {PlayCircleOutlined, ReloadOutlined, SearchOutlined} from '@ant-design/icons'
import {
  WorkspaceList,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Drawer,
  Form,
  Modal,
  Tabs,
  Input,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import {useEffect, useMemo, useRef, useState} from 'react'
import {useNavigate, useSearchParams} from 'react-router-dom'
import {
  agentApi,
  isRunId,
  type RagOrchestrationMode,
  type RagSearchMode,
  type AgentRun,
  type AgentRunPage,
  type SiAgentExecutionResult,
  type SiAgentSummary,
  type YaoguangKnowledgeBase,
} from '../api/agent'
import {AgentChatContextList} from '../components/agent/AgentChatContextList'
import {RunContextDrawer} from '../components/agent/RunContextDrawer'
import {useAuth} from '../auth/AuthContext'
import {useTianjiLocale, useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

export const RUN_STATUS_LABELS: Record<AgentRun['status'], string> = {
  CREATED: '已创建',
  QUEUED: '排队中',
  RUNNING: '执行中',
  WAITING: '等待中',
  SUSPENDED: '需核对',
  COMPLETED: '已完成',
  FAILED: '失败',
  CANCELLED: '已取消',
  TIMED_OUT: '已超时',
}

export const RUN_STATUS_LABELS_EN: Record<AgentRun['status'], string> = {
  CREATED: 'Created',
  QUEUED: 'Queued',
  RUNNING: 'Running',
  WAITING: 'Waiting',
  SUSPENDED: 'Review Required',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
  TIMED_OUT: 'Timed Out',
}

export function getRunStatusLabel(status: AgentRun['status'], isEn: boolean): string {
  return isEn ? RUN_STATUS_LABELS_EN[status] : RUN_STATUS_LABELS[status]
}

export function getRunStatusOptions(isEn: boolean) {
  const labels = isEn ? RUN_STATUS_LABELS_EN : RUN_STATUS_LABELS
  return (Object.keys(labels) as AgentRun['status'][]).map(status => ({
    value: status,
    label: labels[status],
  }))
}

export const RUN_STATUS_OPTIONS = getRunStatusOptions(false)

const I18N = {
  'zh-CN': {
    title: '运行记录',
    loadError: '无法读取运行记录，请稍后重试。',
    catalogError: '无法加载天枢 Agent 目录或瑶光知识库，请检查服务连通性后重试。',
    execFailed: 'Agent 执行失败，请稍后重试。',
    colStatus: '状态',
    colDefinition: 'Agent 定义',
    colVersion: '版本',
    colCreatedAt: '创建时间',
    colActions: '操作',
    view: '查看',
    context: '查看上下文', lookup: '查询上下文', confirmContextLookup: '确认查询', invalid: '请输入有效的运行 ID',
    chats: '会话上下文', runs: 'Agent 运行',
    launchPlayground: '发起 Agent 试运行',
    refresh: '刷新',
    emptyText: '暂无运行记录',
    drawerTitle: '发起 Agent 试运行',
    refreshCatalog: '刷新目录',
    publishedAgentLabel: '天枢已发布 Agent',
    publishedAgentPlaceholder: '请选择天枢 SI 已发布的 Agent',
    tagModel: '模型: {model}',
    tagVersion: '版本: v{version}',
    enableRagLabel: '启用知识检索',
    ragMode: 'RAG 编排模式',
    ragWorkflow: 'Workflow · 固定检索',
    ragAgentic: 'Agentic · 按证据补检',
    ragAuto: 'Auto · 按证据调度',
    ragDefault: '沿用 Agent 发布策略',
    searchMode: '检索方式', searchDefault: '沿用 Agent 检索策略',
    hybrid: '混合检索', vector: '向量检索', keyword: '全文检索',
    ragRounds: '检索轮数', ragCalls: '检索调用数', ragStop: '停止原因', ragDegraded: '检索已降级',
    kbLabel: '指定瑶光知识库（留空则自动检索当前租户及平台公共知识库）',
    kbPlaceholder: '默认自动发现全部有权限的知识库',
    kbScopePublic: '平台公共',
    kbScopeTenant: '租户私有',
    kbDocCount: '{count} 篇',
    promptLabel: '任务输入 / 提问内容',
    promptPlaceholder: '例如：错误码 T1_RECON_9001 表示什么，标准处置步骤是什么？',
    executingBtn: 'Agent Flow 执行中…',
    executeBtn: '执行 Agent',
    viewRunDetail: '查看运行详情',
    descRunId: '运行 ID',
    descModel: '模型',
    descDuration: '耗时',
    descTokenUsage: 'Token 用量',
    toolCallsHeading: '工具调用轨迹 ({count})',
    toolCallHits: '命中 {hits} 条 · {latency} ms',
    citationsHeading: '瑶光知识库引用 ({count})',
  },
  'en-US': {
    title: 'Agent Runs',
    loadError: 'Unable to load agent runs. Please retry later.',
    catalogError: 'Unable to load Tianshu Agent catalog or Yaoguang knowledge bases. Check service connectivity and retry.',
    execFailed: 'Agent execution failed. Please retry later.',
    colStatus: 'Status',
    colDefinition: 'Agent Definition',
    colVersion: 'Version',
    colCreatedAt: 'Created At',
    colActions: 'Actions',
    view: 'View',
    context: 'View context', lookup: 'Find context', confirmContextLookup: 'Search', invalid: 'Enter a valid run ID',
    chats: 'Chat context', runs: 'Agent runs',
    launchPlayground: 'Test Run Agent',
    refresh: 'Refresh',
    emptyText: 'No agent runs',
    drawerTitle: 'Test Run Agent',
    refreshCatalog: 'Refresh Catalog',
    publishedAgentLabel: 'Published Tianshu Agent',
    publishedAgentPlaceholder: 'Select a published Tianshu SI Agent',
    tagModel: 'Model: {model}',
    tagVersion: 'Version: v{version}',
    enableRagLabel: 'Enable knowledge retrieval',
    ragMode: 'RAG orchestration mode',
    ragWorkflow: 'Workflow · Fixed retrieval',
    ragAgentic: 'Agentic · Evidence-driven retrieval',
    ragAuto: 'Auto · Evidence-driven routing',
    ragDefault: 'Published Agent policy',
    searchMode: 'Search mode', searchDefault: 'Published search policy',
    hybrid: 'Hybrid search', vector: 'Vector search', keyword: 'Full-text search',
    ragRounds: 'Retrieval rounds', ragCalls: 'Retrieval calls', ragStop: 'Stop reason', ragDegraded: 'Retrieval degraded',
    kbLabel: 'Target Yaoguang Knowledge Bases (leave blank to auto-search tenant & platform public KBs)',
    kbPlaceholder: 'Auto-discover all accessible knowledge bases by default',
    kbScopePublic: 'Platform Public',
    kbScopeTenant: 'Tenant Private',
    kbDocCount: '{count} docs',
    promptLabel: 'Task Input / Prompt',
    promptPlaceholder: 'e.g. What does error code T1_RECON_9001 mean and what is the standard remediation?',
    executingBtn: 'Running Agent Flow…',
    executeBtn: 'Run Agent',
    viewRunDetail: 'View Run Details',
    descRunId: 'Run ID',
    descModel: 'Model',
    descDuration: 'Duration',
    descTokenUsage: 'Token Usage',
    toolCallsHeading: 'Tool Call Trace ({count})',
    toolCallHits: '{hits} hits · {latency} ms',
    citationsHeading: 'Yaoguang Knowledge Citations ({count})',
  },
} as const satisfies BilingualDictionary

export default function AgentRunsPage() {
  const {authorization, allows, status} = useAuth('agent')
  if (!authorization || status !== 'ready' || !allows('tianji.page.runs')) return null
  const {identity, binding} = authorization
  return <AgentRunsContent key={JSON.stringify([identity.issuer, identity.subject, identity.tenantId, binding.requestEpoch])}
    tenant={identity.tenantId} />
}

function AgentRunsContent({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const {isEn, t} = useTianjiPageI18n('runs', I18N)
  const tRef = useRef(t)
  useEffect(() => { tRef.current = t }, [t])
  const navigate = useNavigate()
  const {allows} = useAuth('agent')
  const canView = allows('tianji.page.runDetail')
  const [params, setParams] = useSearchParams()
  const showChats = canView && params.get('tab') === 'context'
  const [contextRunId, setContextRunId] = useState<string>()
  const [queryOpen, setQueryOpen] = useState(false)
  const [form] = Form.useForm<{runId: string}>()
  const [page, setPage] = useState<AgentRunPage>()
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [pageIndex, setPageIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string>()
  const [revision, setRevision] = useState(0)

  const [playgroundOpen, setPlaygroundOpen] = useState(false)
  const [catalogRevision, setCatalogRevision] = useState(0)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string>()
  const [siAgents, setSiAgents] = useState<readonly SiAgentSummary[]>([])
  const [knowledgeBases, setKnowledgeBases] = useState<readonly YaoguangKnowledgeBase[]>([])
  const [selectedAgentKey, setSelectedAgentKey] = useState<string>()
  const [selectedKbIds, setSelectedKbIds] = useState<string[]>([])
  const [enableRag, setEnableRag] = useState(true)
  const [orchestrationMode, setOrchestrationMode] = useState<RagOrchestrationMode | undefined>()
  const [searchMode, setSearchMode] = useState<RagSearchMode | undefined>()
  const [promptText, setPromptText] = useState('')
  const [executing, setExecuting] = useState(false)
  const [execError, setExecError] = useState<string>()
  const [execResult, setExecResult] = useState<SiAgentExecutionResult>()

  useEffect(() => {
    if (showChats) return
    const controller = new AbortController()
    void agentApi.list(tenant, cursors[pageIndex], controller.signal).then(value => {
      if (!controller.signal.aborted) setPage(value)
    }).catch(failure => {
      if (!controller.signal.aborted && !isAbort(failure)) {
        setPage(undefined)
        setLoadError(tRef.current('loadError'))
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [tenant, cursors, pageIndex, revision, showChats])

  const triggerCatalogRefresh = () => {
    setCatalogLoading(true)
    setCatalogError(undefined)
    setCatalogRevision(v => v + 1)
  }

  const openPlayground = () => {
    setPlaygroundOpen(true)
    triggerCatalogRefresh()
  }

  useEffect(() => {
    if (!playgroundOpen || catalogRevision === 0 || !tenant || typeof agentApi.listSiAgents !== 'function') return
    const controller = new AbortController()
    void Promise.all([
      agentApi.listSiAgents(tenant, controller.signal),
      typeof agentApi.listKnowledgeBases === 'function'
        ? agentApi.listKnowledgeBases(tenant, controller.signal)
        : Promise.resolve<readonly YaoguangKnowledgeBase[]>([]),
    ]).then(([agents, kbs]) => {
      if (controller.signal.aborted) return
      setSiAgents(agents)
      setKnowledgeBases(kbs)
      setSelectedAgentKey(prev => prev && agents.some(a => a.resourceKey === prev) ? prev : agents[0]?.resourceKey)
    }).catch(failure => {
      if (!controller.signal.aborted && !isAbort(failure)) {
        setCatalogError(tRef.current('catalogError'))
      }
    }).finally(() => {
      if (!controller.signal.aborted) setCatalogLoading(false)
    })
    return () => controller.abort()
  }, [playgroundOpen, catalogRevision, tenant])

  const next = () => {
    if (!page?.nextCursor) return
    setLoading(true)
    setLoadError(undefined)
    setCursors(current => [...current.slice(0, pageIndex + 1), page.nextCursor ?? undefined])
    setPageIndex(value => value + 1)
  }

  const refresh = () => {
    setLoading(true)
    setLoadError(undefined)
    setPageIndex(0)
    setCursors([undefined])
    setRevision(value => value + 1)
  }

  const selectedAgent = useMemo(
    () => siAgents.find(a => a.resourceKey === selectedAgentKey),
    [siAgents, selectedAgentKey],
  )

  const handleRunSiAgent = async () => {
    if (!selectedAgentKey || !promptText.trim() || typeof agentApi.executeSiAgent !== 'function') return
    setExecuting(true)
    setExecError(undefined)
    setExecResult(undefined)
    try {
      const res = await agentApi.executeSiAgent(tenant, {
        agentKey: selectedAgentKey,
        version: selectedAgent?.version,
        prompt: promptText.trim(),
        kbIds: selectedKbIds,
        enableRag,
        orchestrationMode: enableRag ? orchestrationMode : undefined,
        searchMode: enableRag ? searchMode : undefined,
        topK: 5,
      })
      setExecResult(res)
      refresh()
    } catch (failure) {
      setExecError(failure instanceof Error ? failure.message : t('execFailed'))
    } finally {
      setExecuting(false)
    }
  }

  const items = page?.items ? [...page.items] : []

  const columns: WorkspaceTableColumn<AgentRun>[] = useMemo(() => [
    {
      title: t('colStatus'),
      dataIndex: 'status',
      fieldType: 'enum',
      filterOptions: getRunStatusOptions(isEn),
      width: 130,
      render: (status: AgentRun['status']) => <StatusTag status={status} />,
    },
    {
      title: t('colDefinition'),
      dataIndex: 'definitionKey',
      fieldType: 'text',
      strong: true,
      width: 220,
    },
    {
      title: t('descRunId'), dataIndex: 'runId', width: 220, fieldType: 'text', code: true,
    },
    {
      title: t('colVersion'),
      dataIndex: 'definitionVersion',
      fieldType: 'number',
      align: 'right',
      mono: true,
      width: 100,
    },
    {
      title: t('colCreatedAt'),
      dataIndex: 'createdAt',
      fieldType: 'datetime',
      width: 200,
      render: (value: string) => new Date(value).toLocaleString(),
    },
    {
      title: t('colActions'),
      key: 'actions',
      isAction: true,
      width: 190,
      render: (_, run) => canView && (
        <>
          <Button size="small" type="link" onClick={() => navigate(`/runs/${encodeURIComponent(run.runId)}`)}>
            {t('view')}
          </Button>
          <Button size="small" type="link" onClick={() => setContextRunId(run.runId)}>{t('context')}</Button>
        </>
      ),
    },
  ], [canView, isEn, navigate, t])

  const lookup = canView && <Button icon={<SearchOutlined aria-hidden="true" />} onClick={() => setQueryOpen(true)}>{t('lookup')}</Button>

  return (
    <section
      aria-labelledby={embedded ? undefined : 'runs-title'}
      aria-label={embedded ? t('title') : undefined}
      className="workspace-list-page"
    >
      {!embedded && (
        <div className="page-heading" style={{flex: '0 0 auto'}}>
          <div>
            <Typography.Title id="runs-title" level={2}>{t('title')}</Typography.Title>
          </div>
        </div>
      )}
      {canView && <Tabs activeKey={showChats ? 'context' : 'runs'} items={[
        {key: 'runs', label: t('runs')}, {key: 'context', label: t('chats')},
      ]} onChange={tab => {
        const next = new URLSearchParams(params)
        if (tab === 'context') next.set('tab', tab)
        else { next.delete('tab'); setLoading(true); setLoadError(undefined) }
        setParams(next, {replace: true})
      }} />}
      {showChats ? <AgentChatContextList tenant={tenant} lookup={lookup} onOpen={setContextRunId} /> : <WorkspaceList
        ariaLabel={t('title')}
        preserveTableOnEmpty
        onRefresh={refresh}
        refreshLabel={t('refresh')}
        actions={(
          <Space wrap>
            {lookup}
            <Button
              type="primary"
              icon={<PlayCircleOutlined aria-hidden="true" />}
              onClick={openPlayground}
            >
              {t('launchPlayground')}
            </Button>
          </Space>
        )}
        pageState={{
          loading: false,
          error: loadError ? new Error(loadError) : null,
          empty: false,
          onRetry: refresh,
        }}
        table={(
          <WorkspaceTable<AgentRun>
            rowKey="runId"
            rowNumberOffset={pageIndex * 20}
            loading={loading}
            dataSource={items}
            locale={{emptyText: t('emptyText')}}
            columns={columns}
          />
        )}
        pagination={{
          mode: 'cursor',
          pageSize: 20,
          hasMore: Boolean(page?.nextCursor),
          hasPrevious: pageIndex > 0,
          loadingMore: loading,
          onNext: next,
          onPrevious: () => { setLoading(true); setLoadError(undefined); setPageIndex(value => value - 1) },
        }}
      />}
      <Modal open={canView && queryOpen} destroyOnHidden title={t('lookup')} okText={t('confirmContextLookup')}
        onCancel={() => setQueryOpen(false)} onOk={() => form.submit()}>
        <Form form={form} layout="vertical" clearOnDestroy onFinish={({runId}) => {
          setQueryOpen(false)
          setContextRunId(runId)
        }}>
          <Form.Item name="runId" label={t('descRunId')} rules={[{validator: (_, value: unknown) =>
            typeof value === 'string' && isRunId(value) ? Promise.resolve() : Promise.reject(new Error(t('invalid')))}]}>
            <Input autoComplete="off" maxLength={128} />
          </Form.Item>
        </Form>
      </Modal>
      <RunContextDrawer runId={contextRunId} onClose={() => setContextRunId(undefined)} />

      <Drawer
        title={t('drawerTitle')}
        open={playgroundOpen}
        size="min(640px, 100vw)"
        onClose={() => setPlaygroundOpen(false)}
        extra={(
          <Button
            size="small"
            icon={<ReloadOutlined aria-hidden="true" />}
            loading={catalogLoading}
            onClick={triggerCatalogRefresh}
          >
            {t('refreshCatalog')}
          </Button>
        )}
      >
        <Space direction="vertical" size={14} style={{width: '100%'}}>
          {catalogError && <Alert type="warning" showIcon title={catalogError} />}

          <div>
            <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
              {t('publishedAgentLabel')}
            </Typography.Text>
            <Select
              style={{width: '100%'}}
              loading={catalogLoading}
              placeholder={t('publishedAgentPlaceholder')}
              value={selectedAgentKey}
              options={siAgents.map(a => ({
                value: a.resourceKey,
                label: `${a.displayName} (${a.resourceKey} · v${a.version} · ${a.modelKey})`,
              }))}
              onChange={key => {
                setSelectedAgentKey(key)
                const found = siAgents.find(a => a.resourceKey === key)
                if (found) setEnableRag(found.ragEnabled)
              }}
            />
            {selectedAgent && (
              <Space wrap size={[6, 6]} style={{marginTop: 8}}>
                <Tag color="blue">{t('tagModel', {model: selectedAgent.modelKey})}</Tag>
                <Tag color="purple">{t('tagVersion', {version: selectedAgent.version})}</Tag>
                {selectedAgent.promptKeys.map(k => <Tag key={`p-${k}`}>Prompt: {k}</Tag>)}
                {selectedAgent.skillKeys.map(k => <Tag key={`s-${k}`} color="cyan">Skill: {k}</Tag>)}
                {selectedAgent.mcpServerKeys.map(k => <Tag key={`m-${k}`} color="geekblue">MCP: {k}</Tag>)}
              </Space>
            )}
          </div>

          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
            <Typography.Text strong>{t('enableRagLabel')}</Typography.Text>
            <Switch checked={enableRag} onChange={setEnableRag} />
          </div>

          {enableRag && <Space wrap>
            <Select<RagOrchestrationMode | 'PUBLISHED'> aria-label={t('ragMode')} value={orchestrationMode ?? 'PUBLISHED'} disabled={executing}
              onChange={value => setOrchestrationMode(value === 'PUBLISHED' ? undefined : value)} style={{minWidth: 240}}
              options={[
                {value: 'PUBLISHED', label: t('ragDefault')}, {value: 'WORKFLOW', label: t('ragWorkflow')},
                {value: 'AGENTIC', label: t('ragAgentic')}, {value: 'AUTO', label: t('ragAuto')},
              ]} />
            <Select<RagSearchMode | 'PUBLISHED'> aria-label={t('searchMode')} value={searchMode ?? 'PUBLISHED'} disabled={executing}
              onChange={value => setSearchMode(value === 'PUBLISHED' ? undefined : value)}
              options={[{value: 'PUBLISHED', label: t('searchDefault')}, {value: 'HYBRID', label: t('hybrid')}, {value: 'VECTOR', label: t('vector')}, {value: 'KEYWORD', label: t('keyword')}]} />
          </Space>}
          {enableRag && (
            <div>
              <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
                {t('kbLabel')}
              </Typography.Text>
              <Select
                mode="multiple"
                allowClear
                style={{width: '100%'}}
                loading={catalogLoading}
                placeholder={t('kbPlaceholder')}
                value={selectedKbIds}
                options={knowledgeBases.map(kb => ({
                  value: kb.id,
                  label: `${kb.name} (${kb.kbScope === 'PLATFORM_PUBLIC' ? t('kbScopePublic') : t('kbScopeTenant')} · ${t('kbDocCount', {count: kb.documentCount})})`,
                }))}
                onChange={setSelectedKbIds}
              />
            </div>
          )}

          <div>
            <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
              {t('promptLabel')}
            </Typography.Text>
            <Input.TextArea
              rows={4}
              placeholder={t('promptPlaceholder')}
              value={promptText}
              onChange={e => setPromptText(e.target.value)}
            />
          </div>

          <Button
            type="primary"
            icon={<PlayCircleOutlined aria-hidden="true" />}
            loading={executing}
            disabled={!selectedAgentKey || !promptText.trim()}
            onClick={() => void handleRunSiAgent()}
            block
          >
            {executing ? t('executingBtn') : t('executeBtn')}
          </Button>

          {execError && <Alert type="error" showIcon title={execError} />}

          {execResult && (
            <Card
              size="small"
              title={(
                <Space>
                  <Tag color="success">{execResult.status}</Tag>
                  <Typography.Text strong>{execResult.agentDisplayName}</Typography.Text>
                  <Tag color="purple">{execResult.engine}</Tag>
                </Space>
              )}
              extra={(
                <Button
                  size="small"
                  type="link"
                  onClick={() => {
                    setPlaygroundOpen(false)
                    navigate(`/runs/${encodeURIComponent(execResult.runId)}`)
                  }}
                >
                  {t('viewRunDetail')}
                </Button>
              )}
            >
              <Typography.Paragraph style={{whiteSpace: 'pre-wrap', marginBottom: 12}}>
                {execResult.answer}
              </Typography.Paragraph>

              {execResult.ragExecution && <Space orientation="vertical" style={{width: '100%', marginBottom: 12}}>
                {execResult.ragExecution.degraded && <Alert type="warning" showIcon title={t('ragDegraded')} />}
                <Space wrap>
                  <Tag>{execResult.ragExecution.requestedMode} → {execResult.ragExecution.effectiveMode}</Tag>
                  <Tag>{execResult.ragExecution.searchMode}</Tag>
                  <Tag>{t('ragRounds')} {execResult.ragExecution.rounds}</Tag>
                  <Tag>{t('ragCalls')} {execResult.ragExecution.toolCalls}</Tag>
                  <Tag>{t('ragStop')} · {execResult.ragExecution.stopReason}</Tag>
                </Space>
              </Space>}
              <Descriptions size="small" column={2} bordered>
                <Descriptions.Item label={t('descRunId')}>{execResult.runId}</Descriptions.Item>
                <Descriptions.Item label={t('descModel')}>{execResult.modelName}</Descriptions.Item>
                <Descriptions.Item label={t('descDuration')}>{execResult.durationMs} ms</Descriptions.Item>
                <Descriptions.Item label={t('descTokenUsage')}>
                  {execResult.usage.inputTokens} in / {execResult.usage.outputTokens} out ({execResult.usage.totalTokens} total)
                </Descriptions.Item>
              </Descriptions>

              {execResult.toolCalls.length > 0 && (
                <>
                  <Divider style={{margin: '12px 0'}} />
                  <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
                    {t('toolCallsHeading', {count: execResult.toolCalls.length})}
                  </Typography.Text>
                  <Space direction="vertical" size={6} style={{width: '100%'}}>
                    {execResult.toolCalls.map((call, idx) => (
                      <div key={idx} style={{padding: 8, background: '#f8fafc', borderRadius: 6, fontSize: 12}}>
                        <Space wrap>
                          <Tag color="cyan">{call.toolName}</Tag>
                          <Tag color={call.status === 'OK' ? 'success' : 'warning'}>{call.status}</Tag>
                          <span>{t('toolCallHits', {hits: call.hitCount, latency: call.latencyMs})}</span>
                        </Space>
                        <div style={{marginTop: 4, color: '#475569', fontFamily: 'monospace', wordBreak: 'break-all'}}>
                          {call.argumentsJson}
                        </div>
                      </div>
                    ))}
                  </Space>
                </>
              )}

              {execResult.citations.length > 0 && (
                <>
                  <Divider style={{margin: '12px 0'}} />
                  <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
                    {t('citationsHeading', {count: execResult.citations.length})}
                  </Typography.Text>
                  <Space direction="vertical" size={6} style={{width: '100%'}}>
                    {execResult.citations.map((cit, idx) => (
                      <div key={idx} style={{padding: 8, background: '#fafbfd', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 12}}>
                        <Space wrap style={{marginBottom: 4}}>
                          <Tag>[{cit.citationIndex ?? idx + 1}]</Tag>
                          <Typography.Text strong>{cit.title || cit.fileName}</Typography.Text>
                          {cit.kbName && <Tag color="blue">{cit.kbName}</Tag>}
                          <Tag>chunk:{cit.chunkId}</Tag>
                          <Tag color="green">score:{cit.score}</Tag>
                        </Space>
                        <div style={{color: '#475569', whiteSpace: 'pre-wrap'}}>{cit.excerpt}</div>
                      </div>
                    ))}
                  </Space>
                </>
              )}
            </Card>
          )}
        </Space>
      </Drawer>
    </section>
  )
}

export function StatusTag({status}: {status: AgentRun['status']}) {
  const {isEn} = useTianjiLocale()
  const colors: Partial<Record<AgentRun['status'], string>> = {
    COMPLETED: 'success',
    FAILED: 'error',
    TIMED_OUT: 'error',
    CANCELLED: 'default',
    RUNNING: 'processing',
    WAITING: 'warning',
    SUSPENDED: 'warning',
  }
  return <Tag color={colors[status]} style={{margin: 0}}>{getRunStatusLabel(status, isEn)}</Tag>
}

const isAbort = (failure: unknown): boolean => failure instanceof DOMException && failure.name === 'AbortError'
