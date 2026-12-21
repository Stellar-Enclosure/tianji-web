import {ApiError} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Descriptions, Empty, Space, Spin, Table, Tag, Typography} from 'antd'
import type {ColumnsType} from 'antd/es/table'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {
  agentContextApi,
  type ContextSourceItem,
  type TurnContextContent,
  type TurnContextManifest,
  type ZoneMetrics,
} from '../../api/agentContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../../i18n/tianshuI18n'

const ZONE_ORDER = ['Z0', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5'] as const
const ZONE_COLORS: Record<string, string> = {
  Z0: '#1677ff',
  Z1: '#722ed1',
  Z2: '#13c2c2',
  Z3: '#52c41a',
  Z4: '#fa8c16',
  Z5: '#eb2f96',
  R: '#8c8c8c',
}

const I18N = {
  'zh-CN': {
    loading: '正在读取本轮上下文清单',
    retry: '重新读取',
    notFound: '该运行未记录上下文清单，或不属于当前登录用户。',
    loadFailed: '读取上下文清单失败，请稍后重试。',
    summaryCard: '窗口预算与用量',
    modelAlias: '锁定模型',
    windowTokens: '窗口上限',
    outputReserve: '输出预留 (R)',
    estimatedInput: '估算输入 Token',
    actualInput: '实测输入 Token',
    cachedTokens: '缓存命中 Token',
    outputTokens: '输出 Token',
    chatSession: '会话 ID',
    notReported: '未上报',
    zonesCard: '分区 Token 构成',
    colZone: '分区',
    colZoneName: '内容',
    colTokens: 'Token',
    colItems: '条目数',
    colLimit: '预算上限',
    colTrimmable: '可裁剪',
    yes: '是',
    no: '否',
    diffCard: '与上一轮差异',
    prevRun: '上一轮运行',
    deltaEst: '估算输入变化',
    deltaActual: '实测输入变化',
    summaryRevDelta: '摘要修订变化',
    addedSources: '本轮新增来源',
    removedSources: '本轮移出来源',
    none: '无',
    compactionAndMemoryCard: '滚动摘要与长期记忆',
    summaryRevision: '生效摘要修订',
    summarizedThrough: '摘要覆盖至轮次',
    syncCompaction: '本轮触发同步压缩',
    recalledMemories: '本轮召回记忆',
    autoWrittenMemories: '本轮自动写入记忆',
    noRecalledMemory: '本轮未召回长期记忆',
    noWrittenMemory: '无',
    overriddenTag: '已被 Agent 私有记忆覆盖',
    injectedTag: '已注入',
    sourcesCard: '上下文来源与裁剪明细',
    colSourceKind: '来源类型',
    colSourceId: '标识',
    colVersion: '版本',
    colStatus: '状态',
    colTrimReason: '裁剪原因',
    colScore: '相关度',
    statusIncluded: '已纳入',
    statusTrimmed: '已裁剪',
    trimStepsTitle: '裁剪执行顺序',
    contentCard: '加密上下文正文（7 天留存）',
    contentExpiresAt: '正文到期时间',
    contentDigest: '脱敏正文 SHA-256',
    expandContent: '展开完整上下文正文',
    collapseContent: '收起正文',
    contentUnavailable: '正文未开启采集，或已超过 7 天加密留存期并自动清理。',
    contentLoadFailed: '读取加密上下文正文失败，请重试。',
    sysInstructionLabel: '系统前缀与摘要 (Z0 + Z1)',
    messagesLabel: '组装消息序列 (Z2 – Z5)',
    toolsLabel: '排序工具清单',
    modelAnswerLabel: '模型输出',
  },
  'en-US': {
    loading: 'Loading turn context manifest',
    retry: 'Retry',
    notFound: 'No context manifest recorded for this run, or it does not belong to the current user.',
    loadFailed: 'Unable to load turn context manifest. Please retry.',
    summaryCard: 'Window Budget & Token Usage',
    modelAlias: 'Model Alias',
    windowTokens: 'Window Limit',
    outputReserve: 'Output Reserve (R)',
    estimatedInput: 'Estimated Input Tokens',
    actualInput: 'Actual Input Tokens',
    cachedTokens: 'Cached Tokens',
    outputTokens: 'Output Tokens',
    chatSession: 'Chat Session',
    notReported: 'Not reported',
    zonesCard: 'Zone Token Breakdown',
    colZone: 'Zone',
    colZoneName: 'Content',
    colTokens: 'Tokens',
    colItems: 'Items',
    colLimit: 'Limit',
    colTrimmable: 'Trimmable',
    yes: 'Yes',
    no: 'No',
    diffCard: 'Diff vs Previous Turn',
    prevRun: 'Previous Run',
    deltaEst: 'Estimated Input Delta',
    deltaActual: 'Actual Input Delta',
    summaryRevDelta: 'Summary Revision',
    addedSources: 'Added Sources',
    removedSources: 'Removed Sources',
    none: 'None',
    compactionAndMemoryCard: 'Rolling Summary & Long-Term Memory',
    summaryRevision: 'Active Summary Revision',
    summarizedThrough: 'Summarized Through Turn',
    syncCompaction: 'Sync Compaction Triggered',
    recalledMemories: 'Recalled Memories',
    autoWrittenMemories: 'Auto-Written Memories',
    noRecalledMemory: 'No long-term memory recalled in this turn',
    noWrittenMemory: 'None',
    overriddenTag: 'Overridden by Agent Memory',
    injectedTag: 'Injected',
    sourcesCard: 'Context Sources & Trim Decisions',
    colSourceKind: 'Kind',
    colSourceId: 'Identifier',
    colVersion: 'Version',
    colStatus: 'Status',
    colTrimReason: 'Trim Reason',
    colScore: 'Score',
    statusIncluded: 'Included',
    statusTrimmed: 'Trimmed',
    trimStepsTitle: 'Trim Execution Order',
    contentCard: 'Encrypted Context Payload (7-Day Retention)',
    contentExpiresAt: 'Expires At',
    contentDigest: 'Redacted SHA-256',
    expandContent: 'Expand Full Context Payload',
    collapseContent: 'Collapse Payload',
    contentUnavailable: 'Payload capture was disabled or the 7-day retention window has expired.',
    contentLoadFailed: 'Unable to decrypt and load context payload.',
    sysInstructionLabel: 'System Prefix & Summary (Z0 + Z1)',
    messagesLabel: 'Assembled Message Sequence (Z2 – Z5)',
    toolsLabel: 'Sorted Tool Definitions',
    modelAnswerLabel: 'Model Output',
  },
} as const satisfies BilingualDictionary

const formatSigned = (value: number): string => (value > 0 ? `+${value}` : `${value}`)
const isAbort = (err: unknown): boolean => err instanceof DOMException && err.name === 'AbortError'

export function RunContextObservabilityPanel({
  runId,
  tenant,
  active,
}: {
  runId: string
  tenant: string
  active: boolean
}) {
  const [reloadTick, setReloadTick] = useState(0)
  return (
    <RunContextObservabilityBody
      key={`${tenant}:${runId}:${reloadTick}`}
      runId={runId}
      tenant={tenant}
      active={active}
      onReload={() => setReloadTick(v => v + 1)}
    />
  )
}

function RunContextObservabilityBody({
  runId,
  tenant,
  active,
  onReload,
}: {
  runId: string
  tenant: string
  active: boolean
  onReload: () => void
}) {
  const {t} = useTianjiPageI18n('runContext', I18N)
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])

  const [manifest, setManifest] = useState<TurnContextManifest>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()

  const [content, setContent] = useState<TurnContextContent>()
  const [contentExpanded, setContentExpanded] = useState(false)
  const [loadingContent, setLoadingContent] = useState(false)
  const [contentError, setContentError] = useState<string>()
  const contentController = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => {
      if (controller.signal.aborted) return
      void agentContextApi
        .getManifest(tenant, runId, controller.signal)
        .then(loaded => {
          if (!controller.signal.aborted) {
            setManifest(loaded)
          }
        })
        .catch(failure => {
          if (controller.signal.aborted || isAbort(failure)) return
          if (failure instanceof ApiError && failure.status === 404) {
            setError(tRef.current('notFound'))
          } else {
            setError(tRef.current('loadFailed'))
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    })

    return () => {
      controller.abort()
      contentController.current?.abort()
    }
  }, [runId, tenant])

  useEffect(() => () => {
    contentController.current?.abort()
    contentController.current = null
  }, [active])

  const toggleContent = useCallback(async () => {
    if (contentExpanded) {
      setContentExpanded(false)
      return
    }
    if (content) {
      setContentExpanded(true)
      return
    }
    if (contentController.current) return
    const controller = new AbortController()
    contentController.current = controller
    setLoadingContent(true)
    setContentError(undefined)
    try {
      const decrypted = await agentContextApi.getContent(tenant, runId, controller.signal)
      if (!controller.signal.aborted) {
        setContent(decrypted)
        setContentExpanded(true)
      }
    } catch (failure) {
      if (controller.signal.aborted || isAbort(failure)) return
      setContentError(
        failure instanceof ApiError && failure.status === 404
          ? tRef.current('contentUnavailable')
          : tRef.current('contentLoadFailed'),
      )
    } finally {
      if (contentController.current === controller) contentController.current = null
      if (!controller.signal.aborted) setLoadingContent(false)
    }
  }, [content, contentExpanded, runId, tenant])

  const zoneRows: ZoneMetrics[] = useMemo(() => {
    if (!manifest) return []
    return ZONE_ORDER.map(key => manifest.zones[key]).filter((z): z is ZoneMetrics => Boolean(z))
  }, [manifest])

  const zoneColumns: ColumnsType<ZoneMetrics> = useMemo(
    () => [
      {
        title: t('colZone'),
        dataIndex: 'zone',
        key: 'zone',
        width: 90,
        render: (zone: string) => <Tag color={ZONE_COLORS[zone] ?? 'blue'}>{zone}</Tag>,
      },
      {title: t('colZoneName'), dataIndex: 'label', key: 'label'},
      {title: t('colTokens'), dataIndex: 'tokens', key: 'tokens', align: 'right'},
      {title: t('colItems'), dataIndex: 'itemCount', key: 'itemCount', align: 'right'},
      {title: t('colLimit'), dataIndex: 'limitTokens', key: 'limitTokens', align: 'right'},
      {
        title: t('colTrimmable'),
        dataIndex: 'trimmable',
        key: 'trimmable',
        render: (val: boolean) => (val ? t('yes') : t('no')),
      },
    ],
    [t],
  )

  const sourceColumns: ColumnsType<ContextSourceItem> = useMemo(
    () => [
      {
        title: t('colSourceKind'),
        dataIndex: 'kind',
        key: 'kind',
        width: 160,
        render: (kind: string) => <Tag>{kind}</Tag>,
      },
      {
        title: t('colSourceId'),
        dataIndex: 'id',
        key: 'id',
        render: (id: string) => <Typography.Text code>{id}</Typography.Text>,
      },
      {title: t('colVersion'), dataIndex: 'version', key: 'version', width: 90},
      {title: t('colTokens'), dataIndex: 'tokens', key: 'tokens', width: 100, align: 'right'},
      {
        title: t('colStatus'),
        dataIndex: 'included',
        key: 'included',
        width: 110,
        render: (included: boolean) =>
          included ? <Tag color="success">{t('statusIncluded')}</Tag> : <Tag color="warning">{t('statusTrimmed')}</Tag>,
      },
      {
        title: t('colTrimReason'),
        dataIndex: 'trimReason',
        key: 'trimReason',
        render: (reason: string | null) => (reason ? <Typography.Text type="warning">{reason}</Typography.Text> : '—'),
      },
      {
        title: t('colScore'),
        dataIndex: 'score',
        key: 'score',
        width: 100,
        align: 'right',
        render: (score: number | null) => (typeof score === 'number' ? score.toFixed(3) : '—'),
      },
    ],
    [t],
  )

  if (loading) {
    return <Spin description={t('loading')} />
  }

  if (error || !manifest) {
    return (
      <Card variant="borderless" className="surface-card">
        <Space direction="vertical" className="full-width">
          <Alert type="warning" showIcon message={error ?? t('notFound')} />
          <Button onClick={onReload}>{t('retry')}</Button>
        </Space>
      </Card>
    )
  }

  const windowBase = Math.max(1, manifest.windowTokens)
  const summaryRev = typeof manifest.compaction.summaryRevision === 'number' ? manifest.compaction.summaryRevision : 0
  const summarizedThrough =
    typeof manifest.compaction.summarizedThroughTurnId === 'string' ? manifest.compaction.summarizedThroughTurnId : '—'
  const syncTriggered = Boolean(manifest.compaction.syncCompactionTriggered)

  return (
    <div className="page-stack">
      <Card
        title={t('summaryCard')}
        extra={<Button onClick={onReload}>{t('retry')}</Button>}
        variant="borderless"
        className="surface-card"
      >
        <Descriptions
          column={{xs: 1, sm: 2, lg: 4}}
          items={[
            {key: 'model', label: t('modelAlias'), children: <Typography.Text code>{manifest.modelAlias}</Typography.Text>},
            {key: 'window', label: t('windowTokens'), children: manifest.windowTokens.toLocaleString()},
            {key: 'reserve', label: t('outputReserve'), children: manifest.outputReserve.toLocaleString()},
            {key: 'est', label: t('estimatedInput'), children: manifest.estimatedInputTokens.toLocaleString()},
            {
              key: 'actual',
              label: t('actualInput'),
              children: manifest.actualInputTokens !== null ? manifest.actualInputTokens.toLocaleString() : t('notReported'),
            },
            {
              key: 'cached',
              label: t('cachedTokens'),
              children:
                manifest.cachedTokens !== null
                  ? `${manifest.cachedTokens.toLocaleString()}${
                      manifest.actualInputTokens && manifest.actualInputTokens > 0
                        ? ` (${((manifest.cachedTokens / manifest.actualInputTokens) * 100).toFixed(1)}%)`
                        : ''
                    }`
                  : t('notReported'),
            },
            {
              key: 'out',
              label: t('outputTokens'),
              children: manifest.outputTokens !== null ? manifest.outputTokens.toLocaleString() : t('notReported'),
            },
            {key: 'chat', label: t('chatSession'), children: <Typography.Text copyable>{manifest.chatId}</Typography.Text>},
          ]}
        />
      </Card>

      <Card title={t('zonesCard')} variant="borderless" className="surface-card">
        <div
          role="img"
          aria-label={t('zonesCard')}
          style={{
            display: 'flex',
            width: '100%',
            height: 22,
            borderRadius: 6,
            overflow: 'hidden',
            background: '#f0f2f5',
            marginBottom: 12,
          }}
        >
          {zoneRows.map(z => {
            const pct = Math.max(0, Math.min(100, (z.tokens / windowBase) * 100))
            if (pct <= 0) return null
            return (
              <div
                key={z.zone}
                title={`${z.zone} ${z.label}: ${z.tokens} tokens`}
                style={{
                  width: `${Math.max(pct, 1.2)}%`,
                  background: ZONE_COLORS[z.zone] ?? '#1677ff',
                }}
              />
            )
          })}
          {manifest.outputReserve > 0 && (
            <div
              title={`R: ${manifest.outputReserve} tokens`}
              style={{
                width: `${Math.max((manifest.outputReserve / windowBase) * 100, 1.2)}%`,
                background: ZONE_COLORS.R,
                marginLeft: 'auto',
                opacity: 0.45,
              }}
            />
          )}
        </div>
        <Space wrap style={{marginBottom: 12}}>
          {zoneRows.map(z => (
            <Tag key={z.zone} color={ZONE_COLORS[z.zone]}>
              {z.zone} {z.label}: {z.tokens}
            </Tag>
          ))}
          <Tag>{`${t('outputReserve')}: ${manifest.outputReserve}`}</Tag>
        </Space>
        <Table
          rowKey="zone"
          size="small"
          pagination={false}
          columns={zoneColumns}
          dataSource={zoneRows}
        />
      </Card>

      {manifest.previousTurnDiff && (
        <Card title={t('diffCard')} variant="borderless" className="surface-card">
          <Descriptions
            column={{xs: 1, sm: 2, lg: 3}}
            items={[
              {
                key: 'prev',
                label: t('prevRun'),
                children: <Link to={`/runs/${manifest.previousTurnDiff.previousRunId}`}>{manifest.previousTurnDiff.previousRunId}</Link>,
              },
              {
                key: 'dEst',
                label: t('deltaEst'),
                children: formatSigned(manifest.previousTurnDiff.deltaEstimatedInputTokens),
              },
              {
                key: 'dAct',
                label: t('deltaActual'),
                children:
                  manifest.previousTurnDiff.deltaActualInputTokens !== null
                    ? formatSigned(manifest.previousTurnDiff.deltaActualInputTokens)
                    : '—',
              },
              {
                key: 'sRev',
                label: t('summaryRevDelta'),
                children: `v${manifest.previousTurnDiff.previousSummaryRevision} → v${manifest.previousTurnDiff.currentSummaryRevision}`,
              },
              {
                key: 'added',
                label: t('addedSources'),
                children:
                  manifest.previousTurnDiff.addedSources.length > 0
                    ? manifest.previousTurnDiff.addedSources.map(s => <Tag key={s} color="processing">{s}</Tag>)
                    : t('none'),
              },
              {
                key: 'removed',
                label: t('removedSources'),
                children:
                  manifest.previousTurnDiff.removedSources.length > 0
                    ? manifest.previousTurnDiff.removedSources.map(s => <Tag key={s}>{s}</Tag>)
                    : t('none'),
              },
            ]}
          />
        </Card>
      )}

      <Card title={t('compactionAndMemoryCard')} variant="borderless" className="surface-card">
        <Descriptions
          column={{xs: 1, sm: 3}}
          items={[
            {key: 'rev', label: t('summaryRevision'), children: summaryRev > 0 ? `v${summaryRev}` : t('none')},
            {key: 'through', label: t('summarizedThrough'), children: summarizedThrough},
            {key: 'sync', label: t('syncCompaction'), children: syncTriggered ? t('yes') : t('no')},
          ]}
        />
        <div style={{marginTop: 12}}>
          <Typography.Text strong>{t('recalledMemories')}: </Typography.Text>
          {manifest.memory.recalled.length === 0 ? (
            <Typography.Text type="secondary">{t('noRecalledMemory')}</Typography.Text>
          ) : (
            <Space wrap>
              {manifest.memory.recalled.map(m => (
                <Tag key={`${m.scope}:${m.memoryId}`} color={m.overriddenByAgent ? 'default' : 'cyan'}>
                  {m.scope} · {m.memoryId} (rev {m.revision}, {m.score.toFixed(2)})
                  {m.overriddenByAgent ? ` [${t('overriddenTag')}]` : ` [${t('injectedTag')}]`}
                </Tag>
              ))}
            </Space>
          )}
        </div>
        <div style={{marginTop: 8}}>
          <Typography.Text strong>{t('autoWrittenMemories')}: </Typography.Text>
          {manifest.memory.autoWritten.length === 0 ? (
            <Typography.Text type="secondary">{t('noWrittenMemory')}</Typography.Text>
          ) : (
            <Space wrap>
              {manifest.memory.autoWritten.map(m => (
                <Tag key={`${m.scope}:${m.memoryId}`} color="green">
                  {m.scope} · {m.memoryId}
                </Tag>
              ))}
            </Space>
          )}
        </div>
      </Card>

      <Card title={t('sourcesCard')} variant="borderless" className="surface-card">
        <Table
          rowKey={(record, index) => `${record.kind}:${record.id}:${index ?? 0}`}
          size="small"
          pagination={false}
          columns={sourceColumns}
          dataSource={[...manifest.sources]}
        />
        {manifest.trims.length > 0 && (
          <div style={{marginTop: 12}}>
            <Typography.Text strong>{t('trimStepsTitle')}</Typography.Text>
            <ol style={{margin: '6px 0 0', paddingInlineStart: 20}}>
              {manifest.trims.map((step, idx) => (
                <li key={`${step.zone}:${step.targetId}:${idx}`}>
                  <Tag color="warning">{step.zone}</Tag>
                  <Typography.Text code>{step.targetId}</Typography.Text> · {step.reason} (-{step.savedTokens} tokens)
                </li>
              ))}
            </ol>
          </div>
        )}
      </Card>

      <Card
        title={t('contentCard')}
        extra={
          manifest.contentAvailable ? (
            <Button onClick={() => void toggleContent()} loading={loadingContent}>
              {contentExpanded ? t('collapseContent') : t('expandContent')}
            </Button>
          ) : null
        }
        variant="borderless"
        className="surface-card"
      >
        <Descriptions
          column={{xs: 1, sm: 2}}
          items={[
            {
              key: 'exp',
              label: t('contentExpiresAt'),
              children: manifest.contentExpiresAt ? new Date(manifest.contentExpiresAt).toLocaleString() : '—',
            },
            {
              key: 'sha',
              label: t('contentDigest'),
              children: manifest.contentSha256 ? <Typography.Text code>{manifest.contentSha256}</Typography.Text> : '—',
            },
          ]}
        />
        {!manifest.contentAvailable && <Alert type="info" showIcon message={t('contentUnavailable')} />}
        {contentError && <Alert type="warning" showIcon message={contentError} />}
        {contentExpanded && content && (
          <div className="page-stack" style={{marginTop: 12}}>
            <div>
              <Typography.Text strong>{t('sysInstructionLabel')}</Typography.Text>
              <pre className="output-text">{content.systemInstruction}</pre>
            </div>
            {content.toolNames.length > 0 && (
              <div>
                <Typography.Text strong>{t('toolsLabel')}: </Typography.Text>
                <Space wrap>
                  {content.toolNames.map(name => (
                    <Tag key={name}>{name}</Tag>
                  ))}
                </Space>
              </div>
            )}
            <div>
              <Typography.Text strong>{t('messagesLabel')}</Typography.Text>
              {content.messages.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
              ) : (
                content.messages.map((m, idx) => (
                  <Card key={`${m.zone}:${m.role}:${idx}`} size="small" style={{marginTop: 8}}>
                    <Space>
                      <Tag color={ZONE_COLORS[m.zone] ?? 'default'}>{m.zone}</Tag>
                      <Typography.Text strong>{m.role}</Typography.Text>
                    </Space>
                    <pre className="event-summary">{m.content}</pre>
                    {m.toolCalls.length > 0 && (
                      <pre className="event-summary">{JSON.stringify(m.toolCalls, null, 2)}</pre>
                    )}
                  </Card>
                ))
              )}
            </div>
            <div>
              <Typography.Text strong>{t('modelAnswerLabel')}</Typography.Text>
              <pre className="output-text">{content.modelAnswer}</pre>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
