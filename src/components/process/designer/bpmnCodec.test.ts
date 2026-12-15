import {describe, expect, it} from 'vitest'
import {
  BPMN_NS,
  BPMNDI_NS,
  createDefaultNodeModel,
  createMinimalVisualDocument,
  createScenarioPresetDocument,
  fieldRowsToSchema,
  inspectTopologyIssues,
  parseDraftToVisualDocument,
  schemaToFieldRows,
  serializeVisualDocumentToDraftContent,
  validateEdgeConnection,
} from './bpmnCodec'

describe('bpmnCodec', () => {
  it('round-trips BPMN 2.0 nodes, XOR conditions, BPMNDI coordinates, and typed nodeBindings', () => {
    const base = createMinimalVisualDocument('expense_approval', '费用报销审批')
    const human = createDefaultNodeModel('HUMAN', 'approve_step', '主管审批', {x: 260, y: 140})
    const xor = createDefaultNodeModel('XOR_GATEWAY', 'xor_check', '审批判断', {x: 500, y: 140})
    const timer = createDefaultNodeModel('TIMER', 'wait_cooldown', '冷静期等待', {x: 500, y: 300})
    const endNode = {id: 'end', name: '结束', kind: 'END' as const, position: {x: 760, y: 140}}

    const doc = {
      ...base,
      inputSchema: fieldRowsToSchema([
        {name: 'amount', type: 'integer', required: true, minimum: 1},
        {name: 'reason', type: 'string', required: true, maxLength: 128},
      ]),
      nodes: [
        {id: 'start', name: '开始', kind: 'START' as const, position: {x: 60, y: 140}},
        human,
        {...xor, defaultEdgeId: 'flow_xor_timer'},
        timer,
        endNode,
      ],
      edges: [
        {id: 'flow_start_human', name: '', source: 'start', target: 'approve_step'},
        {id: 'flow_human_xor', name: '', source: 'approve_step', target: 'xor_check'},
        {
          id: 'flow_xor_end',
          name: '同意',
          source: 'xor_check',
          target: 'end',
          condition: {op: 'EQ' as const, args: [{path: 'approved'}, {literal: true}]},
        },
        {id: 'flow_xor_timer', name: '默认分支', source: 'xor_check', target: 'wait_cooldown'},
        {id: 'flow_timer_end', name: '', source: 'wait_cooldown', target: 'end'},
      ],
    }

    const content = serializeVisualDocumentToDraftContent(doc, {
      models: null,
      inputSchemaSource: null,
      outputSchemaSource: null,
      nodeBindingsSource: null,
      eventRoutesSource: null,
    }, 0)

    expect(content.models).toHaveLength(1)
    const xml = content.models![0].xml
    expect(xml).toContain(`xmlns="${BPMN_NS}"`)
    expect(xml).toContain(`xmlns:bpmndi="${BPMNDI_NS}"`)
    expect(xml).toContain('default="flow_xor_timer"')
    expect(xml).toContain('<conditionExpression>{&quot;op&quot;:&quot;EQ&quot;')
    expect(xml).toContain('<timeDuration>PT30S</timeDuration>')

    const reparsed = parseDraftToVisualDocument(content, 0, 'expense_approval', '费用报销审批')
    expect(reparsed.nodes).toHaveLength(5)
    expect(reparsed.nodes.find(n => n.id === 'approve_step')?.position).toEqual({x: 260, y: 140})
    expect(reparsed.nodes.find(n => n.id === 'approve_step')?.kind).toBe('HUMAN')
    expect(reparsed.nodes.find(n => n.id === 'wait_cooldown')?.timerDuration).toBe('PT30S')
    expect(reparsed.edges.find(e => e.id === 'flow_xor_end')?.condition).toEqual({
      op: 'EQ',
      args: [{path: 'approved'}, {literal: true}],
    })
    expect(schemaToFieldRows(reparsed.inputSchema)).toHaveLength(2)
  })

  it('uses WorkerEffectSafetyEnum effectMode values for SERVICE nodes and normalizes legacy values', () => {
    const base = createMinimalVisualDocument('svc_flow', '服务调用流程')
    const svc = createDefaultNodeModel('SERVICE', 'svc_1', '服务节点', {x: 320, y: 180})
    expect(svc.binding?.service?.effectMode).toBe('EXTERNAL_IDEMPOTENT')

    const content = serializeVisualDocumentToDraftContent(
      {
        ...base,
        nodes: [
          {id: 'start', name: '开始', kind: 'START', position: {x: 80, y: 180}},
          svc,
          {id: 'end', name: '结束', kind: 'END', position: {x: 560, y: 180}},
        ],
        edges: [
          {id: 'f1', name: '', source: 'start', target: 'svc_1'},
          {id: 'f2', name: '', source: 'svc_1', target: 'end'},
        ],
      },
      {
        models: null,
        inputSchemaSource: null,
        outputSchemaSource: null,
        nodeBindingsSource: null,
        eventRoutesSource: null,
      },
      0,
    )

    const legacyContent = {
      ...content,
      nodeBindingsSource: content.nodeBindingsSource!.replace('EXTERNAL_IDEMPOTENT', 'IDEMPOTENT_WRITE'),
    }
    const parsed = parseDraftToVisualDocument(legacyContent, 0, 'svc_flow', '服务调用流程')
    expect(parsed.nodes.find(n => n.id === 'svc_1')?.binding?.service?.effectMode).toBe('EXTERNAL_IDEMPOTENT')
  })

  it('guards BPMN connection degrees and builds valid OA/Ops scenario presets', () => {
    const oaDoc = createScenarioPresetDocument('oa_approval', 'oa_leave', '请假审批')
    expect(inspectTopologyIssues(oaDoc)).toEqual([])
    // Start already has 1 outgoing edge, so adding a 2nd outgoing edge directly from start must be rejected:
    expect(validateEdgeConnection(oaDoc, 'start', 'end')).toContain('只能拉出 1 条连线')
    // Task node already has 1 incoming edge, so connecting another branch directly into it without gateway must be rejected:
    expect(validateEdgeConnection(oaDoc, 'xor_approval', 'manager_approval')).toContain('只能接收 1 条常规进入连线')

    const opsDoc = createScenarioPresetDocument('ops_alert', 'sre_pod_alert', '生产告警自愈')
    expect(inspectTopologyIssues(opsDoc)).toEqual([])
    const serializedOps = serializeVisualDocumentToDraftContent(
      opsDoc,
      {models: null, inputSchemaSource: null, outputSchemaSource: null, nodeBindingsSource: null, eventRoutesSource: null},
      0,
    )
    const reparsedOps = parseDraftToVisualDocument(serializedOps, 0, 'sre_pod_alert', '生产告警自愈')
    expect(inspectTopologyIssues(reparsedOps)).toEqual([])
    expect(reparsedOps.nodes.map(n => n.kind)).toEqual(['START', 'AGENT', 'XOR_GATEWAY', 'SERVICE', 'HUMAN', 'END'])
  })
})
