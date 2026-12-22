import {ReloadOutlined, SearchOutlined} from '@ant-design/icons'
import {
  ApiError,
  WorkspaceList,
  WorkspaceTable,
  useEmbeddedWorkbench,
  useWorkbenchLeaveGuard,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Form, Input, Modal, Space, Tag, Timeline, Typography} from 'antd'
import {useCallback, useEffect, useMemo, useReducer, useRef, useState} from 'react'
import {useNavigate, useParams, useSearchParams} from 'react-router-dom'
import {casesApi, type ActOnPlanItemCommand, type CaseInstance, type CaseOperationResult, type CasePlanItem,
  type CasePlanItemAction} from '../api/cases'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'
import {actionReducer} from './orchestrationAction'

const LOOKUP = 'tianji.page.cases'
const DETAIL = 'tianji.page.caseDetail'
const ACT = 'tianji.button.caseDetail.actPlanItem'

const I18N = {
  'zh-CN': {
    denied: '当前身份不能访问此案件。',
    lookupTitle: '案件计划项',
    emptyLookup: '点击「查询案件」按案件标识查看计划项',
    confirmQuery: '确认查询',
    detailTitle: '案件详情',
    refreshStatus: '刷新当前状态',
    lookupCardTitle: '案件标识查询',
    caseIdLabel: '案件标识',
    invalidCaseId: '请输入有效案件标识',
    queryCase: '查询案件',
    factsCardTitle: '案件当前事实',
    caseIdField: '案件标识：{id}',
    definitionReleaseField: '定义：{definitionKey}；发布版本：{releaseVersion}',
    businessCorrelationField: '业务标识：{businessKey}；关联标识：{correlationId}',
    partialHistoryNotice: '当前接口不提供完整案件历史；这里只显示当前状态和真实提交、结束时间。',
    caseSubmitted: '案件已提交',
    caseActive: '案件当前进行中',
    caseFinished: '案件已结束（{status}）',
    emptyPlanItems: '暂无当前计划项',
    colPlanItem: '计划项',
    colKind: '类型',
    kindMilestone: '里程碑',
    kindHumanTask: '人工任务',
    colState: '当前状态',
    colActions: '允许操作',
    actionDisable: '停用计划项',
    actionEnable: '启用计划项',
    actionStart: '启动计划项',
    actionTerminate: '终止计划项',
    readingCase: '正在读取当前案件…',
    submittingAction: '正在提交案件操作…',
    retryOriginal: '重试原请求',
    receiptsCardTitle: '本页操作回执',
    receiptsNotice: '本页操作回执可能为重放；不是完整历史或最新状态。',
    receiptAccepted: '本次操作已接受',
    receiptPlanItemAction: '计划项：{key}；操作：{action}',
    receiptTransition: '状态：{prev} → {next}',
    receiptOccurredAt: '发生时间：',
    confirmModalTitle: '确认案件操作',
    confirmOk: '确认执行',
    confirmCancel: '返回检查',
    confirmBody: '确认{action}：{key}（{id}）。实际后续状态以刷新结果为准。',
    terminateWarning: '只终止所选计划项，不表示终止整个案件或完成流程。',
    errAcceptedStale: '操作已接受，当前状态暂不可用，请重新读取当前案件。',
    queryDenied: '案件查询被拒绝，请核对案件访问权限及当前环境是否已启用案件服务。',
    caseNotFound: '未找到可见的案件，请核对案件标识。',
    errLoadFailed: '无法读取当前案件状态，请核对连接、当前权限或服务配置后重试。',
    errNoCrypto: '当前环境无法生成安全的请求标识。',
    errDefinitiveConflict: '案件、计划项或当前权限已变化，请重新读取并审阅后再操作。',
    errUncertain: '操作结果暂时未知。请重试原请求，暂不能更改案件标识、刷新或执行其他动作。离开页面不代表撤回操作。',
  },
  'en-US': {
    denied: 'Current identity cannot access this case.',
    lookupTitle: 'Case Plan Items',
    emptyLookup: 'Select Look Up Case and enter a case ID to view plan items',
    confirmQuery: 'Search',
    detailTitle: 'Case Details',
    refreshStatus: 'Refresh Status',
    lookupCardTitle: 'Look Up by Case ID',
    caseIdLabel: 'Case ID',
    invalidCaseId: 'Please enter a valid case ID',
    queryCase: 'Look Up Case',
    factsCardTitle: 'Current Case Facts',
    caseIdField: 'Case ID: {id}',
    definitionReleaseField: 'Definition: {definitionKey}; Release: {releaseVersion}',
    businessCorrelationField: 'Business Key: {businessKey}; Correlation ID: {correlationId}',
    partialHistoryNotice: 'This endpoint does not return full case history; only current state and actual submission/completion times are shown.',
    caseSubmitted: 'Case submitted',
    caseActive: 'Case is currently active',
    caseFinished: 'Case ended ({status})',
    emptyPlanItems: 'No current plan items',
    colPlanItem: 'Plan Item',
    colKind: 'Kind',
    kindMilestone: 'Milestone',
    kindHumanTask: 'Human Task',
    colState: 'State',
    colActions: 'Allowed Actions',
    actionDisable: 'Disable Plan Item',
    actionEnable: 'Enable Plan Item',
    actionStart: 'Start Plan Item',
    actionTerminate: 'Terminate Plan Item',
    readingCase: 'Loading current case…',
    submittingAction: 'Submitting case action…',
    retryOriginal: 'Retry Original Request',
    receiptsCardTitle: 'Operation Receipts (This Session)',
    receiptsNotice: 'Receipts shown here may be replays and do not represent full history or latest state.',
    receiptAccepted: 'Action Accepted',
    receiptPlanItemAction: 'Plan Item: {key}; Action: {action}',
    receiptTransition: 'State: {prev} → {next}',
    receiptOccurredAt: 'Occurred At: ',
    confirmModalTitle: 'Confirm Case Action',
    confirmOk: 'Confirm',
    confirmCancel: 'Back',
    confirmBody: 'Confirm {action}: {key} ({id}). Subsequent state will reflect the refreshed server snapshot.',
    terminateWarning: 'Terminates only the selected plan item; does not terminate the entire case or complete the process.',
    errAcceptedStale: 'Action accepted, but current state is temporarily unavailable. Please reload the case.',
    queryDenied: 'Case lookup was denied. Check your permissions and whether the Case service is enabled.',
    caseNotFound: 'No matching case is visible. Check the case ID.',
    errLoadFailed: 'Unable to load case state. Check connection, permissions, or service configuration and retry.',
    errNoCrypto: 'Unable to generate a secure request ID in this environment.',
    errDefinitiveConflict: 'Case, plan item, or permissions changed. Reload and review before acting again.',
    errUncertain: 'Action outcome is unknown. Retry the original request; do not change the case ID, refresh, or execute other actions. Leaving does not cancel the action.',
  },
} as const satisfies BilingualDictionary

type Operation = Readonly<{command: ActOnPlanItemCommand; source: CaseInstance}>

const javaWhitespace = (codePoint: number): boolean => codePoint >= 0x9 && codePoint <= 0xd || codePoint >= 0x1c && codePoint <= 0x20
  || codePoint === 0x1680 || codePoint >= 0x2000 && codePoint <= 0x2006 || codePoint >= 0x2008 && codePoint <= 0x200a
  || codePoint === 0x2028 || codePoint === 0x2029 || codePoint === 0x205f || codePoint === 0x3000
const validCaseId = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length < 1 || value.length > 255 || value.charCodeAt(0) <= 0x20
    || value.charCodeAt(value.length - 1) <= 0x20 || [...value].every(character => javaWhitespace(character.codePointAt(0) ?? 0))) return false
  for (let index = 0; index < value.length; index++) {
    const character = value.charCodeAt(index)
    if (character === 0 || character < 32 || character === 127 || character >= 0xdc00 && character <= 0xdfff) return false
    if (character >= 0xd800 && character <= 0xdbff) {
      const next = value.charCodeAt(++index)
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false
    }
  }
  return true
}
const freezeCase = (value: CaseInstance): CaseInstance => Object.freeze({...value,
  planItems: Object.freeze(value.planItems.map(item => Object.freeze({...item,
    availableActions: Object.freeze([...item.availableActions])}))),
})

export default function CaseDetailPage() {
  const {authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('cases', I18N)
  const {caseInstanceId: routeId} = useParams()
  const [params] = useSearchParams()
  const caseInstanceId = routeId ?? params.get('caseInstanceId') ?? undefined
  const readResource = caseInstanceId === undefined ? LOOKUP : DETAIL
  if (!authorization || !allows(readResource)) return <Alert type="warning" showIcon title={t('denied')} />
  if (caseInstanceId !== undefined && !validCaseId(caseInstanceId)) return <Alert type="warning" showIcon title={t('invalidCaseId')} />
  const {identity, binding} = authorization
  return <CaseDetailContent key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject,
    binding.requestEpoch, readResource, caseInstanceId ?? null])} tenant={identity.tenantId}
    caseInstanceId={caseInstanceId} readResource={readResource} />
}

function CaseDetailContent({tenant, caseInstanceId, readResource}: {tenant: string; caseInstanceId?: string; readResource: string}) {
  const {allows} = useAuth()
  const {locale, t} = useTianjiPageI18n('cases', I18N)
  const localTime = useMemo(() => new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }), [locale])
  const actionLabels: Record<CasePlanItemAction, string> = useMemo(() => ({
    DISABLE: t('actionDisable'),
    ENABLE: t('actionEnable'),
    START: t('actionStart'),
    TERMINATE: t('actionTerminate'),
  }), [t])

  const navigate = useNavigate()
  const [queryOpen, setQueryOpen] = useState(false)
  const [form] = Form.useForm<{caseInstanceId: string}>()
  const currentAllows = useRef(allows)
  const [current, setCurrent] = useState<CaseInstance>()
  const [receipts, setReceipts] = useState<readonly CaseOperationResult[]>([])
  const [reading, setReading] = useState(caseInstanceId !== undefined)
  const [error, setError] = useState<keyof typeof I18N['zh-CN']>()
  const [state, dispatch] = useReducer(actionReducer<Operation>, {phase: 'idle'})
  const read = useRef<AbortController | null>(null)
  const write = useRef<AbortController | null>(null)
  const sequence = useRef(0)
  useEffect(() => { currentAllows.current = allows }, [allows])

  const load = useCallback(async (accepted = false) => {
    if (caseInstanceId === undefined || !currentAllows.current(readResource)) return
    read.current?.abort()
    const controller = new AbortController(), serial = ++sequence.current
    read.current = controller
    setCurrent(undefined); setReading(true); setError(undefined)
    try {
      const result = await casesApi.get(tenant, {caseInstanceId}, controller.signal)
      if (!controller.signal.aborted && serial === sequence.current && currentAllows.current(readResource)) setCurrent(result)
    } catch (failure) {
      if (!controller.signal.aborted && serial === sequence.current) {
        setCurrent(undefined)
        if (accepted) setError('errAcceptedStale')
        else if (failure instanceof ApiError && failure.status === 403) setError('queryDenied')
        else if (failure instanceof ApiError && failure.status === 404 && failure.code === 'TIANJI_RESOURCE_NOT_FOUND') setError('caseNotFound')
        else setError('errLoadFailed')
      }
    } finally {
      if (read.current === controller) read.current = null
      if (!controller.signal.aborted && serial === sequence.current) setReading(false)
    }
  }, [tenant, caseInstanceId, readResource])

  useEffect(() => {
    let active = true
    if (caseInstanceId !== undefined) queueMicrotask(() => { if (active) void load() })
    return () => { active = false; sequence.current += 1; read.current?.abort(); write.current?.abort() }
  }, [caseInstanceId, load])

  const lookup = ({caseInstanceId: requested}: {caseInstanceId: string}) => {
    if (state.phase !== 'idle' || read.current || write.current || !currentAllows.current(readResource) || !validCaseId(requested)) return
    setError(undefined)
    setQueryOpen(false)
    if (requested === caseInstanceId) void load()
    else navigate('/cases?' + new URLSearchParams({caseInstanceId: requested}).toString())
  }

  const propose = (item: CasePlanItem, action: CasePlanItemAction) => {
    if (!current || current.status !== 'ACTIVE' || state.phase !== 'idle' || read.current || write.current
      || !currentAllows.current(readResource) || !currentAllows.current(ACT) || !item.availableActions.includes(action)) return
    if (!globalThis.crypto?.randomUUID) { setError('errNoCrypto'); return }
    const source = freezeCase(current), selected = source.planItems.find(value => value.planItemInstanceId === item.planItemInstanceId)
    if (!selected || !selected.availableActions.includes(action)) return
    const command: ActOnPlanItemCommand = Object.freeze({commandId: crypto.randomUUID(), caseInstanceId: source.caseInstanceId,
      planItemInstanceId: selected.planItemInstanceId, expectedVersion: selected.version, action})
    setError(undefined)
    dispatch({type: 'propose', command: Object.freeze({command, source})})
  }

  const send = async (operation: Operation) => {
    if (write.current || read.current || state.phase !== 'proposed' && state.phase !== 'unknown'
      || !currentAllows.current(readResource) || !currentAllows.current(ACT)) return
    const controller = new AbortController()
    write.current = controller
    dispatch({type: 'send'}); setError(undefined)
    try {
      const result = await casesApi.actPlanItem(tenant, operation.command, operation.source, controller.signal)
      if (!controller.signal.aborted && write.current === controller && currentAllows.current(readResource)) {
        setReceipts(value => [...value, result]); setCurrent(undefined); dispatch({type: 'settled'})
        write.current = null
        void load(true)
      }
    } catch (failure) {
      if (!controller.signal.aborted && write.current === controller) {
        const definitive = failure instanceof ApiError && failure.status >= 400 && failure.status < 500
          && failure.status !== 408 && failure.status !== 429
        if (definitive) {
          setCurrent(undefined); dispatch({type: 'settled'})
          setError('errDefinitiveConflict')
        } else {
          dispatch({type: 'uncertain'})
          setError('errUncertain')
        }
      }
    } finally {
      if (write.current === controller) write.current = null
    }
  }

  const frozen = state.phase !== 'idle'
  const proposed = state.phase === 'proposed' ? state.command : undefined
  const pending = state.phase === 'unknown' ? state.command : undefined
  const selected = proposed?.source.planItems.find(item => item.planItemInstanceId === proposed.command.planItemInstanceId)
  const timeline = current ? [
    {content: <Space wrap><Typography.Text>{t('caseSubmitted')}</Typography.Text><time dateTime={current.submittedAt}>{localTime.format(new Date(current.submittedAt))}</time></Space>},
    current.finishedAt === null
      ? {content: <Typography.Text>{t('caseActive')}</Typography.Text>}
      : {content: <Space wrap><Typography.Text>{t('caseFinished', {status: current.status})}</Typography.Text>
        <time dateTime={current.finishedAt}>{localTime.format(new Date(current.finishedAt))}</time></Space>},
  ] : []

  const {embedded, activeTabKey} = useEmbeddedWorkbench()
  useWorkbenchLeaveGuard(activeTabKey ?? `tianji:case:${caseInstanceId ?? 'lookup'}`, {
    dirty: false,
    pendingMutation: state.phase === 'submitting' || state.phase === 'unknown',
  })

  const headingTitle = t('lookupTitle')
  return <section aria-labelledby={embedded ? undefined : 'case-detail-title'} aria-label={embedded ? headingTitle : undefined}
    className="workspace-list-page">
    {!embedded && <div className="page-heading">
      <Typography.Title id="case-detail-title" level={2}>{headingTitle}</Typography.Title>
    </div>}
    {reading && <Typography.Text role="status" type="secondary">{t('readingCase')}</Typography.Text>}
    {state.phase === 'submitting' && <Typography.Text role="status" type="secondary">{t('submittingAction')}</Typography.Text>}
    {error && error !== 'caseNotFound' && <Alert type="warning" showIcon title={t(error)} action={pending ? <Button disabled={!allows(ACT)}
      onClick={() => void send(pending)}>{t('retryOriginal')}</Button> : undefined} />}
    <div className="workspace-split-body">
      <div className="workspace-split-main">
        <WorkspaceList ariaLabel={headingTitle} preserveTableOnEmpty showRefresh={false}
          pageState={{loading: false, empty: false, error: null}}
          actions={<Space wrap>
            {allows(LOOKUP) && allows(DETAIL) && <Button type="primary" icon={<SearchOutlined aria-hidden="true" />}
              disabled={reading || frozen} onClick={() => setQueryOpen(true)}>{t('queryCase')}</Button>}
            {caseInstanceId && <Button icon={<ReloadOutlined aria-hidden="true" />} disabled={reading || frozen} onClick={() => {
              if (!read.current && !write.current && state.phase === 'idle' && currentAllows.current(readResource)) void load()
            }}>{t('refreshStatus')}</Button>}
          </Space>}
          table={
            <WorkspaceTable<CasePlanItem>
              rowKey="planItemInstanceId"
              loading={reading}
              dataSource={current ? [...current.planItems] : []}
              locale={{emptyText: error === 'caseNotFound' ? t(error) : error || reading ? null : t(current ? 'emptyPlanItems' : 'emptyLookup')}}
              columns={[
                {title: t('colPlanItem'), dataIndex: 'planItemDefinitionKey', fieldType: 'text', strong: true, width: 200},
                {
                  title: t('colKind'),
                  dataIndex: 'kind',
                  fieldType: 'enum',
                  filterOptions: [
                    {value: 'MILESTONE', label: t('kindMilestone')},
                    {value: 'HUMAN_TASK', label: t('kindHumanTask')},
                  ],
                  width: 120,
                  render: (kind: CasePlanItem['kind']) => <Tag style={{margin: 0}}>{kind === 'MILESTONE' ? t('kindMilestone') : t('kindHumanTask')}</Tag>,
                },
                {title: 'ID', dataIndex: 'planItemInstanceId', fieldType: 'text', code: true, width: 185},
                {title: t('colState'), dataIndex: 'state', fieldType: 'enum', width: 130},
                {
                  title: t('colActions'),
                  key: 'actions',
                  isAction: true,
                  width: 240,
                  render: (_, item) => current?.status === 'ACTIVE' && allows(ACT)
                    ? <>
                      {item.availableActions.map(action => (
                        <Button key={action} size="small" disabled={reading || frozen} onClick={() => propose(item, action)}>
                          {actionLabels[action]}
                        </Button>
                      ))}
                    </> : null,
                },
              ]}
            />
          }
        />
      </div>
      {(current || receipts.length > 0) && <aside className="workspace-split-aside">
        {current && <Card variant="borderless" className="surface-card" title={t('factsCardTitle')}>
          <Space orientation="vertical" className="full-width">
            <Space wrap><Tag color={current.status === 'ACTIVE' ? 'processing' : current.status === 'COMPLETED' ? 'success' : 'default'}>{current.status}</Tag>
              <Typography.Text>{t('caseIdField', {id: current.caseInstanceId})}</Typography.Text></Space>
            <Typography.Text>{t('definitionReleaseField', {definitionKey: current.definitionKey, releaseVersion: current.releaseVersion})}</Typography.Text>
            <Typography.Text>{t('businessCorrelationField', {businessKey: current.businessKey, correlationId: current.correlationId})}</Typography.Text>
            <Alert type="info" showIcon title={t('partialHistoryNotice')} />
            <Timeline items={timeline} />
          </Space>
        </Card>}
        {receipts.length > 0 && <Card variant="borderless" className="surface-card" title={t('receiptsCardTitle')}>
          <Space orientation="vertical" className="full-width">
            <Alert type="info" showIcon title={t('receiptsNotice')} />
            {receipts.map(receipt => <Card key={receipt.commandId} size="small" title={t('receiptAccepted')}>
              <Space orientation="vertical">
                <Typography.Text>{t('receiptPlanItemAction', {key: receipt.planItemDefinitionKey, action: actionLabels[receipt.action]})}</Typography.Text>
                <Typography.Text>{t('receiptTransition', {prev: receipt.previousState, next: receipt.resultingState})}</Typography.Text>
                <Typography.Text>{t('receiptOccurredAt')}<time dateTime={receipt.occurredAt}>{localTime.format(new Date(receipt.occurredAt))}</time></Typography.Text>
              </Space>
            </Card>)}
          </Space>
        </Card>}
      </aside>}
    </div>
    <Modal open={queryOpen && allows(LOOKUP) && allows(DETAIL)} destroyOnHidden title={t('lookupCardTitle')}
      onCancel={() => setQueryOpen(false)} okText={t('confirmQuery')} onOk={() => form.submit()}>
      <Form form={form} layout="vertical" clearOnDestroy initialValues={{caseInstanceId: caseInstanceId ?? ''}}
        disabled={reading || frozen} onFinish={lookup}>
        <Form.Item name="caseInstanceId" label={t('caseIdLabel')} rules={[{validator: (_, value: unknown) => validCaseId(value)
          ? Promise.resolve() : Promise.reject(new Error(t('invalidCaseId')))}]}>
          <Input autoComplete="off" maxLength={255} />
        </Form.Item>
      </Form>
    </Modal>
    <Modal open={!!proposed} title={t('confirmModalTitle')} okText={t('confirmOk')} cancelText={t('confirmCancel')}
      okButtonProps={{disabled: !proposed || !allows(ACT)}} onCancel={() => { if (!write.current) dispatch({type: 'cancelProposal'}) }}
      onOk={() => { if (proposed) void send(proposed) }}>
      {proposed && selected && <Space orientation="vertical" className="full-width">
        <Typography.Paragraph>{t('confirmBody', {
          action: actionLabels[proposed.command.action],
          key: selected.planItemDefinitionKey,
          id: selected.planItemInstanceId,
        })}</Typography.Paragraph>
        {proposed.command.action === 'TERMINATE' && <Alert type="warning" showIcon
          title={t('terminateWarning')} />}
      </Space>}
    </Modal>
  </section>
}
