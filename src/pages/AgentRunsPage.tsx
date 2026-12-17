import {PlayCircleOutlined, ReloadOutlined} from '@ant-design/icons'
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
  Input,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import {useEffect, useMemo, useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {
  agentApi,
  type AgentRun,
  type AgentRunPage,
  type SiAgentExecutionResult,
  type SiAgentSummary,
  type YaoguangKnowledgeBase,
} from '../api/agent'
import {useAuth} from '../auth/AuthContext'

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

export const RUN_STATUS_OPTIONS = (Object.keys(RUN_STATUS_LABELS) as AgentRun['status'][]).map(status => ({
  value: status,
  label: RUN_STATUS_LABELS[status],
}))

export default function AgentRunsPage() {
  const {authorization} = useAuth('agent')
  const tenant = authorization?.identity.tenantId ?? ''
  return <AgentRunsContent key={tenant} tenant={tenant} />
}

function AgentRunsContent({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const navigate = useNavigate()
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
  const [promptText, setPromptText] = useState('')
  const [executing, setExecuting] = useState(false)
  const [execError, setExecError] = useState<string>()
  const [execResult, setExecResult] = useState<SiAgentExecutionResult>()

  useEffect(() => {
    const controller = new AbortController()
    void agentApi.list(tenant, cursors[pageIndex], controller.signal).then(value => {
      if (!controller.signal.aborted) setPage(value)
    }).catch(failure => {
      if (!controller.signal.aborted && !isAbort(failure)) {
        setPage(undefined)
        setLoadError('无法读取运行记录，请稍后重试。')
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [tenant, cursors, pageIndex, revision])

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
        setCatalogError('无法加载天枢 Agent 目录或瑶光知识库，请检查服务连通性后重试。')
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
        topK: 5,
      })
      setExecResult(res)
      refresh()
    } catch (failure) {
      setExecError(failure instanceof Error ? failure.message : 'Agent 执行失败，请稍后重试。')
    } finally {
      setExecuting(false)
    }
  }

  const items = page?.items ? [...page.items] : []

  const columns: WorkspaceTableColumn<AgentRun>[] = useMemo(() => [
    {
      title: '状态',
      dataIndex: 'status',
      fieldType: 'enum',
      filterOptions: RUN_STATUS_OPTIONS,
      width: 130,
      render: (status: AgentRun['status']) => <StatusTag status={status} />,
    },
    {
      title: 'Agent 定义',
      dataIndex: 'definitionKey',
      fieldType: 'text',
      strong: true,
      width: 220,
    },
    {
      title: '版本',
      dataIndex: 'definitionVersion',
      fieldType: 'number',
      align: 'right',
      mono: true,
      width: 100,
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      fieldType: 'datetime',
      width: 200,
      render: (value: string) => new Date(value).toLocaleString(),
    },
    {
      title: '操作',
      key: 'actions',
      isAction: true,
      width: 100,
      render: (_, run) => (
        <Button size="small" type="link" onClick={() => navigate(`/runs/${encodeURIComponent(run.runId)}`)}>
          查看
        </Button>
      ),
    },
  ], [navigate])

  return (
    <section
      aria-labelledby={embedded ? undefined : 'runs-title'}
      aria-label={embedded ? '运行记录' : undefined}
      className="workspace-list-page"
    >
      {!embedded && (
        <div className="page-heading" style={{flex: '0 0 auto'}}>
          <div>
            <Typography.Title id="runs-title" level={2}>运行记录</Typography.Title>
          </div>
        </div>
      )}
      <WorkspaceList
        ariaLabel="运行记录"
        preserveTableOnEmpty
        actions={(
          <Space>
            <Button
              type="primary"
              icon={<PlayCircleOutlined aria-hidden="true" />}
              onClick={openPlayground}
            >
              发起 Agent 试运行
            </Button>
            <Button icon={<ReloadOutlined aria-hidden="true" />} aria-label="刷新" onClick={refresh}>
              刷新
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
            loading={loading}
            dataSource={items}
            locale={{emptyText: '暂无运行记录'}}
            columns={columns}
          />
        )}
        pagination={{
          mode: 'cursor',
          hasMore: Boolean(page?.nextCursor),
          hasPrevious: pageIndex > 0,
          loadingMore: loading,
          onNext: next,
          onPrevious: () => { setLoading(true); setLoadError(undefined); setPageIndex(value => value - 1) },
        }}
      />

      <Drawer
        title="发起 Agent 试运行"
        open={playgroundOpen}
        width={640}
        onClose={() => setPlaygroundOpen(false)}
        extra={(
          <Button
            size="small"
            icon={<ReloadOutlined aria-hidden="true" />}
            loading={catalogLoading}
            onClick={triggerCatalogRefresh}
          >
            刷新目录
          </Button>
        )}
      >
        <Space direction="vertical" size={14} style={{width: '100%'}}>
          {catalogError && <Alert type="warning" showIcon title={catalogError} />}

          <div>
            <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
              天枢已发布 Agent
            </Typography.Text>
            <Select
              style={{width: '100%'}}
              loading={catalogLoading}
              placeholder="请选择天枢 SI 已发布的 Agent"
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
                <Tag color="blue">模型: {selectedAgent.modelKey}</Tag>
                <Tag color="purple">版本: v{selectedAgent.version}</Tag>
                {selectedAgent.promptKeys.map(k => <Tag key={`p-${k}`}>Prompt: {k}</Tag>)}
                {selectedAgent.skillKeys.map(k => <Tag key={`s-${k}`} color="cyan">Skill: {k}</Tag>)}
                {selectedAgent.mcpServerKeys.map(k => <Tag key={`m-${k}`} color="geekblue">MCP: {k}</Tag>)}
              </Space>
            )}
          </div>

          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
            <Typography.Text strong>启用瑶光 RAG 混合检索工具 (yaoguang_knowledge_search)</Typography.Text>
            <Switch checked={enableRag} onChange={setEnableRag} />
          </div>

          {enableRag && (
            <div>
              <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
                指定瑶光知识库（留空则自动检索当前租户及平台公共知识库）
              </Typography.Text>
              <Select
                mode="multiple"
                allowClear
                style={{width: '100%'}}
                loading={catalogLoading}
                placeholder="默认自动发现全部有权限的知识库"
                value={selectedKbIds}
                options={knowledgeBases.map(kb => ({
                  value: kb.id,
                  label: `${kb.name} (${kb.kbScope === 'PLATFORM_PUBLIC' ? '平台公共' : '租户私有'} · ${kb.documentCount} 篇)`,
                }))}
                onChange={setSelectedKbIds}
              />
            </div>
          )}

          <div>
            <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
              任务输入 / 提问内容
            </Typography.Text>
            <Input.TextArea
              rows={4}
              placeholder="例如：错误码 T1_RECON_9001 表示什么，标准处置步骤是什么？"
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
            {executing ? 'Agent Flow 执行中…' : '执行 Agent'}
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
                  查看运行详情
                </Button>
              )}
            >
              <Typography.Paragraph style={{whiteSpace: 'pre-wrap', marginBottom: 12}}>
                {execResult.answer}
              </Typography.Paragraph>

              <Descriptions size="small" column={2} bordered>
                <Descriptions.Item label="运行 ID">{execResult.runId}</Descriptions.Item>
                <Descriptions.Item label="模型">{execResult.modelName}</Descriptions.Item>
                <Descriptions.Item label="耗时">{execResult.durationMs} ms</Descriptions.Item>
                <Descriptions.Item label="Token 用量">
                  {execResult.usage.inputTokens} in / {execResult.usage.outputTokens} out ({execResult.usage.totalTokens} total)
                </Descriptions.Item>
              </Descriptions>

              {execResult.toolCalls.length > 0 && (
                <>
                  <Divider style={{margin: '12px 0'}} />
                  <Typography.Text strong style={{display: 'block', marginBottom: 6}}>
                    工具调用轨迹 ({execResult.toolCalls.length})
                  </Typography.Text>
                  <Space direction="vertical" size={6} style={{width: '100%'}}>
                    {execResult.toolCalls.map((call, idx) => (
                      <div key={idx} style={{padding: 8, background: '#f8fafc', borderRadius: 6, fontSize: 12}}>
                        <Space wrap>
                          <Tag color="cyan">{call.toolName}</Tag>
                          <Tag color={call.status === 'OK' ? 'success' : 'warning'}>{call.status}</Tag>
                          <span>命中 {call.hitCount} 条 · {call.latencyMs} ms</span>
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
                    瑶光知识库引用 ({execResult.citations.length})
                  </Typography.Text>
                  <Space direction="vertical" size={6} style={{width: '100%'}}>
                    {execResult.citations.map((cit, idx) => (
                      <div key={idx} style={{padding: 8, background: '#fafbfd', border: '1px solid #e2e8f0', borderRadius: 6, fontSize: 12}}>
                        <Space wrap style={{marginBottom: 4}}>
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
  const colors: Partial<Record<AgentRun['status'], string>> = {
    COMPLETED: 'success',
    FAILED: 'error',
    TIMED_OUT: 'error',
    CANCELLED: 'default',
    RUNNING: 'processing',
    WAITING: 'warning',
    SUSPENDED: 'warning',
  }
  return <Tag color={colors[status]} style={{margin: 0}}>{RUN_STATUS_LABELS[status]}</Tag>
}

const isAbort = (failure: unknown): boolean => failure instanceof DOMException && failure.name === 'AbortError'
