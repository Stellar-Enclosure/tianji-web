import {requestJson} from './client'
import type {RenderedContextMessage, TurnContextContent} from './agentContext'
import type {MemoryCenterItem} from './agentMemoryCenter'

export type AgentContextSummaryRow = Readonly<{
  agentKey: string
  turnCount: number
  distinctUsers: number
  avgInputTokens: number
  p95InputTokens: number
  cachedTokensRatio: number
  trimTurnCount: number
  compactionTurnCount: number
  recalledMemoryHits: number
  autoWrittenCount: number
  gateDropCount: number
  avgZones: Readonly<Record<string, number>>
  lastTurnAt: string | null
}>

export type AgentsObservabilitySummary = Readonly<{
  canInspectContextContent: boolean
  canAuditMemories: boolean
  totalTurns: number
  totalCompactions: number
  totalMemoryRecalls: number
  totalMemoryWrites: number
  totalGateDrops: number
  agents: readonly AgentContextSummaryRow[]
}>

export type DesensitizedObservedTurn = Readonly<{
  runId: string
  chatId: string
  agentKey: string
  agentVersion: number
  modelAlias: string
  userPseudonym: string
  estimatedInputTokens: number
  actualInputTokens: number | null
  cachedTokens: number | null
  outputTokens: number | null
  windowTokens: number
  trimCount: number
  summaryRevision: number
  recalledCount: number
  autoWrittenCount: number
  contentAvailable: boolean
  zones: Readonly<Record<string, number>>
  createdAt: string
}>

export type AuditedMemoryInspectionResult = Readonly<{
  auditId: number
  runId: string
  userPseudonym: string
  items: readonly MemoryCenterItem[]
}>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const numOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function parseZoneNumbers(raw: unknown): Readonly<Record<string, number>> {
  if (!isRecord(raw)) return {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v
    }
  }
  return out
}

function parseSummary(raw: unknown): AgentsObservabilitySummary {
  if (!isRecord(raw)) {
    throw new Error('上下文治理汇总响应格式无效')
  }
  const agents: AgentContextSummaryRow[] = Array.isArray(raw.agents)
    ? raw.agents.filter(isRecord).map(a => ({
      agentKey: typeof a.agentKey === 'string' ? a.agentKey : '',
      turnCount: num(a.turnCount),
      distinctUsers: num(a.distinctUsers),
      avgInputTokens: num(a.avgInputTokens),
      p95InputTokens: num(a.p95InputTokens),
      cachedTokensRatio: num(a.cachedTokensRatio),
      trimTurnCount: num(a.trimTurnCount),
      compactionTurnCount: num(a.compactionTurnCount),
      recalledMemoryHits: num(a.recalledMemoryHits),
      autoWrittenCount: num(a.autoWrittenCount),
      gateDropCount: num(a.gateDropCount),
      avgZones: parseZoneNumbers(a.avgZones),
      lastTurnAt: typeof a.lastTurnAt === 'string' && a.lastTurnAt.length > 0 ? a.lastTurnAt : null,
    }))
    : []
  return {
    canInspectContextContent: raw.canInspectContextContent === true,
    canAuditMemories: raw.canAuditMemories === true,
    totalTurns: num(raw.totalTurns),
    totalCompactions: num(raw.totalCompactions),
    totalMemoryRecalls: num(raw.totalMemoryRecalls),
    totalMemoryWrites: num(raw.totalMemoryWrites),
    totalGateDrops: num(raw.totalGateDrops),
    agents,
  }
}

function parseTurnRow(raw: unknown): DesensitizedObservedTurn {
  if (!isRecord(raw) || typeof raw.runId !== 'string') {
    throw new Error('脱敏运行上下文条目格式无效')
  }
  return {
    runId: raw.runId,
    chatId: typeof raw.chatId === 'string' ? raw.chatId : '',
    agentKey: typeof raw.agentKey === 'string' ? raw.agentKey : '',
    agentVersion: num(raw.agentVersion, 1),
    modelAlias: typeof raw.modelAlias === 'string' ? raw.modelAlias : '',
    userPseudonym: typeof raw.userPseudonym === 'string' ? raw.userPseudonym : 'u-unknown',
    estimatedInputTokens: num(raw.estimatedInputTokens),
    actualInputTokens: numOrNull(raw.actualInputTokens),
    cachedTokens: numOrNull(raw.cachedTokens),
    outputTokens: numOrNull(raw.outputTokens),
    windowTokens: num(raw.windowTokens, 128000),
    trimCount: num(raw.trimCount),
    summaryRevision: num(raw.summaryRevision),
    recalledCount: num(raw.recalledCount),
    autoWrittenCount: num(raw.autoWrittenCount),
    contentAvailable: raw.contentAvailable === true,
    zones: parseZoneNumbers(raw.zones),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  }
}

function parseTurnContent(raw: unknown): TurnContextContent {
  if (!isRecord(raw) || typeof raw.runId !== 'string') {
    throw new Error('审计上下文正文格式无效')
  }
  return {
    schemaVersion: num(raw.schemaVersion, 1),
    runId: raw.runId,
    chatId: typeof raw.chatId === 'string' ? raw.chatId : '',
    agentKey: typeof raw.agentKey === 'string' ? raw.agentKey : '',
    agentVersion: num(raw.agentVersion, 1),
    modelAlias: typeof raw.modelAlias === 'string' ? raw.modelAlias : '',
    systemInstruction: typeof raw.systemInstruction === 'string' ? raw.systemInstruction : '',
    rollingSummary: typeof raw.rollingSummary === 'string' ? raw.rollingSummary : '',
    userMemoryBlock: typeof raw.userMemoryBlock === 'string' ? raw.userMemoryBlock : '',
    retrievedEvidenceBlock: typeof raw.retrievedEvidenceBlock === 'string' ? raw.retrievedEvidenceBlock : '',
    messages: Array.isArray(raw.messages)
      ? raw.messages.filter(isRecord).map((m): RenderedContextMessage => ({
        zone: typeof m.zone === 'string' ? m.zone : 'Z4',
        role: typeof m.role === 'string' ? m.role : 'user',
        content: typeof m.content === 'string' ? m.content : '',
        toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls.filter(isRecord) : [],
      }))
      : [],
    toolNames: Array.isArray(raw.toolNames)
      ? raw.toolNames.filter((t): t is string => typeof t === 'string')
      : [],
    modelAnswer: typeof raw.modelAnswer === 'string' ? raw.modelAnswer : '',
    capturedAt: typeof raw.capturedAt === 'string' ? raw.capturedAt : '',
  }
}

const BASE = '/api/tianji/v1/agent-runs/observability'

export const agentObservabilityAdminApi = {
  async getAgentsSummary(tenant: string, signal?: AbortSignal): Promise<AgentsObservabilitySummary> {
    const raw = await requestJson<unknown>(`${BASE}/agents-summary`, tenant, {signal})
    return parseSummary(raw)
  },

  async listRuns(
    tenant: string,
    params: {readonly agentKey?: string; readonly limit?: number} = {},
    signal?: AbortSignal,
  ): Promise<readonly DesensitizedObservedTurn[]> {
    const qs = new URLSearchParams()
    if (params.agentKey) qs.set('agentKey', params.agentKey)
    if (params.limit !== undefined) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    const raw = await requestJson<unknown>(`${BASE}/runs${suffix}`, tenant, {signal})
    const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : []
    return items.map(parseTurnRow)
  },

  async inspectRunContent(
    tenant: string,
    runId: string,
    reason: string,
    signal?: AbortSignal,
  ): Promise<TurnContextContent> {
    const raw = await requestJson<unknown>(
      `${BASE}/runs/${encodeURIComponent(runId)}/inspect-content`,
      tenant,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({reason}),
        signal,
      },
    )
    return parseTurnContent(raw)
  },

  async inspectRunMemories(
    tenant: string,
    runId: string,
    reason: string,
    scopeId?: string,
    signal?: AbortSignal,
  ): Promise<AuditedMemoryInspectionResult> {
    const raw = await requestJson<unknown>(
      `${BASE}/runs/${encodeURIComponent(runId)}/inspect-memories`,
      tenant,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({reason, ...(scopeId ? {scopeId} : {})}),
        signal,
      },
    )
    if (!isRecord(raw)) {
      throw new Error('审计记忆响应格式无效')
    }
    const items: MemoryCenterItem[] = Array.isArray(raw.items)
      ? raw.items.filter(isRecord).map(m => ({
        memoryId: typeof m.memoryId === 'string' ? m.memoryId : '',
        scopeId: typeof m.scopeId === 'string' ? m.scopeId : '',
        kind: typeof m.kind === 'string' ? m.kind : 'PREFERENCE',
        subKind: typeof m.subKind === 'string' ? m.subKind : null,
        topicKey: typeof m.topicKey === 'string' ? m.topicKey : null,
        text: typeof m.text === 'string' ? m.text : null,
        revision: num(m.revision, 1),
        state: typeof m.state === 'string' ? m.state : 'ACTIVE',
        confidence: num(m.confidence),
        sensitivity: typeof m.sensitivity === 'string' ? m.sensitivity : 'INTERNAL',
        sourceAgentKey: typeof m.sourceAgentKey === 'string' ? m.sourceAgentKey : null,
        sourceChatId: typeof m.sourceChatId === 'string' ? m.sourceChatId : null,
        sourceRunId: typeof m.sourceRunId === 'string' ? m.sourceRunId : null,
        reasonCode: typeof m.reasonCode === 'string' ? m.reasonCode : null,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : '',
        updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : '',
        expiresAt: typeof m.expiresAt === 'string' ? m.expiresAt : '',
        lastRecalledAt: typeof m.lastRecalledAt === 'string' ? m.lastRecalledAt : null,
        recallCount: num(m.recallCount),
        recalledByAgents: Array.isArray(m.recalledByAgents)
          ? m.recalledByAgents.filter((a): a is string => typeof a === 'string')
          : [],
      }))
      : []
    return {
      auditId: num(raw.auditId),
      runId: typeof raw.runId === 'string' ? raw.runId : runId,
      userPseudonym: typeof raw.userPseudonym === 'string' ? raw.userPseudonym : '',
      items,
    }
  },
}
