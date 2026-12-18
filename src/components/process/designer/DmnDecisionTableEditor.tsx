import {DeleteOutlined, PlusOutlined} from '@ant-design/icons'
import {Alert, Button, Input, Select, Space, Table, Tag, Typography} from 'antd'
import {useMemo} from 'react'
import {useTianjiLocale} from '../../../i18n/tianshuI18n'
import {
  parseDmnXml,
  serializeDmnXml,
  type DmnHitPolicy,
  type DmnRuleRow,
  type DmnTableModel,
  type DmnValueType,
} from './dmnCodec'

export function DmnDecisionTableEditor({
  definitionKey,
  xml,
  editable,
  onChange,
}: {
  definitionKey: string
  xml: string
  editable: boolean
  onChange: (nextDefinitionKey: string, nextXml: string) => void
}) {
  const {isEn} = useTianjiLocale()

  const hitPolicyOptions: {value: DmnHitPolicy; label: string}[] = useMemo(() => [
    {value: 'FIRST', label: isEn ? 'FIRST (First match in order)' : 'FIRST（按序命中首条）'},
    {value: 'UNIQUE', label: isEn ? 'UNIQUE (Single match)' : 'UNIQUE（唯一命中）'},
    {value: 'ANY', label: isEn ? 'ANY (Consistent matches)' : 'ANY（多条一致命中）'},
  ], [isEn])

  const typeOptions: {value: DmnValueType; label: string}[] = useMemo(() => [
    {value: 'string', label: isEn ? 'String (string)' : '字符串 (string)'},
    {value: 'number', label: isEn ? 'Integer (number)' : '整数 (number)'},
    {value: 'boolean', label: isEn ? 'Boolean (boolean)' : '布尔 (boolean)'},
  ], [isEn])

  const parsed = useMemo(() => {
    try {
      return {model: parseDmnXml(xml, definitionKey || 'decision_rule'), error: undefined}
    } catch (failure) {
      return {model: undefined, error: failure instanceof Error ? failure.message : (isEn ? 'Failed to parse DMN XML' : 'DMN XML 解析失败')}
    }
  }, [definitionKey, isEn, xml])

  if (parsed.error || !parsed.model) {
    return (
      <Alert
        type="warning"
        showIcon
        message={isEn
          ? 'This DMN decision table contains custom or malformed XML. Switch to Source View to fix it before using the visual table editor.'
          : '当前 DMN 决策表包含自定义或未闭合的 XML，请切换到“源码视图”修复后再使用可视化表格编辑。'}
        description={parsed.error}
      />
    )
  }

  const model = parsed.model
  const commit = (next: DmnTableModel) => {
    onChange(next.definitionKey, serializeDmnXml(next))
  }

  return (
    <div className="surface-card" style={{padding: 16, background: '#fff', borderRadius: 8, border: '1px solid #e3e8f1'}}>
      <Space orientation="vertical" size="middle" className="full-width">
        <div style={{display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', justifyContent: 'space-between'}}>
          <Space wrap size="middle">
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>{isEn ? 'Decision Key' : '决策定义标识'}</Typography.Text>
              <Input
                aria-label={isEn ? 'DMN Decision Key' : 'DMN 决策定义标识'}
                style={{width: 200}}
                disabled={!editable}
                value={model.definitionKey}
                onChange={event => commit({...model, definitionKey: event.target.value})}
              />
            </div>
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>{isEn ? 'Decision Table Name' : '决策表名称'}</Typography.Text>
              <Input
                aria-label={isEn ? 'DMN Decision Table Name' : 'DMN 决策表名称'}
                style={{width: 220}}
                disabled={!editable}
                value={model.decisionName}
                onChange={event => commit({...model, decisionName: event.target.value})}
              />
            </div>
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>{isEn ? 'Hit Policy' : '命中策略 (Hit Policy)'}</Typography.Text>
              <Select
                aria-label={isEn ? 'DMN Hit Policy' : 'DMN 命中策略'}
                style={{width: 210}}
                disabled={!editable}
                value={model.hitPolicy}
                options={hitPolicyOptions}
                onChange={(hitPolicy: DmnHitPolicy) => commit({...model, hitPolicy})}
              />
            </div>
          </Space>
          {editable && (
            <Space wrap>
              <Button
                size="small"
                icon={<PlusOutlined />}
                disabled={model.inputs.length >= 16}
                onClick={() => {
                  const nextIndex = model.inputs.length + 1
                  commit({
                    ...model,
                    inputs: [...model.inputs, {
                      id: `in_${nextIndex}`,
                      label: isEn ? `Condition ${nextIndex}` : `条件${nextIndex}`,
                      variable: `input_${nextIndex}`,
                      typeRef: 'string',
                    }],
                    rules: model.rules.map(r => ({...r, inputs: [...r.inputs, "'VALUE'"]})),
                  })
                }}
              >
                {isEn ? 'Add Condition Column' : '添加条件列'}
              </Button>
              <Button
                size="small"
                icon={<PlusOutlined />}
                disabled={model.outputs.length >= 16}
                onClick={() => {
                  const nextIndex = model.outputs.length + 1
                  commit({
                    ...model,
                    outputs: [...model.outputs, {
                      id: `out_${nextIndex}`,
                      label: isEn ? `Output ${nextIndex}` : `结论${nextIndex}`,
                      name: `output_${nextIndex}`,
                      typeRef: 'string',
                    }],
                    rules: model.rules.map(r => ({...r, outputs: [...r.outputs, "'RESULT'"]})),
                  })
                }}
              >
                {isEn ? 'Add Output Column' : '添加结论列'}
              </Button>
              <Button
                type="primary"
                size="small"
                icon={<PlusOutlined />}
                disabled={model.rules.length >= 256}
                onClick={() => {
                  const nextIndex = model.rules.length + 1
                  commit({
                    ...model,
                    rules: [...model.rules, {
                      id: `rule_${nextIndex}`,
                      inputs: model.inputs.map(col => col.typeRef === 'number' ? '>= 0' : col.typeRef === 'boolean' ? 'true' : "'DEFAULT'"),
                      outputs: model.outputs.map(col => col.typeRef === 'number' ? '0' : col.typeRef === 'boolean' ? 'true' : "'OK'"),
                    }],
                  })
                }}
              >
                {isEn ? 'Add Rule Row' : '添加规则行'}
              </Button>
            </Space>
          )}
        </div>

        <Typography.Text type="secondary" style={{fontSize: 12}}>
          {isEn ? (
            <>Conditions support comparison operators (integers: <code>== != &lt; &lt;= &gt; &gt;=</code>; strings &amp; booleans: <code>== !=</code>). String literals are wrapped in single quotes automatically on save.</>
          ) : (
            <>条件支持比较符（整数支持 <code>== != &lt; &lt;= &gt; &gt;=</code>，字符串与布尔支持 <code>== !=</code>）；字符串字面量保存时自动使用单引号包裹。</>
          )}
        </Typography.Text>

        <Table<DmnRuleRow>
          size="small"
          bordered
          pagination={false}
          rowKey="id"
          scroll={{x: 'max-content'}}
          dataSource={[...model.rules]}
          columns={[
            {
              title: '#',
              key: 'index',
              width: 52,
              render: (_val, _row, index) => <Typography.Text code>{index + 1}</Typography.Text>,
            },
            ...model.inputs.map((col, cIdx) => ({
              key: `in_${cIdx}`,
              width: 220,
              title: (
                <Space orientation="vertical" size={4} className="full-width">
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                    <Tag color="blue" style={{margin: 0}}>{isEn ? 'Input Condition' : '输入条件'}</Tag>
                    {editable && model.inputs.length > 1 && (
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        aria-label={isEn ? `Delete input column ${col.variable}` : `删除输入列 ${col.variable}`}
                        onClick={() => commit({
                          ...model,
                          inputs: model.inputs.filter((_, idx) => idx !== cIdx),
                          rules: model.rules.map(r => ({...r, inputs: r.inputs.filter((_, idx) => idx !== cIdx)})),
                        })}
                      />
                    )}
                  </div>
                  <Input
                    size="small"
                    disabled={!editable}
                    placeholder={isEn ? 'Display label' : '展示名称'}
                    value={col.label}
                    onChange={e => commit({
                      ...model,
                      inputs: model.inputs.map((item, idx) => idx === cIdx ? {...item, label: e.target.value} : item),
                    })}
                  />
                  <Space.Compact className="full-width">
                    <Input
                      size="small"
                      disabled={!editable}
                      placeholder={isEn ? 'Variable' : '变量名'}
                      value={col.variable}
                      onChange={e => commit({
                        ...model,
                        inputs: model.inputs.map((item, idx) => idx === cIdx ? {...item, variable: e.target.value} : item),
                      })}
                    />
                    <Select
                      size="small"
                      disabled={!editable}
                      style={{width: 112}}
                      value={col.typeRef}
                      options={typeOptions}
                      onChange={(typeRef: DmnValueType) => commit({
                        ...model,
                        inputs: model.inputs.map((item, idx) => idx === cIdx ? {...item, typeRef} : item),
                      })}
                    />
                  </Space.Compact>
                </Space>
              ),
              render: (_val: unknown, row: DmnRuleRow, rIdx: number) => (
                <Input
                  size="small"
                  disabled={!editable}
                  aria-label={isEn ? `Rule ${rIdx + 1} condition ${col.variable}` : `规则 ${rIdx + 1} 条件 ${col.variable}`}
                  value={row.inputs[cIdx] ?? ''}
                  placeholder={col.typeRef === 'number'
                    ? (isEn ? 'e.g. >= 1000' : '如 >= 1000')
                    : col.typeRef === 'boolean'
                      ? 'true / false'
                      : (isEn ? "e.g. 'NORMAL'" : "如 'NORMAL'")}
                  onChange={e => commit({
                    ...model,
                    rules: model.rules.map((item, idx) => idx === rIdx
                      ? {...item, inputs: item.inputs.map((cell, cellIdx) => cellIdx === cIdx ? e.target.value : cell)}
                      : item),
                  })}
                />
              ),
            })),
            ...model.outputs.map((col, cIdx) => ({
              key: `out_${cIdx}`,
              width: 220,
              title: (
                <Space orientation="vertical" size={4} className="full-width">
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                    <Tag color="green" style={{margin: 0}}>{isEn ? 'Output Result' : '输出结论'}</Tag>
                    {editable && model.outputs.length > 1 && (
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        aria-label={isEn ? `Delete output column ${col.name}` : `删除输出列 ${col.name}`}
                        onClick={() => commit({
                          ...model,
                          outputs: model.outputs.filter((_, idx) => idx !== cIdx),
                          rules: model.rules.map(r => ({...r, outputs: r.outputs.filter((_, idx) => idx !== cIdx)})),
                        })}
                      />
                    )}
                  </div>
                  <Input
                    size="small"
                    disabled={!editable}
                    placeholder={isEn ? 'Display label' : '展示名称'}
                    value={col.label}
                    onChange={e => commit({
                      ...model,
                      outputs: model.outputs.map((item, idx) => idx === cIdx ? {...item, label: e.target.value} : item),
                    })}
                  />
                  <Space.Compact className="full-width">
                    <Input
                      size="small"
                      disabled={!editable}
                      placeholder={isEn ? 'Field name' : '字段名'}
                      value={col.name}
                      onChange={e => commit({
                        ...model,
                        outputs: model.outputs.map((item, idx) => idx === cIdx ? {...item, name: e.target.value} : item),
                      })}
                    />
                    <Select
                      size="small"
                      disabled={!editable}
                      style={{width: 112}}
                      value={col.typeRef}
                      options={typeOptions}
                      onChange={(typeRef: DmnValueType) => commit({
                        ...model,
                        outputs: model.outputs.map((item, idx) => idx === cIdx ? {...item, typeRef} : item),
                      })}
                    />
                  </Space.Compact>
                </Space>
              ),
              render: (_val: unknown, row: DmnRuleRow, rIdx: number) => (
                <Input
                  size="small"
                  disabled={!editable}
                  aria-label={isEn ? `Rule ${rIdx + 1} output ${col.name}` : `规则 ${rIdx + 1} 结论 ${col.name}`}
                  value={row.outputs[cIdx] ?? ''}
                  placeholder={col.typeRef === 'number'
                    ? (isEn ? 'e.g. 100' : '如 100')
                    : col.typeRef === 'boolean'
                      ? 'true / false'
                      : (isEn ? "e.g. 'APPROVED'" : "如 'APPROVED'")}
                  onChange={e => commit({
                    ...model,
                    rules: model.rules.map((item, idx) => idx === rIdx
                      ? {...item, outputs: item.outputs.map((cell, cellIdx) => cellIdx === cIdx ? e.target.value : cell)}
                      : item),
                  })}
                />
              ),
            })),
            ...(editable ? [{
              title: isEn ? 'Actions' : '操作',
              key: 'actions',
              width: 64,
              render: (_val: unknown, _row: DmnRuleRow, rIdx: number) => (
                <Button
                  type="text"
                  danger
                  size="small"
                  disabled={model.rules.length <= 1}
                  icon={<DeleteOutlined />}
                  aria-label={isEn ? `Delete rule row ${rIdx + 1}` : `删除规则行 ${rIdx + 1}`}
                  onClick={() => commit({
                    ...model,
                    rules: model.rules.filter((_, idx) => idx !== rIdx),
                  })}
                />
              ),
            }] : []),
          ]}
        />
      </Space>
    </div>
  )
}
