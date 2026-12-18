import {ApiError} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Descriptions, Empty, Space, Tag, Typography} from 'antd'
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react'
import {processEventsApi, type ProcessEventReceiptDTO} from '../api/processEvents'
import {gatewayAuth} from '../auth/gatewayAuth'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const PAGE = 'tianji.page.processInstance'

const I18N = {
  'zh-CN': {
    heading: '事件回执',
    notVisible: '当前无法观察该事件回执。',
    noReceipt: '暂无关联事件回执',
    loading: '正在读取事件回执',
    unavailable: '暂时无法读取该事件回执。',
    reload: '重新读取',
    staleTag: '观察结果可能已过期',
    staleAlert: '暂时无法读取最新回执，当前显示的是此前读取的服务端状态。',
    releaseVersion: '发布版本',
    activationRevision: '生效修订',
    revisionPrefix: '修订 {rev}',
    processLink: '流程关联',
    unlinked: '未关联流程实例',
    admittedAt: '接纳时间',
    decidedAt: '决定时间',
    notDecided: '尚未决定',
    decisionCode: '处理代码',
    linkedInstance: '关联实例',
    nodeExecution: '节点执行',
    stateReceived: '事件已接纳，等待处理',
    stateApplied: '事件已应用',
    stateIgnoredLate: '事件已忽略',
    stateRejected: '事件已拒绝',
    stateDead: '事件处理已结束',
  },
  'en-US': {
    heading: 'Event Receipt',
    notVisible: 'Unable to observe this event receipt.',
    noReceipt: 'No associated event receipt',
    loading: 'Loading event receipt',
    unavailable: 'Temporarily unable to read this event receipt.',
    reload: 'Reload',
    staleTag: 'Observation may be stale',
    staleAlert: 'Unable to read the latest receipt; displaying the previously observed server state.',
    releaseVersion: 'Release Version',
    activationRevision: 'Activation Revision',
    revisionPrefix: 'Rev {rev}',
    processLink: 'Process Link',
    unlinked: 'Not linked to a process instance',
    admittedAt: 'Admitted At',
    decidedAt: 'Decided At',
    notDecided: 'Pending decision',
    decisionCode: 'Decision Code',
    linkedInstance: 'Linked Instance',
    nodeExecution: 'Node Execution',
    stateReceived: 'Event received, awaiting processing',
    stateApplied: 'Event applied',
    stateIgnoredLate: 'Event ignored',
    stateRejected: 'Event rejected',
    stateDead: 'Event processing ended',
  },
} as const satisfies BilingualDictionary

export type ProcessEventReceiptPanelProps = Readonly<{instanceId: string; receiptId?: string}>

type ReceiptState = Readonly<{
  phase: 'loaded' | 'not-visible' | 'unavailable'
  receipt?: ProcessEventReceiptDTO
}>

function failureLabel(failure: unknown): 'not-visible' | 'unavailable' {
  if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) return 'not-visible'
  return 'unavailable'
}

export function ProcessEventReceiptPanel({instanceId, receiptId}: ProcessEventReceiptPanelProps) {
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processEventReceipt', I18N)
  const canObserve = status === 'ready' && !!authorization && allows(PAGE)
  if (!canObserve || !authorization) return <Alert type="warning" showIcon message={t('notVisible')} />
  if (!receiptId) return <Empty description={t('noReceipt')} />
  const {identity, binding} = authorization
  const scopeKey = JSON.stringify([identity.issuer, identity.subject, identity.tenantId, binding.requestEpoch,
    canObserve, instanceId, receiptId])
  return <EventReceiptObservation key={scopeKey} tenant={identity.tenantId} epoch={binding.requestEpoch}
    instanceId={instanceId} receiptId={receiptId} />
}

function EventReceiptObservation({tenant, epoch, instanceId, receiptId}: {
  tenant: string; epoch: number; instanceId: string; receiptId: string
}) {
  const {allows} = useAuth()
  const {t} = useTianjiPageI18n('processEventReceipt', I18N)
  const currentAllows = useRef(allows)
  const request = useRef<AbortController | null>(null)
  const sequence = useRef(0)
  const [observation, setObservation] = useState<ReceiptState>()
  const isCurrent = useCallback((controller: AbortController, current: number) =>
    !controller.signal.aborted && gatewayAuth.context.epoch === epoch && sequence.current === current
      && currentAllows.current(PAGE), [epoch])

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])
  useLayoutEffect(() => () => {
    sequence.current += 1
    request.current?.abort()
    request.current = null
  }, [])

  const read = useCallback(() => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const current = ++sequence.current
    void processEventsApi.getReceipt(tenant, receiptId, controller.signal).then(receipt => {
      if (!isCurrent(controller, current)) return
      if (receipt.instanceId !== null && receipt.instanceId !== instanceId) {
        setObservation({phase: 'not-visible'})
        return
      }
      setObservation({phase: 'loaded', receipt})
    }).catch(failure => {
      if (!isCurrent(controller, current)) return
      const phase = failureLabel(failure)
      setObservation(previous => phase === 'unavailable' && previous?.receipt
        ? {...previous, phase: 'unavailable'} : {phase})
    }).finally(() => {
      if (request.current === controller) request.current = null
    })
  }, [instanceId, isCurrent, receiptId, tenant])

  useEffect(() => {
    read()
    return () => {
      sequence.current += 1
      request.current?.abort()
      request.current = null
    }
  }, [read])

  const decisionLabel = (receipt: ProcessEventReceiptDTO): string => {
    switch (receipt.state) {
      case 'RECEIVED': return t('stateReceived')
      case 'APPLIED': return t('stateApplied')
      case 'IGNORED_LATE': return t('stateIgnoredLate')
      case 'REJECTED': return t('stateRejected')
      case 'DEAD': return t('stateDead')
    }
  }

  if (!observation) return <section aria-label={t('heading')}><div role="status">{t('loading')}</div></section>
  if (observation.phase === 'not-visible') {
    return <Alert type="warning" showIcon message={t('notVisible')} />
  }
  if (!observation.receipt) return <Alert type="warning" showIcon title={t('unavailable')}
    action={<Button onClick={read}>{t('reload')}</Button>} />
  const receipt = observation.receipt
  const stale = observation.phase === 'unavailable'
  return <section aria-labelledby="process-event-receipt-heading" className="page-stack">
    <header className="page-heading">
      <div>
        <Typography.Title level={4} id="process-event-receipt-heading">{t('heading')}</Typography.Title>
        <Space>
          <Tag color={receipt.state === 'APPLIED' ? 'success' : receipt.state === 'RECEIVED' ? 'processing' : 'default'}>
            {decisionLabel(receipt)}
          </Tag>
          {stale && <Tag color="warning">{t('staleTag')}</Tag>}
        </Space>
      </div>
      <Button onClick={read}>{t('reload')}</Button>
    </header>
    <Descriptions size="small" column={{xs: 1, sm: 2}} bordered>
      <Descriptions.Item label={t('releaseVersion')}>{receipt.releaseVersion}</Descriptions.Item>
      <Descriptions.Item label={t('activationRevision')}>{t('revisionPrefix', {rev: receipt.activationRevision})}</Descriptions.Item>
      {receipt.instanceId === null && <Descriptions.Item label={t('processLink')}>{t('unlinked')}</Descriptions.Item>}
      <Descriptions.Item label={t('admittedAt')}><UtcTime value={receipt.admittedAt} /></Descriptions.Item>
      <Descriptions.Item label={t('decidedAt')}>{receipt.decidedAt
        ? <UtcTime value={receipt.decidedAt} /> : t('notDecided')}</Descriptions.Item>
      {receipt.decisionCode && <Descriptions.Item label={t('decisionCode')}>{receipt.decisionCode}</Descriptions.Item>}
      {receipt.instanceId && <Descriptions.Item label={t('linkedInstance')}>{receipt.instanceId}</Descriptions.Item>}
      {receipt.nodeExecutionRef && <Descriptions.Item label={t('nodeExecution')}>{receipt.nodeExecutionRef}</Descriptions.Item>}
    </Descriptions>
    {stale && <Alert type="warning" showIcon message={t('staleAlert')} />}
  </section>
}

function UtcTime({value}: {value: string}) {
  return <time dateTime={value} title={value}>{value} UTC</time>
}
