import {requestJson} from './client'

export type AgentScopeSummary = Readonly<{
  scopeId: string
  agentKey: string
  activeCount: number
  updatedAt: string
}>

export type MemoryCenterOverview = Readonly<{
  profileEnabled: boolean
  profileCount: number
  totalActiveCount: number
  recentGateDropsCount: number
  agentScopes: readonly AgentScopeSummary[]
}>

export type MemoryCenterItem = Readonly<{
  memoryId: string
  scopeId: string
  kind: string
  subKind: string | null
  topicKey: string | null
  text: string | null
  revision: number
  state: string
  confidence: number
  sensitivity: string
  sourceAgentKey: string | null
  sourceChatId: string | null
  sourceRunId: string | null
  reasonCode: string | null
  createdAt: string
  updatedAt: string
  expiresAt: string
  lastRecalledAt: string | null
  recallCount: number
  recalledByAgents: readonly string[]
}>

export type MemoryAccessLogItem = Readonly<{
  logId: number
  scopeId: string
  memoryId: string | null
  memoryRevision: number | null
  agentKey: string
  chatId: string | null
  runId: string | null
  action: string
  reasonCode: string | null
  score: number | null
  confidence: number | null
  details: Readonly<Record<string, unknown>>
  createdAt: string
}>

export type UndoRunResult = Readonly<{
  runId: string
  undoneCount: number
  memoryIds: readonly string[]
}>

export type ObservabilityAccessAuditItem = Readonly<{
  auditId: number
  viewerSubject: string
  resourceKind: string
  targetRunId: string | null
  targetScopeId: string | null
  targetMemoryId: string | null
  reason: string
  createdAt: string
}>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null

const numOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function parseOverview(raw: unknown): MemoryCenterOverview {
  if (!isRecord(raw)) {
    throw new Error('记忆概览响应格式无效')
  }
  const scopes: AgentScopeSummary[] = Array.isArray(raw.agentScopes)
    ? raw.agentScopes.filter(isRecord).map(s => ({
      scopeId: typeof s.scopeId === 'string' ? s.scopeId : '',
      agentKey: typeof s.agentKey === 'string' ? s.agentKey : '',
      activeCount: typeof s.activeCount === 'number' ? s.activeCount : 0,
      updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : '',
    }))
    : []
  return {
    profileEnabled: raw.profileEnabled !== false,
    profileCount: typeof raw.profileCount === 'number' ? raw.profileCount : 0,
    totalActiveCount: typeof raw.totalActiveCount === 'number' ? raw.totalActiveCount : 0,
    recentGateDropsCount: typeof raw.recentGateDropsCount === 'number' ? raw.recentGateDropsCount : 0,
    agentScopes: scopes,
  }
}

function parseItem(raw: unknown): MemoryCenterItem {
  if (!isRecord(raw) || typeof raw.memoryId !== 'string' || typeof raw.scopeId !== 'string') {
    throw new Error('记忆条目格式无效')
  }
  return {
    memoryId: raw.memoryId,
    scopeId: raw.scopeId,
    kind: typeof raw.kind === 'string' ? raw.kind : 'PREFERENCE',
    subKind: strOrNull(raw.subKind),
    topicKey: strOrNull(raw.topicKey),
    text: strOrNull(raw.text),
    revision: typeof raw.revision === 'number' ? raw.revision : 1,
    state: typeof raw.state === 'string' ? raw.state : 'ACTIVE',
    confidence: typeof raw.confidence === 'number' ? raw.confidence : 0,
    sensitivity: typeof raw.sensitivity === 'string' ? raw.sensitivity : 'INTERNAL',
    sourceAgentKey: strOrNull(raw.sourceAgentKey),
    sourceChatId: strOrNull(raw.sourceChatId),
    sourceRunId: strOrNull(raw.sourceRunId),
    reasonCode: strOrNull(raw.reasonCode),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : '',
    lastRecalledAt: strOrNull(raw.lastRecalledAt),
    recallCount: typeof raw.recallCount === 'number' ? raw.recallCount : 0,
    recalledByAgents: Array.isArray(raw.recalledByAgents)
      ? raw.recalledByAgents.filter((a): a is string => typeof a === 'string')
      : [],
  }
}

function parseLogItem(raw: unknown): MemoryAccessLogItem {
  if (!isRecord(raw)) {
    throw new Error('记忆日志格式无效')
  }
  return {
    logId: typeof raw.logId === 'number' ? raw.logId : 0,
    scopeId: typeof raw.scopeId === 'string' ? raw.scopeId : '',
    memoryId: strOrNull(raw.memoryId),
    memoryRevision: numOrNull(raw.memoryRevision),
    agentKey: typeof raw.agentKey === 'string' ? raw.agentKey : '',
    chatId: strOrNull(raw.chatId),
    runId: strOrNull(raw.runId),
    action: typeof raw.action === 'string' ? raw.action : '',
    reasonCode: strOrNull(raw.reasonCode),
    score: numOrNull(raw.score),
    confidence: numOrNull(raw.confidence),
    details: isRecord(raw.details) ? raw.details : {},
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  }
}

const BASE = '/api/tianji/v1/memories/center'

export const agentMemoryCenterApi = {
  async getOverview(tenant: string, signal?: AbortSignal): Promise<MemoryCenterOverview> {
    const raw = await requestJson<unknown>(`${BASE}/overview`, tenant, {signal})
    return parseOverview(raw)
  },

  async listItems(
    tenant: string,
    params: {
      readonly scopeId?: string
      readonly state?: string
      readonly keyword?: string
      readonly limit?: number
    } = {},
    signal?: AbortSignal,
  ): Promise<readonly MemoryCenterItem[]> {
    const qs = new URLSearchParams()
    if (params.scopeId) qs.set('scopeId', params.scopeId)
    if (params.state) qs.set('state', params.state)
    if (params.keyword) qs.set('keyword', params.keyword)
    if (params.limit !== undefined) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    const raw = await requestJson<unknown>(`${BASE}/items${suffix}`, tenant, {signal})
    const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : []
    return items.map(parseItem)
  },

  async updateItem(
    tenant: string,
    scopeId: string,
    memoryId: string,
    text: string,
    signal?: AbortSignal,
  ): Promise<MemoryCenterItem> {
    const qs = new URLSearchParams({scopeId})
    const raw = await requestJson<unknown>(
      `${BASE}/items/${encodeURIComponent(memoryId)}?${qs.toString()}`,
      tenant,
      {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text}),
        signal,
      },
    )
    return parseItem(raw)
  },

  async forgetItem(
    tenant: string,
    scopeId: string,
    memoryId: string,
    signal?: AbortSignal,
  ): Promise<void> {
    const qs = new URLSearchParams({scopeId})
    await requestJson<unknown>(
      `${BASE}/items/${encodeURIComponent(memoryId)}?${qs.toString()}`,
      tenant,
      {method: 'DELETE', signal},
    )
  },

  async undoRun(
    tenant: string,
    runId: string,
    signal?: AbortSignal,
  ): Promise<UndoRunResult> {
    const raw = await requestJson<unknown>(
      `${BASE}/runs/${encodeURIComponent(runId)}/undo`,
      tenant,
      {method: 'POST', signal},
    )
    if (!isRecord(raw)) {
      return {runId, undoneCount: 0, memoryIds: []}
    }
    return {
      runId: typeof raw.runId === 'string' ? raw.runId : runId,
      undoneCount: typeof raw.undoneCount === 'number' ? raw.undoneCount : 0,
      memoryIds: Array.isArray(raw.memoryIds)
        ? raw.memoryIds.filter((id): id is string => typeof id === 'string')
        : [],
    }
  },

  async setProfilePreference(
    tenant: string,
    profileEnabled: boolean,
    signal?: AbortSignal,
  ): Promise<{readonly profileEnabled: boolean; readonly updatedAt: string}> {
    const raw = await requestJson<unknown>(
      `${BASE}/profile-preference`,
      tenant,
      {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({profileEnabled}),
        signal,
      },
    )
    return {
      profileEnabled: isRecord(raw) ? raw.profileEnabled !== false : profileEnabled,
      updatedAt: isRecord(raw) && typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    }
  },

  async listAccessLogs(
    tenant: string,
    params: {
      readonly scopeId?: string
      readonly runId?: string
      readonly action?: string
      readonly limit?: number
    } = {},
    signal?: AbortSignal,
  ): Promise<readonly MemoryAccessLogItem[]> {
    const qs = new URLSearchParams()
    if (params.scopeId) qs.set('scopeId', params.scopeId)
    if (params.runId) qs.set('runId', params.runId)
    if (params.action) qs.set('action', params.action)
    if (params.limit !== undefined) qs.set('limit', String(params.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    const raw = await requestJson<unknown>(`${BASE}/access-logs${suffix}`, tenant, {signal})
    const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : []
    return items.map(parseLogItem)
  },

  async listAuditTrail(
    tenant: string,
    limit = 50,
    signal?: AbortSignal,
  ): Promise<readonly ObservabilityAccessAuditItem[]> {
    const raw = await requestJson<unknown>(`${BASE}/audit-trail?limit=${limit}`, tenant, {signal})
    const items = isRecord(raw) && Array.isArray(raw.items) ? raw.items : []
    return items.filter(isRecord).map(r => ({
      auditId: typeof r.auditId === 'number' ? r.auditId : 0,
      viewerSubject: typeof r.viewerSubject === 'string' ? r.viewerSubject : '',
      resourceKind: typeof r.resourceKind === 'string' ? r.resourceKind : 'CONTEXT_CONTENT',
      targetRunId: strOrNull(r.targetRunId),
      targetScopeId: strOrNull(r.targetScopeId),
      targetMemoryId: strOrNull(r.targetMemoryId),
      reason: typeof r.reason === 'string' ? r.reason : '',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
    }))
  },
}
