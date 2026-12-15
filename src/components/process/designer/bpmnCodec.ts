import type {DraftContentVO, DraftModelSourceVO} from '../../../api/processDrafts'

export const BPMN_NS = 'http://www.omg.org/spec/BPMN/20100524/MODEL'
export const BPMNDI_NS = 'http://www.omg.org/spec/BPMN/20100524/DI'
export const DC_NS = 'http://www.omg.org/spec/DD/20100524/DC'
export const DI_NS = 'http://www.omg.org/spec/DD/20100524/DI'

export type VisualNodeKind =
  | 'START'
  | 'END'
  | 'HUMAN'
  | 'SERVICE'
  | 'AGENT'
  | 'RULE'
  | 'XOR_GATEWAY'
  | 'AND_SPLIT'
  | 'AND_JOIN'
  | 'TIMER'
  | 'EVENT_WAIT'
  | 'SUBPROCESS'
  | 'LOOP'
  | 'MULTI_INSTANCE'

export type SchemaScalarType = 'string' | 'integer' | 'boolean'
export type SchemaFieldType = SchemaScalarType | 'object' | 'array'

export type SchemaFieldRow = Readonly<{
  name: string
  type: SchemaFieldType
  required: boolean
  maxLength?: number
  minimum?: number
  maximum?: number
  itemType?: SchemaScalarType
  maxItems?: number
}>

export type ProcessSchemaWire = Record<string, unknown>

export type MappingRow = Readonly<{
  target: string
  source: string
}>

export type PolicyActionType = 'END' | 'WAIT_RECOVERY' | 'RETRY' | 'BRANCH'

export type PolicyActionWire = Readonly<{
  action: PolicyActionType
  branchTarget?: string | null
}>

export type NodePolicyWire = Readonly<{
  nodeTimeout: string
  attemptTimeout: string
  dispatchTimeout: string
  onFailure: PolicyActionWire
  onAttemptTimeout: PolicyActionWire
  onNodeTimeout: PolicyActionWire
  retry: Readonly<{
    maxAttempts: number
    backoff: string
    retryableCodes: readonly string[]
  }>
  cancel: 'BEST_EFFORT_STOP'
  onUnknownEffect: 'WAIT_RECOVERY'
}>

export type ConditionOperator = 'EQ' | 'NE' | 'GT' | 'GE' | 'LT' | 'LE'

export type ConditionWire =
  | Readonly<{op: ConditionOperator | 'AND' | 'OR' | 'NOT'; args: readonly ConditionWire[]}>
  | Readonly<{path: string}>
  | Readonly<{literal: unknown}>

export type ServiceEffectMode = 'READ_ONLY' | 'TRANSACTIONAL_RECEIPT' | 'EXTERNAL_IDEMPOTENT'

export type CapabilityRefWire = Readonly<{
  capabilityKey: string
  version: number
  inputSchemaSha256: string
  outputSchemaSha256: string
  effectMode: ServiceEffectMode
}>

export function normalizeServiceEffectMode(raw: unknown): ServiceEffectMode {
  if (raw === 'READ_ONLY' || raw === 'TRANSACTIONAL_RECEIPT' || raw === 'EXTERNAL_IDEMPOTENT') {
    return raw
  }
  return 'EXTERNAL_IDEMPOTENT'
}

export type DecisionRefWire = Readonly<{
  definitionKey: string
  modelSha256: string
  inputMapping: readonly MappingRow[]
  outputMapping: readonly MappingRow[]
}>

export type TemplateRefWire = Readonly<{
  key: string
  version: number
  contentSha256: string
}>

export type AgentBindingWire = Readonly<{
  defaultTemplate: TemplateRefWire
  allowedTemplates: readonly TemplateRefWire[]
  parameterSchema: ProcessSchemaWire
  parameterDefaults: Record<string, unknown>
  overridableParameters: readonly string[]
  configurationRef?: TemplateRefWire
}>

export type HumanBindingWire = Readonly<{
  candidateBindingRef: string
  resultSchema: ProcessSchemaWire
  dueAfter: string
}>

export type MergeWire = Readonly<{
  target: string
  sourceNodeIds: readonly string[]
  reducer: 'EXCLUSIVE' | 'COLLECT_INDEXED' | 'ALL' | 'ANY' | 'SUM'
}>

export type LoopControlWire = Readonly<{
  maxIterations: number
  condition: ConditionWire
  carrySchema: ProcessSchemaWire
  initialCarry: Record<string, unknown>
  carryMapping: readonly MappingRow[]
}>

export type MultiInstanceControlWire = Readonly<{
  itemsSource: string
  sequential: boolean
  maxItems: number
  completionCondition?: ConditionWire
}>

export type SubprocessControlWire = Readonly<{
  definitionKey: string
  modelSha256: string
}>

export type NodeBindingWire = Readonly<{
  nodeId: string
  kind: string
  inputSchema: ProcessSchemaWire
  outputSchema: ProcessSchemaWire
  inputMapping: readonly MappingRow[]
  outputMapping: readonly MappingRow[]
  policy: NodePolicyWire
  service?: CapabilityRefWire
  rule?: DecisionRefWire
  agent?: AgentBindingWire
  human?: HumanBindingWire
  control?: LoopControlWire | MultiInstanceControlWire | SubprocessControlWire
  merge?: readonly MergeWire[]
}>

export type EventRouteWire = Readonly<{
  routeKey: string
  version: number
  type: string
  mode: 'START' | 'SIGNAL'
  sourceRef: string
  payloadSchema: ProcessSchemaWire
  mapping: readonly MappingRow[]
  ttl: string
  targetDefinitionKey?: string
  targetNodeId?: string
  schedule?: Readonly<{
    startAt: string
    interval: string
    endAt?: string
    maxOccurrences?: number
  }>
}>

export type DesignerNodeModel = Readonly<{
  id: string
  name: string
  kind: VisualNodeKind
  position: Readonly<{x: number; y: number}>
  defaultEdgeId?: string
  timerDuration?: string
  messageRef?: string
  messageName?: string
  calledElement?: string
  innerSubProcessXml?: string
  binding?: NodeBindingWire
}>

export type DesignerEdgeModel = Readonly<{
  id: string
  name: string
  source: string
  target: string
  condition?: ConditionWire
}>

export type VisualProcessDocument = Readonly<{
  definitionKey: string
  processName: string
  nodes: readonly DesignerNodeModel[]
  edges: readonly DesignerEdgeModel[]
  inputSchema: ProcessSchemaWire
  outputSchema: ProcessSchemaWire
  eventRoutes: readonly EventRouteWire[]
  extraBindings: readonly NodeBindingWire[]
}>

const ZERO_SHA = '0'.repeat(64)

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n))
}

export function sha256HexUtf8Sync(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000)
  const bitLenLo = (bytes.length * 8) >>> 0
  const totalLen = (((bytes.length + 9 + 63) >> 6) << 6)
  const padded = new Uint8Array(totalLen)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(totalLen - 8, bitLenHi, false)
  view.setUint32(totalLen - 4, bitLenLo, false)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19
  const w = new Uint32Array(64)

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false)
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0
      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }
    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map(word => word.toString(16).padStart(8, '0'))
    .join('')
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(item => canonicalJson(item)).join(',')}]`
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
  }
  return 'null'
}

export function canonicalSchemaSha256(schema: ProcessSchemaWire): string {
  return sha256HexUtf8Sync(canonicalJson(schema))
}

export const EMPTY_OBJECT_SCHEMA: ProcessSchemaWire = {
  type: 'object',
  properties: {},
  required: [],
  additionalProperties: false,
}

const EMPTY_SCHEMA_SHA = canonicalSchemaSha256(EMPTY_OBJECT_SCHEMA)

export function defaultNodePolicy(): NodePolicyWire {
  return {
    nodeTimeout: 'PT5M',
    attemptTimeout: 'PT1M',
    dispatchTimeout: 'PT30S',
    onFailure: {action: 'END', branchTarget: null},
    onAttemptTimeout: {action: 'RETRY', branchTarget: null},
    onNodeTimeout: {action: 'END', branchTarget: null},
    retry: {
      maxAttempts: 2,
      backoff: 'PT5S',
      retryableCodes: ['WORKER_TRANSIENT'],
    },
    cancel: 'BEST_EFFORT_STOP',
    onUnknownEffect: 'WAIT_RECOVERY',
  }
}

export function defaultSimpleCondition(): ConditionWire {
  return {
    op: 'EQ',
    args: [{path: 'approved'}, {literal: true}],
  }
}

export function createDefaultNodeModel(
  kind: VisualNodeKind,
  id: string,
  name: string,
  position: {x: number; y: number},
): DesignerNodeModel {
  const base = {id, name, kind, position}
  const policy = defaultNodePolicy()

  switch (kind) {
    case 'START':
    case 'END':
    case 'XOR_GATEWAY':
    case 'AND_SPLIT':
      return base
    case 'HUMAN': {
      const resultSchema: ProcessSchemaWire = {
        type: 'object',
        properties: {approved: {type: 'boolean'}},
        required: ['approved'],
        additionalProperties: false,
      }
      return {
        ...base,
        binding: {
          nodeId: id,
          kind: 'HUMAN',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: resultSchema,
          inputMapping: [],
          outputMapping: [],
          policy,
          human: {
            candidateBindingRef: 'approver_group_default',
            resultSchema,
            dueAfter: 'PT4M',
          },
        },
      }
    }
    case 'SERVICE':
      return {
        ...base,
        binding: {
          nodeId: id,
          kind: 'SERVICE',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
          service: {
            capabilityKey: 'service_capability_v1',
            version: 1,
            inputSchemaSha256: EMPTY_SCHEMA_SHA,
            outputSchemaSha256: EMPTY_SCHEMA_SHA,
            effectMode: 'EXTERNAL_IDEMPOTENT',
          },
        },
      }
    case 'AGENT': {
      const tpl: TemplateRefWire = {key: 'assistant_template', version: 1, contentSha256: ZERO_SHA}
      return {
        ...base,
        binding: {
          nodeId: id,
          kind: 'AGENT',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
          agent: {
            defaultTemplate: tpl,
            allowedTemplates: [tpl],
            parameterSchema: EMPTY_OBJECT_SCHEMA,
            parameterDefaults: {},
            overridableParameters: [],
          },
        },
      }
    }
    case 'RULE':
      return {
        ...base,
        binding: {
          nodeId: id,
          kind: 'RULE',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
          rule: {
            definitionKey: 'decision_rule',
            modelSha256: ZERO_SHA,
            inputMapping: [],
            outputMapping: [],
          },
        },
      }
    case 'TIMER':
      return {
        ...base,
        timerDuration: 'PT30S',
        binding: {
          nodeId: id,
          kind: 'TIMER',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
        },
      }
    case 'EVENT_WAIT':
      return {
        ...base,
        messageRef: `msg_${id}`,
        messageName: `signal_${id}`,
        binding: {
          nodeId: id,
          kind: 'EVENT_WAIT',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
        },
      }
    case 'SUBPROCESS':
      return {
        ...base,
        calledElement: 'child_process',
        binding: {
          nodeId: id,
          kind: 'SUBPROCESS',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
          control: {
            definitionKey: 'child_process',
            modelSha256: ZERO_SHA,
          },
        },
      }
    case 'AND_JOIN':
      return {
        ...base,
        binding: {
          nodeId: id,
          kind: 'AND_JOIN',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: {
            type: 'object',
            properties: {merged: {type: 'boolean'}},
            required: ['merged'],
            additionalProperties: false,
          },
          inputMapping: [],
          outputMapping: [],
          policy,
          merge: [{target: 'merged', sourceNodeIds: ['branch_a'], reducer: 'ALL'}],
        },
      }
    case 'LOOP':
      return {
        ...base,
        innerSubProcessXml: defaultSubProcessInnerXml(id),
        binding: {
          nodeId: id,
          kind: 'LOOP',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: EMPTY_OBJECT_SCHEMA,
          inputMapping: [],
          outputMapping: [],
          policy,
          control: {
            maxIterations: 5,
            condition: {op: 'EQ', args: [{path: 'done'}, {literal: false}]},
            carrySchema: {
              type: 'object',
              properties: {done: {type: 'boolean'}},
              required: ['done'],
              additionalProperties: false,
            },
            initialCarry: {done: false},
            carryMapping: [{target: 'done', source: 'scope.done'}],
          },
        },
      }
    case 'MULTI_INSTANCE':
      return {
        ...base,
        innerSubProcessXml: defaultSubProcessInnerXml(id),
        binding: {
          nodeId: id,
          kind: 'MULTI_INSTANCE',
          inputSchema: EMPTY_OBJECT_SCHEMA,
          outputSchema: {
            type: 'object',
            properties: {results: {type: 'array', items: {type: 'string'}, maxItems: 10}},
            required: ['results'],
            additionalProperties: false,
          },
          inputMapping: [],
          outputMapping: [],
          policy,
          control: {
            itemsSource: 'input.items',
            sequential: false,
            maxItems: 10,
          },
          merge: [{target: 'results', sourceNodeIds: [`${id}.step`], reducer: 'COLLECT_INDEXED'}],
        },
      }
  }
}

function defaultSubProcessInnerXml(scopeId: string): string {
  return [
    `      <startEvent id="${escapeXml(scopeId)}_start" name="子流程开始"/>`,
    `      <sequenceFlow id="${escapeXml(scopeId)}_flow" sourceRef="${escapeXml(scopeId)}_start" targetRef="${escapeXml(scopeId)}_end"/>`,
    `      <endEvent id="${escapeXml(scopeId)}_end" name="子流程结束"/>`,
  ].join('\n')
}

export function schemaToFieldRows(schema: ProcessSchemaWire | undefined): SchemaFieldRow[] {
  if (!schema || schema.type !== 'object' || typeof schema.properties !== 'object' || schema.properties === null) {
    return []
  }
  const requiredSet = new Set(Array.isArray(schema.required) ? schema.required.map(String) : [])
  const props = schema.properties as Record<string, Record<string, unknown>>
  return Object.entries(props).map(([name, spec]) => {
    const rawType = typeof spec?.type === 'string' ? spec.type : 'string'
    const type: SchemaFieldType = (['string', 'integer', 'boolean', 'object', 'array'] as const).includes(rawType as SchemaFieldType)
      ? (rawType as SchemaFieldType)
      : 'string'
    const items = typeof spec?.items === 'object' && spec.items !== null ? (spec.items as Record<string, unknown>) : undefined
    const rawItemType = typeof items?.type === 'string' ? items.type : 'string'
    const itemType: SchemaScalarType = (['string', 'integer', 'boolean'] as const).includes(rawItemType as SchemaScalarType)
      ? (rawItemType as SchemaScalarType)
      : 'string'
    return {
      name,
      type,
      required: requiredSet.has(name),
      ...(typeof spec?.maxLength === 'number' ? {maxLength: spec.maxLength} : {}),
      ...(typeof spec?.minimum === 'number' ? {minimum: spec.minimum} : {}),
      ...(typeof spec?.maximum === 'number' ? {maximum: spec.maximum} : {}),
      ...(type === 'array' ? {itemType, maxItems: typeof spec?.maxItems === 'number' ? spec.maxItems : 32} : {}),
    }
  })
}

export function fieldRowsToSchema(rows: readonly SchemaFieldRow[], scalarOnly = false): ProcessSchemaWire {
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  for (const row of rows) {
    const key = row.name.trim()
    if (!key) continue
    const effectiveType: SchemaFieldType = scalarOnly && (row.type === 'object' || row.type === 'array')
      ? 'string'
      : row.type
    if (effectiveType === 'string') {
      properties[key] = {
        type: 'string',
        ...(typeof row.maxLength === 'number' && row.maxLength >= 0 ? {maxLength: row.maxLength} : {}),
      }
    } else if (effectiveType === 'integer') {
      properties[key] = {
        type: 'integer',
        ...(typeof row.minimum === 'number' ? {minimum: row.minimum} : {}),
        ...(typeof row.maximum === 'number' ? {maximum: row.maximum} : {}),
      }
    } else if (effectiveType === 'boolean') {
      properties[key] = {type: 'boolean'}
    } else if (effectiveType === 'array') {
      properties[key] = {
        type: 'array',
        items: {type: row.itemType ?? 'string'},
        maxItems: typeof row.maxItems === 'number' && row.maxItems >= 0 && row.maxItems <= 256 ? row.maxItems : 32,
      }
    } else {
      properties[key] = {...EMPTY_OBJECT_SCHEMA}
    }
    if (row.required) required.push(key)
  }
  return {
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  }
}

function canonicalJsonString(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJsonString).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJsonString(v)}`).join(',')}}`
}

export async function sha256HexUtf8(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

export async function computeSchemaSha256(schema: ProcessSchemaWire): Promise<string> {
  return sha256HexUtf8(canonicalJsonString(schema))
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function directChildren(parent: Element, localName?: string): Element[] {
  const list: Element[] = []
  for (let el = parent.firstElementChild; el !== null; el = el.nextElementSibling) {
    if (!localName || el.localName === localName) list.push(el)
  }
  return list
}

export function computeAutoLayout(
  nodeIds: readonly string[],
  edges: readonly {source: string; target: string}[],
): Map<string, {x: number; y: number}> {
  const inDegree = new Map<string, number>()
  const adj = new Map<string, string[]>()
  for (const id of nodeIds) {
    inDegree.set(id, 0)
    adj.set(id, [])
  }
  for (const edge of edges) {
    if (!adj.has(edge.source) || !inDegree.has(edge.target)) continue
    adj.get(edge.source)!.push(edge.target)
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1)
  }

  const layer = new Map<string, number>()
  const queue: string[] = []
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id)
      layer.set(id, 0)
    }
  }
  if (queue.length === 0 && nodeIds.length > 0) {
    queue.push(nodeIds[0])
    layer.set(nodeIds[0], 0)
  }

  while (queue.length > 0) {
    const curr = queue.shift()!
    const currLayer = layer.get(curr) ?? 0
    for (const next of adj.get(curr) ?? []) {
      const candidate = currLayer + 1
      if (!layer.has(next) || (layer.get(next)! < candidate && candidate < nodeIds.length)) {
        layer.set(next, candidate)
      }
      const nextDeg = (inDegree.get(next) ?? 1) - 1
      inDegree.set(next, nextDeg)
      if (nextDeg === 0) queue.push(next)
    }
  }

  for (const id of nodeIds) {
    if (!layer.has(id)) layer.set(id, 0)
  }

  const columns = new Map<number, string[]>()
  for (const id of nodeIds) {
    const col = layer.get(id) ?? 0
    const group = columns.get(col) ?? []
    group.push(id)
    columns.set(col, group)
  }

  const coords = new Map<string, {x: number; y: number}>()
  for (const [col, ids] of columns.entries()) {
    ids.forEach((id, rowIdx) => {
      coords.set(id, {
        x: 80 + col * 240,
        y: 120 + rowIdx * 120 - ((ids.length - 1) * 60),
      })
    })
  }
  return coords
}

function parseJsonOrFallback<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || !raw.trim()) return fallback
  const parsed = JSON.parse(raw) as T
  return parsed
}

export type ScenarioPresetKind = 'minimal' | 'oa_approval' | 'ops_alert'

export function validateEdgeConnection(
  doc: VisualProcessDocument,
  source: string,
  target: string,
): string | null {
  if (!source || !target) return '请选择有效的起点和终点节点。'
  if (source === target) {
    return '节点不能直接连接到自身；如需循环执行，请使用“循环子流程”。'
  }
  if (doc.edges.some(e => e.source === source && e.target === target)) {
    return '该起点到终点之间已存在连线。'
  }
  const sourceNode = doc.nodes.find(n => n.id === source)
  const targetNode = doc.nodes.find(n => n.id === target)
  if (!sourceNode || !targetNode) return '未找到连线起点或终点节点。'
  if (sourceNode.kind === 'END') return '“结束”节点不能继续拉出后续连线。'
  if (targetNode.kind === 'START') return '“开始”节点不能接收进入连线。'

  const existingOut = doc.edges.filter(e => e.source === source)
  const existingInOnSource = doc.edges.filter(e => e.target === source)
  const existingIn = doc.edges.filter(e => e.target === target)
  const existingOutOnTarget = doc.edges.filter(e => e.source === target)

  const singleOutKinds = new Set<VisualNodeKind>([
    'START', 'AND_JOIN', 'HUMAN', 'SERVICE', 'AGENT', 'RULE', 'TIMER', 'EVENT_WAIT', 'SUBPROCESS', 'LOOP', 'MULTI_INSTANCE',
  ])
  if (singleOutKinds.has(sourceNode.kind) && existingOut.length >= 1) {
    return `“${sourceNode.name} (${sourceNode.id})”只能拉出 1 条连线。如需按条件分流，请先连接“排他网关 (XOR)”；如需并发执行多条路径，请先连接“并行分支 (Split)”。`
  }

  const singleInKinds = new Set<VisualNodeKind>([
    'AND_SPLIT', 'HUMAN', 'SERVICE', 'AGENT', 'RULE', 'TIMER', 'EVENT_WAIT', 'SUBPROCESS', 'LOOP', 'MULTI_INSTANCE',
  ])
  if (singleInKinds.has(targetNode.kind) && existingIn.length >= 1) {
    return `“${targetNode.name} (${targetNode.id})”只能接收 1 条常规进入连线。多条分支汇合时，请先连入“排他网关 (XOR)”（任一分支到达）、“并行汇合 (Join)”（等待全部分支）或直接连入“结束”。`
  }

  if (sourceNode.kind === 'XOR_GATEWAY' && existingInOnSource.length > 1 && existingOut.length >= 1) {
    return `排他网关“${sourceNode.name}”已汇合多条进入连线，不能同时分流多条出去的连线；请再串联一个排他网关用于分流。`
  }
  if (targetNode.kind === 'XOR_GATEWAY' && existingOutOnTarget.length > 1 && existingIn.length >= 1) {
    return `排他网关“${targetNode.name}”已分流多条连线，不能同时接收多条进入连线；请在前置位置使用独立的排他网关汇合。`
  }

  return null
}

export function inspectTopologyIssues(doc: VisualProcessDocument): string[] {
  const issues: string[] = []
  for (const node of doc.nodes) {
    const inCount = doc.edges.filter(e => e.target === node.id).length
    const outCount = doc.edges.filter(e => e.source === node.id).length
    switch (node.kind) {
      case 'START':
        if (inCount !== 0 || outCount !== 1) {
          issues.push(`开始节点 (${node.id}) 需且仅需 1 条出线（当前出线 ${outCount}）。如需分支请先连入网关。`)
        }
        break
      case 'END':
        if (inCount < 1 || outCount !== 0) {
          issues.push(`结束节点 (${node.id}) 至少需要 1 条入线且不能有出线（当前入线 ${inCount}）。`)
        }
        break
      case 'AND_SPLIT':
        if (inCount !== 1 || outCount < 2) {
          issues.push(`并行分支 (${node.id}) 需 1 条入线和至少 2 条出线（当前入 ${inCount} / 出 ${outCount}）。`)
        }
        break
      case 'AND_JOIN':
        if (inCount < 2 || outCount !== 1) {
          issues.push(`并行汇合 (${node.id}) 需至少 2 条入线和 1 条出线（当前入 ${inCount} / 出 ${outCount}）。`)
        }
        break
      case 'XOR_GATEWAY':
        if (inCount < 1 || outCount < 1 || (inCount > 1 && outCount > 1)) {
          issues.push(`排他网关 (${node.id}) 不能同时多进多出（当前入 ${inCount} / 出 ${outCount}）。`)
        }
        break
      default:
        if (inCount !== 1 || outCount !== 1) {
          issues.push(`任务/事件节点“${node.name} (${node.id})”需 1 进 1 出（当前入 ${inCount} / 出 ${outCount}）。`)
        }
        break
    }
  }
  return issues
}

export function createMinimalVisualDocument(definitionKey: string, title: string): VisualProcessDocument {
  const safeKey = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(definitionKey) ? definitionKey : 'process_main'
  return {
    definitionKey: safeKey,
    processName: title.trim() || safeKey,
    nodes: [
      {id: 'start', name: '开始', kind: 'START', position: {x: 80, y: 180}},
      {id: 'end', name: '结束', kind: 'END', position: {x: 380, y: 180}},
    ],
    edges: [
      {id: 'flow_start_end', name: '', source: 'start', target: 'end'},
    ],
    inputSchema: {...EMPTY_OBJECT_SCHEMA},
    outputSchema: {...EMPTY_OBJECT_SCHEMA},
    eventRoutes: [],
    extraBindings: [],
  }
}

export function createScenarioPresetDocument(
  preset: ScenarioPresetKind,
  definitionKey: string,
  title: string,
): VisualProcessDocument {
  if (preset === 'minimal') return createMinimalVisualDocument(definitionKey, title)
  const safeKey = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/.test(definitionKey) ? definitionKey : 'process_main'
  const processName = title.trim() || safeKey

  if (preset === 'oa_approval') {
    const humanBase = createDefaultNodeModel('HUMAN', 'manager_approval', '部门主管审批', {x: 290, y: 180})
    const xorNode: DesignerNodeModel = {
      ...createDefaultNodeModel('XOR_GATEWAY', 'xor_approval', '审批结果判断', {x: 540, y: 180}),
      defaultEdgeId: 'flow_reject_end',
    }
    const archiveNode = createDefaultNodeModel('SERVICE', 'archive_notice', '归档与结果通知', {x: 790, y: 100})
    const approvedResultSchema = fieldRowsToSchema([{name: 'approved', type: 'boolean', required: true}], true)
    return {
      definitionKey: safeKey,
      processName,
      inputSchema: fieldRowsToSchema([
        {name: 'applicant', type: 'string', required: true, maxLength: 64},
        {name: 'amount', type: 'integer', required: true, minimum: 1},
        {name: 'reason', type: 'string', required: true, maxLength: 256},
      ]),
      outputSchema: fieldRowsToSchema([{name: 'approved', type: 'boolean', required: true}]),
      nodes: [
        {id: 'start', name: '提交申请', kind: 'START', position: {x: 70, y: 180}},
        {
          ...humanBase,
          binding: {
            ...humanBase.binding!,
            outputSchema: approvedResultSchema,
            outputMapping: [{target: 'approved', source: 'nodes.manager_approval.output.approved'}],
            human: {
              candidateBindingRef: 'dept_manager_role',
              resultSchema: approvedResultSchema,
              dueAfter: 'PT4M',
            },
          },
        },
        xorNode,
        {
          ...archiveNode,
          binding: {
            ...archiveNode.binding!,
            service: {
              ...archiveNode.binding!.service!,
              capabilityKey: 'oa_approval_archive_v1',
              effectMode: 'EXTERNAL_IDEMPOTENT',
            },
          },
        },
        {id: 'end', name: '流程结束', kind: 'END', position: {x: 1040, y: 180}},
      ],
      edges: [
        {id: 'flow_start_approve', name: '', source: 'start', target: 'manager_approval'},
        {id: 'flow_approve_xor', name: '', source: 'manager_approval', target: 'xor_approval'},
        {
          id: 'flow_pass_archive',
          name: '审批通过',
          source: 'xor_approval',
          target: 'archive_notice',
          condition: {op: 'EQ', args: [{path: 'approved'}, {literal: true}]},
        },
        {id: 'flow_archive_end', name: '', source: 'archive_notice', target: 'end'},
        {id: 'flow_reject_end', name: '驳回(默认)', source: 'xor_approval', target: 'end'},
      ],
      eventRoutes: [],
      extraBindings: [],
    }
  }

  // ops_alert preset
  const agentBase = createDefaultNodeModel('AGENT', 'agent_diagnose', '告警根因分析 Agent', {x: 290, y: 180})
  const agentInSchema = fieldRowsToSchema([
    {name: 'alertname', type: 'string', required: true, maxLength: 128},
    {name: 'severity', type: 'string', required: true, maxLength: 32},
    {name: 'summary', type: 'string', required: true, maxLength: 512},
  ])
  const agentOutSchema = fieldRowsToSchema([
    {name: 'autoRecover', type: 'boolean', required: true},
    {name: 'diagnosis', type: 'string', required: true, maxLength: 512},
  ])
  const xorNode: DesignerNodeModel = {
    ...createDefaultNodeModel('XOR_GATEWAY', 'xor_remediate', '自愈策略判断', {x: 550, y: 180}),
    defaultEdgeId: 'flow_to_oncall',
  }
  const healService = createDefaultNodeModel('SERVICE', 'auto_heal_task', '执行自动恢复任务', {x: 810, y: 95})
  const oncallHuman = createDefaultNodeModel('HUMAN', 'oncall_confirm', '值班工程师人工确认', {x: 810, y: 265})

  return {
    definitionKey: safeKey,
    processName,
    inputSchema: fieldRowsToSchema([
      {name: 'alertname', type: 'string', required: true, maxLength: 128},
      {name: 'severity', type: 'string', required: true, maxLength: 32},
      {name: 'service', type: 'string', required: true, maxLength: 128},
      {name: 'summary', type: 'string', required: true, maxLength: 512},
    ]),
    outputSchema: fieldRowsToSchema([
      {name: 'autoRecover', type: 'boolean', required: true},
      {name: 'diagnosis', type: 'string', required: false, maxLength: 512},
    ]),
    nodes: [
      {id: 'start', name: '接收生产告警', kind: 'START', position: {x: 70, y: 180}},
      {
        ...agentBase,
        binding: {
          ...agentBase.binding!,
          inputSchema: agentInSchema,
          outputSchema: agentOutSchema,
          inputMapping: [
            {target: 'alertname', source: 'input.alertname'},
            {target: 'severity', source: 'input.severity'},
            {target: 'summary', source: 'input.summary'},
          ],
          outputMapping: [
            {target: 'autoRecover', source: 'nodes.agent_diagnose.output.autoRecover'},
            {target: 'diagnosis', source: 'nodes.agent_diagnose.output.diagnosis'},
          ],
          agent: {
            ...agentBase.binding!.agent!,
            defaultTemplate: {key: 'sre_alert_diagnoser', version: 1, contentSha256: '0'.repeat(64)},
            allowedTemplates: [{key: 'sre_alert_diagnoser', version: 1, contentSha256: '0'.repeat(64)}],
          },
        },
      },
      xorNode,
      {
        ...healService,
        binding: {
          ...healService.binding!,
          service: {
            ...healService.binding!.service!,
            capabilityKey: 'sre_auto_remediation_v1',
            effectMode: 'EXTERNAL_IDEMPOTENT',
          },
        },
      },
      {
        ...oncallHuman,
        binding: {
          ...oncallHuman.binding!,
          human: {
            ...oncallHuman.binding!.human!,
            candidateBindingRef: 'sre_oncall_role',
          },
        },
      },
      {id: 'end', name: '处置完成', kind: 'END', position: {x: 1080, y: 180}},
    ],
    edges: [
      {id: 'flow_start_agent', name: '', source: 'start', target: 'agent_diagnose'},
      {id: 'flow_agent_xor', name: '', source: 'agent_diagnose', target: 'xor_remediate'},
      {
        id: 'flow_auto_heal',
        name: '可自动自愈',
        source: 'xor_remediate',
        target: 'auto_heal_task',
        condition: {op: 'EQ', args: [{path: 'autoRecover'}, {literal: true}]},
      },
      {id: 'flow_heal_end', name: '', source: 'auto_heal_task', target: 'end'},
      {id: 'flow_to_oncall', name: '转人工确认(默认)', source: 'xor_remediate', target: 'oncall_confirm'},
      {id: 'flow_oncall_end', name: '', source: 'oncall_confirm', target: 'end'},
    ],
    eventRoutes: [],
    extraBindings: [],
  }
}

const FLOW_TAGS = new Set([
  'startEvent',
  'endEvent',
  'exclusiveGateway',
  'parallelGateway',
  'serviceTask',
  'businessRuleTask',
  'userTask',
  'intermediateCatchEvent',
  'subProcess',
  'callActivity',
])

export function parseDraftToVisualDocument(
  content: DraftContentVO,
  bpmnIndex: number,
  fallbackDefinitionKey: string,
  fallbackTitle: string,
): VisualProcessDocument {
  const inputSchema = parseJsonOrFallback<ProcessSchemaWire>(content.inputSchemaSource, {...EMPTY_OBJECT_SCHEMA})
  const outputSchema = parseJsonOrFallback<ProcessSchemaWire>(content.outputSchemaSource, {...EMPTY_OBJECT_SCHEMA})
  const allBindings = parseJsonOrFallback<NodeBindingWire[]>(content.nodeBindingsSource, [])
  const eventRoutes = parseJsonOrFallback<EventRouteWire[]>(content.eventRoutesSource, [])

  const model = content.models?.[bpmnIndex]
  if (!model || model.type !== 'BPMN' || !model.xml.trim()) {
    return {
      ...createMinimalVisualDocument(model?.definitionKey?.trim() || fallbackDefinitionKey, fallbackTitle),
      inputSchema,
      outputSchema,
      eventRoutes,
    }
  }

  const doc = new DOMParser().parseFromString(model.xml, 'application/xml')
  if (doc.querySelector('parsererror')) {
    throw new Error('BPMN XML 解析失败，请在源码视图修正 XML 语法错误。')
  }
  const root = doc.documentElement
  if (root.localName !== 'definitions') {
    throw new Error('BPMN 根节点必须是 definitions。')
  }

  const messages = new Map<string, string>()
  for (const msg of directChildren(root, 'message')) {
    const id = msg.getAttribute('id')?.trim()
    if (id) messages.set(id, msg.getAttribute('name')?.trim() || id)
  }

  const boundsByElement = new Map<string, {x: number; y: number}>()
  for (const diagram of directChildren(root, 'BPMNDiagram')) {
    for (const plane of directChildren(diagram, 'BPMNPlane')) {
      for (const shape of directChildren(plane, 'BPMNShape')) {
        const ref = shape.getAttribute('bpmnElement')?.trim()
        const bounds = directChildren(shape, 'Bounds')[0]
        if (ref && bounds) {
          const x = Number(bounds.getAttribute('x'))
          const y = Number(bounds.getAttribute('y'))
          if (Number.isFinite(x) && Number.isFinite(y)) {
            boundsByElement.set(ref, {x, y})
          }
        }
      }
    }
  }

  const processEl = directChildren(root, 'process')[0]
  if (!processEl) {
    throw new Error('BPMN definitions 中未找到 process 元素。')
  }

  const definitionKey = processEl.getAttribute('id')?.trim() || model.definitionKey.trim() || fallbackDefinitionKey
  const processName = processEl.getAttribute('name')?.trim() || fallbackTitle || definitionKey

  const bindingMap = new Map<string, NodeBindingWire>()
  for (const b of allBindings) {
    if (b && typeof b.nodeId === 'string') bindingMap.set(b.nodeId, b)
  }

  const edges: DesignerEdgeModel[] = []
  const incomingCount = new Map<string, number>()
  for (const flow of directChildren(processEl, 'sequenceFlow')) {
    const id = flow.getAttribute('id')?.trim() || `flow_${edges.length + 1}`
    const source = flow.getAttribute('sourceRef')?.trim() || ''
    const target = flow.getAttribute('targetRef')?.trim() || ''
    const name = flow.getAttribute('name')?.trim() || ''
    incomingCount.set(target, (incomingCount.get(target) ?? 0) + 1)
    const condEl = directChildren(flow, 'conditionExpression')[0]
    let condition: ConditionWire | undefined
    if (condEl && condEl.textContent?.trim()) {
      condition = JSON.parse(condEl.textContent.trim()) as ConditionWire
    }
    edges.push({id, name, source, target, ...(condition ? {condition} : {})})
  }

  const rawNodeEls = directChildren(processEl).filter(el => FLOW_TAGS.has(el.localName))
  const autoCoords = computeAutoLayout(
    rawNodeEls.map((el, idx) => el.getAttribute('id')?.trim() || `node_${idx + 1}`),
    edges,
  )

  const usedBindingIds = new Set<string>()
  const serializer = new XMLSerializer()
  const nodes: DesignerNodeModel[] = rawNodeEls.map((el, idx) => {
    const id = el.getAttribute('id')?.trim() || `node_${idx + 1}`
    const name = el.getAttribute('name')?.trim() || id
    const tag = el.localName
    const binding = bindingMap.get(id)
    if (binding) usedBindingIds.add(id)
    const position = boundsByElement.get(id) ?? autoCoords.get(id) ?? {x: 100 + idx * 200, y: 160}

    let kind: VisualNodeKind = 'SERVICE'
    let timerDuration: string | undefined
    let messageRef: string | undefined
    let messageName: string | undefined
    let calledElement: string | undefined
    let innerSubProcessXml: string | undefined
    let defaultEdgeId: string | undefined

    switch (tag) {
      case 'startEvent':
        kind = 'START'
        break
      case 'endEvent':
        kind = 'END'
        break
      case 'exclusiveGateway':
        kind = 'XOR_GATEWAY'
        defaultEdgeId = el.getAttribute('default')?.trim() || undefined
        break
      case 'parallelGateway':
        kind = binding?.kind === 'AND_JOIN' || (incomingCount.get(id) ?? 0) > 1 ? 'AND_JOIN' : 'AND_SPLIT'
        break
      case 'userTask':
        kind = 'HUMAN'
        break
      case 'businessRuleTask':
        kind = 'RULE'
        break
      case 'serviceTask':
        kind = binding?.kind === 'AGENT' ? 'AGENT' : 'SERVICE'
        break
      case 'intermediateCatchEvent': {
        const timerEl = directChildren(el, 'timerEventDefinition')[0]
        const msgEl = directChildren(el, 'messageEventDefinition')[0]
        if (binding?.kind === 'EVENT_WAIT' || msgEl) {
          kind = 'EVENT_WAIT'
          messageRef = msgEl?.getAttribute('messageRef')?.trim() || `msg_${id}`
          messageName = (messageRef ? messages.get(messageRef) : undefined) || `signal_${id}`
        } else {
          kind = 'TIMER'
          timerDuration = (timerEl ? directChildren(timerEl, 'timeDuration')[0]?.textContent?.trim() : undefined) || 'PT30S'
        }
        break
      }
      case 'callActivity':
        kind = 'SUBPROCESS'
        calledElement = el.getAttribute('calledElement')?.trim() || undefined
        break
      case 'subProcess': {
        const isMulti = binding?.kind === 'MULTI_INSTANCE' || directChildren(el, 'multiInstanceLoopCharacteristics').length > 0
        kind = isMulti ? 'MULTI_INSTANCE' : 'LOOP'
        const innerEls = directChildren(el).filter(
          child => child.localName !== 'standardLoopCharacteristics' && child.localName !== 'multiInstanceLoopCharacteristics',
        )
        innerSubProcessXml = innerEls.length > 0
          ? innerEls.map(child => `      ${serializer.serializeToString(child)}`).join('\n')
          : defaultSubProcessInnerXml(id)
        break
      }
    }

    const normalizedBinding = binding?.service
      ? {...binding, service: {...binding.service, effectMode: normalizeServiceEffectMode(binding.service.effectMode)}}
      : binding

    return {
      id,
      name,
      kind,
      position,
      ...(defaultEdgeId ? {defaultEdgeId} : {}),
      ...(timerDuration ? {timerDuration} : {}),
      ...(messageRef ? {messageRef} : {}),
      ...(messageName ? {messageName} : {}),
      ...(calledElement ? {calledElement} : {}),
      ...(innerSubProcessXml ? {innerSubProcessXml} : {}),
      ...(normalizedBinding
        ? {binding: normalizedBinding}
        : createDefaultNodeModel(kind, id, name, position).binding
          ? {binding: createDefaultNodeModel(kind, id, name, position).binding}
          : {}),
    }
  })

  // Preserve bindings belonging to other BPMN models or nested subprocess nodes!
  const extraBindings = allBindings.filter(b => b && !usedBindingIds.has(b.nodeId))

  return {
    definitionKey,
    processName,
    nodes,
    edges,
    inputSchema,
    outputSchema,
    eventRoutes,
    extraBindings,
  }
}

export function serializeVisualDocumentToBpmnXml(doc: VisualProcessDocument): string {
  const safeKey = doc.definitionKey.trim() || 'process_main'
  const safeName = doc.processName.trim() || safeKey
  const outgoingByNode = new Map<string, DesignerEdgeModel[]>()
  const incomingByNode = new Map<string, DesignerEdgeModel[]>()
  for (const node of doc.nodes) {
    outgoingByNode.set(node.id, [])
    incomingByNode.set(node.id, [])
  }
  for (const edge of doc.edges) {
    outgoingByNode.get(edge.source)?.push(edge)
    incomingByNode.get(edge.target)?.push(edge)
  }

  const messages: {id: string; name: string}[] = []
  const seenMsgIds = new Set<string>()
  for (const node of doc.nodes) {
    if (node.kind === 'EVENT_WAIT') {
      const msgId = node.messageRef?.trim() || `msg_${node.id}`
      const msgName = node.messageName?.trim() || `signal_${node.id}`
      if (!seenMsgIds.has(msgId)) {
        seenMsgIds.add(msgId)
        messages.push({id: msgId, name: msgName})
      }
    }
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<definitions xmlns="${BPMN_NS}" xmlns:bpmndi="${BPMNDI_NS}" xmlns:dc="${DC_NS}" xmlns:di="${DI_NS}" id="defs_${escapeXml(safeKey)}" targetNamespace="https://stellar.egon.top/tianji/bpmn">`,
  ]

  for (const msg of messages) {
    lines.push(`  <message id="${escapeXml(msg.id)}" name="${escapeXml(msg.name)}"/>`)
  }

  lines.push(`  <process id="${escapeXml(safeKey)}" name="${escapeXml(safeName)}" isExecutable="true">`)

  const xorSplitDefaults = new Map<string, string>()
  for (const node of doc.nodes) {
    const out = outgoingByNode.get(node.id) ?? []
    const idAttr = `id="${escapeXml(node.id)}" name="${escapeXml(node.name || node.id)}"`
    switch (node.kind) {
      case 'START':
        lines.push(`    <startEvent ${idAttr}/>`)
        break
      case 'END':
        lines.push(`    <endEvent ${idAttr}/>`)
        break
      case 'XOR_GATEWAY': {
        if (out.length > 1) {
          const validDefault = out.find(e => e.id === node.defaultEdgeId)?.id ?? out[out.length - 1].id
          xorSplitDefaults.set(node.id, validDefault)
          lines.push(`    <exclusiveGateway ${idAttr} default="${escapeXml(validDefault)}"/>`)
        } else {
          lines.push(`    <exclusiveGateway ${idAttr}/>`)
        }
        break
      }
      case 'AND_SPLIT':
        lines.push(`    <parallelGateway ${idAttr} gatewayDirection="Diverging"/>`)
        break
      case 'AND_JOIN':
        lines.push(`    <parallelGateway ${idAttr} gatewayDirection="Converging"/>`)
        break
      case 'HUMAN':
        lines.push(`    <userTask ${idAttr}/>`)
        break
      case 'SERVICE':
      case 'AGENT':
        lines.push(`    <serviceTask ${idAttr}/>`)
        break
      case 'RULE':
        lines.push(`    <businessRuleTask ${idAttr}/>`)
        break
      case 'TIMER': {
        const dur = node.timerDuration?.trim() || 'PT30S'
        lines.push(`    <intermediateCatchEvent ${idAttr}>`)
        lines.push(`      <timerEventDefinition id="timer_def_${escapeXml(node.id)}">`)
        lines.push(`        <timeDuration>${escapeXml(dur)}</timeDuration>`)
        lines.push('      </timerEventDefinition>')
        lines.push('    </intermediateCatchEvent>')
        break
      }
      case 'EVENT_WAIT': {
        const msgRef = node.messageRef?.trim() || `msg_${node.id}`
        lines.push(`    <intermediateCatchEvent ${idAttr}>`)
        lines.push(`      <messageEventDefinition id="msg_def_${escapeXml(node.id)}" messageRef="${escapeXml(msgRef)}"/>`)
        lines.push('    </intermediateCatchEvent>')
        break
      }
      case 'SUBPROCESS': {
        const subCtrl = node.binding?.control as SubprocessControlWire | undefined
        const called = subCtrl?.definitionKey || node.calledElement || 'child_process'
        lines.push(`    <callActivity ${idAttr} calledElement="${escapeXml(called)}"/>`)
        break
      }
      case 'LOOP': {
        lines.push(`    <subProcess ${idAttr}>`)
        lines.push(`      <standardLoopCharacteristics id="loop_${escapeXml(node.id)}"/>`)
        lines.push(node.innerSubProcessXml || defaultSubProcessInnerXml(node.id))
        lines.push('    </subProcess>')
        break
      }
      case 'MULTI_INSTANCE': {
        const miCtrl = node.binding?.control as MultiInstanceControlWire | undefined
        const seq = Boolean(miCtrl?.sequential)
        lines.push(`    <subProcess ${idAttr}>`)
        lines.push(`      <multiInstanceLoopCharacteristics id="mi_${escapeXml(node.id)}" isSequential="${seq}"/>`)
        lines.push(node.innerSubProcessXml || defaultSubProcessInnerXml(node.id))
        lines.push('    </subProcess>')
        break
      }
    }
  }

  for (const edge of doc.edges) {
    const nameAttr = edge.name.trim() ? ` name="${escapeXml(edge.name.trim())}"` : ''
    const defaultForSource = xorSplitDefaults.get(edge.source)
    const needsCondition = defaultForSource !== undefined && defaultForSource !== edge.id
    if (needsCondition) {
      const cond = edge.condition ?? defaultSimpleCondition()
      const condJson = escapeXml(JSON.stringify(cond))
      lines.push(`    <sequenceFlow id="${escapeXml(edge.id)}"${nameAttr} sourceRef="${escapeXml(edge.source)}" targetRef="${escapeXml(edge.target)}">`)
      lines.push(`      <conditionExpression>${condJson}</conditionExpression>`)
      lines.push('    </sequenceFlow>')
    } else {
      lines.push(`    <sequenceFlow id="${escapeXml(edge.id)}"${nameAttr} sourceRef="${escapeXml(edge.source)}" targetRef="${escapeXml(edge.target)}"/>`)
    }
  }

  lines.push('  </process>')

  // Emit BPMNDI layout coordinates so node positions survive round-trips and server validation
  const posByNode = new Map<string, {x: number; y: number}>()
  lines.push(`  <bpmndi:BPMNDiagram id="diagram_${escapeXml(safeKey)}">`)
  lines.push(`    <bpmndi:BPMNPlane id="plane_${escapeXml(safeKey)}" bpmnElement="${escapeXml(safeKey)}">`)
  for (const node of doc.nodes) {
    const x = Math.round(node.position.x)
    const y = Math.round(node.position.y)
    posByNode.set(node.id, {x, y})
    lines.push(`      <bpmndi:BPMNShape id="shape_${escapeXml(node.id)}" bpmnElement="${escapeXml(node.id)}">`)
    lines.push(`        <dc:Bounds x="${x}" y="${y}" width="180" height="68"/>`)
    lines.push('      </bpmndi:BPMNShape>')
  }
  for (const edge of doc.edges) {
    const src = posByNode.get(edge.source) ?? {x: 80, y: 160}
    const dst = posByNode.get(edge.target) ?? {x: 320, y: 160}
    lines.push(`      <bpmndi:BPMNEdge id="edge_${escapeXml(edge.id)}" bpmnElement="${escapeXml(edge.id)}">`)
    lines.push(`        <di:waypoint x="${src.x + 180}" y="${src.y + 34}"/>`)
    lines.push(`        <di:waypoint x="${dst.x}" y="${dst.y + 34}"/>`)
    lines.push('      </bpmndi:BPMNEdge>')
  }
  lines.push('    </bpmndi:BPMNPlane>')
  lines.push('  </bpmndi:BPMNDiagram>')
  lines.push('</definitions>')

  return lines.join('\n')
}

const BINDING_KINDS = new Set<VisualNodeKind>([
  'HUMAN',
  'SERVICE',
  'AGENT',
  'RULE',
  'TIMER',
  'EVENT_WAIT',
  'SUBPROCESS',
  'AND_JOIN',
  'LOOP',
  'MULTI_INSTANCE',
])

export function serializeVisualDocumentToDraftContent(
  doc: VisualProcessDocument,
  previousContent: DraftContentVO,
  bpmnIndex: number,
): DraftContentVO {
  const xml = serializeVisualDocumentToBpmnXml(doc)
  const existingModels: DraftModelSourceVO[] = previousContent.models ? [...previousContent.models] : []
  if (existingModels.length === 0) {
    existingModels.push({type: 'BPMN', definitionKey: doc.definitionKey, xml})
  } else {
    existingModels[bpmnIndex] = {type: 'BPMN', definitionKey: doc.definitionKey, xml}
  }

  const dmnShaByKey = new Map<string, string>()
  const bpmnShaByKey = new Map<string, string>()
  for (const m of existingModels) {
    if (!m.definitionKey.trim() || !m.xml.trim()) continue
    if (m.type === 'DMN') dmnShaByKey.set(m.definitionKey.trim(), sha256HexUtf8Sync(m.xml))
    if (m.type === 'BPMN') bpmnShaByKey.set(m.definitionKey.trim(), sha256HexUtf8Sync(m.xml))
  }

  const activeBindings: NodeBindingWire[] = []
  for (const node of doc.nodes) {
    if (!BINDING_KINDS.has(node.kind)) continue
    const fallback = createDefaultNodeModel(node.kind, node.id, node.name, node.position).binding!
    const raw = node.binding ?? fallback
    let synced: NodeBindingWire = {
      ...raw,
      nodeId: node.id,
      kind: node.kind,
      ...(node.kind === 'HUMAN' && raw.human
        ? {outputSchema: raw.human.resultSchema}
        : {}),
    }
    if (node.kind === 'SERVICE' && synced.service) {
      synced = {
        ...synced,
        service: {
          ...synced.service,
          effectMode: normalizeServiceEffectMode(synced.service.effectMode),
          inputSchemaSha256: canonicalSchemaSha256(synced.inputSchema),
          outputSchemaSha256: canonicalSchemaSha256(synced.outputSchema),
        },
      }
    }
    if (node.kind === 'RULE' && synced.rule) {
      const matchedDmnSha = dmnShaByKey.get(synced.rule.definitionKey.trim())
      if (matchedDmnSha) {
        synced = {...synced, rule: {...synced.rule, modelSha256: matchedDmnSha}}
      }
    }
    if (node.kind === 'SUBPROCESS' && synced.control && 'definitionKey' in synced.control) {
      const matchedBpmnSha = bpmnShaByKey.get(synced.control.definitionKey.trim())
      if (matchedBpmnSha) {
        synced = {...synced, control: {...synced.control, modelSha256: matchedBpmnSha}}
      }
    }
    activeBindings.push(synced)
  }

  const allBindings = [...activeBindings, ...doc.extraBindings]

  return {
    models: existingModels,
    inputSchemaSource: JSON.stringify(doc.inputSchema, null, 2),
    outputSchemaSource: JSON.stringify(doc.outputSchema, null, 2),
    nodeBindingsSource: JSON.stringify(allBindings, null, 2),
    eventRoutesSource: JSON.stringify(doc.eventRoutes, null, 2),
  }
}
