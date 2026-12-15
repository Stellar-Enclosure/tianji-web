export type DmnHitPolicy = 'UNIQUE' | 'FIRST' | 'ANY'
export type DmnValueType = 'string' | 'number' | 'boolean'

export type DmnInputColumn = Readonly<{
  id: string
  label: string
  variable: string
  typeRef: DmnValueType
}>

export type DmnOutputColumn = Readonly<{
  id: string
  label: string
  name: string
  typeRef: DmnValueType
}>

export type DmnRuleRow = Readonly<{
  id: string
  inputs: readonly string[]
  outputs: readonly string[]
}>

export type DmnTableModel = Readonly<{
  definitionKey: string
  decisionName: string
  hitPolicy: DmnHitPolicy
  inputs: readonly DmnInputColumn[]
  outputs: readonly DmnOutputColumn[]
  rules: readonly DmnRuleRow[]
}>

export const DMN_NAMESPACE = 'http://www.omg.org/spec/DMN/20151101'
const HIT_POLICIES: readonly DmnHitPolicy[] = ['UNIQUE', 'FIRST', 'ANY']
const VALUE_TYPES: readonly DmnValueType[] = ['string', 'number', 'boolean']

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function safeXmlId(prefix: string, raw: string, fallbackIndex: number): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_.-]/g, '_')
  if (/^[A-Za-z_][A-Za-z0-9_.-]{0,120}$/.test(cleaned)) return cleaned
  return `${prefix}_${fallbackIndex}`
}

export function createDefaultDmnModel(definitionKey: string, decisionName?: string): DmnTableModel {
  const safeKey = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(definitionKey) ? definitionKey : 'decision_rule'
  return {
    definitionKey: safeKey,
    decisionName: decisionName?.trim() || safeKey,
    hitPolicy: 'FIRST',
    inputs: [
      {id: 'input_1', label: '金额', variable: 'amount', typeRef: 'number'},
    ],
    outputs: [
      {id: 'output_1', label: '审批级别', name: 'level', typeRef: 'string'},
    ],
    rules: [
      {id: 'rule_1', inputs: ['>= 1000'], outputs: ["'SENIOR'"]},
      {id: 'rule_2', inputs: ['< 1000'], outputs: ["'NORMAL'"]},
    ],
  }
}

function directChildren(parent: Element, localName: string): Element[] {
  const result: Element[] = []
  for (let child = parent.firstElementChild; child !== null; child = child.nextElementSibling) {
    if (child.localName === localName) result.push(child)
  }
  return result
}

export function parseDmnXml(xml: string, fallbackDefinitionKey: string): DmnTableModel {
  if (!xml.trim()) return createDefaultDmnModel(fallbackDefinitionKey)
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) {
    throw new Error('DMN XML 解析失败，请先在源码视图修正语法错误。')
  }
  const root = doc.documentElement
  if (root.localName !== 'definitions') {
    throw new Error('DMN 根节点必须是 definitions。')
  }
  const decision = directChildren(root, 'decision')[0]
  if (!decision) return createDefaultDmnModel(fallbackDefinitionKey)
  const definitionKey = decision.getAttribute('id')?.trim() || fallbackDefinitionKey || 'decision_rule'
  const decisionName = decision.getAttribute('name')?.trim() || definitionKey
  const table = directChildren(decision, 'decisionTable')[0]
  if (!table) return createDefaultDmnModel(definitionKey, decisionName)

  const rawPolicy = table.getAttribute('hitPolicy')?.trim() || 'UNIQUE'
  const hitPolicy: DmnHitPolicy = HIT_POLICIES.includes(rawPolicy as DmnHitPolicy)
    ? (rawPolicy as DmnHitPolicy)
    : 'UNIQUE'

  const inputs: DmnInputColumn[] = directChildren(table, 'input').map((inputEl, idx) => {
    const expr = directChildren(inputEl, 'inputExpression')[0]
    const textEl = expr ? directChildren(expr, 'text')[0] : undefined
    const rawType = expr?.getAttribute('typeRef')?.trim() || 'string'
    const typeRef: DmnValueType = VALUE_TYPES.includes(rawType as DmnValueType)
      ? (rawType as DmnValueType)
      : 'string'
    const variable = textEl?.textContent?.trim() || `field_${idx + 1}`
    return {
      id: safeXmlId('input', inputEl.getAttribute('id') || `input_${idx + 1}`, idx + 1),
      label: inputEl.getAttribute('label')?.trim() || variable,
      variable,
      typeRef,
    }
  })

  const outputs: DmnOutputColumn[] = directChildren(table, 'output').map((outputEl, idx) => {
    const rawType = outputEl.getAttribute('typeRef')?.trim() || 'string'
    const typeRef: DmnValueType = VALUE_TYPES.includes(rawType as DmnValueType)
      ? (rawType as DmnValueType)
      : 'string'
    const name = outputEl.getAttribute('name')?.trim() || `result_${idx + 1}`
    return {
      id: safeXmlId('output', outputEl.getAttribute('id') || `output_${idx + 1}`, idx + 1),
      label: outputEl.getAttribute('label')?.trim() || name,
      name,
      typeRef,
    }
  })

  const normalizedInputs = inputs.length > 0 ? inputs : createDefaultDmnModel(definitionKey, decisionName).inputs
  const normalizedOutputs = outputs.length > 0 ? outputs : createDefaultDmnModel(definitionKey, decisionName).outputs

  const rules: DmnRuleRow[] = directChildren(table, 'rule').map((ruleEl, rIdx) => {
    const inEntries = directChildren(ruleEl, 'inputEntry').map(entry =>
      directChildren(entry, 'text')[0]?.textContent?.trim() ?? '')
    const outEntries = directChildren(ruleEl, 'outputEntry').map(entry =>
      directChildren(entry, 'text')[0]?.textContent?.trim() ?? '')
    return {
      id: safeXmlId('rule', ruleEl.getAttribute('id') || `rule_${rIdx + 1}`, rIdx + 1),
      inputs: normalizedInputs.map((_, cIdx) => inEntries[cIdx] ?? ''),
      outputs: normalizedOutputs.map((_, cIdx) => outEntries[cIdx] ?? ''),
    }
  })

  return {
    definitionKey,
    decisionName,
    hitPolicy,
    inputs: normalizedInputs,
    outputs: normalizedOutputs,
    rules: rules.length > 0 ? rules : [{
      id: 'rule_1',
      inputs: normalizedInputs.map(col => col.typeRef === 'number' ? '0' : col.typeRef === 'boolean' ? 'true' : "'DEFAULT'"),
      outputs: normalizedOutputs.map(col => col.typeRef === 'number' ? '0' : col.typeRef === 'boolean' ? 'true' : "'OK'"),
    }],
  }
}

export function normalizeDmnCellLiteral(raw: string, typeRef: DmnValueType, isCondition: boolean): string {
  const trimmed = raw.trim()
  if (!trimmed) {
    return typeRef === 'number' ? '0' : typeRef === 'boolean' ? 'true' : "''"
  }
  if (typeRef === 'string') {
    if (isCondition) {
      const match = /^(==|!=)\s*(.+)$/.exec(trimmed)
      if (match) {
        const op = match[1]
        const rhs = match[2].trim()
        if (rhs.startsWith("'") && rhs.endsWith("'") && rhs.length >= 2) return `${op} ${rhs}`
        return `${op} '${rhs.replace(/'/g, '')}'`
      }
    }
    if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) return trimmed
    return `'${trimmed.replace(/'/g, '')}'`
  }
  return trimmed
}

export function serializeDmnXml(model: DmnTableModel): string {
  const key = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(model.definitionKey)
    ? model.definitionKey
    : 'decision_rule'
  const usedIds = new Set<string>()
  const uniqueId = (candidate: string, fallback: string): string => {
    let base = /^[A-Za-z_][A-Za-z0-9_.-]{0,120}$/.test(candidate) ? candidate : fallback
    if (usedIds.has(base)) {
      let n = 2
      while (usedIds.has(`${base}_${n}`)) n += 1
      base = `${base}_${n}`
    }
    usedIds.add(base)
    return base
  }

  const defRootId = uniqueId(`dmn_defs_${key}`, 'dmn_definitions')
  const decisionId = uniqueId(key, 'decision_1')
  const tableId = uniqueId(`dt_${key}`, 'decision_table_1')

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<definitions xmlns="${DMN_NAMESPACE}" id="${escapeXml(defRootId)}" name="${escapeXml(model.decisionName || key)}" namespace="https://stellar.egon.top/tianji/dmn">`,
    `  <decision id="${escapeXml(decisionId)}" name="${escapeXml(model.decisionName || key)}">`,
    `    <decisionTable id="${escapeXml(tableId)}" hitPolicy="${model.hitPolicy}">`,
  ]

  model.inputs.forEach((col, idx) => {
    const inId = uniqueId(`in_${idx + 1}`, `in_${idx + 1}`)
    const exprId = uniqueId(`in_expr_${idx + 1}`, `in_expr_${idx + 1}`)
    const varName = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(col.variable.trim())
      ? col.variable.trim()
      : `input_${idx + 1}`
    lines.push(`      <input id="${escapeXml(inId)}" label="${escapeXml(col.label.trim() || varName)}">`)
    lines.push(`        <inputExpression id="${escapeXml(exprId)}" typeRef="${col.typeRef}">`)
    lines.push(`          <text>${escapeXml(varName)}</text>`)
    lines.push('        </inputExpression>')
    lines.push('      </input>')
  })

  model.outputs.forEach((col, idx) => {
    const outId = uniqueId(`out_${idx + 1}`, `out_${idx + 1}`)
    const outName = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(col.name.trim())
      ? col.name.trim()
      : `output_${idx + 1}`
    lines.push(
      `      <output id="${escapeXml(outId)}" name="${escapeXml(outName)}" label="${escapeXml(col.label.trim() || outName)}" typeRef="${col.typeRef}"/>`,
    )
  })

  model.rules.forEach((rule, rIdx) => {
    const ruleId = uniqueId(`rule_${rIdx + 1}`, `rule_${rIdx + 1}`)
    lines.push(`      <rule id="${escapeXml(ruleId)}">`)
    model.inputs.forEach((col, cIdx) => {
      const ieId = uniqueId(`ie_${rIdx + 1}_${cIdx + 1}`, `ie_${rIdx + 1}_${cIdx + 1}`)
      const literal = normalizeDmnCellLiteral(rule.inputs[cIdx] ?? '', col.typeRef, true)
      lines.push(`        <inputEntry id="${escapeXml(ieId)}"><text>${escapeXml(literal)}</text></inputEntry>`)
    })
    model.outputs.forEach((col, cIdx) => {
      const oeId = uniqueId(`oe_${rIdx + 1}_${cIdx + 1}`, `oe_${rIdx + 1}_${cIdx + 1}`)
      const literal = normalizeDmnCellLiteral(rule.outputs[cIdx] ?? '', col.typeRef, false)
      lines.push(`        <outputEntry id="${escapeXml(oeId)}"><text>${escapeXml(literal)}</text></outputEntry>`)
    })
    lines.push('      </rule>')
  })

  lines.push('    </decisionTable>')
  lines.push('  </decision>')
  lines.push('</definitions>')
  return lines.join('\n')
}
