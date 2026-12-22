import {requestJson} from './client'
import {isRunId} from './agent'

export type ZoneMetrics = Readonly<{
  zone: string
  label: string
  tokens: number
  itemCount: number
  limitTokens: number
  trimmable: boolean
}>

export type ContextSourceItem = Readonly<{
  kind: string
  id: string
  version: string
  sha256: string
  tokens: number
  included: boolean
  trimReason: string | null
  score: number | null
}>

export type ContextTrimStep = Readonly<{
  zone: string
  kind: string
  targetId: string
  reason: string
  savedTokens: number
}>

export type PreviousTurnDiff = Readonly<{
  previousRunId: string
  previousTurnId: string
  deltaEstimatedInputTokens: number
  deltaActualInputTokens: number | null
  previousSummaryRevision: number
  currentSummaryRevision: number
  zoneTokenDeltas: Readonly<Record<string, number>>
  addedSources: readonly string[]
  removedSources: readonly string[]
}>

export type RecalledMemoryItem = Readonly<{
  scope: string
  memoryId: string
  revision: number
  kind: string
  score: number
  tokens: number
  injected: boolean
  overriddenByAgent: boolean
}>

export type AutoWrittenMemoryItem = Readonly<{
  scope: string
  memoryId: string
  kind?: string
}>

export type TurnContextManifest = Readonly<{
  runId: string
  chatId: string
  turnId: string
  agentKey: string
  agentVersion: number
  agentContentSha256: string
  modelAlias: string
  windowTokens: number
  outputReserve: number
  estimatedInputTokens: number
  actualInputTokens: number | null
  cachedTokens: number | null
  outputTokens: number | null
  zones: Readonly<Record<string, ZoneMetrics>>
  sources: readonly ContextSourceItem[]
  trims: readonly ContextTrimStep[]
  compaction: Readonly<Record<string, unknown>>
  memory: Readonly<{
    recalled: readonly RecalledMemoryItem[]
    autoWritten: readonly AutoWrittenMemoryItem[]
  }>
  contentAvailable: boolean
  contentSha256: string | null
  contentExpiresAt: string | null
  createdAt: string
  previousTurnDiff: PreviousTurnDiff | null
}>

export type RenderedContextMessage = Readonly<{
  zone: string
  role: string
  content: string
  toolCalls: readonly Readonly<Record<string, unknown>>[]
}>

export type TurnContextContent = Readonly<{
  schemaVersion: number
  runId: string
  chatId: string
  agentKey: string
  agentVersion: number
  modelAlias: string
  systemInstruction: string
  rollingSummary: string
  userMemoryBlock: string
  retrievedEvidenceBlock: string
  messages: readonly RenderedContextMessage[]
  toolNames: readonly string[]
  modelAnswer: string
  capturedAt: string
}>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asNumberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function parseManifest(raw: unknown): TurnContextManifest {
  if (!isRecord(raw) || typeof raw.runId !== 'string' || typeof raw.agentKey !== 'string') {
    throw new Error('服务返回的上下文清单格式无效')
  }
  const rawZones = isRecord(raw.zones) ? raw.zones : {}
  const zones: Record<string, ZoneMetrics> = {}
  for (const [k, v] of Object.entries(rawZones)) {
    if (isRecord(v)) {
      zones[k] = {
        zone: typeof v.zone === 'string' ? v.zone : k,
        label: typeof v.label === 'string' ? v.label : k,
        tokens: typeof v.tokens === 'number' ? v.tokens : 0,
        itemCount: typeof v.itemCount === 'number' ? v.itemCount : 0,
        limitTokens: typeof v.limitTokens === 'number' ? v.limitTokens : 0,
        trimmable: Boolean(v.trimmable),
      }
    }
  }
  const sources: ContextSourceItem[] = Array.isArray(raw.sources)
    ? raw.sources.filter(isRecord).map(item => ({
      kind: typeof item.kind === 'string' ? item.kind : 'UNKNOWN',
      id: typeof item.id === 'string' ? item.id : '',
      version: typeof item.version === 'string' ? item.version : '1',
      sha256: typeof item.sha256 === 'string' ? item.sha256 : '',
      tokens: typeof item.tokens === 'number' ? item.tokens : 0,
      included: Boolean(item.included),
      trimReason: typeof item.trimReason === 'string' ? item.trimReason : null,
      score: asNumberOrNull(item.score),
    }))
    : []
  const trims: ContextTrimStep[] = Array.isArray(raw.trims)
    ? raw.trims.filter(isRecord).map(step => ({
      zone: typeof step.zone === 'string' ? step.zone : '',
      kind: typeof step.kind === 'string' ? step.kind : '',
      targetId: typeof step.targetId === 'string' ? step.targetId : '',
      reason: typeof step.reason === 'string' ? step.reason : '',
      savedTokens: typeof step.savedTokens === 'number' ? step.savedTokens : 0,
    }))
    : []
  const rawMemory = isRecord(raw.memory) ? raw.memory : {}
  const recalled: RecalledMemoryItem[] = Array.isArray(rawMemory.recalled)
    ? rawMemory.recalled.filter(isRecord).map(m => ({
      scope: typeof m.scope === 'string' ? m.scope : '',
      memoryId: typeof m.memoryId === 'string' ? m.memoryId : '',
      revision: typeof m.revision === 'number' ? m.revision : 1,
      kind: typeof m.kind === 'string' ? m.kind : 'FACT',
      score: typeof m.score === 'number' ? m.score : 0,
      tokens: typeof m.tokens === 'number' ? m.tokens : 0,
      injected: m.injected !== false,
      overriddenByAgent: Boolean(m.overriddenByAgent),
    }))
    : []
  const autoWritten: AutoWrittenMemoryItem[] = Array.isArray(rawMemory.autoWritten)
    ? rawMemory.autoWritten.filter(isRecord).map(m => ({
      scope: typeof m.scope === 'string' ? m.scope : '',
      memoryId: typeof m.memoryId === 'string' ? m.memoryId : '',
      kind: typeof m.kind === 'string' ? m.kind : undefined,
    }))
    : []
  let previousTurnDiff: PreviousTurnDiff | null = null
  if (isRecord(raw.previousTurnDiff) && typeof raw.previousTurnDiff.previousRunId === 'string') {
    const d = raw.previousTurnDiff
    const previousRunId = raw.previousTurnDiff.previousRunId
    const deltas: Record<string, number> = {}
    if (isRecord(d.zoneTokenDeltas)) {
      for (const [zk, zv] of Object.entries(d.zoneTokenDeltas)) {
        if (typeof zv === 'number') deltas[zk] = zv
      }
    }
    previousTurnDiff = {
      previousRunId,
      previousTurnId: typeof d.previousTurnId === 'string' ? d.previousTurnId : '',
      deltaEstimatedInputTokens: typeof d.deltaEstimatedInputTokens === 'number' ? d.deltaEstimatedInputTokens : 0,
      deltaActualInputTokens: asNumberOrNull(d.deltaActualInputTokens),
      previousSummaryRevision: typeof d.previousSummaryRevision === 'number' ? d.previousSummaryRevision : 0,
      currentSummaryRevision: typeof d.currentSummaryRevision === 'number' ? d.currentSummaryRevision : 0,
      zoneTokenDeltas: deltas,
      addedSources: Array.isArray(d.addedSources) ? d.addedSources.filter((x): x is string => typeof x === 'string') : [],
      removedSources: Array.isArray(d.removedSources) ? d.removedSources.filter((x): x is string => typeof x === 'string') : [],
    }
  }
  return {
    runId: raw.runId,
    chatId: typeof raw.chatId === 'string' ? raw.chatId : '',
    turnId: typeof raw.turnId === 'string' ? raw.turnId : '',
    agentKey: raw.agentKey,
    agentVersion: typeof raw.agentVersion === 'number' ? raw.agentVersion : 1,
    agentContentSha256: typeof raw.agentContentSha256 === 'string' ? raw.agentContentSha256 : '',
    modelAlias: typeof raw.modelAlias === 'string' ? raw.modelAlias : '',
    windowTokens: typeof raw.windowTokens === 'number' ? raw.windowTokens : 128000,
    outputReserve: typeof raw.outputReserve === 'number' ? raw.outputReserve : 0,
    estimatedInputTokens: typeof raw.estimatedInputTokens === 'number' ? raw.estimatedInputTokens : 0,
    actualInputTokens: asNumberOrNull(raw.actualInputTokens),
    cachedTokens: asNumberOrNull(raw.cachedTokens),
    outputTokens: asNumberOrNull(raw.outputTokens),
    zones,
    sources,
    trims,
    compaction: isRecord(raw.compaction) ? raw.compaction : {},
    memory: {recalled, autoWritten},
    contentAvailable: Boolean(raw.contentAvailable),
    contentSha256: typeof raw.contentSha256 === 'string' ? raw.contentSha256 : null,
    contentExpiresAt: typeof raw.contentExpiresAt === 'string' ? raw.contentExpiresAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    previousTurnDiff,
  }
}

function parseContent(raw: unknown): TurnContextContent {
  if (!isRecord(raw) || typeof raw.runId !== 'string') {
    throw new Error('服务返回的上下文正文格式无效')
  }
  const messages: RenderedContextMessage[] = Array.isArray(raw.messages)
    ? raw.messages.filter(isRecord).map(m => ({
      zone: typeof m.zone === 'string' ? m.zone : 'Z4',
      role: typeof m.role === 'string' ? m.role : 'user',
      content: typeof m.content === 'string' ? m.content : '',
      toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls.filter(isRecord) : [],
    }))
    : []
  return {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    runId: raw.runId,
    chatId: typeof raw.chatId === 'string' ? raw.chatId : '',
    agentKey: typeof raw.agentKey === 'string' ? raw.agentKey : '',
    agentVersion: typeof raw.agentVersion === 'number' ? raw.agentVersion : 1,
    modelAlias: typeof raw.modelAlias === 'string' ? raw.modelAlias : '',
    systemInstruction: typeof raw.systemInstruction === 'string' ? raw.systemInstruction : '',
    rollingSummary: typeof raw.rollingSummary === 'string' ? raw.rollingSummary : '',
    userMemoryBlock: typeof raw.userMemoryBlock === 'string' ? raw.userMemoryBlock : '',
    retrievedEvidenceBlock: typeof raw.retrievedEvidenceBlock === 'string' ? raw.retrievedEvidenceBlock : '',
    messages,
    toolNames: Array.isArray(raw.toolNames) ? raw.toolNames.filter((t): t is string => typeof t === 'string') : [],
    modelAnswer: typeof raw.modelAnswer === 'string' ? raw.modelAnswer : '',
    capturedAt: typeof raw.capturedAt === 'string' ? raw.capturedAt : '',
  }
}

export const agentContextApi = {
  async getManifest(tenant: string, runId: string, signal?: AbortSignal): Promise<TurnContextManifest> {
    if (!isRunId(runId)) throw new Error('运行标识无效')
    const url = `/api/tianji/v1/agent-runs/${encodeURIComponent(runId)}/context-manifest`
    const raw = await requestJson<unknown>(url, tenant, {method: 'GET', cache: 'no-store', signal})
    const manifest = parseManifest(raw)
    if (manifest.runId !== runId) throw new Error('上下文清单与所选运行不匹配')
    return manifest
  },

  async getContent(tenant: string, runId: string, signal?: AbortSignal): Promise<TurnContextContent> {
    if (!isRunId(runId)) throw new Error('运行标识无效')
    const url = `/api/tianji/v1/agent-runs/${encodeURIComponent(runId)}/context-content`
    const raw = await requestJson<unknown>(url, tenant, {method: 'GET', cache: 'no-store', signal})
    const content = parseContent(raw)
    if (content.runId !== runId) throw new Error('上下文正文与所选运行不匹配')
    return content
  },
}
