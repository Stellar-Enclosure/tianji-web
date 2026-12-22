import {ApiError} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {agentApi} from '../../api/agent'
import {agentContextApi, type TurnContextContent, type TurnContextManifest} from '../../api/agentContext'
import {observeAgentRun} from '../../api/agentEvents'
import {useAuth} from '../../auth/AuthContext'
import AgentRunDetailPage from '../../pages/AgentRunDetailPage'
import {authorization, run} from '../../test/fixtures'

vi.mock('../../auth/AuthContext', () => ({useAuth: vi.fn()}))
vi.mock('../../api/agentRecovery', () => ({agentRecoveryApi: {get: vi.fn()}}))
vi.mock('../../api/agentContext', () => ({
  agentContextApi: {
    getManifest: vi.fn(),
    getContent: vi.fn(),
  },
}))
vi.mock('../../api/agent', async original => {
  const actual = await original<typeof import('../../api/agent')>()
  return {...actual, agentApi: {list: vi.fn(), get: vi.fn(), result: vi.fn(), cancel: vi.fn()}}
})
vi.mock('../../api/agentEvents', async original => {
  const actual = await original<typeof import('../../api/agentEvents')>()
  return {...actual, observeAgentRun: vi.fn()}
})

const sampleManifest: TurnContextManifest = {
  runId: 'run-1',
  chatId: 'chat-alice-1',
  turnId: 'u-2',
  agentKey: 'enterprise-knowledge-assistant',
  agentVersion: 2,
  agentContentSha256: 'a'.repeat(64),
  modelAlias: 'gemini-3-8-flash',
  windowTokens: 128000,
  outputReserve: 10496,
  estimatedInputTokens: 1840,
  actualInputTokens: 1912,
  cachedTokens: 956,
  outputTokens: 310,
  zones: {
    Z0: {zone: 'Z0', label: '静态前缀', tokens: 620, itemCount: 4, limitTokens: 620, trimmable: false},
    Z1: {zone: 'Z1', label: '会话摘要', tokens: 240, itemCount: 1, limitTokens: 1500, trimmable: false},
    Z2: {zone: 'Z2', label: '长期记忆', tokens: 120, itemCount: 2, limitTokens: 1000, trimmable: true},
    Z3: {zone: 'Z3', label: '检索证据', tokens: 480, itemCount: 1, limitTokens: 16000, trimmable: true},
    Z4: {zone: 'Z4', label: '近期历史', tokens: 260, itemCount: 2, limitTokens: 115000, trimmable: true},
    Z5: {zone: 'Z5', label: '当前输入', tokens: 120, itemCount: 1, limitTokens: 117504, trimmable: false},
  },
  sources: [
    {kind: 'AGENT_SPEC', id: 'enterprise-knowledge-assistant', version: '2', sha256: 'b'.repeat(64), tokens: 400, included: true, trimReason: null, score: null},
    {kind: 'RAG', id: 'chunk-77001', version: '1', sha256: 'c'.repeat(64), tokens: 480, included: true, trimReason: null, score: 0.934},
    {kind: 'HISTORY_TURN', id: 'turn-old-0', version: '1', sha256: 'd'.repeat(64), tokens: 512, included: false, trimReason: 'Z4_OLD_COMPLETE_TURN_TRIM', score: null},
  ],
  trims: [
    {zone: 'Z4', kind: 'HISTORY_TURN', targetId: 'turn-old-0', reason: 'Z4_OLD_COMPLETE_TURN_TRIM', savedTokens: 512},
  ],
  compaction: {
    summaryRevision: 3,
    summarizedThroughTurnId: 'u-12',
    syncCompactionTriggered: false,
  },
  memory: {
    recalled: [
      {scope: 'user:profile', memoryId: 'mem-p1', revision: 1, kind: 'PREFERENCE', score: 0.89, tokens: 60, injected: true, overriddenByAgent: false},
    ],
    autoWritten: [
      {scope: 'agent:enterprise-knowledge-assistant', memoryId: 'mem-a2'},
    ],
  },
  contentAvailable: true,
  contentSha256: 'e'.repeat(64),
  contentExpiresAt: '2026-12-28T10:00:00Z',
  createdAt: '2026-12-21T10:00:00Z',
  previousTurnDiff: {
    previousRunId: 'run-0',
    previousTurnId: 'u-1',
    deltaEstimatedInputTokens: 320,
    deltaActualInputTokens: 340,
    previousSummaryRevision: 2,
    currentSummaryRevision: 3,
    zoneTokenDeltas: {Z3: 480},
    addedSources: ['RAG:chunk-77001'],
    removedSources: ['HISTORY_TURN:turn-old-0'],
  },
}

const sampleContent: TurnContextContent = {
  schemaVersion: 1,
  runId: 'run-1',
  chatId: 'chat-alice-1',
  agentKey: 'enterprise-knowledge-assistant',
  agentVersion: 2,
  modelAlias: 'gemini-3-8-flash',
  systemInstruction: 'You are Stellar Enterprise Knowledge Assistant.',
  rollingSummary: '<conversation_summary>User investigates T1_RECON_9001</conversation_summary>',
  userMemoryBlock: '<user_memory>- Prefer markdown tables</user_memory>',
  retrievedEvidenceBlock: '<retrieved_evidence>SOP 77001</retrieved_evidence>',
  messages: [
    {zone: 'Z5', role: 'user', content: 'Check token [REDACTED] and SOP 77001', toolCalls: []},
  ],
  toolNames: ['read_tool_result', 'yaoguang_knowledge_search'],
  modelAnswer: 'According to SOP [1], run full reconciliation.',
  capturedAt: '2026-12-21T10:00:05Z',
}

describe('RunContextObservabilityPanel in AgentRunDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue({
      status: 'ready',
      authorization: authorization(),
      allows: () => true,
      login: () => {},
      logout: async () => {},
      retry: async () => {},
    })
    vi.mocked(agentApi.get).mockResolvedValue(run('run-1', 'RUNNING'))
    vi.mocked(observeAgentRun).mockImplementation(({signal}) =>
      new Promise(resolve => signal.addEventListener('abort', () => resolve(), {once: true})),
    )
  })

  it('renders zone token breakdown, diff, trims, and expands decrypted 7-day redacted content on demand', async () => {
    vi.mocked(agentContextApi.getManifest).mockResolvedValue(sampleManifest)
    vi.mocked(agentContextApi.getContent).mockResolvedValue(sampleContent)

    render(
      <MemoryRouter initialEntries={['/runs/run-1?tab=context']}>
        <Routes>
          <Route path="/runs/:runId" element={<AgentRunDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('gemini-3-8-flash')).toBeInTheDocument()
    expect(screen.getByText('128,000')).toBeInTheDocument()
    expect(screen.getByText('956 (50.0%)')).toBeInTheDocument()
    expect(screen.getByText('RAG:chunk-77001')).toBeInTheDocument()
    expect(screen.getAllByText('Z4_OLD_COMPLETE_TURN_TRIM').length).toBeGreaterThan(0)
    expect(screen.getByText(/mem-p1/)).toBeInTheDocument()
    expect(agentContextApi.getContent).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', {name: '展开完整上下文正文'}))
    await waitFor(() => expect(agentContextApi.getContent).toHaveBeenCalledWith('20', 'run-1', expect.any(AbortSignal)))
    expect(await screen.findByText(/Check token \[REDACTED\] and SOP 77001/)).toBeInTheDocument()
    expect(screen.getByText(/User investigates T1_RECON_9001/)).toBeInTheDocument()
    expect(screen.getByText(/Prefer markdown tables/)).toBeInTheDocument()
    expect(screen.getByText(/SOP 77001<\/retrieved_evidence>/)).toBeInTheDocument()
    expect(screen.getByText(/According to SOP \[1\], run full reconciliation\./)).toBeInTheDocument()
  })

  it('displays 7-day expiry notice when contentAvailable is false and supports retry on 404', async () => {
    vi.mocked(agentContextApi.getManifest)
      .mockRejectedValueOnce(new ApiError('Not found', 404, 'TIANJI_RESOURCE_NOT_FOUND'))
      .mockResolvedValueOnce({...sampleManifest, contentAvailable: false})

    render(
      <MemoryRouter initialEntries={['/runs/run-1?tab=context']}>
        <Routes>
          <Route path="/runs/:runId" element={<AgentRunDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('该运行未记录上下文清单，或不属于当前登录用户。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '重新读取'}))
    expect(await screen.findByText('正文未开启采集，或已超过 7 天加密留存期并自动清理。')).toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '展开完整上下文正文'})).not.toBeInTheDocument()
  })
})
