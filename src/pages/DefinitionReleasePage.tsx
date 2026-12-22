import {SearchOutlined} from '@ant-design/icons'
import {
  ApiError,
  DEFAULT_WORKSPACE_PAGE_SIZE,
  DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
  WorkspaceList,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Button, Card, Drawer, Form, Input, Modal, Select, Space, Tag, Typography} from 'antd'
import {useLayoutEffect, useMemo, useRef, useState} from 'react'
import {Link} from 'react-router-dom'
import {processActivationsApi, type AutomationReleaseDTO} from '../api/processActivations'
import {isProcessReleaseVersion, processReleasesApi, type ProcessReleaseModel,
  type ProcessRelease} from '../api/processReleases'
import {ProcessGraph} from '../components/process/ProcessGraph'
import {ProcessGraphList} from '../components/process/ProcessGraphList'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'
import {ProcessActivationPanel} from './ProcessActivationPanel'

const PAGE = 'tianji.page.processReleases'
const COPY = 'tianji.button.processDefinitions.copy'

const I18N = {
  'zh-CN': {
    queryDenied: '当前身份无权查询该发布版本。',
    title: '流程发布元数据',
    denied: '当前身份不能访问此页面。',
    invalidVersion: '请输入有效的发布版本。',
    invalidComparison: '请输入有效的对比版本。',
    duplicateComparison: '对比版本必须与发布版本不同。',
    loading: '正在查询发布元数据',
    formatLabel: '发布格式',
    formatV1: '传统发布（V1）',
    formatV2: '流程 V2',
    releaseVersionLabel: '发布版本',
    releaseVersionPlaceholder: '输入发布版本',
    comparisonVersionLabel: '对比版本（可选）',
    comparisonVersionPlaceholder: '可选对比版本',
    queryV1: '查询发布',
    queryV2: '查询 V2 发布',
    cancel: '取消',
    retry: '重试',
    reset: '重置',
    colModelType: '模型类型',
    colDefinitionKey: '定义标识',
    colContentSha256: '内容 SHA-256',
    colInputs: '声明输入',
    noDeclaredInputs: '无声明输入',
    noModel: '无此模型',
    changeAdded: '新增',
    changeRemoved: '移除',
    changeChanged: '变更',
    reasonContentDigest: '内容摘要变化',
    reasonInputsChanged: '声明输入变化',
    colDiff: '差异',
    colBaseline: '基准模型摘要与声明输入',
    colComparison: '对比模型摘要与声明输入',
    errV2NotFound: '当前无法读取该流程发布版本。',
    errV2Failed: '暂时无法读取流程 V2 发布设计。',
    errCompareNotFound: '当前无法读取其中一个发布版本。',
    errCompareFailed: '暂时无法比较流程发布元数据。',
    errV1NotFound: '当前无法读取该发布版本。',
    errV1Failed: '暂时无法读取流程发布元数据。',
    summaryPublishedMeta: '已发布元数据',
    summaryReleaseVersion: '发布版本：{version}',
    summaryManifestSha: 'Manifest SHA-256：',
    summaryCreatedAt: '创建时间：',
    summaryComparison: '发布版本对比',
    summaryBaselineVersion: '基准版本：{version}',
    summaryBaselineManifest: '基准 Manifest SHA-256：',
    summaryCompareVersion: '对比版本：{version}',
    summaryCompareManifest: '对比 Manifest SHA-256：',
    summaryManifestSame: '相同',
    summaryManifestDiff: '不同',
    summaryManifestMatch: 'Manifest 摘要：{result}',
    summaryV2Design: 'V2 流程发布设计',
    viewV2Design: '查看发布设计',
    summaryProcessDef: '流程定义：{key}',
    copyToDraft: '复制为草稿',
    noDifferences: '未发现模型元数据差异。',
    fixedModelSources: '固定模型源',
    modelSourceAria: '{key} 模型源',
    declaredSchemas: '已声明的数据结构',
    schemaInput: '输入',
    schemaOutput: '输出',
    nodeBindings: '节点绑定',
    eventRoutes: '事件路由',
    processGraphTitle: '流程逻辑图',
    emptySnapshot: '该发布版本暂无模型元数据',
    emptyPrompt: '请输入发布版本后点击查询',
    descAriaLabel: '发布来源与摘要',
    descCompilerVersion: '编译器版本：{version}',
    descSourceDraft: '来源草稿：{id}',
    descSourceDraftRev: '来源草稿修订：{rev}',
    descSourceManifest: '来源清单 SHA-256：',
    descCompiledManifest: '编译清单 SHA-256：',
    descDependencyManifest: '依赖清单 SHA-256：',
  },
  'en-US': {
    queryDenied: 'You do not have permission to read this release.',
    title: 'Process Release Metadata',
    denied: 'Current identity cannot access this page.',
    invalidVersion: 'Please enter a valid release version.',
    invalidComparison: 'Please enter a valid comparison version.',
    duplicateComparison: 'Comparison version must differ from the release version.',
    loading: 'Querying release metadata',
    formatLabel: 'Release Format',
    formatV1: 'Legacy Release (V1)',
    formatV2: 'Process V2',
    releaseVersionLabel: 'Release Version',
    releaseVersionPlaceholder: 'Enter release version',
    comparisonVersionLabel: 'Compare Version (Optional)',
    comparisonVersionPlaceholder: 'Optional comparison version',
    queryV1: 'Query Release',
    queryV2: 'Query V2 Release',
    cancel: 'Cancel',
    retry: 'Retry',
    reset: 'Reset',
    colModelType: 'Model Type',
    colDefinitionKey: 'Definition Key',
    colContentSha256: 'Content SHA-256',
    colInputs: 'Declared Inputs',
    noDeclaredInputs: 'No declared inputs',
    noModel: 'Not present',
    changeAdded: 'Added',
    changeRemoved: 'Removed',
    changeChanged: 'Changed',
    reasonContentDigest: 'Content digest changed',
    reasonInputsChanged: 'Declared inputs changed',
    colDiff: 'Difference',
    colBaseline: 'Baseline Digest & Declared Inputs',
    colComparison: 'Comparison Digest & Declared Inputs',
    errV2NotFound: 'Unable to read this process release version.',
    errV2Failed: 'Temporarily unable to read Process V2 release design.',
    errCompareNotFound: 'Unable to read one of the release versions.',
    errCompareFailed: 'Temporarily unable to compare release metadata.',
    errV1NotFound: 'Unable to read this release version.',
    errV1Failed: 'Temporarily unable to read process release metadata.',
    summaryPublishedMeta: 'Published Metadata',
    summaryReleaseVersion: 'Release Version: {version}',
    summaryManifestSha: 'Manifest SHA-256: ',
    summaryCreatedAt: 'Created At: ',
    summaryComparison: 'Release Version Comparison',
    summaryBaselineVersion: 'Baseline: {version}',
    summaryBaselineManifest: 'Baseline Manifest SHA-256: ',
    summaryCompareVersion: 'Comparison: {version}',
    summaryCompareManifest: 'Comparison Manifest SHA-256: ',
    summaryManifestSame: 'Identical',
    summaryManifestDiff: 'Different',
    summaryManifestMatch: 'Manifest Digest: {result}',
    summaryV2Design: 'V2 Process Release Design',
    viewV2Design: 'View Release Design',
    summaryProcessDef: 'Process Definition: {key}',
    copyToDraft: 'Copy as Draft',
    noDifferences: 'No model metadata differences found.',
    fixedModelSources: 'Pinned Model Sources',
    modelSourceAria: '{key} model source',
    declaredSchemas: 'Declared Data Schemas',
    schemaInput: 'Input',
    schemaOutput: 'Output',
    nodeBindings: 'Node Bindings',
    eventRoutes: 'Event Routes',
    processGraphTitle: 'Process Logic Graph',
    emptySnapshot: 'No model metadata in this release',
    emptyPrompt: 'Enter a release version and click Query',
    descAriaLabel: 'Release Source and Digests',
    descCompilerVersion: 'Compiler Version: {version}',
    descSourceDraft: 'Source Draft: {id}',
    descSourceDraftRev: 'Source Draft Revision: {rev}',
    descSourceManifest: 'Source Manifest SHA-256: ',
    descCompiledManifest: 'Compiled Manifest SHA-256: ',
    descDependencyManifest: 'Dependency Manifest SHA-256: ',
  },
} as const satisfies BilingualDictionary

const MODEL_TYPE_OPTIONS = [
  {value: 'BPMN', label: 'BPMN'},
  {value: 'CMMN', label: 'CMMN'},
  {value: 'DMN', label: 'DMN'},
] as const

type ReleaseFormat = 'v1' | 'v2'
type LookupForm = {releaseVersion: string; comparisonVersion?: string}
type ReleaseQuery = Readonly<{mode: ReleaseFormat; releaseVersion: string; comparisonVersion: string}>
type FixedModel = AutomationReleaseDTO['artifact']['models'][number]
type LookupState = {phase: 'idle' | 'loading' | 'forbidden'}
  | {phase: 'snapshot'; snapshot: ProcessRelease}
  | {phase: 'v2-snapshot'; snapshot: AutomationReleaseDTO}
  | {phase: 'comparison'; baseline: ProcessRelease; comparison: ProcessRelease}
  | {phase: 'error'; message: string}

type DiffKind = 'ADDED' | 'REMOVED' | 'CHANGED'
type DiffReason = 'DIGEST' | 'INPUTS'

type ModelDifference = {
  model: ProcessReleaseModel
  baseline?: ProcessReleaseModel
  comparison?: ProcessReleaseModel
  change: DiffKind
  reasons: DiffReason[]
}

const modelKey = (model: ProcessReleaseModel) => model.type + ':' + model.definitionKey

function renderInputs(inputs: ProcessReleaseModel['inputs'], emptyText: string) {
  const fields = Object.keys(inputs).sort()
  return fields.length === 0 ? emptyText : <ul style={{margin: 0, paddingLeft: 16}}>{fields.map(field =>
    <li key={field}><Typography.Text code>{field}</Typography.Text> {inputs[field]}</li>)}</ul>
}

function compareModels(baseline: ProcessRelease, comparison: ProcessRelease): ModelDifference[] {
  const remaining = new Map(comparison.models.map(model => [modelKey(model), model]))
  const differences: ModelDifference[] = []
  for (const model of baseline.models) {
    const key = modelKey(model)
    const target = remaining.get(key)
    if (!target) {
      differences.push({model, baseline: model, change: 'REMOVED', reasons: []})
      continue
    }
    remaining.delete(key)
    const reasons: DiffReason[] = []
    if (model.contentSha256 !== target.contentSha256) reasons.push('DIGEST')
    const fields = Object.keys(model.inputs)
    if (fields.length !== Object.keys(target.inputs).length
      || fields.some(field => !Object.hasOwn(target.inputs, field) || model.inputs[field] !== target.inputs[field])) {
      reasons.push('INPUTS')
    }
    if (reasons.length) differences.push({model, baseline: model, comparison: target, change: 'CHANGED', reasons})
  }
  for (const model of remaining.values()) differences.push({model, comparison: model, change: 'ADDED', reasons: []})
  return differences.sort((a, b) => {
    const left = modelKey(a.model), right = modelKey(b.model)
    return left < right ? -1 : left > right ? 1 : 0
  })
}

function renderComparisonModel(model: ProcessReleaseModel | undefined, noModelLabel: string, noInputsLabel: string) {
  return model ? <Space orientation="vertical" size={2}>
    <Typography.Text code>{model.contentSha256}</Typography.Text>
    {renderInputs(model.inputs, noInputsLabel)}
  </Space> : noModelLabel
}

export default function DefinitionReleasePage() {
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processReleases', I18N)
  if (status !== 'ready' || !authorization || !allows(PAGE)) {
    return <Alert type="warning" showIcon title={t('denied')} />
  }
  const {identity, binding} = authorization
  return <ProcessReleaseLookup key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject, binding.requestEpoch])}
    tenant={identity.tenantId} />
}

function ProcessReleaseLookup({tenant}: {tenant: string}) {
  const {embedded} = useEmbeddedWorkbench()
  const {allows} = useAuth()
  const {t} = useTianjiPageI18n('processReleases', I18N)
  const currentAllows = useRef(allows)
  const [form] = Form.useForm<LookupForm>()
  const [mode, setMode] = useState<ReleaseFormat>('v1')
  const [queryOpen, setQueryOpen] = useState(false)
  const [submittedQuery, setSubmittedQuery] = useState<ReleaseQuery>()
  const [designOpen, setDesignOpen] = useState(false)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [state, setState] = useState<LookupState>({phase: 'idle'})
  const [pageNo, setPageNo] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_WORKSPACE_PAGE_SIZE)
  const read = useRef<{query: ReleaseQuery; controller: AbortController} | null>(null)
  const sequence = useRef(0)

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])
  useLayoutEffect(() => () => {
    sequence.current += 1
    read.current?.controller.abort()
    read.current = null
  }, [])

  const columns: WorkspaceTableColumn<ProcessReleaseModel>[] = useMemo(() => [
    {
      title: t('colModelType'),
      dataIndex: 'type',
      key: 'type',
      fieldType: 'enum',
      filterOptions: MODEL_TYPE_OPTIONS,
      width: 110,
      render: (_, row) => <Tag style={{margin: 0}}>{row.type}</Tag>,
    },
    {title: t('colDefinitionKey'), dataIndex: 'definitionKey', fieldType: 'text', strong: true, width: 200},
    {
      title: t('colContentSha256'),
      dataIndex: 'contentSha256',
      key: 'contentSha256',
      fieldType: 'text',
      width: 320,
      render: (_, row) => <Typography.Text code>{row.contentSha256}</Typography.Text>,
    },
    {
      title: t('colInputs'),
      key: 'inputs',
      fieldType: 'text',
      filterValue: row => Object.entries(row.inputs).map(([k, v]) => `${k}:${v}`).join(' '),
      sortValue: row => Object.keys(row.inputs).length,
      width: 240,
      render: (_, row) => renderInputs(row.inputs, t('noDeclaredInputs')),
    },
  ], [t])

  const comparisonColumns: WorkspaceTableColumn<ModelDifference>[] = useMemo(() => {
    const changeLabels: Record<DiffKind, string> = {
      ADDED: t('changeAdded'),
      REMOVED: t('changeRemoved'),
      CHANGED: t('changeChanged'),
    }
    const reasonLabels: Record<DiffReason, string> = {
      DIGEST: t('reasonContentDigest'),
      INPUTS: t('reasonInputsChanged'),
    }
    return [
      {
        title: t('colModelType'),
        key: 'type',
        fieldType: 'enum',
        filterOptions: MODEL_TYPE_OPTIONS,
        filterValue: row => row.model.type,
        sortValue: row => row.model.type,
        width: 110,
        render: (_, row) => <Tag style={{margin: 0}}>{row.model.type}</Tag>,
      },
      {
        title: t('colDefinitionKey'),
        key: 'definitionKey',
        fieldType: 'text',
        filterValue: row => row.model.definitionKey,
        sortValue: row => row.model.definitionKey,
        width: 180,
        render: (_, row) => row.model.definitionKey,
      },
      {
        title: t('colDiff'),
        dataIndex: 'change',
        key: 'change',
        fieldType: 'enum',
        filterOptions: [
          {value: 'ADDED', label: changeLabels.ADDED},
          {value: 'REMOVED', label: changeLabels.REMOVED},
          {value: 'CHANGED', label: changeLabels.CHANGED},
        ],
        width: 180,
        render: (_, row) => (
          <Space orientation="vertical" size={2}>
            <Tag style={{margin: 0}}>{changeLabels[row.change]}</Tag>
            {row.reasons.map(reason => <Typography.Text key={reason}>{reasonLabels[reason]}</Typography.Text>)}
          </Space>
        ),
      },
      {
        title: t('colBaseline'),
        key: 'baseline',
        fieldType: 'text',
        filterValue: row => row.baseline?.contentSha256 ?? '',
        sortValue: row => row.baseline?.contentSha256 ?? '',
        width: 300,
        render: (_, row) => renderComparisonModel(row.baseline, t('noModel'), t('noDeclaredInputs')),
      },
      {
        title: t('colComparison'),
        key: 'comparison',
        fieldType: 'text',
        filterValue: row => row.comparison?.contentSha256 ?? '',
        sortValue: row => row.comparison?.contentSha256 ?? '',
        width: 300,
        render: (_, row) => renderComparisonModel(row.comparison, t('noModel'), t('noDeclaredInputs')),
      },
    ]
  }, [t])

  const fixedModelColumns: WorkspaceTableColumn<FixedModel>[] = useMemo(() => [
    {
      title: t('colModelType'),
      dataIndex: 'type',
      fieldType: 'enum',
      filterOptions: MODEL_TYPE_OPTIONS,
      width: 110,
      render: (_, row) => <Tag style={{margin: 0}}>{row.type}</Tag>,
    },
    {title: t('colDefinitionKey'), dataIndex: 'definitionKey', fieldType: 'text', strong: true, width: 240},
  ], [t])

  const clearErrors = () => {
    form.setFields([{name: 'releaseVersion', errors: []}, {name: 'comparisonVersion', errors: []}])
  }

  const reset = () => {
    setMode('v1')
    form.setFieldsValue({releaseVersion: '', comparisonVersion: ''})
    clearErrors()
  }

  const changeMode = (next: ReleaseFormat) => {
    if (next === mode) return
    setMode(next)
    form.setFieldValue('comparisonVersion', '')
    clearErrors()
  }

  useLayoutEffect(() => {
    if (queryOpen) {
      form.setFields([
        {name: 'releaseVersion', value: submittedQuery?.releaseVersion ?? '', errors: []},
        {name: 'comparisonVersion', value: submittedQuery?.comparisonVersion ?? '', errors: []},
      ])
    }
  }, [form, queryOpen, submittedQuery])

  const openQuery = () => {
    setMode(submittedQuery?.mode ?? 'v1')
    setQueryOpen(true)
  }

  const load = async (query: ReleaseQuery) => {
    const {mode, releaseVersion, comparisonVersion} = query
    const comparing = mode === 'v1' && comparisonVersion !== ''
    if (!currentAllows.current(PAGE) || !isProcessReleaseVersion(releaseVersion)
      || comparing && (!isProcessReleaseVersion(comparisonVersion) || comparisonVersion === releaseVersion)) return
    const pending = read.current?.query
    if (pending?.mode === mode && pending.releaseVersion === releaseVersion
      && pending.comparisonVersion === comparisonVersion) return
    read.current?.controller.abort()
    const controller = new AbortController()
    const request = ++sequence.current
    const isCurrent = () => !controller.signal.aborted && sequence.current === request && currentAllows.current(PAGE)
    read.current = {query, controller}
    setSubmittedQuery(query)
    setSelectedNodeId(null)
    setDesignOpen(false)
    setPageNo(1)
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
          setSubmittedQuery(undefined)
          setQueryOpen(false)
          setState({phase: failure.status === 403 ? 'forbidden' : 'idle'})
          return
        }
        if (failure.status === 400 && !comparing) {
          setState({phase: 'error', message: t('invalidVersion')})
          return
        }
      }
      const unavailable = failure instanceof ApiError && failure.status === 404
      setState({phase: 'error', message: mode === 'v2'
        ? unavailable ? t('errV2NotFound') : t('errV2Failed')
        : comparing
          ? unavailable ? t('errCompareNotFound') : t('errCompareFailed')
          : unavailable ? t('errV1NotFound') : t('errV1Failed')})
    } finally {
      if (read.current?.controller === controller) read.current = null
    }
  }

  const refresh = () => submittedQuery === undefined ? undefined : load(submittedQuery)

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
      <Typography.Text strong>{t('summaryPublishedMeta')}</Typography.Text>
      <Typography.Text>{t('summaryReleaseVersion', {version: state.snapshot.releaseVersion})}</Typography.Text>
      <Typography.Text>
        {t('summaryManifestSha')}<Typography.Text code>{state.snapshot.manifestSha256}</Typography.Text>
      </Typography.Text>
      <Typography.Text>
        {t('summaryCreatedAt')}<time dateTime={state.snapshot.createdAt}>{state.snapshot.createdAt} UTC</time>
      </Typography.Text>
    </Space>
  ) : state.phase === 'comparison' ? (
    <Space wrap size="middle">
      <Typography.Text strong>{t('summaryComparison')}</Typography.Text>
      <Typography.Text>{t('summaryBaselineVersion', {version: state.baseline.releaseVersion})}</Typography.Text>
      <Typography.Text>
        {t('summaryBaselineManifest')}<Typography.Text code>{state.baseline.manifestSha256}</Typography.Text>
      </Typography.Text>
      <Typography.Text>{t('summaryCompareVersion', {version: state.comparison.releaseVersion})}</Typography.Text>
      <Typography.Text>
        {t('summaryCompareManifest')}<Typography.Text code>{state.comparison.manifestSha256}</Typography.Text>
      </Typography.Text>
      <Typography.Text>
        {t('summaryManifestMatch', {result: state.baseline.manifestSha256 === state.comparison.manifestSha256 ? t('summaryManifestSame') : t('summaryManifestDiff')})}
      </Typography.Text>
    </Space>
  ) : state.phase === 'v2-snapshot' ? (
    <Space wrap size="middle">
      <Typography.Text strong>{t('summaryV2Design')}</Typography.Text>
      <Typography.Text>{t('summaryReleaseVersion', {version: state.snapshot.releaseVersion})}</Typography.Text>
      <Typography.Text>{t('summaryProcessDef', {key: state.snapshot.graph.definitionKey})}</Typography.Text>
      <Button onClick={() => setDesignOpen(true)}>{t('viewV2Design')}</Button>
      {allows(COPY) && (
        <Link
          to="/process-definitions/new"
          state={{copyFrom: {definitionKey: state.snapshot.graph.definitionKey, releaseVersion: state.snapshot.releaseVersion}}}
        >
          {t('copyToDraft')}
        </Link>
      )}
    </Space>
  ) : undefined

  const tableContent = state.phase === 'comparison' ? (
    <WorkspaceTable<ModelDifference>
      rowKey={row => modelKey(row.model)}
      dataSource={pagedDifferences}
      columns={comparisonColumns}
      locale={{emptyText: t('noDifferences')}}
    />
  ) : state.phase === 'v2-snapshot' ? (
    <WorkspaceTable<FixedModel>
      rowKey={row => row.type + ':' + row.definitionKey}
      dataSource={state.snapshot.artifact.models.slice((pageNo - 1) * pageSize, pageNo * pageSize)}
      columns={fixedModelColumns}
      locale={{emptyText: t('emptySnapshot')}}
    />
  ) : (
    <WorkspaceTable<ProcessReleaseModel>
      rowKey={row => row.type + ':' + row.definitionKey}
      loading={state.phase === 'loading'}
      dataSource={[...pagedSnapshotModels]}
      columns={columns}
      locale={{emptyText: state.phase === 'snapshot' ? t('emptySnapshot') : state.phase === 'idle' ? t('emptyPrompt') : ' '}}
    />
  )

  const designDetail = state.phase === 'v2-snapshot' ? (
    <Drawer
      open={designOpen}
      onClose={() => setDesignOpen(false)}
      title={t('summaryV2Design')}
      size="min(100vw, 1100px)"
    >
      <Card variant="borderless" className="surface-card">
        <Space orientation="vertical" size="middle" className="full-width">
          <DescriptionsBlock release={state.snapshot} t={t} />
          <div>
            <Typography.Title level={4}>{t('fixedModelSources')}</Typography.Title>
            <Space orientation="vertical" className="full-width">
              {state.snapshot.artifact.models.map(model => <section key={model.definitionKey} className="surface-card">
                <Space wrap>
                  <Tag>{model.type}</Tag>
                  <Typography.Text strong>{model.definitionKey}</Typography.Text>
                </Space>
                <pre className="process-editor-source" tabIndex={0} aria-label={t('modelSourceAria', {key: model.definitionKey})}>
                  {model.xml}
                </pre>
              </section>)}
            </Space>
          </div>
          <div>
            <Typography.Title level={4}>{t('declaredSchemas')}</Typography.Title>
            <Typography.Text>{t('schemaInput')}</Typography.Text>
            <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.inputSchema, null, 2)}</pre>
            <Typography.Text>{t('schemaOutput')}</Typography.Text>
            <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.outputSchema, null, 2)}</pre>
            {state.snapshot.artifact.nodeBindings.length > 0 && <>
              <Typography.Text>{t('nodeBindings')}</Typography.Text>
              <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.nodeBindings, null, 2)}</pre>
            </>}
            {state.snapshot.artifact.eventRoutes.length > 0 && <>
              <Typography.Text>{t('eventRoutes')}</Typography.Text>
              <pre className="process-editor-source" tabIndex={0}>{JSON.stringify(state.snapshot.artifact.eventRoutes, null, 2)}</pre>
            </>}
          </div>
          <div className="process-instance-layout">
            <div>
              <Typography.Title level={4}>{t('processGraphTitle')}</Typography.Title>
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
    </Drawer>
  ) : null

  return (
    <section
      aria-labelledby={embedded ? undefined : 'process-release-title'}
      aria-label={embedded ? t('title') : undefined}
      className="workspace-list-page"
    >
      {!embedded && (
        <div className="page-heading" style={{flex: '0 0 auto'}}>
          <div>
            <Typography.Title id="process-release-title" level={2}>{t('title')}</Typography.Title>
          </div>
        </div>
      )}
      {state.phase === 'loading' && <div role="status" style={{flex: '0 0 auto'}}>{t('loading')}</div>}
      {state.phase === 'forbidden' && <Alert type="warning" showIcon title={t('queryDenied')} />}
      {state.phase === 'error' && <Alert type="warning" showIcon style={{flex: '0 0 auto'}} title={state.message}
        action={<Button size="small" onClick={() => void refresh()}>{t('retry')}</Button>} />}
      <WorkspaceList
        ariaLabel={t('title')}
        preserveTableOnEmpty
        actions={<>
          <Button type="primary" icon={<SearchOutlined aria-hidden="true" />} onClick={openQuery}>{t('queryV1')}</Button>
          {actionSummary}
        </>}
        showRefresh={submittedQuery !== undefined && state.phase !== 'loading'}
        onRefresh={refresh}
        pageState={{loading: false, error: null, empty: false}}
        pagination={{
          mode: 'page',
          current: pageNo,
          pageSize,
          pageSizeOptions: DEFAULT_WORKSPACE_PAGE_SIZE_OPTIONS,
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
      <Modal
        open={queryOpen}
        title={t('queryV1')}
        okText={mode === 'v1' ? t('queryV1') : t('queryV2')}
        cancelText={t('cancel')}
        cancelButtonProps={{'aria-label': t('cancel')}}
        onOk={() => form.submit()}
        onCancel={() => setQueryOpen(false)}
        destroyOnHidden
        footer={(_, {OkBtn, CancelBtn}) => (
          <Space>
            <Button aria-label={t('reset')} onClick={reset}>{t('reset')}</Button>
            <CancelBtn />
            <OkBtn />
          </Space>
        )}
      >
          <Form
            form={form}
            layout="vertical"
            initialValues={{releaseVersion: submittedQuery?.releaseVersion ?? '', comparisonVersion: submittedQuery?.comparisonVersion ?? ''}}
            onValuesChange={clearErrors}
            onFinish={({releaseVersion, comparisonVersion}) => {
              if (!queryOpen) return
              setQueryOpen(false)
              void load({mode, releaseVersion, comparisonVersion: mode === 'v1' ? comparisonVersion ?? '' : ''})
            }}
            onFinishFailed={({errorFields}) => {
              const first = errorFields[0]
              if (first) form.focusField(first.name)
            }}
          >
              <Form.Item label={t('formatLabel')} htmlFor="process-release-format">
                <Select
                  id="process-release-format"
                  aria-label={t('formatLabel')}
                  value={mode}
                  options={[{value: 'v1', label: t('formatV1')}, {value: 'v2', label: t('formatV2')}]}
                  onChange={(value: 'v1' | 'v2') => changeMode(value)}
                />
              </Form.Item>
              <Form.Item
                name="releaseVersion"
                label={t('releaseVersionLabel')}
                validateTrigger="onSubmit"
                rules={[{validator: (_, value: unknown) => isProcessReleaseVersion(value)
                  ? Promise.resolve() : Promise.reject(new Error(t('invalidVersion')))}]}
              >
                <Input
                  id="process-release-version"
                  aria-label={t('releaseVersionLabel')}
                  autoComplete="off"
                  maxLength={128}
                  placeholder={t('releaseVersionPlaceholder')}
                />
              </Form.Item>
            {mode === 'v1' && (
                <Form.Item
                  name="comparisonVersion"
                  label={t('comparisonVersionLabel')}
                  validateTrigger="onSubmit"
                  rules={[{validator: (_, value: unknown) => {
                    if (value === undefined || value === '') return Promise.resolve()
                    if (!isProcessReleaseVersion(value)) return Promise.reject(new Error(t('invalidComparison')))
                    return value === form.getFieldValue('releaseVersion')
                      ? Promise.reject(new Error(t('duplicateComparison'))) : Promise.resolve()
                  }}]}
                >
                  <Input
                    id="process-release-comparison"
                    aria-label={t('comparisonVersionLabel')}
                    autoComplete="off"
                    maxLength={128}
                    placeholder={t('comparisonVersionPlaceholder')}
                  />
                </Form.Item>
            )}
          </Form>
      </Modal>
      {designDetail}
    </section>
  )
}

function DescriptionsBlock({
  release,
  t,
}: {
  release: AutomationReleaseDTO
  t: ReturnType<typeof useTianjiPageI18n<keyof typeof I18N['zh-CN']>>['t']
}) {
  return <section aria-label={t('descAriaLabel')} className="surface-card">
    <Space orientation="vertical">
      <Typography.Text>{t('summaryReleaseVersion', {version: release.releaseVersion})}</Typography.Text>
      <Typography.Text>{t('summaryProcessDef', {key: release.graph.definitionKey})}</Typography.Text>
      <Typography.Text>{t('descCompilerVersion', {version: release.compilerVersion})}</Typography.Text>
      <Typography.Text>{t('descSourceDraft', {id: release.sourceDraftId})}</Typography.Text>
      <Typography.Text>{t('descSourceDraftRev', {rev: release.sourceDraftRevision})}</Typography.Text>
      <Typography.Text>{t('descSourceManifest')}<Typography.Text code>{release.sourceManifestSha256}</Typography.Text></Typography.Text>
      <Typography.Text>{t('descCompiledManifest')}<Typography.Text code>{release.compiledManifestSha256}</Typography.Text></Typography.Text>
      <Typography.Text>{t('descDependencyManifest')}<Typography.Text code>{release.dependencyManifestSha256}</Typography.Text></Typography.Text>
    </Space>
  </section>
}
