import {ReloadOutlined} from '@ant-design/icons'
import {useEmbeddedWorkbench} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd'
import type {ColumnsType} from 'antd/es/table'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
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
import {useTianjiNotify} from '../components/GlobalNotify'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const I18N = {
  'zh-CN': {
    title: 'Agent 上下文与记忆',
    refresh: '刷新',
    loadFailed: '读取上下文与记忆治理指标失败，请重试。',
    kpiTotalTurns: '总轮次',
    kpiCompactions: '滚动摘要压缩',
    kpiMemoryRecalls: '记忆命中轮次',
    kpiMemoryWrites: '自动记住条数',
    kpiGateDrops: '安全门禁拦截',
    sectionAgents: '按 Agent 聚合统计',
    sectionTurns: '近期脱敏轮次明细',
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
    colTurnTokens: '输入 / 缓存 / 输出',
    colSummaryRev: '摘要修订',
    colTurnMemory: '召回 / 写入',
    colActions: '审计操作',
    btnInspectContent: '审计正文',
    btnAuditMemories: '审计记忆',
    noAuditPrivilege: '未授予正文审计权限',
    contentExpiredTag: '7 天正文已过期',
    modalInspectContentTitle: '审计查看脱敏上下文正文',
    modalInspectMemoryTitle: '审计查看用户长期记忆',
    reasonLabel: '审计事由（至少 8 个字符，将写入不可篡改审计表并向目标用户展示）',
    reasonPlaceholder: '请输入工单号或线上排障事由，至少 8 个字符',
    reasonTooShort: '审计事由至少需要 8 个有效字符',
    submitInspect: '提交事由并查看',
    closeBtn: '关闭',
    inspectFailed: '审计查看失败，请确认权限范围与事由格式。',
    labelSystemInstruction: '系统指令 (Z0)',
    labelRollingSummary: '滚动摘要 (Z1)',
    labelUserMemory: '注入长期记忆 (Z2)',
    labelEvidence: '外部检索证据 (Z3)',
    labelMessages: '近期对话窗口 (Z4/Z5)',
    labelModelAnswer: '模型回答',
    emptyAuditedMemories: '该用户当前无有效长期记忆条目',
    colMemScope: '作用域',
    colMemKind: '类型',
    colMemTopic: '主题键',
    colMemText: '记忆内容',
    colMemUpdated: '更新时间',
  },
  'en-US': {
    title: 'Agent Context & Memory',
    refresh: 'Refresh',
    loadFailed: 'Unable to load Agent context and memory metrics. Please retry.',
    kpiTotalTurns: 'Total Turns',
    kpiCompactions: 'Compactions',
    kpiMemoryRecalls: 'Memory Recall Hits',
    kpiMemoryWrites: 'Auto-Written Memories',
    kpiGateDrops: 'Safety Gate Drops',
    sectionAgents: 'Per-Agent Aggregation',
    sectionTurns: 'Recent Desensitized Turns',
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
    colTurnTokens: 'In / Cached / Out',
    colSummaryRev: 'Summary Rev',
    colTurnMemory: 'Recalled / Written',
    colActions: 'Audited Actions',
    btnInspectContent: 'Audit Content',
    btnAuditMemories: 'Audit Memory',
    noAuditPrivilege: 'Opt-in audit permission not granted',
    contentExpiredTag: '7-day payload expired',
    modalInspectContentTitle: 'Audited Context Content Inspection',
    modalInspectMemoryTitle: 'Audited User Memory Inspection',
    reasonLabel: 'Audit Reason (at least 8 chars; recorded immutably and visible to user)',
    reasonPlaceholder: 'Enter incident ticket or troubleshooting justification (min 8 chars)',
    reasonTooShort: 'Audit reason must be at least 8 characters',
    submitInspect: 'Record Audit & View',
    closeBtn: 'Close',
    inspectFailed: 'Audited inspection failed. Check RBAC3 grant and data scope.',
    labelSystemInstruction: 'System Instruction (Z0)',
    labelRollingSummary: 'Rolling Summary (Z1)',
    labelUserMemory: 'Injected Memory (Z2)',
    labelEvidence: 'Retrieved Evidence (Z3)',
    labelMessages: 'Recent Window (Z4/Z5)',
    labelModelAnswer: 'Model Answer',
    emptyAuditedMemories: 'No active long-term memories for this user',
    colMemScope: 'Scope',
    colMemKind: 'Kind',
    colMemTopic: 'Topic',
    colMemText: 'Memory Text',
    colMemUpdated: 'Updated At',
  },
} as const satisfies BilingualDictionary

const ZONE_KEYS = ['Z0', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const

const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === 'AbortError'

export default function AgentContextOverviewPage() {
  const {authorization} = useAuth()
  const embedded = useEmbeddedWorkbench()
  const [notify, notifyContext] = useTianjiNotify()
  const {t} = useTianjiPageI18n('agentContextOverview', I18N)
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])
  const [searchParams, setSearchParams] = useSearchParams()
  const tenant = authorization?.identity.tenantId ?? ''

  const [selectedAgent, setSelectedAgent] = useState<string | undefined>(
    () => searchParams.get('agentKey') || undefined,
  )
  const [summary, setSummary] = useState<AgentsObservabilitySummary | null>(null)
  const [turns, setTurns] = useState<readonly DesensitizedObservedTurn[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [reloadTick, setReloadTick] = useState(0)

  const [inspectMode, setInspectMode] = useState<'CONTENT' | 'MEMORY' | null>(null)
  const [inspectTarget, setInspectTarget] = useState<DesensitizedObservedTurn | null>(null)
  const [auditReason, setAuditReason] = useState('')
  const [submittingAudit, setSubmittingAudit] = useState(false)
  const [inspectedContent, setInspectedContent] = useState<TurnContextContent | null>(null)
  const [inspectedMemories, setInspectedMemories] = useState<readonly MemoryCenterItem[] | null>(
    null,
  )

  const triggerReload = useCallback(() => {
    setLoading(true)
    setError(undefined)
    setReloadTick(v => v + 1)
  }, [])

  useEffect(() => {
    if (!tenant) return
    const controller = new AbortController()
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void Promise.all([
        agentObservabilityAdminApi.getAgentsSummary(tenant, controller.signal),
        agentObservabilityAdminApi.listRuns(
          tenant,
          {agentKey: selectedAgent, limit: 50},
          controller.signal,
        ),
      ])
        .then(([sum, runRows]) => {
          if (controller.signal.aborted) return
          setSummary(sum)
          setTurns(runRows)
        })
        .catch(err => {
          if (controller.signal.aborted || isAbort(err)) return
          setError(tRef.current('loadFailed'))
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false)
          }
        })
    })
    return () => {
      controller.abort()
    }
  }, [reloadTick, selectedAgent, tenant])

  const handleAgentFilterChange = (val: string | undefined) => {
    setLoading(true)
    setSelectedAgent(val)
    const next = new URLSearchParams(searchParams)
    if (val) {
      next.set('agentKey', val)
    } else {
      next.delete('agentKey')
    }
    setSearchParams(next, {replace: true})
  }

  const openInspectModal = useCallback(
    (mode: 'CONTENT' | 'MEMORY', row: DesensitizedObservedTurn) => {
      setInspectMode(mode)
      setInspectTarget(row)
      setAuditReason('')
      setInspectedContent(null)
      setInspectedMemories(null)
    },
    [],
  )

  const closeInspectModal = () => {
    setInspectMode(null)
    setInspectTarget(null)
    setAuditReason('')
    setInspectedContent(null)
    setInspectedMemories(null)
  }

  const handleSubmitAudit = async () => {
    if (!tenant || !inspectTarget || !inspectMode || submittingAudit) return
    const trimmed = auditReason.trim()
    if (trimmed.length < 8) {
      notify.warning(t('reasonTooShort'))
      return
    }
    setSubmittingAudit(true)
    try {
      if (inspectMode === 'CONTENT') {
        const content = await agentObservabilityAdminApi.inspectRunContent(
          tenant,
          inspectTarget.runId,
          trimmed,
        )
        setInspectedContent(content)
      } else {
        const res = await agentObservabilityAdminApi.inspectRunMemories(
          tenant,
          inspectTarget.runId,
          trimmed,
        )
        setInspectedMemories(res.items)
      }
    } catch {
      notify.error(t('inspectFailed'))
    } finally {
      setSubmittingAudit(false)
    }
  }

  const agentOptions = useMemo(
    () =>
      (summary?.agents ?? []).map(a => ({
        value: a.agentKey,
        label: `${a.agentKey} (${a.turnCount})`,
      })),
    [summary],
  )

  const agentColumns: ColumnsType<AgentContextSummaryRow> = useMemo(
    () => [
      {
        title: t('colAgent'),
        dataIndex: 'agentKey',
        key: 'agentKey',
        width: 220,
        render: (agentKey: string) => <Typography.Text code>{agentKey}</Typography.Text>,
      },
      {title: t('colTurns'), dataIndex: 'turnCount', key: 'turnCount', width: 90, align: 'right'},
      {
        title: t('colUsers'),
        dataIndex: 'distinctUsers',
        key: 'distinctUsers',
        width: 100,
        align: 'right',
      },
      {
        title: t('colTokens'),
        key: 'tokens',
        width: 180,
        align: 'right',
        render: (_: unknown, row: AgentContextSummaryRow) =>
          `${row.avgInputTokens} / ${row.p95InputTokens}`,
      },
      {
        title: t('colCacheRatio'),
        dataIndex: 'cachedTokensRatio',
        key: 'cachedTokensRatio',
        width: 120,
        align: 'right',
        render: (ratio: number) => `${(ratio * 100).toFixed(1)}%`,
      },
      {
        title: t('colTrimCompaction'),
        key: 'trimCompaction',
        width: 130,
        align: 'right',
        render: (_: unknown, row: AgentContextSummaryRow) =>
          `${row.trimTurnCount} / ${row.compactionTurnCount}`,
      },
      {
        title: t('colMemoryStats'),
        key: 'memoryStats',
        width: 170,
        align: 'right',
        render: (_: unknown, row: AgentContextSummaryRow) =>
          `${row.recalledMemoryHits} / ${row.autoWrittenCount} / ${row.gateDropCount}`,
      },
      {
        title: t('colZones'),
        key: 'zones',
        render: (_: unknown, row: AgentContextSummaryRow) => (
          <Space wrap size={4}>
            {ZONE_KEYS.map(z => (
              <Tag key={z}>{`${z}:${row.avgZones[z] ?? 0}`}</Tag>
            ))}
          </Space>
        ),
      },
      {
        title: t('colLastTurn'),
        dataIndex: 'lastTurnAt',
        key: 'lastTurnAt',
        width: 185,
        render: (v: string | null) => v ?? '—',
      },
    ],
    [t],
  )

  const canInspectContent = summary?.canInspectContextContent === true
  const canAuditMemories = summary?.canAuditMemories === true

  const turnColumns: ColumnsType<DesensitizedObservedTurn> = useMemo(
    () => [
      {title: t('colTime'), dataIndex: 'createdAt', key: 'createdAt', width: 190},
      {
        title: t('colAgent'),
        dataIndex: 'agentKey',
        key: 'agentKey',
        width: 200,
        render: (k: string) => <Typography.Text code>{k}</Typography.Text>,
      },
      {
        title: t('colPseudonym'),
        dataIndex: 'userPseudonym',
        key: 'userPseudonym',
        width: 120,
        render: (p: string) => <Tag>{p}</Tag>,
      },
      {title: t('colModel'), dataIndex: 'modelAlias', key: 'modelAlias', width: 150},
      {
        title: t('colTurnTokens'),
        key: 'turnTokens',
        width: 165,
        align: 'right',
        render: (_: unknown, row: DesensitizedObservedTurn) => {
          const input = row.actualInputTokens ?? row.estimatedInputTokens
          const cached = row.cachedTokens ?? 0
          const out = row.outputTokens ?? 0
          return `${input} / ${cached} / ${out}`
        },
      },
      {
        title: t('colSummaryRev'),
        key: 'summaryRev',
        width: 110,
        align: 'right',
        render: (_: unknown, row: DesensitizedObservedTurn) =>
          row.summaryRevision > 0 ? <Tag color="blue">{`rev.${row.summaryRevision}`}</Tag> : '0',
      },
      {
        title: t('colTurnMemory'),
        key: 'turnMemory',
        width: 120,
        align: 'right',
        render: (_: unknown, row: DesensitizedObservedTurn) =>
          `${row.recalledCount} / ${row.autoWrittenCount}`,
      },
      {
        title: t('colZones'),
        key: 'zones',
        render: (_: unknown, row: DesensitizedObservedTurn) => (
          <Space wrap size={4}>
            {ZONE_KEYS.filter(z => (row.zones[z] ?? 0) > 0).map(z => (
              <Tag key={z}>{`${z}:${row.zones[z]}`}</Tag>
            ))}
          </Space>
        ),
      },
      {
        title: t('colActions'),
        key: 'actions',
        width: 230,
        render: (_: unknown, row: DesensitizedObservedTurn) => {
          if (!canInspectContent && !canAuditMemories) {
            return <Typography.Text type="secondary">{t('noAuditPrivilege')}</Typography.Text>
          }
          return (
            <Space wrap size={6}>
              {canInspectContent &&
                (row.contentAvailable ? (
                  <Button size="small" onClick={() => openInspectModal('CONTENT', row)}>
                    {t('btnInspectContent')}
                  </Button>
                ) : (
                  <Tag>{t('contentExpiredTag')}</Tag>
                ))}
              {canAuditMemories && (
                <Button size="small" onClick={() => openInspectModal('MEMORY', row)}>
                  {t('btnAuditMemories')}
                </Button>
              )}
            </Space>
          )
        },
      },
    ],
    [canAuditMemories, canInspectContent, openInspectModal, t],
  )

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {notifyContext}
      {!embedded && (
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
          <Typography.Title level={4} style={{margin: 0}}>
            {t('title')}
          </Typography.Title>
          <Button icon={<ReloadOutlined />} onClick={triggerReload} loading={loading}>
            {t('refresh')}
          </Button>
        </div>
      )}

      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button size="small" onClick={triggerReload}>
              {t('refresh')}
            </Button>
          }
        />
      )}

      {loading && !summary ? (
        <Card size="small">
          <div style={{padding: 40, textAlign: 'center'}}>
            <Spin />
          </div>
        </Card>
      ) : (
        <>
          <Row gutter={[12, 12]}>
            <Col xs={12} md={4}>
              <Card size="small">
                <Statistic title={t('kpiTotalTurns')} value={summary?.totalTurns ?? 0} />
              </Card>
            </Col>
            <Col xs={12} md={5}>
              <Card size="small">
                <Statistic title={t('kpiCompactions')} value={summary?.totalCompactions ?? 0} />
              </Card>
            </Col>
            <Col xs={12} md={5}>
              <Card size="small">
                <Statistic title={t('kpiMemoryRecalls')} value={summary?.totalMemoryRecalls ?? 0} />
              </Card>
            </Col>
            <Col xs={12} md={5}>
              <Card size="small">
                <Statistic title={t('kpiMemoryWrites')} value={summary?.totalMemoryWrites ?? 0} />
              </Card>
            </Col>
            <Col xs={12} md={5}>
              <Card size="small">
                <Statistic title={t('kpiGateDrops')} value={summary?.totalGateDrops ?? 0} />
              </Card>
            </Col>
          </Row>

          <Card
            size="small"
            title={t('sectionAgents')}
            extra={
              embedded ? (
                <Button
                  size="small"
                  icon={<ReloadOutlined />}
                  onClick={triggerReload}
                  loading={loading}
                >
                  {t('refresh')}
                </Button>
              ) : undefined
            }
          >
            {(summary?.agents.length ?? 0) === 0 ? (
              <Empty description={t('emptyAgents')} />
            ) : (
              <Table<AgentContextSummaryRow>
                size="small"
                rowKey="agentKey"
                columns={agentColumns}
                dataSource={[...(summary?.agents ?? [])]}
                pagination={{pageSize: 10, hideOnSinglePage: true}}
              />
            )}
          </Card>

          <Card
            size="small"
            title={t('sectionTurns')}
            extra={
              <Select<string>
                allowClear
                placeholder={t('filterAgentPlaceholder')}
                value={selectedAgent}
                onChange={handleAgentFilterChange}
                options={agentOptions}
                style={{minWidth: 240}}
              />
            }
          >
            {turns.length === 0 ? (
              <Empty description={t('emptyTurns')} />
            ) : (
              <Table<DesensitizedObservedTurn>
                size="small"
                rowKey="runId"
                columns={turnColumns}
                dataSource={[...turns]}
                pagination={{pageSize: 15, hideOnSinglePage: true}}
              />
            )}
          </Card>
        </>
      )}

      <Modal
        open={inspectMode !== null && inspectTarget !== null}
        width={820}
        title={
          inspectMode === 'CONTENT' ? t('modalInspectContentTitle') : t('modalInspectMemoryTitle')
        }
        onCancel={closeInspectModal}
        footer={
          inspectedContent !== null || inspectedMemories !== null
            ? [
                <Button key="close" onClick={closeInspectModal}>
                  {t('closeBtn')}
                </Button>,
              ]
            : [
                <Button key="cancel" onClick={closeInspectModal}>
                  {t('closeBtn')}
                </Button>,
                <Button
                  key="submit"
                  type="primary"
                  loading={submittingAudit}
                  onClick={() => void handleSubmitAudit()}
                >
                  {t('submitInspect')}
                </Button>,
              ]
        }
      >
        {inspectedContent === null && inspectedMemories === null ? (
          <Space direction="vertical" size={10} style={{width: '100%'}}>
            <Typography.Text>{t('reasonLabel')}</Typography.Text>
            <Input.TextArea
              aria-label={t('reasonLabel')}
              rows={3}
              maxLength={500}
              showCount
              placeholder={t('reasonPlaceholder')}
              value={auditReason}
              onChange={e => setAuditReason(e.target.value)}
            />
          </Space>
        ) : inspectedContent !== null ? (
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label={t('labelSystemInstruction')}>
              <pre style={{margin: 0, whiteSpace: 'pre-wrap', maxHeight: 160, overflowY: 'auto'}}>
                {inspectedContent.systemInstruction}
              </pre>
            </Descriptions.Item>
            {inspectedContent.rollingSummary && (
              <Descriptions.Item label={t('labelRollingSummary')}>
                <pre style={{margin: 0, whiteSpace: 'pre-wrap', maxHeight: 160, overflowY: 'auto'}}>
                  {inspectedContent.rollingSummary}
                </pre>
              </Descriptions.Item>
            )}
            {inspectedContent.userMemoryBlock && (
              <Descriptions.Item label={t('labelUserMemory')}>
                <pre style={{margin: 0, whiteSpace: 'pre-wrap', maxHeight: 140, overflowY: 'auto'}}>
                  {inspectedContent.userMemoryBlock}
                </pre>
              </Descriptions.Item>
            )}
            {inspectedContent.retrievedEvidenceBlock && (
              <Descriptions.Item label={t('labelEvidence')}>
                <pre style={{margin: 0, whiteSpace: 'pre-wrap', maxHeight: 140, overflowY: 'auto'}}>
                  {inspectedContent.retrievedEvidenceBlock}
                </pre>
              </Descriptions.Item>
            )}
            <Descriptions.Item label={t('labelMessages')}>
              <pre style={{margin: 0, whiteSpace: 'pre-wrap', maxHeight: 180, overflowY: 'auto'}}>
                {inspectedContent.messages.map(m => `[${m.role}] ${m.content}`).join('\n')}
              </pre>
            </Descriptions.Item>
            <Descriptions.Item label={t('labelModelAnswer')}>
              <pre style={{margin: 0, whiteSpace: 'pre-wrap', maxHeight: 160, overflowY: 'auto'}}>
                {inspectedContent.modelAnswer}
              </pre>
            </Descriptions.Item>
          </Descriptions>
        ) : (inspectedMemories?.length ?? 0) === 0 ? (
          <Empty description={t('emptyAuditedMemories')} />
        ) : (
          <Table<MemoryCenterItem>
            size="small"
            rowKey={r => `${r.scopeId}:${r.memoryId}`}
            pagination={{pageSize: 10, hideOnSinglePage: true}}
            dataSource={[...(inspectedMemories ?? [])]}
            columns={[
              {title: t('colMemScope'), dataIndex: 'scopeId', key: 'scopeId', width: 180},
              {title: t('colMemKind'), dataIndex: 'kind', key: 'kind', width: 110},
              {
                title: t('colMemTopic'),
                dataIndex: 'topicKey',
                key: 'topicKey',
                width: 130,
                render: (v: string | null) => v ?? '—',
              },
              {
                title: t('colMemText'),
                dataIndex: 'text',
                key: 'text',
                render: (v: string | null) => v ?? '—',
              },
              {title: t('colMemUpdated'), dataIndex: 'updatedAt', key: 'updatedAt', width: 180},
            ]}
          />
        )}
      </Modal>
    </div>
  )
}
