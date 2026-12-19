import {
  AppstoreOutlined,
  CheckCircleOutlined,
  DeploymentUnitOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
  RightOutlined,
  RobotOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { DashboardLoading, useEmbeddedWorkbench } from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Progress,
  Row,
  Segmented,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  agentApi,
  type AgentRun,
  type SiAgentSummary,
  type YaoguangKnowledgeBase,
} from '../api/agent'
import { processDraftsApi, type DraftSummaryDTO } from '../api/processDrafts'
import { processTaxonomyApi, type ProcessGroupDTO } from '../api/processTaxonomy'
import { useAuth } from '../auth/AuthContext'
import { useTianjiPageI18n, type BilingualDictionary } from '../i18n/tianshuI18n'
import { getRunStatusLabel } from './AgentRunsPage'

const DASHBOARD_I18N = {
  'zh-CN': {
    refresh: '刷新',
    retry: '重试',
    viewAll: '查看全部',
    noData: '暂无数据',
    loadFailed: '天机总览报表加载失败',
    tenantTag: '租户',
    kpiDrafts: '流程草稿',
    kpiDraftsSub: '编辑中 / 已发布',
    kpiTaxonomy: '流程分类',
    kpiTaxonomySub: '类型数',
    kpiRuns: 'Agent 运行',
    kpiRunsSub: '运行中 / 等待',
    kpiSuccessRate: 'Agent 完成率',
    kpiSuccessRateSub: '已完成 / 终态',
    kpiFailedRuns: '异常运行',
    kpiFailedRunsSub: '失败 + 超时',
    kpiIntegrations: 'SI / 知识库',
    kpiIntegrationsSub: 'Agent / KB',
    chartTaxonomyTitle: '流程分类定义分布',
    chartBreakdownTitle: '编排与运行状态分布',
    dimDrafts: '草稿状态',
    dimRuns: '运行状态',
    dimTaxonomy: '分类状态',
    centerDrafts: '流程草稿',
    centerRuns: '采样运行',
    centerGroups: '分类分组',
    stateEditing: '编辑中',
    statePublished: '已发布',
    stateDiscarded: '已废弃',
    runCompleted: '已完成',
    runActive: '执行中 / 等待',
    runFailed: '失败 / 超时',
    runCancelled: '已取消',
    groupEnabled: '已启用',
    groupDisabled: '已停用',
    recentDraftsTitle: '近期流程草稿',
    recentRunsTitle: '近期 Agent 运行记录',
    colDefKey: '流程标识',
    colTitle: '名称',
    colState: '状态',
    colRevision: '版本',
    colRunId: '运行 ID',
    colAttempt: '尝试',
    typesUnit: '类',
    defsUnit: '个定义',
  },
  'en-US': {
    refresh: 'Refresh',
    retry: 'Retry',
    viewAll: 'View All',
    noData: 'No data',
    loadFailed: 'Failed to load Tianji analytics report',
    tenantTag: 'Tenant',
    kpiDrafts: 'Process Drafts',
    kpiDraftsSub: 'Editing / Published',
    kpiTaxonomy: 'Taxonomy Groups',
    kpiTaxonomySub: 'Types',
    kpiRuns: 'Agent Runs',
    kpiRunsSub: 'Active / Waiting',
    kpiSuccessRate: 'Completion Rate',
    kpiSuccessRateSub: 'Done / Terminal',
    kpiFailedRuns: 'Failed Runs',
    kpiFailedRunsSub: 'Failed + Timed Out',
    kpiIntegrations: 'SI / Knowledge',
    kpiIntegrationsSub: 'Agents / KBs',
    chartTaxonomyTitle: 'Definitions by Process Group',
    chartBreakdownTitle: 'Orchestration & Run Breakdown',
    dimDrafts: 'Draft State',
    dimRuns: 'Run Status',
    dimTaxonomy: 'Group State',
    centerDrafts: 'Drafts',
    centerRuns: 'Sampled Runs',
    centerGroups: 'Groups',
    stateEditing: 'Editing',
    statePublished: 'Published',
    stateDiscarded: 'Discarded',
    runCompleted: 'Completed',
    runActive: 'Active / Waiting',
    runFailed: 'Failed / Timed Out',
    runCancelled: 'Cancelled',
    groupEnabled: 'Enabled',
    groupDisabled: 'Disabled',
    recentDraftsTitle: 'Recent Process Drafts',
    recentRunsTitle: 'Recent Agent Runs',
    colDefKey: 'Definition Key',
    colTitle: 'Title',
    colState: 'State',
    colRevision: 'Rev',
    colRunId: 'Run ID',
    colAttempt: 'Attempt',
    typesUnit: 'types',
    defsUnit: 'defs',
  },
} as const satisfies BilingualDictionary

interface DonutSlice {
  readonly key: string
  readonly label: string
  readonly value: number
  readonly color: string
}

const PALETTE = ['#1677ff', '#722ed1', '#13c2c2', '#52c41a', '#fa8c16', '#eb2f96'] as const

function SvgDonutChart({
  ariaLabel,
  centerLabel,
  centerValue,
  slices,
  emptyLabel,
}: {
  ariaLabel: string
  centerLabel: string
  centerValue: number
  slices: readonly DonutSlice[]
  emptyLabel: string
}) {
  const nonZero = slices.filter((s) => s.value > 0)
  const total = nonZero.reduce((sum, item) => sum + item.value, 0)
  if (total === 0) {
    return (
      <div style={{ height: 184, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyLabel} />
      </div>
    )
  }
  const radius = 50
  const circumference = 2 * Math.PI * radius
  const segments = nonZero.reduce<
    Array<{ readonly slice: DonutSlice; readonly dash: number; readonly offset: number; readonly nextCum: number }>
  >((acc, slice) => {
    const prevCum = acc.length > 0 ? acc[acc.length - 1]!.nextCum : 0
    const fraction = slice.value / total
    acc.push({
      slice,
      dash: fraction * circumference,
      offset: -prevCum * circumference,
      nextCum: prevCum + fraction,
    })
    return acc
  }, [])

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', minHeight: 184 }}>
      <svg width={136} height={136} viewBox="0 0 136 136" role="img" aria-label={ariaLabel}>
        <circle cx={68} cy={68} r={radius} fill="none" stroke="#f0f0f0" strokeWidth={18} />
        {segments.map(({ slice, dash, offset }) => (
          <circle
            key={slice.key}
            cx={68}
            cy={68}
            r={radius}
            fill="none"
            stroke={slice.color}
            strokeWidth={18}
            strokeDasharray={`${dash} ${circumference - dash}`}
            strokeDashoffset={offset}
            transform="rotate(-90 68 68)"
          >
            <title>{`${slice.label}: ${slice.value}`}</title>
          </circle>
        ))}
        <text x={68} y={64} textAnchor="middle" style={{ fontSize: 22, fontWeight: 700, fill: '#1f2937' }}>
          {centerValue}
        </text>
        <text x={68} y={83} textAnchor="middle" style={{ fontSize: 11, fill: '#6b7280' }}>
          {centerLabel}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: 150 }}>
        {slices.map((slice) => {
          const pct = total > 0 ? Math.round((slice.value * 100) / total) : 0
          return (
            <div
              key={slice.key}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                fontSize: 13,
              }}
            >
              <Space size={8}>
                <span
                  style={{
                    display: 'inline-block',
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: slice.color,
                  }}
                />
                <Typography.Text>{slice.label}</Typography.Text>
              </Space>
              <Space size={6}>
                <Typography.Text strong>{slice.value}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {`(${pct}%)`}
                </Typography.Text>
              </Space>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const { authorization, allows } = useAuth()
  const { isEn, t } = useTianjiPageI18n('dashboard', DASHBOARD_I18N)
  const { embedded, requestNavigation } = useEmbeddedWorkbench()
  const navigate = useNavigate()
  const openRoute = (target: string) => {
    const qIndex = target.indexOf('?')
    const path = qIndex >= 0 ? target.slice(0, qIndex) : target
    const search = qIndex >= 0 ? target.slice(qIndex) : ''
    if (embedded) {
      requestNavigation('push', { path, search })
      return
    }
    navigate(target)
  }

  const tenantId = authorization?.identity.tenantId ?? ''
  const canReadDrafts = allows('tianji.page.processDefinitions')
  const canReadRuns = allows('tianji.page.runs')

  const [loading, setLoading] = useState(Boolean(tenantId))
  const [refreshTick, setRefreshTick] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<readonly DraftSummaryDTO[]>([])
  const [groups, setGroups] = useState<readonly ProcessGroupDTO[]>([])
  const [runs, setRuns] = useState<readonly AgentRun[]>([])
  const [siAgents, setSiAgents] = useState<readonly SiAgentSummary[]>([])
  const [kbs, setKbs] = useState<readonly YaoguangKnowledgeBase[]>([])
  const [breakdownDim, setBreakdownDim] = useState<'drafts' | 'runs' | 'taxonomy'>(
    canReadDrafts ? 'drafts' : 'runs',
  )

  const handleRefresh = useCallback(() => {
    setLoading(true)
    setErrorMessage(null)
    setRefreshTick((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!tenantId) {
      return
    }
    const controller = new AbortController()
    let active = true

    const tasks: Array<Promise<void>> = []
    let failures = 0
    let attempted = 0

    if (canReadDrafts) {
      attempted += 1
      tasks.push(
        processDraftsApi
          .list(tenantId, { limit: 100 }, controller.signal)
          .then((page) => {
            if (active) setDrafts(page.items)
          })
          .catch((err) => {
            if (active && !controller.signal.aborted) {
              failures += 1
              setErrorMessage((prev) => prev ?? (err instanceof Error ? err.message : String(err)))
            }
          }),
      )
      tasks.push(
        processTaxonomyApi
          .tree(tenantId, controller.signal)
          .then((tree) => {
            if (active) setGroups(tree.groups)
          })
          .catch(() => {
            if (active && !controller.signal.aborted) setGroups([])
          }),
      )
    }

    if (canReadRuns) {
      attempted += 1
      tasks.push(
        agentApi
          .list(tenantId, undefined, controller.signal)
          .then((page) => {
            if (active) setRuns(page.items)
          })
          .catch((err) => {
            if (active && !controller.signal.aborted) {
              failures += 1
              setErrorMessage((prev) => prev ?? (err instanceof Error ? err.message : String(err)))
            }
          }),
      )
      tasks.push(
        agentApi
          .listSiAgents(tenantId, controller.signal)
          .then((items) => {
            if (active) setSiAgents(items)
          })
          .catch(() => {
            if (active && !controller.signal.aborted) setSiAgents([])
          }),
      )
      tasks.push(
        agentApi
          .listKnowledgeBases(tenantId, controller.signal)
          .then((items) => {
            if (active) setKbs(items)
          })
          .catch(() => {
            if (active && !controller.signal.aborted) setKbs([])
          }),
      )
    }

    void Promise.all(tasks).finally(() => {
      if (!active) return
      if (attempted > 0 && failures < attempted) {
        setErrorMessage(null)
      }
      setLoading(false)
    })

    return () => {
      active = false
      controller.abort()
    }
  }, [tenantId, canReadDrafts, canReadRuns, refreshTick])

  const draftStats = useMemo(() => {
    let editing = 0
    let published = 0
    let discarded = 0
    for (const d of drafts) {
      if (d.state === 'EDITING') editing += 1
      else if (d.state === 'PUBLISHED') published += 1
      else discarded += 1
    }
    return { editing, published, discarded }
  }, [drafts])

  const totalTypes = useMemo(
    () => groups.reduce((sum, g) => sum + g.types.length, 0),
    [groups],
  )

  const runStats = useMemo(() => {
    let completed = 0
    let activeCount = 0
    let failed = 0
    let cancelled = 0
    for (const r of runs) {
      if (r.status === 'COMPLETED') completed += 1
      else if (r.status === 'FAILED' || r.status === 'TIMED_OUT') failed += 1
      else if (r.status === 'CANCELLED') cancelled += 1
      else activeCount += 1
    }
    const terminal = completed + failed + cancelled
    const completionRate = terminal > 0 ? Math.round((completed * 1000) / terminal) / 10 : 100
    return { completed, activeCount, failed, cancelled, terminal, completionRate }
  }, [runs])

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => b.definitionCount - a.definitionCount).slice(0, 8),
    [groups],
  )
  const maxGroupDefs = useMemo(
    () => Math.max(1, ...sortedGroups.map((g) => g.definitionCount)),
    [sortedGroups],
  )

  const breakdownConfig = useMemo<{
    readonly centerLabel: string
    readonly centerValue: number
    readonly slices: readonly DonutSlice[]
  }>(() => {
    if (breakdownDim === 'drafts') {
      return {
        centerLabel: t('centerDrafts'),
        centerValue: drafts.length,
        slices: [
          { key: 'editing', label: t('stateEditing'), value: draftStats.editing, color: '#1677ff' },
          { key: 'published', label: t('statePublished'), value: draftStats.published, color: '#52c41a' },
          { key: 'discarded', label: t('stateDiscarded'), value: draftStats.discarded, color: '#94a3b8' },
        ],
      }
    }
    if (breakdownDim === 'runs') {
      return {
        centerLabel: t('centerRuns'),
        centerValue: runs.length,
        slices: [
          { key: 'completed', label: t('runCompleted'), value: runStats.completed, color: '#52c41a' },
          { key: 'active', label: t('runActive'), value: runStats.activeCount, color: '#1677ff' },
          { key: 'failed', label: t('runFailed'), value: runStats.failed, color: '#ff4d4f' },
          { key: 'cancelled', label: t('runCancelled'), value: runStats.cancelled, color: '#94a3b8' },
        ],
      }
    }
    const enabledCount = groups.filter((g) => g.enabled).length
    const disabledCount = groups.length - enabledCount
    return {
      centerLabel: t('centerGroups'),
      centerValue: groups.length,
      slices: [
        { key: 'enabled', label: t('groupEnabled'), value: enabledCount, color: '#52c41a' },
        { key: 'disabled', label: t('groupDisabled'), value: disabledCount, color: '#94a3b8' },
      ],
    }
  }, [breakdownDim, draftStats, drafts.length, groups, runStats, runs.length, t])

  const draftColumns: ColumnsType<DraftSummaryDTO> = [
    {
      title: t('colDefKey'),
      dataIndex: 'definitionKey',
      key: 'definitionKey',
      ellipsis: true,
      render: (key: string, row) => {
        const target = `/process-definitions/drafts/${encodeURIComponent(row.draftId)}`
        return (
          <Link
            to={target}
            onClick={(e) => {
              if (embedded) {
                e.preventDefault()
                openRoute(target)
              }
            }}
          >
            <Typography.Text code>{key}</Typography.Text>
          </Link>
        )
      },
    },
    {
      title: t('colTitle'),
      dataIndex: 'title',
      key: 'title',
      ellipsis: true,
    },
    {
      title: t('colState'),
      dataIndex: 'state',
      key: 'state',
      width: 96,
      render: (st: DraftSummaryDTO['state']) => (
        <Tag color={st === 'PUBLISHED' ? 'success' : st === 'EDITING' ? 'processing' : 'default'}>
          {st === 'PUBLISHED' ? t('statePublished') : st === 'EDITING' ? t('stateEditing') : t('stateDiscarded')}
        </Tag>
      ),
    },
    {
      title: t('colRevision'),
      dataIndex: 'revision',
      key: 'revision',
      width: 66,
      align: 'right',
      render: (rev: number) => `v${rev}`,
    },
  ]

  const runColumns: ColumnsType<AgentRun> = [
    {
      title: t('colRunId'),
      dataIndex: 'runId',
      key: 'runId',
      ellipsis: true,
      render: (id: string) => {
        const target = `/runs/${encodeURIComponent(id)}`
        return (
          <Link
            to={target}
            onClick={(e) => {
              if (embedded) {
                e.preventDefault()
                openRoute(target)
              }
            }}
          >
            <Typography.Text code>{id}</Typography.Text>
          </Link>
        )
      },
    },
    {
      title: t('colDefKey'),
      dataIndex: 'definitionKey',
      key: 'definitionKey',
      ellipsis: true,
    },
    {
      title: t('colState'),
      dataIndex: 'status',
      key: 'status',
      width: 112,
      render: (status: AgentRun['status']) => {
        const color =
          status === 'COMPLETED'
            ? 'success'
            : status === 'FAILED' || status === 'TIMED_OUT'
              ? 'error'
              : status === 'CANCELLED'
                ? 'default'
                : 'processing'
        return <Tag color={color}>{getRunStatusLabel(status, isEn)}</Tag>
      },
    },
    {
      title: t('colAttempt'),
      dataIndex: 'attempt',
      key: 'attempt',
      width: 68,
      align: 'right',
    },
  ]

  return (
    <section
      data-testid="tianji-dashboard-page"
      style={{
        flex: '1 1 0%',
        width: '100%',
        height: '100%',
        minHeight: 0,
        overflowY: 'auto',
        paddingBottom: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <Space wrap size={8}>
          {tenantId && (
            <Tag color="geekblue">
              {t('tenantTag')}: {tenantId}
            </Tag>
          )}
          <Tag color="purple">
            SI Agent: {siAgents.length}
          </Tag>
          <Tag color="cyan">
            KB: {kbs.length}
          </Tag>
        </Space>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={handleRefresh}>
          {t('refresh')}
        </Button>
      </div>

      {errorMessage && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          title={t('loadFailed')}
          description={errorMessage}
          action={
            <Button size="small" onClick={handleRefresh}>
              {t('retry')}
            </Button>
          }
        />
      )}

      <DashboardLoading
        loading={loading && drafts.length === 0 && runs.length === 0 && groups.length === 0}
        refreshing={loading && (drafts.length > 0 || runs.length > 0 || groups.length > 0)}
        kpiCount={6}
        chartColumns={[14, 10]}
        tableColumns={[12, 12]}
      >
        <>
          <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
            <Col xs={12} sm={8} lg={4}>
              <Card
                size="small"
                extra={
                  canReadDrafts ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/process-definitions')}>
                      <RightOutlined />
                    </Button>
                  ) : undefined
                }
                title={
                  <Space size={6}>
                    <DeploymentUnitOutlined style={{ color: '#1677ff' }} />
                    <span>{t('kpiDrafts')}</span>
                  </Space>
                }
              >
                <Statistic value={drafts.length} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('kpiDraftsSub')}: {draftStats.editing}/{draftStats.published}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={8} lg={4}>
              <Card
                size="small"
                extra={
                  canReadDrafts ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/process-definitions')}>
                      <RightOutlined />
                    </Button>
                  ) : undefined
                }
                title={
                  <Space size={6}>
                    <FolderOpenOutlined style={{ color: '#4f46e5' }} />
                    <span>{t('kpiTaxonomy')}</span>
                  </Space>
                }
              >
                <Statistic value={groups.length} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('kpiTaxonomySub')}: {totalTypes}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={8} lg={4}>
              <Card
                size="small"
                extra={
                  canReadRuns ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/runs')}>
                      <RightOutlined />
                    </Button>
                  ) : undefined
                }
                title={
                  <Space size={6}>
                    <AppstoreOutlined style={{ color: '#13c2c2' }} />
                    <span>{t('kpiRuns')}</span>
                  </Space>
                }
              >
                <Statistic value={runs.length} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('kpiRunsSub')}: {runStats.activeCount}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={8} lg={4}>
              <Card
                size="small"
                extra={
                  canReadRuns ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/runs')}>
                      <RightOutlined />
                    </Button>
                  ) : undefined
                }
                title={
                  <Space size={6}>
                    <CheckCircleOutlined style={{ color: '#52c41a' }} />
                    <span>{t('kpiSuccessRate')}</span>
                  </Space>
                }
              >
                <Statistic value={runStats.completionRate} suffix="%" />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('kpiSuccessRateSub')}: {runStats.completed}/{runStats.terminal}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={8} lg={4}>
              <Card
                size="small"
                extra={
                  canReadRuns ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/runs?status=FAILED')}>
                      <RightOutlined />
                    </Button>
                  ) : undefined
                }
                title={
                  <Space size={6}>
                    <WarningOutlined style={{ color: runStats.failed > 0 ? '#cf1322' : '#fa8c16' }} />
                    <span>{t('kpiFailedRuns')}</span>
                  </Space>
                }
              >
                <Statistic
                  value={runStats.failed}
                  styles={{ content: runStats.failed > 0 ? { color: '#cf1322' } : undefined }}
                />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('kpiFailedRunsSub')}
                </Typography.Text>
              </Card>
            </Col>

            <Col xs={12} sm={8} lg={4}>
              <Card
                size="small"
                title={
                  <Space size={6}>
                    <RobotOutlined style={{ color: '#722ed1' }} />
                    <span>{t('kpiIntegrations')}</span>
                  </Space>
                }
              >
                <Statistic value={siAgents.length} suffix={`/ ${kbs.length}`} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {t('kpiIntegrationsSub')}
                </Typography.Text>
              </Card>
            </Col>
          </Row>

          <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
            <Col xs={24} lg={13}>
              <Card
                size="small"
                style={{ height: '100%' }}
                title={t('chartTaxonomyTitle')}
                extra={
                  canReadDrafts ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/process-definitions')}>
                      {t('viewAll')}
                    </Button>
                  ) : undefined
                }
              >
                {sortedGroups.length === 0 ? (
                  <div style={{ height: 184, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('noData')} />
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {sortedGroups.map((group, idx) => (
                      <div key={group.groupCode}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2, gap: 8 }}>
                          <Space size={6}>
                            <Typography.Text strong>{group.name}</Typography.Text>
                            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                              {group.types.length} {t('typesUnit')}
                            </Typography.Text>
                          </Space>
                          <Typography.Text strong>
                            {group.definitionCount} {t('defsUnit')}
                          </Typography.Text>
                        </div>
                        <Progress
                          percent={Math.round((group.definitionCount * 100) / maxGroupDefs)}
                          size="small"
                          showInfo={false}
                          strokeColor={PALETTE[idx % PALETTE.length]}
                          style={{ margin: 0 }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </Col>

            <Col xs={24} lg={11}>
              <Card
                size="small"
                style={{ height: '100%' }}
                title={t('chartBreakdownTitle')}
                extra={
                  <Segmented<'drafts' | 'runs' | 'taxonomy'>
                    size="small"
                    value={breakdownDim}
                    onChange={setBreakdownDim}
                    options={[
                      { value: 'drafts', label: t('dimDrafts') },
                      { value: 'runs', label: t('dimRuns') },
                      { value: 'taxonomy', label: t('dimTaxonomy') },
                    ]}
                  />
                }
              >
                <SvgDonutChart
                  ariaLabel={t('chartBreakdownTitle')}
                  centerLabel={breakdownConfig.centerLabel}
                  centerValue={breakdownConfig.centerValue}
                  slices={breakdownConfig.slices}
                  emptyLabel={t('noData')}
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={[12, 12]}>
            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={t('recentDraftsTitle')}
                extra={
                  canReadDrafts ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/process-definitions')}>
                      {t('viewAll')}
                    </Button>
                  ) : undefined
                }
              >
                <Table<DraftSummaryDTO>
                  rowKey="draftId"
                  size="small"
                  pagination={false}
                  loading={loading}
                  columns={draftColumns}
                  dataSource={[...drafts].slice(0, 6)}
                  locale={{ emptyText: t('noData') }}
                  scroll={{ x: 'max-content' }}
                />
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                size="small"
                title={t('recentRunsTitle')}
                extra={
                  canReadRuns ? (
                    <Button type="link" size="small" style={{ padding: 0 }} onClick={() => openRoute('/runs')}>
                      {t('viewAll')}
                    </Button>
                  ) : undefined
                }
              >
                <Table<AgentRun>
                  rowKey="runId"
                  size="small"
                  pagination={false}
                  loading={loading}
                  columns={runColumns}
                  dataSource={[...runs].slice(0, 6)}
                  locale={{ emptyText: t('noData') }}
                  scroll={{ x: 'max-content' }}
                />
              </Card>
            </Col>
          </Row>
        </>
      </DashboardLoading>
    </section>
  )
}
