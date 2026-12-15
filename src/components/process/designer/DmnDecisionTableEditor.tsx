import {DeleteOutlined, PlusOutlined} from '@ant-design/icons'
import {Alert, Button, Input, Select, Space, Table, Tag, Typography} from 'antd'
import {useMemo} from 'react'
import {
  parseDmnXml,
  serializeDmnXml,
  type DmnHitPolicy,
  type DmnRuleRow,
  type DmnTableModel,
  type DmnValueType,
} from './dmnCodec'

const HIT_POLICY_OPTIONS: {value: DmnHitPolicy; label: string}[] = [
  {value: 'FIRST', label: 'FIRST（按序命中首条）'},
  {value: 'UNIQUE', label: 'UNIQUE（唯一命中）'},
  {value: 'ANY', label: 'ANY（多条一致命中）'},
]

const TYPE_OPTIONS: {value: DmnValueType; label: string}[] = [
  {value: 'string', label: '字符串 (string)'},
  {value: 'number', label: '整数 (number)'},
  {value: 'boolean', label: '布尔 (boolean)'},
]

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
  const parsed = useMemo(() => {
    try {
      return {model: parseDmnXml(xml, definitionKey || 'decision_rule'), error: undefined}
    } catch (failure) {
      return {model: undefined, error: failure instanceof Error ? failure.message : 'DMN XML 解析失败'}
    }
  }, [definitionKey, xml])

  if (parsed.error || !parsed.model) {
    return (
      <Alert
        type="warning"
        showIcon
        message="当前 DMN 决策表包含自定义或未闭合的 XML，请切换到“源码视图”修复后再使用可视化表格编辑。"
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
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>决策定义标识</Typography.Text>
              <Input
                aria-label="DMN 决策定义标识"
                style={{width: 200}}
                disabled={!editable}
                value={model.definitionKey}
                onChange={event => commit({...model, definitionKey: event.target.value})}
              />
            </div>
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>决策表名称</Typography.Text>
              <Input
                aria-label="DMN 决策表名称"
                style={{width: 220}}
                disabled={!editable}
                value={model.decisionName}
                onChange={event => commit({...model, decisionName: event.target.value})}
              />
            </div>
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block'}}>命中策略 (Hit Policy)</Typography.Text>
              <Select
                aria-label="DMN 命中策略"
                style={{width: 210}}
                disabled={!editable}
                value={model.hitPolicy}
                options={HIT_POLICY_OPTIONS}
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
                      label: `条件${nextIndex}`,
                      variable: `input_${nextIndex}`,
                      typeRef: 'string',
                    }],
                    rules: model.rules.map(r => ({...r, inputs: [...r.inputs, "'VALUE'"]})),
                  })
                }}
              >
                添加条件列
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
                      label: `结论${nextIndex}`,
                      name: `output_${nextIndex}`,
                      typeRef: 'string',
                    }],
                    rules: model.rules.map(r => ({...r, outputs: [...r.outputs, "'RESULT'"]})),
                  })
                }}
              >
                添加结论列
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
                添加规则行
              </Button>
            </Space>
          )}
        </div>

        <Typography.Text type="secondary" style={{fontSize: 12}}>
          条件支持比较符（整数支持 <code>== != &lt; &lt;= &gt; &gt;=</code>，字符串与布尔支持 <code>== !=</code>）；字符串字面量保存时自动使用单引号包裹。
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
                    <Tag color="blue" style={{margin: 0}}>输入条件</Tag>
                    {editable && model.inputs.length > 1 && (
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        aria-label={`删除输入列 ${col.variable}`}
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
                    placeholder="展示名称"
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
                      placeholder="变量名"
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
                      options={TYPE_OPTIONS}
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
                  aria-label={`规则 ${rIdx + 1} 条件 ${col.variable}`}
                  value={row.inputs[cIdx] ?? ''}
                  placeholder={col.typeRef === 'number' ? '如 >= 1000' : col.typeRef === 'boolean' ? 'true / false' : "如 'NORMAL'"}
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
                    <Tag color="green" style={{margin: 0}}>输出结论</Tag>
                    {editable && model.outputs.length > 1 && (
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        aria-label={`删除输出列 ${col.name}`}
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
                    placeholder="展示名称"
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
                      placeholder="字段名"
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
                      options={TYPE_OPTIONS}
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
                  aria-label={`规则 ${rIdx + 1} 结论 ${col.name}`}
                  value={row.outputs[cIdx] ?? ''}
                  placeholder={col.typeRef === 'number' ? '如 100' : col.typeRef === 'boolean' ? 'true / false' : "如 'APPROVED'"}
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
              title: '操作',
              key: 'actions',
              width: 64,
              render: (_val: unknown, _row: DmnRuleRow, rIdx: number) => (
                <Button
                  type="text"
                  danger
                  size="small"
                  disabled={model.rules.length <= 1}
                  icon={<DeleteOutlined />}
                  aria-label={`删除规则行 ${rIdx + 1}`}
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
