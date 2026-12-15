import {describe, expect, it} from 'vitest'
import {createDefaultDmnModel, DMN_NAMESPACE, parseDmnXml, serializeDmnXml} from './dmnCodec'

describe('dmnCodec', () => {
  it('round-trips DMN 1.1 decision tables with unique XML IDs and auto-quoted string literals', () => {
    const base = createDefaultDmnModel('expense_level_dmn', '费用审批分级规则')
    const edited = {
      ...base,
      hitPolicy: 'UNIQUE' as const,
      inputs: [
        {id: 'in1', label: '报销金额', variable: 'amount', typeRef: 'number' as const},
        {id: 'in2', label: '加急', variable: 'urgent', typeRef: 'boolean' as const},
      ],
      outputs: [
        {id: 'out1', label: '审批级别', name: 'tier', typeRef: 'string' as const},
      ],
      rules: [
        {id: 'r1', inputs: ['>= 5000', 'true'], outputs: ['VP']},
        {id: 'r2', inputs: ['< 5000', 'false'], outputs: ["'MANAGER'"]},
      ],
    }
    const xml = serializeDmnXml(edited)
    expect(xml).toContain(`xmlns="${DMN_NAMESPACE}"`)
    expect(xml).toContain('<decision id="expense_level_dmn" name="费用审批分级规则">')
    expect(xml).toContain("<text>'VP'</text>")

    const parsed = parseDmnXml(xml, 'expense_level_dmn')
    expect(parsed.definitionKey).toBe('expense_level_dmn')
    expect(parsed.hitPolicy).toBe('UNIQUE')
    expect(parsed.inputs).toHaveLength(2)
    expect(parsed.outputs).toHaveLength(1)
    expect(parsed.rules[0]?.outputs[0]).toBe("'VP'")
    expect(parsed.rules[1]?.inputs).toEqual(['< 5000', 'false'])
  })
})
