import {CalculatorOutlined, DeleteOutlined, PlusOutlined} from '@ant-design/icons'
import {
  AutoComplete,
  Button,
  Checkbox,
  Collapse,
  Divider,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from 'antd'
import {useEffect, useState} from 'react'
import {agentApi, type SiAgentSummary} from '../../../api/agent'
import type {DraftModelSourceVO} from '../../../api/processDrafts'
import {useTianjiLocale} from '../../../i18n/tianshuI18n'
import {
  computeSchemaSha256,
  defaultSimpleCondition,
  EMPTY_OBJECT_SCHEMA,
  fieldRowsToSchema,
  normalizeServiceEffectMode,
  schemaToFieldRows,
  sha256HexUtf8,
  type ConditionOperator,
  type ConditionWire,
  type DesignerEdgeModel,
  type DesignerNodeModel,
  type EventRouteWire,
  type LoopControlWire,
  type MappingRow,
  type MergeWire,
  type MultiInstanceControlWire,
  type NodeBindingWire,
  type PolicyActionType,
  type ProcessSchemaWire,
  type SchemaFieldRow,
  type SchemaFieldType,
  type SubprocessControlWire,
  type VisualNodeKind,
  type VisualProcessDocument,
} from './bpmnCodec'

export const NODE_KIND_LABELS: Record<VisualNodeKind, {label: string; color: string}> = {
  START: {label: '开始事件', color: 'green'},
  END: {label: '结束事件', color: 'volcano'},
  HUMAN: {label: '人工审批任务', color: 'blue'},
  SERVICE: {label: '服务调用任务', color: 'cyan'},
  AGENT: {label: 'Agent 智能任务', color: 'purple'},
  RULE: {label: 'DMN 规则决策', color: 'geekblue'},
  XOR_GATEWAY: {label: '排他网关 (XOR)', color: 'orange'},
  AND_SPLIT: {label: '并行分支 (AND)', color: 'gold'},
  AND_JOIN: {label: '并行汇合 (JOIN)', color: 'gold'},
  TIMER: {label: '定时等待事件', color: 'lime'},
  EVENT_WAIT: {label: '消息等待事件', color: 'magenta'},
  SUBPROCESS: {label: '调用子流程', color: 'default'},
  LOOP: {label: '循环子流程', color: 'processing'},
  MULTI_INSTANCE: {label: '多实例子流程', color: 'processing'},
}

export const NODE_KIND_LABELS_EN: Record<VisualNodeKind, {label: string; color: string}> = {
  START: {label: 'Start Event', color: 'green'},
  END: {label: 'End Event', color: 'volcano'},
  HUMAN: {label: 'Human Approval', color: 'blue'},
  SERVICE: {label: 'Service Task', color: 'cyan'},
  AGENT: {label: 'Agent Task', color: 'purple'},
  RULE: {label: 'DMN Rule Task', color: 'geekblue'},
  XOR_GATEWAY: {label: 'Exclusive Gateway (XOR)', color: 'orange'},
  AND_SPLIT: {label: 'Parallel Split (AND)', color: 'gold'},
  AND_JOIN: {label: 'Parallel Join (JOIN)', color: 'gold'},
  TIMER: {label: 'Timer Event', color: 'lime'},
  EVENT_WAIT: {label: 'Message Event Wait', color: 'magenta'},
  SUBPROCESS: {label: 'Call Subprocess', color: 'default'},
  LOOP: {label: 'Loop Subprocess', color: 'processing'},
  MULTI_INSTANCE: {label: 'Multi-Instance Subprocess', color: 'processing'},
}

export function getNodeKindMeta(kind: VisualNodeKind, isEn: boolean): {label: string; color: string} {
  return isEn ? NODE_KIND_LABELS_EN[kind] : NODE_KIND_LABELS[kind]
}

function SchemaFieldsEditor({
  label,
  schema,
  editable,
  scalarOnly = false,
  onChange,
}: {
  label: string
  schema: ProcessSchemaWire
  editable: boolean
  scalarOnly?: boolean
  onChange: (next: ProcessSchemaWire) => void
}) {
  const {isEn} = useTianjiLocale()
  const rows = schemaToFieldRows(schema)
  const typeOptions: {value: SchemaFieldType; label: string}[] = scalarOnly
    ? [
      {value: 'string', label: 'string'},
      {value: 'integer', label: 'integer'},
      {value: 'boolean', label: 'boolean'},
    ]
    : [
      {value: 'string', label: 'string'},
      {value: 'integer', label: 'integer'},
      {value: 'boolean', label: 'boolean'},
      {value: 'array', label: 'array'},
      {value: 'object', label: 'object'},
    ]

  const commitRows = (nextRows: SchemaFieldRow[]) => {
    onChange(fieldRowsToSchema(nextRows, scalarOnly))
  }

  return (
    <div style={{border: '1px solid #eef2f7', borderRadius: 6, padding: 8, background: '#fafbfd'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
        <Typography.Text strong style={{fontSize: 12}}>{label}</Typography.Text>
        {editable && (
          <Button
            size="small"
            type="link"
            icon={<PlusOutlined />}
            onClick={() => commitRows([
              ...rows,
              {name: `field_${rows.length + 1}`, type: 'string', required: true},
            ])}
          >
            {isEn ? 'Add Field' : '添加字段'}
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <Typography.Text type="secondary" style={{fontSize: 12}}>
          {isEn ? 'No fields defined (empty object schema)' : '当前无字段（空对象 Schema）'}
        </Typography.Text>
      ) : (
        <Space orientation="vertical" size={6} className="full-width">
          {rows.map((row, idx) => (
            <div key={idx} style={{display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap'}}>
              <Input
                size="small"
                style={{width: 112}}
                disabled={!editable}
                placeholder={isEn ? 'Field name' : '字段名'}
                value={row.name}
                onChange={e => commitRows(rows.map((item, i) => i === idx ? {...item, name: e.target.value} : item))}
              />
              <Select
                size="small"
                style={{width: 88}}
                disabled={!editable}
                value={row.type}
                options={typeOptions}
                onChange={(type: SchemaFieldType) => commitRows(rows.map((item, i) => i === idx ? {...item, type} : item))}
              />
              <Checkbox
                disabled={!editable}
                checked={row.required}
                onChange={e => commitRows(rows.map((item, i) => i === idx ? {...item, required: e.target.checked} : item))}
              >
                <span style={{fontSize: 12}}>{isEn ? 'Required' : '必填'}</span>
              </Checkbox>
              {editable && (
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => commitRows(rows.filter((_, i) => i !== idx))}
                />
              )}
            </div>
          ))}
        </Space>
      )}
    </div>
  )
}

function MappingListEditor({
  label,
  mappings,
  editable,
  sourcePlaceholder,
  targetPlaceholder,
  sourceOptions = [],
  targetOptions = [],
  onChange,
}: {
  label: string
  mappings: readonly MappingRow[]
  editable: boolean
  sourcePlaceholder?: string
  targetPlaceholder?: string
  sourceOptions?: ReadonlyArray<{value: string; label: string}>
  targetOptions?: ReadonlyArray<{value: string; label: string}>
  onChange: (next: MappingRow[]) => void
}) {
  const {isEn} = useTianjiLocale()
  const resolvedSourcePlaceholder = sourcePlaceholder ?? (isEn ? 'Select or enter upstream variable path' : '选择或输入上游变量路径')
  const resolvedTargetPlaceholder = targetPlaceholder ?? (isEn ? 'Target field' : '目标字段')
  return (
    <div style={{border: '1px solid #eef2f7', borderRadius: 6, padding: 8, background: '#fafbfd'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
        <Typography.Text strong style={{fontSize: 12}}>{label}</Typography.Text>
        {editable && (
          <Button
            size="small"
            type="link"
            icon={<PlusOutlined />}
            onClick={() => {
              const nextTarget = targetOptions.find(opt => !mappings.some(m => m.target === opt.value))?.value
                ?? `field_${mappings.length + 1}`
              const nextSource = sourceOptions[0]?.value ?? 'input.field'
              onChange([...mappings, {target: nextTarget, source: nextSource}])
            }}
          >
            {isEn ? 'Add Mapping' : '添加映射'}
          </Button>
        )}
      </div>
      {mappings.length === 0 ? (
        <Typography.Text type="secondary" style={{fontSize: 12}}>
          {isEn ? 'No field mappings' : '暂无字段映射'}
        </Typography.Text>
      ) : (
        <Space orientation="vertical" size={6} className="full-width">
          {mappings.map((row, idx) => (
            <div key={idx} style={{display: 'flex', gap: 4, alignItems: 'center'}}>
              <AutoComplete
                size="small"
                style={{width: 112}}
                disabled={!editable}
                placeholder={resolvedTargetPlaceholder}
                value={row.target}
                options={[...targetOptions]}
                onChange={val => onChange(mappings.map((m, i) => i === idx ? {...m, target: val} : m))}
              />
              <span style={{fontSize: 12, color: '#94a3b8'}}>←</span>
              <AutoComplete
                size="small"
                style={{flex: 1, minWidth: 0}}
                disabled={!editable}
                placeholder={resolvedSourcePlaceholder}
                value={row.source}
                options={[...sourceOptions]}
                onChange={val => onChange(mappings.map((m, i) => i === idx ? {...m, source: val} : m))}
              />
              {editable && (
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => onChange(mappings.filter((_, i) => i !== idx))}
                />
              )}
            </div>
          ))}
        </Space>
      )}
    </div>
  )
}

type FlatClause = Readonly<{
  path: string
  op: ConditionOperator
  literalType: 'boolean' | 'integer' | 'string'
  literalText: string
}>

function parseConditionToClauses(condition: ConditionWire | undefined): {combinator: 'SINGLE' | 'AND' | 'OR'; clauses: FlatClause[]} {
  const decodeLeaf = (item: ConditionWire | undefined): FlatClause => {
    if (item && 'op' in item && ['EQ', 'NE', 'GT', 'GE', 'LT', 'LE'].includes(item.op) && item.args.length === 2) {
      const left = item.args[0]
      const right = item.args[1]
      const path = left && 'path' in left ? left.path : 'approved'
      const rawLit = right && 'literal' in right ? right.literal : true
      if (typeof rawLit === 'boolean') {
        return {path, op: item.op as ConditionOperator, literalType: 'boolean', literalText: String(rawLit)}
      }
      if (typeof rawLit === 'number') {
        return {path, op: item.op as ConditionOperator, literalType: 'integer', literalText: String(rawLit)}
      }
      return {path, op: item.op as ConditionOperator, literalType: 'string', literalText: String(rawLit ?? '')}
    }
    return {path: 'approved', op: 'EQ', literalType: 'boolean', literalText: 'true'}
  }

  if (condition && 'op' in condition && (condition.op === 'AND' || condition.op === 'OR') && condition.args.length >= 2) {
    return {
      combinator: condition.op,
      clauses: condition.args.map(decodeLeaf),
    }
  }
  return {combinator: 'SINGLE', clauses: [decodeLeaf(condition)]}
}

function clausesToCondition(combinator: 'SINGLE' | 'AND' | 'OR', clauses: readonly FlatClause[]): ConditionWire {
  const toLeaf = (clause: FlatClause): ConditionWire => {
    const literal: unknown = clause.literalType === 'boolean'
      ? clause.literalText === 'true'
      : clause.literalType === 'integer'
        ? (Number.isFinite(Number(clause.literalText)) ? Math.trunc(Number(clause.literalText)) : 0)
        : clause.literalText
    return {
      op: clause.op,
      args: [{path: clause.path.trim() || 'field'}, {literal}],
    }
  }
  if (combinator === 'SINGLE' || clauses.length < 2) {
    return toLeaf(clauses[0] ?? {path: 'approved', op: 'EQ', literalType: 'boolean', literalText: 'true'})
  }
  return {
    op: combinator,
    args: clauses.map(toLeaf),
  }
}

export type ConditionVariableOption = Readonly<{
  value: string
  fieldName: string
  label: string
  fieldType: SchemaFieldType
  promoteFromNodeId?: string
}>

function ConditionBuilder({
  label,
  condition,
  editable,
  variableOptions = [],
  onChange,
  onSelectVariable,
}: {
  label: string
  condition: ConditionWire | undefined
  editable: boolean
  variableOptions?: readonly ConditionVariableOption[]
  onChange: (next: ConditionWire) => void
  onSelectVariable?: (option: ConditionVariableOption, nextCondition: ConditionWire) => void
}) {
  const {isEn} = useTianjiLocale()
  const parsed = parseConditionToClauses(condition ?? defaultSimpleCondition())
  const opOptions: {value: ConditionOperator; label: string}[] = [
    {value: 'EQ', label: isEn ? 'Equals (EQ)' : '等于 (EQ)'},
    {value: 'NE', label: isEn ? 'Not equal (NE)' : '不等于 (NE)'},
    {value: 'GT', label: isEn ? 'Greater than (GT)' : '大于 (GT)'},
    {value: 'GE', label: isEn ? 'Greater/Equal (GE)' : '大于等于 (GE)'},
    {value: 'LT', label: isEn ? 'Less than (LT)' : '小于 (LT)'},
    {value: 'LE', label: isEn ? 'Less/Equal (LE)' : '小于等于 (LE)'},
  ]

  return (
    <div style={{border: '1px solid #eef2f7', borderRadius: 6, padding: 8, background: '#fafbfd'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
        <Typography.Text strong style={{fontSize: 12}}>{label}</Typography.Text>
        <Select
          size="small"
          disabled={!editable}
          style={{width: 128}}
          value={parsed.combinator}
          options={[
            {value: 'SINGLE', label: isEn ? 'Single' : '单条件'},
            {value: 'AND', label: isEn ? 'All (AND)' : '全部满足 (AND)'},
            {value: 'OR', label: isEn ? 'Any (OR)' : '任一满足 (OR)'},
          ]}
          onChange={(nextComb: 'SINGLE' | 'AND' | 'OR') => {
            const ensured = nextComb !== 'SINGLE' && parsed.clauses.length < 2
              ? [...parsed.clauses, {path: 'amount', op: 'GE' as const, literalType: 'integer' as const, literalText: '1000'}]
              : parsed.clauses.slice(0, nextComb === 'SINGLE' ? 1 : parsed.clauses.length)
            onChange(clausesToCondition(nextComb, ensured))
          }}
        />
      </div>
      <Space orientation="vertical" size={6} className="full-width">
        {parsed.clauses.map((clause, idx) => (
          <div key={idx} style={{display: 'flex', flexDirection: 'column', gap: 4, padding: 6, background: '#fff', borderRadius: 4, border: '1px solid #e2e8f0'}}>
            <div style={{display: 'flex', gap: 4}}>
              <AutoComplete
                size="small"
                style={{flex: 1, minWidth: 0}}
                disabled={!editable}
                placeholder={isEn ? 'Select upstream variable or enter field' : '选择上游变量或输入字段名'}
                value={clause.path}
                options={variableOptions.map(opt => ({value: opt.value, label: opt.label}))}
                onSelect={(selectedVal: string) => {
                  const matched = variableOptions.find(opt => opt.value === selectedVal)
                  if (!matched) return
                  const inferredType: 'boolean' | 'integer' | 'string' =
                    matched.fieldType === 'boolean' || matched.fieldType === 'integer' ? matched.fieldType : 'string'
                  const literalText = inferredType === 'boolean' ? 'true' : inferredType === 'integer' ? '0' : ''
                  const next = parsed.clauses.map((c, i) => i === idx
                    ? {...c, path: matched.fieldName, literalType: inferredType, literalText}
                    : c)
                  const nextCond = clausesToCondition(parsed.combinator, next)
                  if (onSelectVariable) {
                    onSelectVariable(matched, nextCond)
                  } else {
                    onChange(nextCond)
                  }
                }}
                onChange={(rawVal: string) => {
                  if (variableOptions.some(opt => opt.value === rawVal && opt.value !== opt.fieldName)) return
                  const next = parsed.clauses.map((c, i) => i === idx ? {...c, path: rawVal} : c)
                  onChange(clausesToCondition(parsed.combinator, next))
                }}
              />
              <Select
                size="small"
                disabled={!editable}
                style={{width: 124}}
                value={clause.op}
                options={opOptions}
                onChange={(op: ConditionOperator) => {
                  const next = parsed.clauses.map((c, i) => i === idx ? {...c, op} : c)
                  onChange(clausesToCondition(parsed.combinator, next))
                }}
              />
            </div>
            <div style={{display: 'flex', gap: 4, alignItems: 'center'}}>
              <Select
                size="small"
                disabled={!editable}
                style={{width: 92}}
                value={clause.literalType}
                options={[
                  {value: 'boolean', label: isEn ? 'Boolean' : '布尔'},
                  {value: 'integer', label: isEn ? 'Integer' : '整数'},
                  {value: 'string', label: isEn ? 'String' : '字符串'},
                ]}
                onChange={(literalType: 'boolean' | 'integer' | 'string') => {
                  const literalText = literalType === 'boolean' ? 'true' : literalType === 'integer' ? '0' : ''
                  const next = parsed.clauses.map((c, i) => i === idx ? {...c, literalType, literalText} : c)
                  onChange(clausesToCondition(parsed.combinator, next))
                }}
              />
              {clause.literalType === 'boolean' ? (
                <Select
                  size="small"
                  disabled={!editable}
                  style={{flex: 1}}
                  value={clause.literalText === 'false' ? 'false' : 'true'}
                  options={[{value: 'true', label: 'true'}, {value: 'false', label: 'false'}]}
                  onChange={(literalText: string) => {
                    const next = parsed.clauses.map((c, i) => i === idx ? {...c, literalText} : c)
                    onChange(clausesToCondition(parsed.combinator, next))
                  }}
                />
              ) : (
                <Input
                  size="small"
                  disabled={!editable}
                  style={{flex: 1}}
                  placeholder={isEn ? 'Comparison value' : '比较值'}
                  value={clause.literalText}
                  onChange={e => {
                    const next = parsed.clauses.map((c, i) => i === idx ? {...c, literalText: e.target.value} : c)
                    onChange(clausesToCondition(parsed.combinator, next))
                  }}
                />
              )}
              {editable && parsed.combinator !== 'SINGLE' && parsed.clauses.length > 2 && (
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => onChange(clausesToCondition(parsed.combinator, parsed.clauses.filter((_, i) => i !== idx)))}
                />
              )}
            </div>
          </div>
        ))}
        {editable && parsed.combinator !== 'SINGLE' && (
          <Button
            size="small"
            type="dashed"
            icon={<PlusOutlined />}
            onClick={() => onChange(clausesToCondition(parsed.combinator, [
              ...parsed.clauses,
              {path: 'field', op: 'EQ', literalType: 'string', literalText: 'OK'},
            ]))}
          >
            {isEn ? 'Add Clause' : '添加子条件'}
          </Button>
        )}
      </Space>
    </div>
  )
}

function MergeRulesEditor({
  merges,
  editable,
  onChange,
}: {
  merges: readonly MergeWire[]
  editable: boolean
  onChange: (next: MergeWire[]) => void
}) {
  const {isEn} = useTianjiLocale()
  return (
    <div style={{border: '1px solid #eef2f7', borderRadius: 6, padding: 8, background: '#fafbfd'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
        <Typography.Text strong style={{fontSize: 12}}>{isEn ? 'Branch Merge Rules (Merge)' : '分支结果归并规则 (Merge)'}</Typography.Text>
        {editable && (
          <Button
            size="small"
            type="link"
            icon={<PlusOutlined />}
            onClick={() => onChange([...merges, {target: `merged_${merges.length + 1}`, sourceNodeIds: ['node_1'], reducer: 'ALL'}])}
          >
            {isEn ? 'Add Merge Rule' : '添加归并项'}
          </Button>
        )}
      </div>
      <Space orientation="vertical" size={6} className="full-width">
        {merges.map((m, idx) => (
          <div key={idx} style={{padding: 6, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 4}}>
            <Space orientation="vertical" size={4} className="full-width">
              <div style={{display: 'flex', gap: 4}}>
                <Input
                  size="small"
                  disabled={!editable}
                  placeholder={isEn ? 'Output field target' : '输出字段 target'}
                  value={m.target}
                  onChange={e => onChange(merges.map((item, i) => i === idx ? {...item, target: e.target.value} : item))}
                />
                <Select
                  size="small"
                  disabled={!editable}
                  style={{width: 136}}
                  value={m.reducer}
                  options={[
                    {value: 'EXCLUSIVE', label: 'EXCLUSIVE'},
                    {value: 'COLLECT_INDEXED', label: 'COLLECT_INDEXED'},
                    {value: 'ALL', label: isEn ? 'ALL (All true)' : 'ALL (全真)'},
                    {value: 'ANY', label: isEn ? 'ANY (Any true)' : 'ANY (任真)'},
                    {value: 'SUM', label: isEn ? 'SUM (Sum)' : 'SUM (求和)'},
                  ]}
                  onChange={(reducer: MergeWire['reducer']) =>
                    onChange(merges.map((item, i) => i === idx ? {...item, reducer} : item))}
                />
                {editable && merges.length > 1 && (
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => onChange(merges.filter((_, i) => i !== idx))}
                  />
                )}
              </div>
              <Input
                size="small"
                disabled={!editable}
                placeholder={isEn ? 'Source node IDs (comma-separated)' : '来源节点 ID（多个用逗号分隔）'}
                value={m.sourceNodeIds.join(',')}
                onChange={e => {
                  const ids = e.target.value.split(',').map(s => s.trim()).filter(Boolean)
                  onChange(merges.map((item, i) => i === idx ? {...item, sourceNodeIds: ids.length ? ids : ['node_1']} : item))
                }}
              />
            </Space>
          </div>
        ))}
      </Space>
    </div>
  )
}

export function ProcessInspectorPanel({
  document,
  allModels,
  selectedNodeId,
  selectedEdgeId,
  editable,
  tenant,
  onChangeDocument,
  onDeleteNode,
  onRenameNode,
  onDeleteEdge,
}: {
  document: VisualProcessDocument
  allModels: readonly DraftModelSourceVO[]
  selectedNodeId?: string
  selectedEdgeId?: string
  editable: boolean
  tenant?: string
  onChangeDocument: (next: VisualProcessDocument) => void
  onDeleteNode: (nodeId: string) => void
  onRenameNode: (oldId: string, newId: string) => void
  onDeleteEdge: (edgeId: string) => void
}) {
  const {isEn} = useTianjiLocale()
  const selectedNode = selectedNodeId ? document.nodes.find(n => n.id === selectedNodeId) : undefined
  const selectedEdge = !selectedNode && selectedEdgeId ? document.edges.find(e => e.id === selectedEdgeId) : undefined
  const dmnModels = allModels.filter(m => m.type === 'DMN' && m.definitionKey.trim())
  const childBpmnModels = allModels.filter(m => m.type === 'BPMN' && m.definitionKey.trim() && m.definitionKey !== document.definitionKey)

  const [siAgentCache, setSiAgentCache] = useState<{tenant?: string; items: readonly SiAgentSummary[]}>({items: []})
  const siAgents = siAgentCache.tenant === tenant ? siAgentCache.items : []
  const siAgentsLoading = Boolean(
    tenant && selectedNode?.kind === 'AGENT' && typeof agentApi.listSiAgents === 'function' && siAgentCache.tenant !== tenant,
  )

  useEffect(() => {
    if (!tenant || selectedNode?.kind !== 'AGENT' || typeof agentApi.listSiAgents !== 'function') return
    if (siAgentCache.tenant === tenant) return
    const controller = new AbortController()
    void agentApi.listSiAgents(tenant, controller.signal).then(items => {
      if (!controller.signal.aborted) setSiAgentCache({tenant, items})
    }).catch(() => {
      if (!controller.signal.aborted) setSiAgentCache({tenant, items: []})
    })
    return () => controller.abort()
  }, [tenant, selectedNode?.kind, siAgentCache.tenant])

  const globalInputFields = schemaToFieldRows(document.inputSchema)
  const globalOutputFields = schemaToFieldRows(document.outputSchema)

  const upstreamNodesOf = (targetId: string): DesignerNodeModel[] => {
    const visited = new Set<string>()
    const queue = [targetId]
    while (queue.length > 0) {
      const cur = queue.shift()!
      for (const e of document.edges) {
        if (e.target === cur && !visited.has(e.source) && e.source !== targetId) {
          visited.add(e.source)
          queue.push(e.source)
        }
      }
    }
    return document.nodes.filter(n => visited.has(n.id) && n.binding)
  }

  const buildInputMappingSourceOptions = (nodeId: string) => {
    const opts: {value: string; label: string}[] = []
    for (const f of globalInputFields) {
      opts.push({value: `input.${f.name}`, label: isEn ? `input.${f.name} (Global Input · ${f.type})` : `input.${f.name} (全局输入 · ${f.type})`})
    }
    for (const up of upstreamNodesOf(nodeId)) {
      const outFields = schemaToFieldRows(up.binding!.outputSchema)
      for (const f of outFields) {
        opts.push({
          value: `nodes.${up.id}.output.${f.name}`,
          label: `nodes.${up.id}.output.${f.name} (${up.name} · ${f.type})`,
        })
      }
    }
    return opts
  }

  const buildOutputMappingSourceOptions = (node: DesignerNodeModel) => {
    const opts: {value: string; label: string}[] = []
    if (node.binding) {
      for (const f of schemaToFieldRows(node.binding.outputSchema)) {
        opts.push({
          value: `nodes.${node.id}.output.${f.name}`,
          label: isEn ? `nodes.${node.id}.output.${f.name} (Node Output · ${f.type})` : `nodes.${node.id}.output.${f.name} (本节点输出 · ${f.type})`,
        })
      }
    }
    for (const f of globalInputFields) {
      opts.push({value: `input.${f.name}`, label: isEn ? `input.${f.name} (Global Input · ${f.type})` : `input.${f.name} (全局输入 · ${f.type})`})
    }
    return opts
  }

  const buildConditionVariableOptions = (gatewayNodeId: string): ConditionVariableOption[] => {
    const opts: ConditionVariableOption[] = []
    const seenBare = new Set<string>()
    for (const f of globalInputFields) {
      seenBare.add(f.name)
      opts.push({
        value: f.name,
        fieldName: f.name,
        fieldType: f.type,
        label: isEn ? `${f.name} (Global Input · ${f.type})` : `${f.name} (全局输入 · ${f.type})`,
      })
    }
    for (const f of globalOutputFields) {
      if (seenBare.has(f.name)) continue
      seenBare.add(f.name)
      opts.push({
        value: f.name,
        fieldName: f.name,
        fieldType: f.type,
        label: isEn ? `${f.name} (Process Scope · ${f.type})` : `${f.name} (流程作用域 · ${f.type})`,
      })
    }
    for (const up of upstreamNodesOf(gatewayNodeId)) {
      for (const f of schemaToFieldRows(up.binding!.outputSchema)) {
        const alreadyMapped = up.binding!.outputMapping.some(m => m.target === f.name)
          && globalOutputFields.some(gf => gf.name === f.name)
        if (alreadyMapped) continue
        opts.push({
          value: `${up.id}::${f.name}`,
          fieldName: f.name,
          fieldType: f.type,
          promoteFromNodeId: up.id,
          label: isEn
            ? `${f.name} (From "${up.name}" output · auto-writes to scope)`
            : `${f.name} (来自“${up.name}”输出 · 选中自动写回作用域)`,
        })
      }
    }
    return opts
  }

  const updateNode = (nodeId: string, updater: (node: DesignerNodeModel) => DesignerNodeModel) => {
    onChangeDocument({
      ...document,
      nodes: document.nodes.map(n => (n.id === nodeId ? updater(n) : n)),
    })
  }

  const updateNodeBinding = (nodeId: string, updater: (binding: NodeBindingWire) => NodeBindingWire) => {
    updateNode(nodeId, node => (node.binding ? {...node, binding: updater(node.binding)} : node))
  }

  const updateEdge = (edgeId: string, updater: (edge: DesignerEdgeModel) => DesignerEdgeModel) => {
    onChangeDocument({
      ...document,
      edges: document.edges.map(e => (e.id === edgeId ? updater(e) : e)),
    })
  }

  if (selectedNode) {
    const meta = getNodeKindMeta(selectedNode.kind, isEn)
    const outgoingEdges = document.edges.filter(e => e.source === selectedNode.id)
    const binding = selectedNode.binding

    return (
      <div className="visual-designer-inspector" aria-label={isEn ? 'Node inspector panel' : '节点属性面板'}>
        <div style={{padding: '10px 12px', borderBottom: '1px solid #eef2f7', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <Space size={6}>
            <Typography.Text strong>{isEn ? 'Node Properties' : '节点属性'}</Typography.Text>
            <Tag color={meta.color} style={{margin: 0}}>{meta.label}</Tag>
          </Space>
          {editable && selectedNode.kind !== 'START' && selectedNode.kind !== 'END' && (
            <Button
              size="small"
              danger
              type="text"
              icon={<DeleteOutlined />}
              aria-label={isEn ? `Delete node ${selectedNode.id}` : `删除节点 ${selectedNode.id}`}
              onClick={() => onDeleteNode(selectedNode.id)}
            >
              {isEn ? 'Delete' : '删除'}
            </Button>
          )}
        </div>

        <div className="visual-designer-inspector__body">
          <Space orientation="vertical" size="small" className="full-width">
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Node ID' : '节点标识 (ID)'}</Typography.Text>
              <Input
                size="small"
                aria-label={isEn ? 'Selected node ID' : '选中节点标识'}
                disabled={!editable}
                value={selectedNode.id}
                onChange={e => onRenameNode(selectedNode.id, e.target.value)}
              />
            </div>
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Display Name' : '节点显示名称'}</Typography.Text>
              <Input
                size="small"
                aria-label={isEn ? 'Selected node name' : '选中节点名称'}
                disabled={!editable}
                value={selectedNode.name}
                onChange={e => updateNode(selectedNode.id, n => ({...n, name: e.target.value}))}
              />
            </div>

            {selectedNode.kind === 'START' && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <SchemaFieldsEditor
                  label={isEn ? 'Process Start Input Fields (Global inputSchema)' : '流程启动输入字段 (全局 inputSchema)'}
                  schema={document.inputSchema}
                  editable={editable}
                  onChange={inputSchema => onChangeDocument({...document, inputSchema})}
                />
                <Typography.Text type="secondary" style={{fontSize: 11}}>
                  {isEn
                    ? 'Fields defined here can be referenced in downstream nodes and gateway conditions. Click the empty canvas to configure global outputs and event routes.'
                    : '此处定义的输入字段可在任意下游节点与网关条件中直接下拉引用。点击画布空白处可继续配置全局输出与事件路由。'}
                </Typography.Text>
              </>
            )}

            {selectedNode.kind === 'XOR_GATEWAY' && outgoingEdges.length > 1 && (
              <div>
                <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Default Branch Flow' : '默认分支连线 (Default Flow)'}</Typography.Text>
                <Select
                  size="small"
                  className="full-width"
                  disabled={!editable}
                  value={selectedNode.defaultEdgeId ?? outgoingEdges[outgoingEdges.length - 1].id}
                  options={outgoingEdges.map(e => ({
                    value: e.id,
                    label: `${e.name || e.id} → ${e.target}`,
                  }))}
                  onChange={(defaultEdgeId: string) =>
                    updateNode(selectedNode.id, n => ({...n, defaultEdgeId}))}
                />
                <Typography.Text type="secondary" style={{fontSize: 11}}>
                  {isEn
                    ? 'Click any non-default outgoing edge on the canvas to configure branch conditions visually.'
                    : '点击画布上的非默认分支连线可可视化配置分支条件。'}
                </Typography.Text>
              </div>
            )}

            {selectedNode.kind === 'TIMER' && (
              <div>
                <Typography.Text type="secondary" style={{fontSize: 12}}>
                  {isEn ? 'Wait Duration (ISO-8601 Duration, max 30 days)' : '等待时长 (ISO-8601 Duration，最长 30 天)'}
                </Typography.Text>
                <Space.Compact className="full-width">
                  <Input
                    size="small"
                    aria-label={isEn ? 'Timer wait duration' : '定时等待时长'}
                    disabled={!editable}
                    value={selectedNode.timerDuration ?? 'PT30S'}
                    onChange={e => updateNode(selectedNode.id, n => ({...n, timerDuration: e.target.value}))}
                  />
                  <Select
                    size="small"
                    disabled={!editable}
                    style={{width: 110}}
                    value={selectedNode.timerDuration ?? 'PT30S'}
                    options={[
                      {value: 'PT10S', label: isEn ? '10s' : '10 秒'},
                      {value: 'PT30S', label: isEn ? '30s' : '30 秒'},
                      {value: 'PT1M', label: isEn ? '1m' : '1 分钟'},
                      {value: 'PT5M', label: isEn ? '5m' : '5 分钟'},
                      {value: 'PT1H', label: isEn ? '1h' : '1 小时'},
                      {value: 'P1D', label: isEn ? '1d' : '1 天'},
                    ]}
                    onChange={(dur: string) => updateNode(selectedNode.id, n => ({...n, timerDuration: dur}))}
                  />
                </Space.Compact>
              </div>
            )}

            {selectedNode.kind === 'EVENT_WAIT' && (
              <>
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Message Reference (messageRef)' : '消息定义标识 (messageRef)'}</Typography.Text>
                  <Input
                    size="small"
                    disabled={!editable}
                    value={selectedNode.messageRef ?? `msg_${selectedNode.id}`}
                    onChange={e => updateNode(selectedNode.id, n => ({...n, messageRef: e.target.value}))}
                  />
                </div>
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Message Signal Name (messageName)' : '消息信号名称 (messageName)'}</Typography.Text>
                  <Input
                    size="small"
                    disabled={!editable}
                    value={selectedNode.messageName ?? `signal_${selectedNode.id}`}
                    onChange={e => updateNode(selectedNode.id, n => ({...n, messageName: e.target.value}))}
                  />
                </div>
              </>
            )}

            {selectedNode.kind === 'HUMAN' && binding?.human && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Candidate Binding Ref (candidateBindingRef)' : '候选处理人绑定引用 (candidateBindingRef)'}</Typography.Text>
                  <Input
                    size="small"
                    aria-label={isEn ? 'Candidate binding reference' : '候选处理人绑定引用'}
                    disabled={!editable}
                    value={binding.human.candidateBindingRef}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      human: {...b.human!, candidateBindingRef: e.target.value},
                    }))}
                  />
                </div>
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Due After (dueAfter, must be <= node timeout)' : '任务到期时长 (dueAfter，需 ≤ 节点总超时)'}</Typography.Text>
                  <Input
                    size="small"
                    disabled={!editable}
                    value={binding.human.dueAfter}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      human: {...b.human!, dueAfter: e.target.value},
                    }))}
                  />
                </div>
                <SchemaFieldsEditor
                  label={isEn ? 'Human Approval Form Schema (Scalar only)' : '人工审批提交表单结构 (仅支持标量)'}
                  schema={binding.human.resultSchema}
                  editable={editable}
                  scalarOnly
                  onChange={resultSchema => updateNodeBinding(selectedNode.id, b => ({
                    ...b,
                    outputSchema: resultSchema,
                    human: {...b.human!, resultSchema},
                  }))}
                />
              </>
            )}

            {selectedNode.kind === 'SERVICE' && binding?.service && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Worker Capability Key (capabilityKey)' : 'Worker 服务能力标识 (capabilityKey)'}</Typography.Text>
                  <Input
                    size="small"
                    aria-label={isEn ? 'Service capability key' : '服务能力标识'}
                    disabled={!editable}
                    value={binding.service.capabilityKey}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      service: {...b.service!, capabilityKey: e.target.value},
                    }))}
                  />
                </div>
                <div style={{display: 'flex', gap: 8}}>
                  <div style={{width: 96}}>
                    <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Version' : '能力版本'}</Typography.Text>
                    <InputNumber
                      size="small"
                      min={1}
                      className="full-width"
                      disabled={!editable}
                      value={binding.service.version}
                      onChange={v => updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        service: {...b.service!, version: Number(v) || 1},
                      }))}
                    />
                  </div>
                  <div style={{flex: 1}}>
                    <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Side-Effect Safety' : '副作用安全级别'}</Typography.Text>
                    <Select
                      size="small"
                      className="full-width"
                      disabled={!editable}
                      value={normalizeServiceEffectMode(binding.service.effectMode)}
                      options={[
                        {value: 'READ_ONLY', label: isEn ? 'Read Only (READ_ONLY)' : '只读查询 (READ_ONLY)'},
                        {value: 'EXTERNAL_IDEMPOTENT', label: isEn ? 'External Idempotent (EXTERNAL_IDEMPOTENT)' : '外部幂等写入 (EXTERNAL_IDEMPOTENT)'},
                        {value: 'TRANSACTIONAL_RECEIPT', label: isEn ? 'Transactional Receipt (TRANSACTIONAL_RECEIPT)' : '事务回执写入 (TRANSACTIONAL_RECEIPT)'},
                      ]}
                      onChange={effectMode => updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        service: {...b.service!, effectMode},
                      }))}
                    />
                  </div>
                </div>
                <div>
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                    <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Input/Output Schema SHA-256' : '输入/输出结构 SHA-256'}</Typography.Text>
                    {editable && (
                      <Button
                        type="link"
                        size="small"
                        icon={<CalculatorOutlined />}
                        onClick={() => {
                          void Promise.all([
                            computeSchemaSha256(binding.inputSchema),
                            computeSchemaSha256(binding.outputSchema),
                          ]).then(([inSha, outSha]) => {
                            updateNodeBinding(selectedNode.id, b => ({
                              ...b,
                              service: {...b.service!, inputSchemaSha256: inSha, outputSchemaSha256: outSha},
                            }))
                          })
                        }}
                      >
                        {isEn ? 'Compute from Schema' : '按当前结构计算'}
                      </Button>
                    )}
                  </div>
                  <Input
                    size="small"
                    style={{marginBottom: 4}}
                    disabled={!editable}
                    placeholder="inputSchemaSha256"
                    value={binding.service.inputSchemaSha256}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      service: {...b.service!, inputSchemaSha256: e.target.value},
                    }))}
                  />
                  <Input
                    size="small"
                    disabled={!editable}
                    placeholder="outputSchemaSha256"
                    value={binding.service.outputSchemaSha256}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      service: {...b.service!, outputSchemaSha256: e.target.value},
                    }))}
                  />
                </div>
              </>
            )}

            {selectedNode.kind === 'AGENT' && binding?.agent && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>
                    {isEn ? 'Select Tianshu Published Agent (auto-fills version & digest)' : '选择天枢已发布 Agent（自动填充版本与摘要）'}
                  </Typography.Text>
                  <Select
                    size="small"
                    className="full-width"
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    disabled={!editable}
                    loading={siAgentsLoading}
                    placeholder={siAgents.length > 0
                      ? (isEn ? 'Select an Agent from Tianshu SI catalog' : '从天枢 SI 目录选择 Agent')
                      : (isEn ? 'No Tianshu published Agents loaded; enter manually' : '暂无可加载的天枢已发布 Agent，可手动输入')}
                    value={siAgents.some(a => a.resourceKey === binding.agent!.defaultTemplate.key)
                      ? binding.agent.defaultTemplate.key
                      : undefined}
                    options={siAgents.map(a => ({
                      value: a.resourceKey,
                      label: `${a.displayName} (${a.resourceKey} · v${a.version} · ${a.modelKey})`,
                    }))}
                    onChange={(selectedKey: string | undefined) => {
                      if (!selectedKey) return
                      const picked = siAgents.find(a => a.resourceKey === selectedKey)
                      if (!picked) return
                      const nextTpl = {
                        key: picked.resourceKey,
                        version: picked.version,
                        contentSha256: picked.contentSha256,
                      }
                      updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        agent: {...b.agent!, defaultTemplate: nextTpl, allowedTemplates: [nextTpl]},
                      }))
                    }}
                  />
                </div>
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Agent Template Key (defaultTemplate.key)' : 'Agent 模板标识 (defaultTemplate.key)'}</Typography.Text>
                  <Input
                    size="small"
                    aria-label={isEn ? 'Agent template key' : 'Agent 模板标识'}
                    disabled={!editable}
                    value={binding.agent.defaultTemplate.key}
                    onChange={e => {
                      const nextTpl = {...binding.agent!.defaultTemplate, key: e.target.value}
                      updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        agent: {...b.agent!, defaultTemplate: nextTpl, allowedTemplates: [nextTpl]},
                      }))
                    }}
                  />
                </div>
                <div style={{display: 'flex', gap: 8}}>
                  <div style={{width: 90}}>
                    <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Version' : '模板版本'}</Typography.Text>
                    <InputNumber
                      size="small"
                      min={1}
                      className="full-width"
                      disabled={!editable}
                      value={binding.agent.defaultTemplate.version}
                      onChange={v => {
                        const nextTpl = {...binding.agent!.defaultTemplate, version: Number(v) || 1}
                        updateNodeBinding(selectedNode.id, b => ({
                          ...b,
                          agent: {...b.agent!, defaultTemplate: nextTpl, allowedTemplates: [nextTpl]},
                        }))
                      }}
                    />
                  </div>
                  <div style={{flex: 1}}>
                    <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Template Content Digest (SHA-256)' : '模板内容摘要 (SHA-256)'}</Typography.Text>
                    <Input
                      size="small"
                      disabled={!editable}
                      value={binding.agent.defaultTemplate.contentSha256}
                      onChange={e => {
                        const nextTpl = {...binding.agent!.defaultTemplate, contentSha256: e.target.value}
                        updateNodeBinding(selectedNode.id, b => ({
                          ...b,
                          agent: {...b.agent!, defaultTemplate: nextTpl, allowedTemplates: [nextTpl]},
                        }))
                      }}
                    />
                  </div>
                </div>
                <SchemaFieldsEditor
                  label={isEn ? 'Agent Parameter Schema (parameterSchema)' : 'Agent 参数结构 (parameterSchema)'}
                  schema={binding.agent.parameterSchema}
                  editable={editable}
                  scalarOnly
                  onChange={parameterSchema => updateNodeBinding(selectedNode.id, b => ({
                    ...b,
                    agent: {...b.agent!, parameterSchema, parameterDefaults: {}, overridableParameters: []},
                  }))}
                />
              </>
            )}

            {selectedNode.kind === 'RULE' && binding?.rule && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Linked Draft DMN Decision Table' : '关联草稿内 DMN 决策表'}</Typography.Text>
                  {dmnModels.length > 0 ? (
                    <Select
                      size="small"
                      className="full-width"
                      disabled={!editable}
                      value={binding.rule.definitionKey}
                      options={dmnModels.map(m => ({value: m.definitionKey, label: `DMN: ${m.definitionKey}`}))}
                      onChange={(dmnKey: string) => {
                        const targetDmn = dmnModels.find(m => m.definitionKey === dmnKey)
                        if (targetDmn) {
                          void sha256HexUtf8(targetDmn.xml).then(digest => {
                            updateNodeBinding(selectedNode.id, b => ({
                              ...b,
                              rule: {...b.rule!, definitionKey: dmnKey, modelSha256: digest},
                            }))
                          })
                        }
                      }}
                    />
                  ) : (
                    <Input
                      size="small"
                      disabled={!editable}
                      placeholder={isEn ? 'Switch to the DMN tab above to create a DMN model first' : '请先在顶部切换到 DMN 决策表页签新建 DMN 模型'}
                      value={binding.rule.definitionKey}
                      onChange={e => updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        rule: {...b.rule!, definitionKey: e.target.value},
                      }))}
                    />
                  )}
                </div>
                <div>
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                    <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'DMN Model Digest (modelSha256)' : 'DMN 模型摘要 (modelSha256)'}</Typography.Text>
                    {editable && dmnModels.some(m => m.definitionKey === binding.rule!.definitionKey) && (
                      <Button
                        type="link"
                        size="small"
                        icon={<CalculatorOutlined />}
                        onClick={() => {
                          const targetDmn = dmnModels.find(m => m.definitionKey === binding.rule!.definitionKey)
                          if (targetDmn) {
                            void sha256HexUtf8(targetDmn.xml).then(digest => {
                              updateNodeBinding(selectedNode.id, b => ({
                                ...b,
                                rule: {...b.rule!, modelSha256: digest},
                              }))
                            })
                          }
                        }}
                      >
                        {isEn ? 'Sync Latest DMN Digest' : '同步最新 DMN 摘要'}
                      </Button>
                    )}
                  </div>
                  <Input
                    size="small"
                    disabled={!editable}
                    value={binding.rule.modelSha256}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      rule: {...b.rule!, modelSha256: e.target.value},
                    }))}
                  />
                </div>
                <MappingListEditor
                  label={isEn ? 'DMN Input Mapping (DMN Variable <- input.xxx)' : 'DMN 规则入参映射 (DMN 输入变量 ← input.xxx)'}
                  mappings={binding.rule.inputMapping}
                  editable={editable}
                  targetPlaceholder={isEn ? 'DMN variable' : 'DMN 变量'}
                  sourcePlaceholder={isEn ? 'input.fieldName' : 'input.字段名'}
                  onChange={inputMapping => updateNodeBinding(selectedNode.id, b => ({
                    ...b,
                    rule: {...b.rule!, inputMapping},
                  }))}
                />
                <MappingListEditor
                  label={isEn ? 'DMN Output Mapping (Node Field <- scope.dmnOutput)' : 'DMN 规则出参映射 (节点输出字段 ← scope.DMN输出)'}
                  mappings={binding.rule.outputMapping}
                  editable={editable}
                  targetPlaceholder={isEn ? 'Node output field' : '节点输出字段'}
                  sourcePlaceholder={isEn ? 'scope.dmnOutput' : 'scope.DMN输出名'}
                  onChange={outputMapping => updateNodeBinding(selectedNode.id, b => ({
                    ...b,
                    rule: {...b.rule!, outputMapping},
                  }))}
                />
              </>
            )}

            {selectedNode.kind === 'SUBPROCESS' && binding?.control && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Called Subprocess Key (calledElement)' : '调用子流程定义标识 (calledElement)'}</Typography.Text>
                  {childBpmnModels.length > 0 ? (
                    <Select
                      size="small"
                      className="full-width"
                      disabled={!editable}
                      value={(binding.control as SubprocessControlWire).definitionKey}
                      options={childBpmnModels.map(m => ({value: m.definitionKey, label: m.definitionKey}))}
                      onChange={(subKey: string) => {
                        const target = childBpmnModels.find(m => m.definitionKey === subKey)
                        if (target) {
                          void sha256HexUtf8(target.xml).then(digest => {
                            updateNode(selectedNode.id, n => ({
                              ...n,
                              calledElement: subKey,
                              binding: {...n.binding!, control: {definitionKey: subKey, modelSha256: digest}},
                            }))
                          })
                        }
                      }}
                    />
                  ) : (
                    <Input
                      size="small"
                      disabled={!editable}
                      value={(binding.control as SubprocessControlWire).definitionKey}
                      onChange={e => updateNode(selectedNode.id, n => ({
                        ...n,
                        calledElement: e.target.value,
                        binding: {
                          ...n.binding!,
                          control: {...(n.binding!.control as SubprocessControlWire), definitionKey: e.target.value},
                        },
                      }))}
                    />
                  )}
                </div>
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Subprocess XML SHA-256' : '子流程 XML SHA-256'}</Typography.Text>
                  <Input
                    size="small"
                    disabled={!editable}
                    value={(binding.control as SubprocessControlWire).modelSha256}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      control: {...(b.control as SubprocessControlWire), modelSha256: e.target.value},
                    }))}
                  />
                </div>
              </>
            )}

            {selectedNode.kind === 'AND_JOIN' && binding?.merge && (
              <MergeRulesEditor
                merges={binding.merge}
                editable={editable}
                onChange={merge => updateNodeBinding(selectedNode.id, b => ({...b, merge}))}
              />
            )}

            {selectedNode.kind === 'LOOP' && binding?.control && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Max Iterations (1 ~ 1000)' : '最大循环次数 (1 ~ 1000)'}</Typography.Text>
                  <InputNumber
                    size="small"
                    min={1}
                    max={1000}
                    className="full-width"
                    disabled={!editable}
                    value={(binding.control as LoopControlWire).maxIterations}
                    onChange={v => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      control: {...(b.control as LoopControlWire), maxIterations: Number(v) || 1},
                    }))}
                  />
                </div>
                <ConditionBuilder
                  label={isEn ? 'Continue Loop Condition' : '继续循环条件'}
                  condition={(binding.control as LoopControlWire).condition}
                  editable={editable}
                  onChange={condition => updateNodeBinding(selectedNode.id, b => ({
                    ...b,
                    control: {...(b.control as LoopControlWire), condition},
                  }))}
                />
              </>
            )}

            {selectedNode.kind === 'MULTI_INSTANCE' && binding?.control && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div>
                  <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Collection Source Path (itemsSource)' : '集合数据来源路径 (itemsSource)'}</Typography.Text>
                  <Input
                    size="small"
                    disabled={!editable}
                    value={(binding.control as MultiInstanceControlWire).itemsSource}
                    onChange={e => updateNodeBinding(selectedNode.id, b => ({
                      ...b,
                      control: {...(b.control as MultiInstanceControlWire), itemsSource: e.target.value},
                    }))}
                  />
                </div>
                <div style={{display: 'flex', gap: 12, alignItems: 'center'}}>
                  <div>
                    <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>{isEn ? 'Max Items' : '最大实例数'}</Typography.Text>
                    <InputNumber
                      size="small"
                      min={1}
                      max={256}
                      disabled={!editable}
                      value={(binding.control as MultiInstanceControlWire).maxItems}
                      onChange={v => updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        control: {...(b.control as MultiInstanceControlWire), maxItems: Number(v) || 10},
                      }))}
                    />
                  </div>
                  <div>
                    <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>{isEn ? 'Sequential' : '顺序逐个执行'}</Typography.Text>
                    <Switch
                      size="small"
                      disabled={!editable}
                      checked={(binding.control as MultiInstanceControlWire).sequential}
                      onChange={sequential => updateNodeBinding(selectedNode.id, b => ({
                        ...b,
                        control: {...(b.control as MultiInstanceControlWire), sequential},
                      }))}
                    />
                  </div>
                </div>
                {binding.merge && (
                  <MergeRulesEditor
                    merges={binding.merge}
                    editable={editable}
                    onChange={merge => updateNodeBinding(selectedNode.id, b => ({...b, merge}))}
                  />
                )}
              </>
            )}

            {binding && (
              <Collapse
                size="small"
                items={[
                  {
                    key: 'io',
                    label: isEn ? 'Node I/O Schemas & Mappings' : '节点输入/输出结构与字段映射',
                    children: (
                      <Space orientation="vertical" size="small" className="full-width">
                        <SchemaFieldsEditor
                          label={isEn ? 'Node Input Schema (inputSchema)' : '节点输入结构 (inputSchema)'}
                          schema={binding.inputSchema}
                          editable={editable}
                          onChange={inputSchema => updateNodeBinding(selectedNode.id, b => ({...b, inputSchema}))}
                        />
                        {selectedNode.kind !== 'HUMAN' && (
                          <SchemaFieldsEditor
                            label={isEn ? 'Node Output Schema (outputSchema)' : '节点输出结构 (outputSchema)'}
                            schema={binding.outputSchema}
                            editable={editable}
                            onChange={outputSchema => updateNodeBinding(selectedNode.id, b => ({...b, outputSchema}))}
                          />
                        )}
                        <MappingListEditor
                          label={isEn ? 'Node Input Mapping (inputMapping)' : '节点入参映射 (inputMapping)'}
                          mappings={binding.inputMapping}
                          editable={editable}
                          targetOptions={schemaToFieldRows(binding.inputSchema).map(f => ({
                            value: f.name,
                            label: `${f.name} (${f.type})`,
                          }))}
                          sourceOptions={buildInputMappingSourceOptions(selectedNode.id)}
                          onChange={inputMapping => updateNodeBinding(selectedNode.id, b => ({...b, inputMapping}))}
                        />
                        <MappingListEditor
                          label={isEn ? 'Process Output Mapping (outputMapping)' : '写回流程输出映射 (outputMapping)'}
                          mappings={binding.outputMapping}
                          editable={editable}
                          sourcePlaceholder={isEn ? `nodes.${selectedNode.id}.output.field` : `nodes.${selectedNode.id}.output.字段`}
                          targetOptions={globalOutputFields.map(f => ({
                            value: f.name,
                            label: isEn ? `${f.name} (Global Output · ${f.type})` : `${f.name} (全局输出 · ${f.type})`,
                          }))}
                          sourceOptions={buildOutputMappingSourceOptions(selectedNode)}
                          onChange={outputMapping => updateNodeBinding(selectedNode.id, b => ({...b, outputMapping}))}
                        />
                      </Space>
                    ),
                  },
                  {
                    key: 'policy',
                    label: isEn ? 'Timeouts & Failure Policy (NodePolicy)' : '超时与失败重试策略 (NodePolicy)',
                    children: (
                      <Space orientation="vertical" size="small" className="full-width">
                        <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6}}>
                          <div>
                            <Typography.Text type="secondary" style={{fontSize: 11}}>{isEn ? 'Node Timeout' : '节点总超时'}</Typography.Text>
                            <Input
                              size="small"
                              disabled={!editable}
                              value={binding.policy.nodeTimeout}
                              onChange={e => updateNodeBinding(selectedNode.id, b => ({
                                ...b,
                                policy: {...b.policy, nodeTimeout: e.target.value},
                              }))}
                            />
                          </div>
                          <div>
                            <Typography.Text type="secondary" style={{fontSize: 11}}>{isEn ? 'Attempt Timeout' : '单次超时'}</Typography.Text>
                            <Input
                              size="small"
                              disabled={!editable}
                              value={binding.policy.attemptTimeout}
                              onChange={e => updateNodeBinding(selectedNode.id, b => ({
                                ...b,
                                policy: {...b.policy, attemptTimeout: e.target.value},
                              }))}
                            />
                          </div>
                          <div>
                            <Typography.Text type="secondary" style={{fontSize: 11}}>{isEn ? 'Dispatch Timeout' : '派发超时'}</Typography.Text>
                            <Input
                              size="small"
                              disabled={!editable}
                              value={binding.policy.dispatchTimeout}
                              onChange={e => updateNodeBinding(selectedNode.id, b => ({
                                ...b,
                                policy: {...b.policy, dispatchTimeout: e.target.value},
                              }))}
                            />
                          </div>
                        </div>
                        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6}}>
                          <div>
                            <Typography.Text type="secondary" style={{fontSize: 11}}>{isEn ? 'Max Attempts (1~10)' : '最大尝试次数 (1~10)'}</Typography.Text>
                            <InputNumber
                              size="small"
                              min={1}
                              max={10}
                              className="full-width"
                              disabled={!editable}
                              value={binding.policy.retry.maxAttempts}
                              onChange={v => updateNodeBinding(selectedNode.id, b => ({
                                ...b,
                                policy: {...b.policy, retry: {...b.policy.retry, maxAttempts: Number(v) || 1}},
                              }))}
                            />
                          </div>
                          <div>
                            <Typography.Text type="secondary" style={{fontSize: 11}}>{isEn ? 'Backoff' : '退避间隔 (backoff)'}</Typography.Text>
                            <Input
                              size="small"
                              disabled={!editable}
                              value={binding.policy.retry.backoff}
                              onChange={e => updateNodeBinding(selectedNode.id, b => ({
                                ...b,
                                policy: {...b.policy, retry: {...b.policy.retry, backoff: e.target.value}},
                              }))}
                            />
                          </div>
                        </div>
                        <div>
                          <Typography.Text type="secondary" style={{fontSize: 11}}>{isEn ? 'On Failure (onFailure)' : '失败处置动作 (onFailure)'}</Typography.Text>
                          <Select
                            size="small"
                            className="full-width"
                            disabled={!editable}
                            value={binding.policy.onFailure.action}
                            options={[
                              {value: 'END', label: isEn ? 'End Process (END)' : '终止流程 (END)'},
                              {value: 'RETRY', label: isEn ? 'Auto Retry (RETRY)' : '自动重试 (RETRY)'},
                              {value: 'WAIT_RECOVERY', label: isEn ? 'Wait for Manual Recovery' : '挂起等待人工恢复'},
                            ]}
                            onChange={(action: PolicyActionType) => updateNodeBinding(selectedNode.id, b => ({
                              ...b,
                              policy: {...b.policy, onFailure: {action, branchTarget: null}},
                            }))}
                          />
                        </div>
                      </Space>
                    ),
                  },
                ]}
              />
            )}
          </Space>
        </div>
      </div>
    )
  }

  if (selectedEdge) {
    const sourceNode = document.nodes.find(n => n.id === selectedEdge.source)
    const siblingOutgoing = document.edges.filter(e => e.source === selectedEdge.source)
    const isXorSplit = sourceNode?.kind === 'XOR_GATEWAY' && siblingOutgoing.length > 1
    const effectiveDefaultId = isXorSplit
      ? (siblingOutgoing.find(e => e.id === sourceNode.defaultEdgeId)?.id ?? siblingOutgoing[siblingOutgoing.length - 1].id)
      : undefined
    const isDefaultBranch = isXorSplit && effectiveDefaultId === selectedEdge.id

    return (
      <div className="visual-designer-inspector" aria-label={isEn ? 'Edge inspector panel' : '连线属性面板'}>
        <div style={{padding: '10px 12px', borderBottom: '1px solid #eef2f7', display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <Typography.Text strong>{isEn ? 'Sequence Flow Properties' : '顺序流连线属性'}</Typography.Text>
          {editable && (
            <Button
              size="small"
              danger
              type="text"
              icon={<DeleteOutlined />}
              aria-label={isEn ? `Delete edge ${selectedEdge.id}` : `删除连线 ${selectedEdge.id}`}
              onClick={() => onDeleteEdge(selectedEdge.id)}
            >
              {isEn ? 'Delete Edge' : '删除连线'}
            </Button>
          )}
        </div>
        <div className="visual-designer-inspector__body">
          <Space orientation="vertical" size="small" className="full-width">
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Flow Path' : '连线路径'}</Typography.Text>
              <div>
                <Tag>{selectedEdge.source}</Tag>
                <span>→</span>
                <Tag style={{marginInlineStart: 6}}>{selectedEdge.target}</Tag>
              </div>
            </div>
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Display Name (Optional)' : '连线显示名称（可选）'}</Typography.Text>
              <Input
                size="small"
                aria-label={isEn ? 'Selected edge name' : '选中连线名称'}
                disabled={!editable}
                placeholder={isEn ? 'e.g. Approved, Amount >= 5000' : '例如：审批通过、金额 ≥ 5000'}
                value={selectedEdge.name}
                onChange={e => updateEdge(selectedEdge.id, edge => ({...edge, name: e.target.value}))}
              />
            </div>

            {isXorSplit && (
              <>
                <Divider style={{margin: '6px 0'}} />
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                  <Typography.Text style={{fontSize: 12}}>{isEn ? 'Set as XOR Default Branch' : '设为排他网关默认分支'}</Typography.Text>
                  <Switch
                    size="small"
                    disabled={!editable || isDefaultBranch}
                    checked={isDefaultBranch}
                    onChange={checked => {
                      if (checked && sourceNode) {
                        updateNode(sourceNode.id, n => ({...n, defaultEdgeId: selectedEdge.id}))
                      }
                    }}
                  />
                </div>
                {isDefaultBranch ? (
                  <Typography.Text type="secondary" style={{fontSize: 12}}>
                    {isEn
                      ? 'This edge is the default fallback branch (no condition expression needed).'
                      : '当前连线为默认兜底分支（无需配置条件表达式）。'}
                  </Typography.Text>
                ) : (
                  <ConditionBuilder
                    label={isEn ? 'Exclusive Branch Condition' : '排他分支命中条件'}
                    condition={selectedEdge.condition}
                    editable={editable}
                    variableOptions={buildConditionVariableOptions(selectedEdge.source)}
                    onChange={condition => updateEdge(selectedEdge.id, edge => ({...edge, condition}))}
                    onSelectVariable={(option, nextCondition) => {
                      let nextOutputSchema = document.outputSchema
                      let nextNodes = document.nodes
                      if (option.promoteFromNodeId) {
                        const existingOutRows = schemaToFieldRows(document.outputSchema)
                        if (!existingOutRows.some(r => r.name === option.fieldName)) {
                          nextOutputSchema = fieldRowsToSchema([
                            ...existingOutRows,
                            {name: option.fieldName, type: option.fieldType, required: true},
                          ])
                        }
                        const expectedSource = `nodes.${option.promoteFromNodeId}.output.${option.fieldName}`
                        nextNodes = document.nodes.map(n => {
                          if (n.id !== option.promoteFromNodeId || !n.binding) return n
                          if (n.binding.outputMapping.some(m => m.target === option.fieldName)) return n
                          return {
                            ...n,
                            binding: {
                              ...n.binding,
                              outputMapping: [
                                ...n.binding.outputMapping,
                                {target: option.fieldName, source: expectedSource},
                              ],
                            },
                          }
                        })
                      }
                      onChangeDocument({
                        ...document,
                        outputSchema: nextOutputSchema,
                        nodes: nextNodes,
                        edges: document.edges.map(e => (e.id === selectedEdge.id ? {...e, condition: nextCondition} : e)),
                      })
                    }}
                  />
                )}
              </>
            )}
          </Space>
        </div>
      </div>
    )
  }

  return (
    <div className="visual-designer-inspector" aria-label={isEn ? 'Global process inspector panel' : '流程全局属性面板'}>
      <div style={{padding: '10px 12px', borderBottom: '1px solid #eef2f7'}}>
        <Typography.Text strong>{isEn ? 'Global I/O & Event Triggers' : '流程全局输入/输出与事件触发'}</Typography.Text>
      </div>
      <div className="visual-designer-inspector__body">
        <Space orientation="vertical" size="middle" className="full-width">
          <div>
            <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Main Process Definition Key' : '主流程定义标识'}</Typography.Text>
            <Input size="small" value={document.definitionKey} disabled />
          </div>
          <div>
            <Typography.Text type="secondary" style={{fontSize: 12}}>{isEn ? 'Process Display Name' : '流程显示名称'}</Typography.Text>
            <Input
              size="small"
              disabled={!editable}
              value={document.processName}
              onChange={e => onChangeDocument({...document, processName: e.target.value})}
            />
          </div>

          <SchemaFieldsEditor
            label={isEn ? 'Global Input Schema (inputSchema)' : '流程全局输入结构 (inputSchema)'}
            schema={document.inputSchema}
            editable={editable}
            onChange={inputSchema => onChangeDocument({...document, inputSchema})}
          />

          <SchemaFieldsEditor
            label={isEn ? 'Global Output Schema (outputSchema)' : '流程全局输出结构 (outputSchema)'}
            schema={document.outputSchema}
            editable={editable}
            onChange={outputSchema => onChangeDocument({...document, outputSchema})}
          />

          <div style={{border: '1px solid #eef2f7', borderRadius: 6, padding: 8, background: '#fafbfd'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
              <Typography.Text strong style={{fontSize: 12}}>{isEn ? 'Event Trigger Routes (eventRoutes)' : '事件触发路由 (eventRoutes)'}</Typography.Text>
              {editable && (
                <Button
                  size="small"
                  type="link"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    const nextIdx = document.eventRoutes.length + 1
                    const route: EventRouteWire = {
                      routeKey: `route_${nextIdx}`,
                      version: 1,
                      type: 'order.created',
                      mode: 'START',
                      sourceRef: 'default_event_bus',
                      payloadSchema: {...EMPTY_OBJECT_SCHEMA},
                      mapping: [],
                      ttl: 'PT10M',
                      targetDefinitionKey: document.definitionKey,
                    }
                    onChangeDocument({...document, eventRoutes: [...document.eventRoutes, route]})
                  }}
                >
                  {isEn ? 'Add Event Route' : '添加事件路由'}
                </Button>
              )}
            </div>
            {document.eventRoutes.length === 0 ? (
              <Typography.Text type="secondary" style={{fontSize: 12}}>
                {isEn
                  ? 'No event trigger routes configured (API / manual start only).'
                  : '未配置事件自动触发路由（仅通过 API / 手动触发）。'}
              </Typography.Text>
            ) : (
              <Space orientation="vertical" size={8} className="full-width">
                {document.eventRoutes.map((route, idx) => (
                  <div key={idx} style={{padding: 8, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6}}>
                    <Space orientation="vertical" size={4} className="full-width">
                      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                        <Input
                          size="small"
                          style={{width: 140}}
                          disabled={!editable}
                          placeholder="routeKey"
                          value={route.routeKey}
                          onChange={e => onChangeDocument({
                            ...document,
                            eventRoutes: document.eventRoutes.map((r, i) => i === idx ? {...r, routeKey: e.target.value} : r),
                          })}
                        />
                        <Select
                          size="small"
                          style={{width: 112}}
                          disabled={!editable}
                          value={route.mode}
                          options={[
                            {value: 'START', label: isEn ? 'Start Process' : '启动流程'},
                            {value: 'SIGNAL', label: isEn ? 'Signal Wait Node' : '唤醒等待节点'},
                          ]}
                          onChange={(mode: 'START' | 'SIGNAL') => onChangeDocument({
                            ...document,
                            eventRoutes: document.eventRoutes.map((r, i) => i === idx
                              ? (mode === 'START'
                                ? {...r, mode, targetDefinitionKey: document.definitionKey, targetNodeId: undefined}
                                : {...r, mode, targetDefinitionKey: undefined, targetNodeId: 'wait_node', schedule: undefined})
                              : r),
                          })}
                        />
                        {editable && (
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            onClick={() => onChangeDocument({
                              ...document,
                              eventRoutes: document.eventRoutes.filter((_, i) => i !== idx),
                            })}
                          />
                        )}
                      </div>
                      <Input
                        size="small"
                        disabled={!editable}
                        placeholder={isEn ? 'Event type (e.g. expense.submitted)' : '事件类型 type（如 expense.submitted）'}
                        value={route.type}
                        onChange={e => onChangeDocument({
                          ...document,
                          eventRoutes: document.eventRoutes.map((r, i) => i === idx ? {...r, type: e.target.value} : r),
                        })}
                      />
                      {route.mode === 'SIGNAL' && (
                        <Input
                          size="small"
                          disabled={!editable}
                          placeholder={isEn ? 'Target EVENT_WAIT node ID' : '目标 EVENT_WAIT 节点 ID'}
                          value={route.targetNodeId ?? ''}
                          onChange={e => onChangeDocument({
                            ...document,
                            eventRoutes: document.eventRoutes.map((r, i) => i === idx ? {...r, targetNodeId: e.target.value} : r),
                          })}
                        />
                      )}
                    </Space>
                  </div>
                ))}
              </Space>
            )}
          </div>
        </Space>
      </div>
    </div>
  )
}
