import {SearchOutlined} from '@ant-design/icons'
import {
  ApiError,
  DEFAULT_WORKSPACE_PAGE_SIZE,
  DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
  WorkspaceList,
  WorkspaceSearchField,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Form, Input, Space, Tag, Typography} from 'antd'
import {useLayoutEffect, useMemo, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {isProcessInstanceId, processWorkerFailuresApi, type ProcessWorkerFailure,
  type ProcessWorkerFailures} from '../api/processWorkerFailures'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const PAGE = 'tianji.page.workerFailures'
const PROCESS_INSTANCE_PAGE = 'tianji.page.processInstance'

const I18N = {
  'zh-CN': {
    title: 'Worker 失败观察',
    subtitle: '输入已知且由当前身份启动的流程实例标识，查看服务端失败快照。',
    denied: '当前身份不能访问此页面。',
    invalidId: '请输入有效的流程实例标识。',
    loading: '正在查询 Worker 失败快照',
    notObservable: '当前无法观察该流程实例。',
    loadFailed: '暂时无法读取 Worker 失败快照。',
    instanceIdLabel: '流程实例标识',
    instanceIdPlaceholder: '输入流程实例标识',
    queryBtn: '查询失败快照',
    resetBtn: '重置',
    snapshotTitle: 'Worker 失败快照',
    instanceIdPrefix: '流程实例标识：{id}',
    observedAtPrefix: '观察时间：',
    viewInstance: '查看流程实例',
    emptySnapshot: '此快照未返回 Worker 失败记录。',
    emptyPrompt: '请输入流程实例标识后点击查询失败快照',
    colJobId: 'Worker 任务标识',
    colActivityId: '活动标识',
    colNativeDeadletter: '原生 deadletter',
    colStatus: '服务端状态',
    colReason: '原因',
    colReportedFailure: '已报告结果',
    yes: '是',
    no: '否',
    statusRetryAvailable: '服务端快照标记可重试',
    statusManualReview: '需人工核对',
    statusHistoricalFailure: '历史失败记录',
    reasonNone: '无额外原因',
    reasonNoNativeDeadletter: '当前未见原生 deadletter',
    reasonUnknownOutcome: '结果未知，需核对',
    reasonBusinessRejected: '业务拒绝',
    reasonRestoreLimitReached: '已达恢复次数上限',
    reasonUnsupportedNativeJob: '原生任务类型暂不支持',
    reasonProcessInactive: '流程当前未运行',
    reasonEvidenceConflict: '证据存在冲突',
    reasonActiveLease: '仍有活动租约',
    reasonBindingUnverified: '来源绑定尚未验证',
    reasonHistoryIncomplete: '历史证据不完整',
    reasonUnsupportedEffect: '副作用类型不支持',
    reportedNone: '未报告失败结果',
    reportedRetryable: '已报告可重试',
    reportedBusinessRejected: '已报告业务拒绝',
    reportedUnknown: '结果未知，需核对',
    reportedUnverified: '报告结果尚未验证',
  },
  'en-US': {
    title: 'Worker Failure Observations',
    subtitle: '',
    denied: 'Current identity cannot access this page.',
    invalidId: 'Please enter a valid process instance ID.',
    loading: 'Querying Worker failure snapshot',
    notObservable: 'Unable to observe this process instance.',
    loadFailed: 'Temporarily unable to read Worker failure snapshot.',
    instanceIdLabel: 'Process Instance ID',
    instanceIdPlaceholder: 'Enter process instance ID',
    queryBtn: 'Query Failure Snapshot',
    resetBtn: 'Reset',
    snapshotTitle: 'Worker Failure Snapshot',
    instanceIdPrefix: 'Process Instance ID: {id}',
    observedAtPrefix: 'Observed At: ',
    viewInstance: 'View Process Instance',
    emptySnapshot: 'No Worker failure records returned in this snapshot.',
    emptyPrompt: 'Enter a process instance ID and click Query Failure Snapshot',
    colJobId: 'Worker Job ID',
    colActivityId: 'Activity ID',
    colNativeDeadletter: 'Native Deadletter',
    colStatus: 'Server Status',
    colReason: 'Reason',
    colReportedFailure: 'Reported Failure',
    yes: 'Yes',
    no: 'No',
    statusRetryAvailable: 'Retry available (snapshot)',
    statusManualReview: 'Manual review required',
    statusHistoricalFailure: 'Historical failure',
    reasonNone: 'No additional reason',
    reasonNoNativeDeadletter: 'No native deadletter observed',
    reasonUnknownOutcome: 'Outcome unknown, review required',
    reasonBusinessRejected: 'Business rejected',
    reasonRestoreLimitReached: 'Restore limit reached',
    reasonUnsupportedNativeJob: 'Unsupported native job type',
    reasonProcessInactive: 'Process is inactive',
    reasonEvidenceConflict: 'Evidence conflict',
    reasonActiveLease: 'Active lease still held',
    reasonBindingUnverified: 'Source binding unverified',
    reasonHistoryIncomplete: 'History evidence incomplete',
    reasonUnsupportedEffect: 'Unsupported side-effect type',
    reportedNone: 'No failure reported',
    reportedRetryable: 'Reported retryable',
    reportedBusinessRejected: 'Reported business rejected',
    reportedUnknown: 'Outcome unknown, review required',
    reportedUnverified: 'Reported result unverified',
  },
} as const satisfies BilingualDictionary

type LookupForm = {instanceId: string}
type LookupState = {phase: 'idle' | 'loading'}
  | {phase: 'snapshot'; snapshot: ProcessWorkerFailures}
  | {phase: 'error'; message: string}

export default function WorkerFailuresPage() {
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('workerFailures', I18N)
  if (status !== 'ready' || !authorization || !allows(PAGE)) {
    return <Alert type="warning" showIcon title={t('denied')} />
  }
  const {identity, binding} = authorization
  return <WorkerFailureLookup key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject, binding.requestEpoch])}
    tenant={identity.tenantId} />
}

function WorkerFailureLookup({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const {allows} = useAuth()
  const {t} = useTianjiPageI18n('workerFailures', I18N)
  const currentAllows = useRef(allows)
  const [form] = Form.useForm<LookupForm>()
  const [state, setState] = useState<LookupState>({phase: 'idle'})
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_WORKSPACE_PAGE_SIZE)
  const read = useRef<AbortController | null>(null)
  const sequence = useRef(0)

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])
  useLayoutEffect(() => () => {
    sequence.current += 1
    read.current?.abort()
    read.current = null
  }, [])

  const statuses: Record<ProcessWorkerFailure['status'], string> = useMemo(() => ({
    RETRY_AVAILABLE: t('statusRetryAvailable'),
    MANUAL_REVIEW: t('statusManualReview'),
    HISTORICAL_FAILURE: t('statusHistoricalFailure'),
  }), [t])

  const reasons: Record<ProcessWorkerFailure['reason'], string> = useMemo(() => ({
    NONE: t('reasonNone'),
    NO_NATIVE_DEADLETTER: t('reasonNoNativeDeadletter'),
    UNKNOWN_OUTCOME: t('reasonUnknownOutcome'),
    BUSINESS_REJECTED: t('reasonBusinessRejected'),
    RESTORE_LIMIT_REACHED: t('reasonRestoreLimitReached'),
    UNSUPPORTED_NATIVE_JOB: t('reasonUnsupportedNativeJob'),
    PROCESS_INACTIVE: t('reasonProcessInactive'),
    EVIDENCE_CONFLICT: t('reasonEvidenceConflict'),
    ACTIVE_LEASE: t('reasonActiveLease'),
    BINDING_UNVERIFIED: t('reasonBindingUnverified'),
    HISTORY_INCOMPLETE: t('reasonHistoryIncomplete'),
    UNSUPPORTED_EFFECT: t('reasonUnsupportedEffect'),
  }), [t])

  const reportedFailures: Record<ProcessWorkerFailure['reportedFailure'], string> = useMemo(() => ({
    NONE: t('reportedNone'),
    RETRYABLE: t('reportedRetryable'),
    BUSINESS_REJECTED: t('reportedBusinessRejected'),
    UNKNOWN: t('reportedUnknown'),
    UNVERIFIED: t('reportedUnverified'),
  }), [t])

  const columns: WorkspaceTableColumn<ProcessWorkerFailure>[] = useMemo(() => [
    {title: t('colJobId'), dataIndex: 'jobId', fieldType: 'text', code: true, width: 200},
    {
      title: t('colActivityId'),
      dataIndex: 'activityId',
      key: 'activityId',
      fieldType: 'text',
      width: 180,
      render: (_, row) => row.activityId ?? '—',
    },
    {
      title: t('colNativeDeadletter'),
      dataIndex: 'nativeDeadletter',
      key: 'nativeDeadletter',
      fieldType: 'enum',
      filterOptions: [
        {value: true, label: t('yes')},
        {value: false, label: t('no')},
      ],
      width: 140,
      render: (_, row) => row.nativeDeadletter ? t('yes') : t('no'),
    },
    {
      title: t('colStatus'),
      dataIndex: 'status',
      key: 'status',
      fieldType: 'enum',
      filterOptions: (Object.keys(statuses) as ProcessWorkerFailure['status'][]).map(value => ({value, label: statuses[value]})),
      width: 190,
      render: (_, row) => <Tag style={{margin: 0}}>{statuses[row.status]}</Tag>,
    },
    {
      title: t('colReason'),
      dataIndex: 'reason',
      key: 'reason',
      fieldType: 'enum',
      filterOptions: (Object.keys(reasons) as ProcessWorkerFailure['reason'][]).map(value => ({value, label: reasons[value]})),
      width: 220,
      render: (_, row) => reasons[row.reason],
    },
    {
      title: t('colReportedFailure'),
      dataIndex: 'reportedFailure',
      key: 'reportedFailure',
      fieldType: 'enum',
      filterOptions: (Object.keys(reportedFailures) as ProcessWorkerFailure['reportedFailure'][]).map(value => ({value, label: reportedFailures[value]})),
      width: 180,
      render: (_, row) => reportedFailures[row.reportedFailure],
    },
  ], [reasons, reportedFailures, statuses, t])

  const edit = () => {
    sequence.current += 1
    read.current?.abort()
    read.current = null
    form.setFields([{name: 'instanceId', errors: []}])
    setState({phase: 'idle'})
    setPageNo(1)
  }

  const reset = () => {
    form.setFieldsValue({instanceId: ''})
    edit()
  }

  const load = async ({instanceId}: LookupForm) => {
    if (read.current || !currentAllows.current(PAGE) || !isProcessInstanceId(instanceId)
      || form.getFieldValue('instanceId') !== instanceId) return
    const controller = new AbortController()
    const request = ++sequence.current
    const isCurrent = () => !controller.signal.aborted && sequence.current === request && currentAllows.current(PAGE)
    read.current = controller
    setState({phase: 'loading'})
    try {
      const snapshot = await processWorkerFailuresApi.get(tenant, instanceId, controller.signal)
      if (isCurrent()) {
        setPageNo(1)
        setState({phase: 'snapshot', snapshot})
      }
    } catch (failure) {
      if (!isCurrent()) return
      if (failure instanceof ApiError) {
        if (failure.status === 401 || failure.status === 403
          || failure.status === 409 && failure.code === 'TIANJI_TENANT_CONTEXT_CHANGED') {
          setState({phase: 'idle'})
          return
        }
        if (failure.status === 400) {
          form.setFields([{name: 'instanceId', errors: [t('invalidId')]}])
          form.focusField('instanceId')
          setState({phase: 'idle'})
          return
        }
      }
      setState({phase: 'error', message: failure instanceof ApiError && failure.status === 404
        ? t('notObservable') : t('loadFailed')})
    } finally {
      if (read.current === controller) read.current = null
    }
  }

  const failures = state.phase === 'snapshot' ? state.snapshot.failures : []
  const pagedFailures = failures.slice((pageNo - 1) * pageSize, pageNo * pageSize)

  return (
    <section
      aria-labelledby={embedded ? undefined : 'worker-failures-title'}
      aria-label={embedded ? t('title') : undefined}
      className="workspace-list-page"
    >
      {!embedded && (
        <div className="page-heading" style={{flex: '0 0 auto'}}>
          <div>
            <Typography.Title id="worker-failures-title" level={2}>{t('title')}</Typography.Title>
            {t('subtitle') && <Typography.Text type="secondary">{t('subtitle')}</Typography.Text>}
          </div>
        </div>
      )}
      {state.phase === 'loading' && <div role="status" style={{flex: '0 0 auto'}}>{t('loading')}</div>}
      {state.phase === 'error' && <Alert type="warning" showIcon style={{flex: '0 0 auto'}} title={state.message} />}
      <WorkspaceList
        ariaLabel={t('title')}
        preserveTableOnEmpty
        filters={(
          <Form
            form={form}
            layout="inline"
            className="workspace-inline-form"
            initialValues={{instanceId: ''}}
            onValuesChange={edit}
            onFinish={values => void load(values)}
            onFinishFailed={() => form.focusField('instanceId')}
          >
            <WorkspaceSearchField label={t('instanceIdLabel')} htmlFor="worker-failures-instance-id">
              <Form.Item
                name="instanceId"
                style={{marginBottom: 0}}
                validateTrigger="onSubmit"
                rules={[{validator: (_, value: unknown) => isProcessInstanceId(value)
                  ? Promise.resolve() : Promise.reject(new Error(t('invalidId')))}]}
              >
                <Input
                  id="worker-failures-instance-id"
                  aria-label={t('instanceIdLabel')}
                  autoComplete="off"
                  maxLength={255}
                  style={{width: 280}}
                  placeholder={t('instanceIdPlaceholder')}
                />
              </Form.Item>
            </WorkspaceSearchField>
            <Form.Item>
              <Space>
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={<SearchOutlined aria-hidden="true" />}
                  aria-label={t('queryBtn')}
                  disabled={state.phase === 'loading'}
                >
                  {t('queryBtn')}
                </Button>
                <Button onClick={reset}>{t('resetBtn')}</Button>
              </Space>
            </Form.Item>
          </Form>
        )}
        actions={state.phase === 'snapshot' ? (
          <Space wrap size="middle">
            <Typography.Text strong>{t('snapshotTitle')}</Typography.Text>
            <Typography.Text>{t('instanceIdPrefix', {id: state.snapshot.instanceId})}</Typography.Text>
            <Typography.Text>
              {t('observedAtPrefix')}<time dateTime={state.snapshot.observedAt}>{state.snapshot.observedAt} UTC</time>
            </Typography.Text>
            {allows(PROCESS_INSTANCE_PAGE) && (
              <Link to={'/process-instances/' + encodeURIComponent(state.snapshot.instanceId)}>
                {t('viewInstance')}
              </Link>
            )}
          </Space>
        ) : undefined}
        pageState={{
          loading: false,
          error: null,
          empty: false,
        }}
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
          total: failures.length,
          onChange: (nextPage, nextSize) => {
            if (nextSize !== pageSize) {
              setPageSize(nextSize)
              setPageNo(1)
            } else {
              setPageNo(nextPage)
            }
          },
        }}
        table={(
          <WorkspaceTable<ProcessWorkerFailure>
            rowKey="jobId"
            loading={state.phase === 'loading'}
            dataSource={[...pagedFailures]}
            columns={columns}
            locale={{
              emptyText: state.phase === 'snapshot'
                ? t('emptySnapshot')
                : t('emptyPrompt'),
            }}
          />
        )}
      />
    </section>
  )
}
