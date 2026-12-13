import {SearchOutlined} from '@ant-design/icons'
import {
  ApiError,
  WorkspaceList,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Form, Input, Select, Space, Tag, Typography} from 'antd'
import {useLayoutEffect, useMemo, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {processActivationsApi, type AutomationReleaseDTO} from '../api/processActivations'
import {isProcessReleaseVersion, processReleasesApi, type ProcessReleaseModel,
  type ProcessRelease} from '../api/processReleases'
import {ProcessGraph} from '../components/process/ProcessGraph'
import {ProcessGraphList} from '../components/process/ProcessGraphList'
import {useAuth} from '../auth/AuthContext'
import {ProcessActivationPanel} from './ProcessActivationPanel'

const PAGE = 'tianji.page.processReleases'
const COPY = 'tianji.button.processDefinitions.copy'
const INVALID_VERSION = '请输入有效的发布版本。'
const INVALID_COMPARISON = '请输入有效的对比版本。'
const DUPLICATE_COMPARISON = '对比版本必须与发布版本不同。'

const MODEL_TYPE_OPTIONS = [
  {value: 'BPMN', label: 'BPMN'},
  {value: 'CMMN', label: 'CMMN'},
  {value: 'DMN', label: 'DMN'},
] as const

const columns: WorkspaceTableColumn<ProcessReleaseModel>[] = [
  {
    title: '模型类型',
    dataIndex: 'type',
    key: 'type',
    fieldType: 'enum',
    filterOptions: MODEL_TYPE_OPTIONS,
    width: 110,
    render: (_, row) => <Tag style={{margin: 0}}>{row.type}</Tag>,
  },
  {title: '定义标识', dataIndex: 'definitionKey', fieldType: 'text', strong: true, width: 200},
  {
    title: '内容 SHA-256',
    dataIndex: 'contentSha256',
    key: 'contentSha256',
    fieldType: 'text',
    width: 320,
    render: (_, row) => <Typography.Text code>{row.contentSha256}</Typography.Text>,
  },
  {
    title: '声明输入',
    key: 'inputs',
    fieldType: 'text',
    filterValue: row => Object.entries(row.inputs).map(([k, v]) => `${k}:${v}`).join(' '),
    sortValue: row => Object.keys(row.inputs).length,
    width: 240,
    render: (_, row) => renderInputs(row.inputs),
  },
]

type LookupForm = {releaseVersion: string; comparisonVersion?: string}
type LookupState = {phase: 'idle' | 'loading'}
  | {phase: 'snapshot'; snapshot: ProcessRelease}
  | {phase: 'v2-snapshot'; snapshot: AutomationReleaseDTO}
  | {phase: 'comparison'; baseline: ProcessRelease; comparison: ProcessRelease}
  | {phase: 'error'; message: string}

type ModelDifference = {
  model: ProcessReleaseModel
  baseline?: ProcessReleaseModel
  comparison?: ProcessReleaseModel
  change: '新增' | '移除' | '变更'
  reasons: string[]
}

const modelKey = (model: ProcessReleaseModel) => model.type + ':' + model.definitionKey

function renderInputs(inputs: ProcessReleaseModel['inputs']) {
  const fields = Object.keys(inputs).sort()
  return fields.length === 0 ? '无声明输入' : <ul style={{margin: 0, paddingLeft: 16}}>{fields.map(field =>
    <li key={field}><Typography.Text code>{field}</Typography.Text> {inputs[field]}</li>)}</ul>
}

function compareModels(baseline: ProcessRelease, comparison: ProcessRelease): ModelDifference[] {
  const remaining = new Map(comparison.models.map(model => [modelKey(model), model]))
  const differences: ModelDifference[] = []
  for (const model of baseline.models) {
    const key = modelKey(model)
    const target = remaining.get(key)
    if (!target) {
      differences.push({model, baseline: model, change: '移除', reasons: []})
      continue
    }
    remaining.delete(key)
    const reasons = []
    if (model.contentSha256 !== target.contentSha256) reasons.push('内容摘要变化')
    const fields = Object.keys(model.inputs)
    if (fields.length !== Object.keys(target.inputs).length
      || fields.some(field => !Object.hasOwn(target.inputs, field) || model.inputs[field] !== target.inputs[field])) {
      reasons.push('声明输入变化')
    }
    if (reasons.length) differences.push({model, baseline: model, comparison: target, change: '变更', reasons})
  }
  for (const model of remaining.values()) differences.push({model, comparison: model, change: '新增', reasons: []})
  return differences.sort((a, b) => {
    const left = modelKey(a.model), right = modelKey(b.model)
    return left < right ? -1 : left > right ? 1 : 0
  })
}

function renderComparisonModel(model?: ProcessReleaseModel) {
  return model ? <Space orientation="vertical" size={2}>
    <Typography.Text code>{model.contentSha256}</Typography.Text>
    {renderInputs(model.inputs)}
  </Space> : '无此模型'
}

const comparisonColumns: WorkspaceTableColumn<ModelDifference>[] = [
  {
    title: '模型类型',
    key: 'type',
    fieldType: 'enum',
    filterOptions: MODEL_TYPE_OPTIONS,
    filterValue: row => row.model.type,
    sortValue: row => row.model.type,
    width: 110,
    render: (_, row) => <Tag style={{margin: 0}}>{row.model.type}</Tag>,
  },
  {
    title: '定义标识',
    key: 'definitionKey',
    fieldType: 'text',
    filterValue: row => row.model.definitionKey,
    sortValue: row => row.model.definitionKey,
    width: 180,
    render: (_, row) => row.model.definitionKey,
  },
  {
    title: '差异',
    dataIndex: 'change',
    key: 'change',
    fieldType: 'enum',
    filterOptions: [
      {value: '新增', label: '新增'},
      {value: '移除', label: '移除'},
      {value: '变更', label: '变更'},
    ],
    width: 180,
    render: (_, row) => (
      <Space orientation="vertical" size={2}>
        <Tag style={{margin: 0}}>{row.change}</Tag>
        {row.reasons.map(reason => <Typography.Text key={reason}>{reason}</Typography.Text>)}
      </Space>
    ),
  },
  {
    title: '基准模型摘要与声明输入',
    key: 'baseline',
    fieldType: 'text',
    filterValue: row => row.baseline?.contentSha256 ?? '',
    sortValue: row => row.baseline?.contentSha256 ?? '',
    width: 300,
    render: (_, row) => renderComparisonModel(row.baseline),
  },
  {
    title: '对比模型摘要与声明输入',
    key: 'comparison',
    fieldType: 'text',
    filterValue: row => row.comparison?.contentSha256 ?? '',
    sortValue: row => row.comparison?.contentSha256 ?? '',
    width: 300,
    render: (_, row) => renderComparisonModel(row.comparison),
  },
]

export default function DefinitionReleasePage() {
  const {status, authorization, allows} = useAuth('process')
  if (status !== 'ready' || !authorization || !allows(PAGE)) {
    return <Alert type="warning" showIcon title="当前身份不能访问此页面。" />
  }
  const {identity, binding} = authorization
  return <ProcessReleaseLookup key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject, binding.requestEpoch])}
    tenant={identity.tenantId} />
}

function ProcessReleaseLookup({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const {allows} = useAuth()
  const currentAllows = useRef(allows)
  const [form] = Form.useForm<LookupForm>()
  const [mode, setMode] = useState<'v1' | 'v2'>('v1')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [state, setState] = useState<LookupState>({phase: 'idle'})
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const read = useRef<AbortController | null>(null)
  const sequence = useRef(0)

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])
  useLayoutEffect(() => () => {
    sequence.current += 1
    read.current?.abort()
    read.current = null
  }, [])

  const edit = () => {
    sequence.current += 1
    read.current?.abort()
    read.current = null
    form.setFields([{name: 'releaseVersion', errors: []}, {name: 'comparisonVersion', errors: []}])
    setState({phase: 'idle'})
    setSelectedNodeId(null)
    setPageNo(1)
  }

  const reset = () => {
    form.setFieldsValue({releaseVersion: '', comparisonVersion: ''})
    edit()
  }

  const changeMode = (next: 'v1' | 'v2') => {
    if (next === mode) return
    setMode(next)
    edit()
    form.setFieldValue('comparisonVersion', '')
  }

  const load = async ({releaseVersion, comparisonVersion = ''}: LookupForm) => {
    const comparing = mode === 'v1' && comparisonVersion !== ''
    if (read.current || !currentAllows.current(PAGE) || !isProcessReleaseVersion(releaseVersion)
      || comparing && (!isProcessReleaseVersion(comparisonVersion) || comparisonVersion === releaseVersion)
      || form.getFieldValue('releaseVersion') !== releaseVersion
      || (form.getFieldValue('comparisonVersion') ?? '') !== comparisonVersion) return
    const controller = new AbortController()
    const request = ++sequence.current
    const isCurrent = () => !controller.signal.aborted && sequence.current === request && currentAllows.current(PAGE)
    read.current = controller
    setState({phase: 'loading'})
    try {
      if (mode === 'v2') {
        const snapshot = await processActivationsApi.getRelease(tenant, releaseVersion, controller.signal)
        if (isCurrent()) {
          setSelectedNodeId(null)
          setPageNo(1)
          setState({phase: 'v2-snapshot', snapshot})
        }
      } else if (comparing) {
        const baseline = processReleasesApi.get(tenant, releaseVersion, controller.signal)
        const [source, comparison] = await Promise.all([
          baseline, processReleasesApi.get(tenant, comparisonVersion, controller.signal),
        ])
        if (isCurrent()) {
          setPageNo(1)
          setState({phase: 'comparison', baseline: source, comparison})
        }
      } else {
        const snapshot = await processReleasesApi.get(tenant, releaseVersion, controller.signal)
        if (isCurrent()) {
          setPageNo(1)
          setState({phase: 'snapshot', snapshot})
        }
      }
    } catch (failure) {
      if (!isCurrent()) return
      if (comparing) controller.abort()
      if (failure instanceof ApiError) {
        if (failure.status === 401 || failure.status === 403
          || failure.status === 409 && failure.code === 'TIANJI_TENANT_CONTEXT_CHANGED') {
          setState({phase: 'idle'})
          return
        }
        if (failure.status === 400 && !comparing) {
          form.setFields([{name: 'releaseVersion', errors: [INVALID_VERSION]}])
          form.focusField('releaseVersion')
          setState({phase: 'idle'})
          return
        }
      }
      const unavailable = failure instanceof ApiError && failure.status === 404
      setState({phase: 'error', message: mode === 'v2'
        ? unavailable ? '当前无法读取该流程发布版本。' : '暂时无法读取流程 V2 发布设计。'
        : comparing
        ? unavailable ? '当前无法读取其中一个发布版本。' : '暂时无法比较流程发布元数据。'
        : unavailable ? '当前无法读取该发布版本。' : '暂时无法读取流程发布元数据。'})
    } finally {
      if (read.current === controller) read.current = null
    }
  }

  const differences = useMemo(() => (
    state.phase === 'comparison' ? compareModels(state.baseline, state.comparison) : []
  ), [state])

  const totalCount = state.phase === 'snapshot'
    ? state.snapshot.models.length
    : state.phase === 'comparison'
      ? differences.length
      : state.phase === 'v2-snapshot'
        ? state.snapshot.artifact.models.length
        : 0

  const pagedSnapshotModels = state.phase === 'snapshot'
    ? state.snapshot.models.slice((pageNo - 1) * pageSize, pageNo * pageSize)
    : []

  const pagedDifferences = state.phase === 'comparison'
    ? differences.slice((pageNo - 1) * pageSize, pageNo * pageSize)
    : []

  const actionSummary = state.phase === 'snapshot' ? (
    <Space wrap size="middle">
      <Typography.Text strong>已发布元数据</Typography.Text>
      <Typography.Text>发布版本：{state.snapshot.releaseVersion}</Typography.Text>
      <Typography.Text>
        Manifest SHA-256：<Typography.Text code>{state.snapshot.manifestSha256}</Typography.Text>
      </Typography.Text>
      <Typography.Text>
        创建时间：<time dateTime={state.snapshot.createdAt}>{state.snapshot.createdAt} UTC</time>
      </Typography.Text>
    </Space>
  ) : state.phase === 'comparison' ? (
    <Space wrap size="middle">
      <Typography.Text strong>发布版本对比</Typography.Text>
      <Typography.Text>基准版本：{state.baseline.releaseVersion}</Typography.Text>
      <Typography.Text>
        基准 Manifest SHA-256：<Typography.Text code>{state.baseline.manifestSha256}</Typography.Text>
      </Typography.Text>
      <Typography.Text>对比版本：{state.comparison.releaseVersion}</Typography.Text>
      <Typography.Text>
        对比 Manifest SHA-256：<Typography.Text code>{state.comparison.manifestSha256}</Typography.Text>
      </Typography.Text>
      <Typography.Text>
        Manifest 摘要：{state.baseline.manifestSha256 === state.comparison.manifestSha256 ? '相同' : '不同'}
      </Typography.Text>
    </Space>
  ) : state.phase === 'v2-snapshot' ? (
    <Space wrap size="middle">
      <Typography.Text strong>V2 流程发布设计</Typography.Text>
      <Typography.Text>发布版本：{state.snapshot.releaseVersion}</Typography.Text>
      <Typography.Text>流程定义：{state.snapshot.graph.definitionKey}</Typography.Text>
      {allows(COPY) && (
        <Link
          to="/process-definitions/new"
          state={{copyFrom: {definitionKey: state.snapshot.graph.definitionKey, releaseVersion: state.snapshot.releaseVersion}}}
        >
          复制为草稿
        </Link>
      )}
    </Space>
  ) : undefined

  const tableContent = state.phase === 'comparison' ? (
    differences.length === 0 ? (
      <div style={{padding: 24}}>
        <Typography.Text>未发现模型元数据差异。</Typography.Text>
      </div>
    ) : (
      <WorkspaceTable<ModelDifference>
        rowKey={row => modelKey(row.model)}
        dataSource={pagedDifferences}
        columns={comparisonColumns}
      />
    )
  ) : state.phase === 'v2-snapshot' ? (
    <div style={{padding: 16}}>
      <Card variant="borderless" className="surface-card">
        <Space orientation="vertical" size="middle" className="full-width">
          <DescriptionsBlock release={state.snapshot} />
          <div>
            <Typography.Title level={4}>固定模型源</Typography.Title>
            <Space orientation="vertical" className="full-width">
              {state.snapshot.artifact.models.map(model => <section key={model.definitionKey} className="surface-card">
                <Space wrap>
                  <Tag>{model.type}</Tag>
                  <Typography.Text strong>{model.definitionKey}</Typography.Text>
                </Space>
                <pre className="process-editor-source" tabIndex={0} aria-label={model.definitionKey + ' 模型源'}>
                  {model.xml}
                </pre>
              </section>)}
            </Space>
          </div>
          <div>
            <Typography.Title level={4}>已声明的数据结构</Typography.Title>
            <Typography.Text>输入</Typography.Text>
            <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.inputSchema, null, 2)}</pre>
            <Typography.Text>输出</Typography.Text>
            <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.outputSchema, null, 2)}</pre>
            {state.snapshot.artifact.nodeBindings.length > 0 && <>
              <Typography.Text>节点绑定</Typography.Text>
              <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.nodeBindings, null, 2)}</pre>
            </>}
            {state.snapshot.artifact.eventRoutes.length > 0 && <>
              <Typography.Text>事件路由</Typography.Text>
              <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.eventRoutes, null, 2)}</pre>
            </>}
          </div>
          <div className="process-instance-layout">
            <div>
              <Typography.Title level={4}>流程逻辑图</Typography.Title>
              <ProcessGraph graph={state.snapshot.graph} executions={[]} selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId} />
              <ProcessGraphList graph={state.snapshot.graph} executions={[]} selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId} />
            </div>
            <ProcessActivationPanel definitionKey={state.snapshot.graph.definitionKey}
              releaseVersion={state.snapshot.releaseVersion} />
          </div>
        </Space>
      </Card>
    </div>
  ) : (
    <WorkspaceTable<ProcessReleaseModel>
      rowKey={row => row.type + ':' + row.definitionKey}
      loading={state.phase === 'loading'}
      dataSource={[...pagedSnapshotModels]}
      columns={columns}
      locale={{
        emptyText: state.phase === 'snapshot'
          ? '该发布版本暂无模型元数据'
          : '请输入发布版本后点击查询',
      }}
    />
  )

  return (
    <section
      aria-labelledby={embedded ? undefined : 'process-release-title'}
      aria-label={embedded ? '流程发布元数据' : undefined}
      className="workspace-list-page"
    >
      {!embedded && (
        <div className="page-heading" style={{flex: '0 0 auto'}}>
          <div>
            <Typography.Title id="process-release-title" level={2}>流程发布元数据</Typography.Title>
            <Typography.Text type="secondary">{mode === 'v1'
              ? '输入已知发布版本，查看传统流程模型元数据。填写对比版本可查看差异。'
              : '输入已知发布版本，查看固定的 V2 模型源、生效状态与技术流程图。'}</Typography.Text>
          </div>
        </div>
      )}
      {state.phase === 'loading' && <div role="status" style={{flex: '0 0 auto'}}>正在查询发布元数据</div>}
      {state.phase === 'error' && <Alert type="warning" showIcon style={{flex: '0 0 auto'}} title={state.message} />}
      <WorkspaceList
        ariaLabel="流程发布元数据"
        preserveTableOnEmpty
        filters={(
          <Form
            form={form}
            layout="inline"
            className="workspace-inline-form"
            initialValues={{releaseVersion: '', comparisonVersion: ''}}
            onValuesChange={edit}
            onFinish={values => void load(values)}
            onFinishFailed={({errorFields}) => {
              const first = errorFields[0]
              if (first) form.focusField(first.name)
            }}
          >
            <Form.Item label="发布格式">
              <Select
                aria-label="发布格式"
                value={mode}
                style={{width: 160}}
                options={[{value: 'v1', label: '传统发布（V1）'}, {value: 'v2', label: '流程 V2'}]}
                onChange={(value: 'v1' | 'v2') => changeMode(value)}
              />
            </Form.Item>
            <Form.Item
              name="releaseVersion"
              label="发布版本"
              validateTrigger="onSubmit"
              rules={[{validator: (_, value: unknown) => isProcessReleaseVersion(value)
                ? Promise.resolve() : Promise.reject(new Error(INVALID_VERSION))}]}
            >
              <Input autoComplete="off" maxLength={128} style={{width: 210}} placeholder="输入发布版本" />
            </Form.Item>
            {mode === 'v1' && (
              <Form.Item
                name="comparisonVersion"
                label="对比版本（可选）"
                validateTrigger="onSubmit"
                rules={[{validator: (_, value: unknown) => {
                  if (value === undefined || value === '') return Promise.resolve()
                  if (!isProcessReleaseVersion(value)) return Promise.reject(new Error(INVALID_COMPARISON))
                  return value === form.getFieldValue('releaseVersion')
                    ? Promise.reject(new Error(DUPLICATE_COMPARISON)) : Promise.resolve()
                }}]}
              >
                <Input autoComplete="off" maxLength={128} style={{width: 210}} placeholder="可选对比版本" />
              </Form.Item>
            )}
            <Form.Item>
              <Space>
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={<SearchOutlined aria-hidden="true" />}
                  aria-label={mode === 'v1' ? '查询发布' : '查询 V2 发布'}
                  disabled={state.phase === 'loading'}
                >
                  {mode === 'v1' ? '查询发布' : '查询 V2 发布'}
                </Button>
                <Button onClick={reset}>重置</Button>
              </Space>
            </Form.Item>
          </Form>
        )}
        actions={actionSummary}
        pageState={{
          loading: false,
          error: null,
          empty: false,
        }}
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          total: totalCount,
          onChange: (nextPage, nextSize) => {
            if (nextSize !== pageSize) {
              setPageSize(nextSize)
              setPageNo(1)
            } else {
              setPageNo(nextPage)
            }
          },
        }}
        table={tableContent}
      />
    </section>
  )
}

function DescriptionsBlock({release}: {release: AutomationReleaseDTO}) {
  return <section aria-label="发布来源与摘要" className="surface-card">
    <Space orientation="vertical">
      <Typography.Text>发布版本：{release.releaseVersion}</Typography.Text>
      <Typography.Text>流程定义：{release.graph.definitionKey}</Typography.Text>
      <Typography.Text>编译器版本：{release.compilerVersion}</Typography.Text>
      <Typography.Text>来源草稿：{release.sourceDraftId}</Typography.Text>
      <Typography.Text>来源草稿修订：{release.sourceDraftRevision}</Typography.Text>
      <Typography.Text>来源清单 SHA-256：<Typography.Text code>{release.sourceManifestSha256}</Typography.Text></Typography.Text>
      <Typography.Text>编译清单 SHA-256：<Typography.Text code>{release.compiledManifestSha256}</Typography.Text></Typography.Text>
      <Typography.Text>依赖清单 SHA-256：<Typography.Text code>{release.dependencyManifestSha256}</Typography.Text></Typography.Text>
    </Space>
  </section>
}
