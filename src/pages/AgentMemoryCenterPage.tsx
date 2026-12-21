import {ReloadOutlined} from '@ant-design/icons'
import {useEmbeddedWorkbench} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import type {ColumnsType} from 'antd/es/table'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {Link, useSearchParams} from 'react-router-dom'
import {
  agentMemoryCenterApi,
  type MemoryAccessLogItem,
  type MemoryCenterItem,
  type MemoryCenterOverview,
  type ObservabilityAccessAuditItem,
} from '../api/agentMemoryCenter'
import {useAuth} from '../auth/AuthContext'
import {useTianjiNotify} from '../components/GlobalNotify'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const PROFILE_SCOPE = 'user:profile'

const I18N = {
  'zh-CN': {
    title: '记忆中心',
    tabProfile: '我的画像',
    tabAgent: '按 Agent',
    tabLogs: '访问与门禁日志',
    tabAuditTrail: '谁查看过我的内容',
    profileSwitchLabel: '允许各智能体读取与写入我的通用画像',
    profileEnabledTag: '跨 Agent 共享已开启',
    profileDisabledTag: '已关闭（新偏好仅写入当前 Agent）',
    agentFilterPlaceholder: '全部 Agent 私有作用域',
    keywordPlaceholder: '按记忆内容或主题筛选',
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
    loadFailed: '读取个人记忆数据失败，请重试。',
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
    tabProfile: 'My Profile',
    tabAgent: 'By Agent',
    tabLogs: 'Access & Gate Logs',
    tabAuditTrail: 'Who Viewed My Content',
    profileSwitchLabel: 'Allow Agents to read & write my shared profile',
    profileEnabledTag: 'Cross-Agent Sharing Enabled',
    profileDisabledTag: 'Disabled (new preferences stay Agent-private)',
    agentFilterPlaceholder: 'All Agent-private scopes',
    keywordPlaceholder: 'Filter by text or topic',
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
    loadFailed: 'Unable to load personal memory data. Please retry.',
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

const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === 'AbortError'

export default function AgentMemoryCenterPage() {
  const {authorization, allows} = useAuth()
  const embedded = useEmbeddedWorkbench()
  const [notify, notifyContext] = useTianjiNotify()
  const {t} = useTianjiPageI18n('memoryCenter', I18N)
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])
  const [searchParams, setSearchParams] = useSearchParams()
  const tenant = authorization?.identity.tenantId ?? ''

  const rawTab = searchParams.get('tab')
  const activeTab =
    rawTab === 'agent' || rawTab === 'logs' || rawTab === 'audit-trail' ? rawTab : 'profile'

  const [overview, setOverview] = useState<MemoryCenterOverview | null>(null)
  const [items, setItems] = useState<readonly MemoryCenterItem[]>([])
  const [logs, setLogs] = useState<readonly MemoryAccessLogItem[]>([])
  const [auditTrail, setAuditTrail] = useState<readonly ObservabilityAccessAuditItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [togglingProfile, setTogglingProfile] = useState(false)

  const [selectedAgentScope, setSelectedAgentScope] = useState<string | undefined>(
    () => searchParams.get('scope') || undefined,
  )
  const [keyword, setKeyword] = useState('')
  const [logActionFilter, setLogActionFilter] = useState<string | undefined>()

  const [editingItem, setEditingItem] = useState<MemoryCenterItem | null>(null)
  const [editingText, setEditingText] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  const canEdit = allows('tianji.button.memoryCenter.edit')
  const canForget = allows('tianji.button.memoryCenter.forget')
  const canToggleProfile = allows('tianji.button.memoryCenter.toggleProfile')

  const [reloadTick, setReloadTick] = useState(0)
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
        agentMemoryCenterApi.getOverview(tenant, controller.signal),
        agentMemoryCenterApi.listItems(tenant, {state: 'ACTIVE', limit: 200}, controller.signal),
        agentMemoryCenterApi.listAccessLogs(
          tenant,
          {action: logActionFilter, limit: 100},
          controller.signal,
        ),
        agentMemoryCenterApi.listAuditTrail(tenant, 50, controller.signal).catch(() => []),
      ])
        .then(([ov, allActive, logRows, auditRows]) => {
          if (controller.signal.aborted) return
          setOverview(ov)
          setItems(allActive)
          setLogs(logRows)
          setAuditTrail(auditRows)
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
  }, [logActionFilter, reloadTick, tenant])

  const handleTabChange = (nextTab: string) => {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'profile') {
      next.delete('tab')
    } else {
      next.set('tab', nextTab)
    }
    setSearchParams(next, {replace: true})
  }

  const handleToggleProfile = async (checked: boolean) => {
    if (!tenant || togglingProfile) return
    setTogglingProfile(true)
    try {
      const res = await agentMemoryCenterApi.setProfilePreference(tenant, checked)
      setOverview(prev => (prev ? {...prev, profileEnabled: res.profileEnabled} : prev))
      notify.success(res.profileEnabled ? t('toggleSuccessOn') : t('toggleSuccessOff'))
      triggerReload()
    } catch {
      notify.error(t('toggleFailed'))
    } finally {
      setTogglingProfile(false)
    }
  }

  const handleConfirmEdit = async () => {
    if (!tenant || !editingItem || !editingText.trim() || savingEdit) return
    setSavingEdit(true)
    try {
      await agentMemoryCenterApi.updateItem(
        tenant,
        editingItem.scopeId,
        editingItem.memoryId,
        editingText.trim(),
      )
      notify.success(t('saveSuccess'))
      setEditingItem(null)
      setEditingText('')
      triggerReload()
    } catch {
      notify.error(t('saveFailed'))
    } finally {
      setSavingEdit(false)
    }
  }

  const handleForget = useCallback(
    async (item: MemoryCenterItem) => {
      if (!tenant) return
      try {
        await agentMemoryCenterApi.forgetItem(tenant, item.scopeId, item.memoryId)
        notify.success(tRef.current('forgetSuccess'))
        triggerReload()
      } catch {
        notify.error(tRef.current('forgetFailed'))
      }
    },
    [notify, tenant, triggerReload],
  )

  const normalizedKeyword = keyword.trim().toLowerCase()

  const profileItems = useMemo(
    () =>
      items.filter(item => {
        if (item.scopeId !== PROFILE_SCOPE) return false
        if (!normalizedKeyword) return true
        return (
          (item.text ?? '').toLowerCase().includes(normalizedKeyword) ||
          (item.topicKey ?? '').toLowerCase().includes(normalizedKeyword)
        )
      }),
    [items, normalizedKeyword],
  )

  const agentItems = useMemo(
    () =>
      items.filter(item => {
        if (item.scopeId === PROFILE_SCOPE) return false
        if (selectedAgentScope && item.scopeId !== selectedAgentScope) return false
        if (!normalizedKeyword) return true
        return (
          (item.text ?? '').toLowerCase().includes(normalizedKeyword) ||
          (item.topicKey ?? '').toLowerCase().includes(normalizedKeyword) ||
          item.scopeId.toLowerCase().includes(normalizedKeyword)
        )
      }),
    [items, normalizedKeyword, selectedAgentScope],
  )

  const agentScopeOptions = useMemo(
    () =>
      (overview?.agentScopes ?? []).map(s => ({
        value: s.scopeId,
        label: `${s.agentKey} (${s.activeCount})`,
      })),
    [overview],
  )

  const memoryColumns: ColumnsType<MemoryCenterItem> = useMemo(
    () => [
      {
        title: t('colContent'),
        dataIndex: 'text',
        key: 'text',
        render: (text: string | null) => <Typography.Text>{text ?? '—'}</Typography.Text>,
      },
      {
        title: t('colScope'),
        dataIndex: 'scopeId',
        key: 'scopeId',
        width: 210,
        render: (scopeId: string) => (
          <Tag color={scopeId === PROFILE_SCOPE ? 'geekblue' : 'cyan'}>{scopeId}</Tag>
        ),
      },
      {
        title: t('colKind'),
        dataIndex: 'kind',
        key: 'kind',
        width: 120,
        render: (kind: string) => <Tag>{kind}</Tag>,
      },
      {
        title: t('colTopic'),
        dataIndex: 'topicKey',
        key: 'topicKey',
        width: 140,
        render: (topicKey: string | null) =>
          topicKey ? <Typography.Text code>{topicKey}</Typography.Text> : '—',
      },
      {
        title: t('colRevision'),
        dataIndex: 'revision',
        key: 'revision',
        width: 75,
        align: 'right',
        render: (rev: number) => `v${rev}`,
      },
      {
        title: t('colSource'),
        key: 'source',
        width: 180,
        render: (_: unknown, row: MemoryCenterItem) => (
          <Space direction="vertical" size={0}>
            {row.sourceAgentKey && <Typography.Text type="secondary">{row.sourceAgentKey}</Typography.Text>}
            {row.sourceRunId && (
              <Link to={`/runs/${encodeURIComponent(row.sourceRunId)}?tab=context`}>
                {t('viewRunContext')}
              </Link>
            )}
          </Space>
        ),
      },
      {
        title: t('colRecallStats'),
        key: 'recallStats',
        width: 150,
        render: (_: unknown, row: MemoryCenterItem) =>
          row.recallCount > 0 ? (
            <Space direction="vertical" size={0}>
              <Typography.Text>{t('recallCountFmt', {count: String(row.recallCount)})}</Typography.Text>
              {row.recalledByAgents.length > 0 && (
                <Typography.Text type="secondary" style={{fontSize: 12}}>
                  {row.recalledByAgents.join(', ')}
                </Typography.Text>
              )}
            </Space>
          ) : (
            <Typography.Text type="secondary">{t('neverRecalled')}</Typography.Text>
          ),
      },
      {
        title: t('colUpdatedAt'),
        dataIndex: 'updatedAt',
        key: 'updatedAt',
        width: 180,
      },
      {
        title: t('colActions'),
        key: 'actions',
        width: 150,
        render: (_: unknown, row: MemoryCenterItem) => (
          <Space size={8}>
            {canEdit && (
              <Button
                size="small"
                onClick={() => {
                  setEditingItem(row)
                  setEditingText(row.text ?? '')
                }}
              >
                {t('editBtn')}
              </Button>
            )}
            {canForget && (
              <Popconfirm
                title={t('forgetConfirm')}
                okText={t('confirmOk')}
                cancelText={t('cancelBtn')}
                onConfirm={() => void handleForget(row)}
              >
                <Button size="small" danger>
                  {t('forgetBtn')}
                </Button>
              </Popconfirm>
            )}
          </Space>
        ),
      },
    ],
    [canEdit, canForget, handleForget, t],
  )

  const logColumns: ColumnsType<MemoryAccessLogItem> = useMemo(
    () => [
      {title: t('colLogTime'), dataIndex: 'createdAt', key: 'createdAt', width: 190},
      {
        title: t('colLogAction'),
        dataIndex: 'action',
        key: 'action',
        width: 165,
        render: (action: string) => <Tag color={ACTION_COLORS[action] ?? 'default'}>{action}</Tag>,
      },
      {
        title: t('colLogReason'),
        dataIndex: 'reasonCode',
        key: 'reasonCode',
        width: 210,
        render: (reason: string | null) =>
          reason ? <Typography.Text code>{reason}</Typography.Text> : '—',
      },
      {title: t('colLogAgent'), dataIndex: 'agentKey', key: 'agentKey', width: 180},
      {
        title: t('colLogScope'),
        dataIndex: 'scopeId',
        key: 'scopeId',
        width: 200,
        render: (scopeId: string) => <Tag>{scopeId}</Tag>,
      },
      {
        title: t('colLogRun'),
        dataIndex: 'runId',
        key: 'runId',
        render: (runId: string | null) =>
          runId ? (
            <Link to={`/runs/${encodeURIComponent(runId)}?tab=context`}>{runId}</Link>
          ) : (
            '—'
          ),
      },
    ],
    [t],
  )

  const auditColumns: ColumnsType<ObservabilityAccessAuditItem> = useMemo(
    () => [
      {title: t('colAuditTime'), dataIndex: 'createdAt', key: 'createdAt', width: 195},
      {
        title: t('colAuditViewer'),
        dataIndex: 'viewerSubject',
        key: 'viewerSubject',
        width: 170,
        render: (viewer: string) => <Typography.Text code>{viewer}</Typography.Text>,
      },
      {
        title: t('colAuditKind'),
        dataIndex: 'resourceKind',
        key: 'resourceKind',
        width: 165,
        render: (kind: string) => (
          <Tag color={kind === 'CONTEXT_CONTENT' ? 'volcano' : 'purple'}>{kind}</Tag>
        ),
      },
      {
        title: t('colAuditTarget'),
        key: 'target',
        width: 240,
        render: (_: unknown, row: ObservabilityAccessAuditItem) => (
          <Space wrap size={4}>
            {row.targetRunId && (
              <Link to={`/runs/${encodeURIComponent(row.targetRunId)}?tab=context`}>
                {row.targetRunId}
              </Link>
            )}
            {row.targetScopeId && <Tag>{row.targetScopeId}</Tag>}
          </Space>
        ),
      },
      {title: t('colAuditReason'), dataIndex: 'reason', key: 'reason'},
    ],
    [t],
  )

  return (
    <div style={{flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12}}>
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

      <Card size="small">
        <Space wrap style={{width: '100%', justifyContent: 'space-between'}}>
          <Space wrap>
            <Switch
              aria-label={t('profileSwitchLabel')}
              checked={overview?.profileEnabled !== false}
              loading={togglingProfile}
              disabled={!canToggleProfile || loading}
              onChange={checked => void handleToggleProfile(checked)}
            />
            <Typography.Text>{t('profileSwitchLabel')}</Typography.Text>
            <Tag color={overview?.profileEnabled !== false ? 'success' : 'default'}>
              {overview?.profileEnabled !== false ? t('profileEnabledTag') : t('profileDisabledTag')}
            </Tag>
          </Space>
          <Space wrap>
            <Input.Search
              allowClear
              placeholder={t('keywordPlaceholder')}
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              style={{width: 240}}
            />
            {embedded && (
              <Button icon={<ReloadOutlined />} onClick={triggerReload} loading={loading}>
                {t('refresh')}
              </Button>
            )}
          </Space>
        </Space>
      </Card>

      <Card size="small" style={{flex: 1}}>
        {loading && !overview ? (
          <div style={{padding: 40, textAlign: 'center'}}>
            <Spin />
          </div>
        ) : (
          <Tabs
            activeKey={activeTab}
            onChange={handleTabChange}
            items={[
              {
                key: 'profile',
                label: `${t('tabProfile')} (${profileItems.length})`,
                children:
                  profileItems.length === 0 ? (
                    <Empty description={t('emptyMemories')} />
                  ) : (
                    <Table<MemoryCenterItem>
                      size="small"
                      rowKey={r => `${r.scopeId}:${r.memoryId}`}
                      columns={memoryColumns}
                      dataSource={[...profileItems]}
                      pagination={{pageSize: 10, hideOnSinglePage: true}}
                    />
                  ),
              },
              {
                key: 'agent',
                label: `${t('tabAgent')} (${agentItems.length})`,
                children: (
                  <Space direction="vertical" size={12} style={{width: '100%'}}>
                    <Select<string>
                      allowClear
                      placeholder={t('agentFilterPlaceholder')}
                      value={selectedAgentScope}
                      onChange={val => setSelectedAgentScope(val)}
                      options={agentScopeOptions}
                      style={{minWidth: 260}}
                    />
                    {agentItems.length === 0 ? (
                      <Empty description={t('emptyMemories')} />
                    ) : (
                      <Table<MemoryCenterItem>
                        size="small"
                        rowKey={r => `${r.scopeId}:${r.memoryId}`}
                        columns={memoryColumns}
                        dataSource={[...agentItems]}
                        pagination={{pageSize: 10, hideOnSinglePage: true}}
                      />
                    )}
                  </Space>
                ),
              },
              {
                key: 'logs',
                label: `${t('tabLogs')} (${logs.length})`,
                children: (
                  <Space direction="vertical" size={12} style={{width: '100%'}}>
                    <Select<string>
                      allowClear
                      placeholder={t('actionFilterPlaceholder')}
                      value={logActionFilter}
                      onChange={val => {
                        setLoading(true)
                        setLogActionFilter(val)
                      }}
                      style={{minWidth: 220}}
                      options={[
                        {value: 'INJECT', label: 'INJECT'},
                        {value: 'OVERRIDDEN_BY_AGENT', label: 'OVERRIDDEN_BY_AGENT'},
                        {value: 'AUTO_CREATE', label: 'AUTO_CREATE'},
                        {value: 'CORRECT', label: 'CORRECT'},
                        {value: 'FORGET', label: 'FORGET'},
                        {value: 'DROP_GATE', label: 'DROP_GATE'},
                        {value: 'DOWNGRADE_TO_AGENT', label: 'DOWNGRADE_TO_AGENT'},
                        {value: 'USER_UNDO', label: 'USER_UNDO'},
                        {value: 'PROFILE_TOGGLE', label: 'PROFILE_TOGGLE'},
                      ]}
                    />
                    {logs.length === 0 ? (
                      <Empty description={t('emptyLogs')} />
                    ) : (
                      <Table<MemoryAccessLogItem>
                        size="small"
                        rowKey="logId"
                        columns={logColumns}
                        dataSource={[...logs]}
                        pagination={{pageSize: 15, hideOnSinglePage: true}}
                      />
                    )}
                  </Space>
                ),
              },
              {
                key: 'audit-trail',
                label: `${t('tabAuditTrail')} (${auditTrail.length})`,
                children:
                  auditTrail.length === 0 ? (
                    <Empty description={t('emptyAuditTrail')} />
                  ) : (
                    <Table<ObservabilityAccessAuditItem>
                      size="small"
                      rowKey="auditId"
                      columns={auditColumns}
                      dataSource={[...auditTrail]}
                      pagination={{pageSize: 15, hideOnSinglePage: true}}
                    />
                  ),
              },
            ]}
          />
        )}
      </Card>

      <Modal
        open={editingItem !== null}
        title={t('editModalTitle')}
        okText={t('saveBtn')}
        cancelText={t('cancelBtn')}
        confirmLoading={savingEdit}
        onCancel={() => {
          setEditingItem(null)
          setEditingText('')
        }}
        onOk={() => void handleConfirmEdit()}
      >
        <Input.TextArea
          aria-label={t('editInputLabel')}
          rows={4}
          maxLength={2000}
          showCount
          value={editingText}
          onChange={e => setEditingText(e.target.value)}
        />
      </Modal>
    </div>
  )
}
