import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {agentObservabilityAdminApi} from '../api/agentObservabilityAdmin'
import {TianjiNotifyProvider} from '../components/GlobalNotify'
import {authorization} from '../test/fixtures'
import AgentContextOverviewPage from './AgentContextOverviewPage'

const mockedAuth = vi.hoisted(() => ({
  status: 'ready' as const,
  authorization: null as ReturnType<typeof authorization> | null,
  allows: () => true,
  login: () => {},
  logout: async () => {},
  retry: async () => {},
}))

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockedAuth,
}))

describe('AgentContextOverviewPage', () => {
  beforeEach(() => {
    mockedAuth.authorization = authorization('1', ['TIANJI_AGENT_READ'])
    vi.spyOn(agentObservabilityAdminApi, 'listRuns').mockResolvedValue([
      {
        runId: 'run-obs-1',
        chatId: 'chat-obs-1',
        agentKey: 'portal-general-assistant',
        agentVersion: 3,
        modelAlias: 'gemini-3-8-flash',
        userPseudonym: 'u-91ab44cd',
        estimatedInputTokens: 1280,
        actualInputTokens: 1310,
        cachedTokens: 640,
        outputTokens: 180,
        windowTokens: 128000,
        trimCount: 0,
        summaryRevision: 1,
        recalledCount: 2,
        autoWrittenCount: 1,
        contentAvailable: true,
        zones: {Z0: 420, Z1: 260, Z2: 110, Z4: 410, Z5: 80},
        createdAt: '2026-12-21T13:00:00Z',
      },
    ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('hides content inspection buttons when opt-in RBAC3 content audit permissions are not granted', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: false,
      canAuditMemories: false,
      totalTurns: 14,
      totalCompactions: 1,
      totalMemoryRecalls: 5,
      totalMemoryWrites: 3,
      totalGateDrops: 1,
      agents: [
        {
          agentKey: 'portal-general-assistant',
          turnCount: 14,
          distinctUsers: 2,
          avgInputTokens: 1240,
          p95InputTokens: 2150,
          cachedTokensRatio: 0.45,
          trimTurnCount: 1,
          compactionTurnCount: 1,
          recalledMemoryHits: 5,
          autoWrittenCount: 3,
          gateDropCount: 1,
          avgZones: {Z0: 420, Z1: 220, Z2: 90, Z3: 0, Z4: 420, Z5: 90},
          lastTurnAt: '2026-12-21T13:00:00Z',
        },
      ],
    })

    render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/operations/agent-context-overview']}>
          <AgentContextOverviewPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )

    expect(await screen.findByText('u-91ab44cd')).toBeInTheDocument()
    expect(screen.getByText('未授予正文审计权限')).toBeInTheDocument()
    expect(screen.queryByRole('button', {name: /审\s*计\s*正\s*文/})).not.toBeInTheDocument()
  })

  it('requires at least 8 characters of audit reason before inspecting redacted turn content', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: true,
      canAuditMemories: true,
      totalTurns: 14,
      totalCompactions: 1,
      totalMemoryRecalls: 5,
      totalMemoryWrites: 3,
      totalGateDrops: 1,
      agents: [],
    })
    const inspectSpy = vi
      .spyOn(agentObservabilityAdminApi, 'inspectRunContent')
      .mockResolvedValue({
        schemaVersion: 1,
        runId: 'run-obs-1',
        chatId: 'chat-obs-1',
        agentKey: 'portal-general-assistant',
        agentVersion: 3,
        modelAlias: 'gemini-3-8-flash',
        systemInstruction: '你是星垣门户通用智能体。',
        rollingSummary: '<conversation_summary revision="1">摘要</conversation_summary>',
        userMemoryBlock: '<user_memory>三点列表</user_memory>',
        retrievedEvidenceBlock: '',
        messages: [{zone: 'Z5', role: 'user', content: '测试问题 [REDACTED]', toolCalls: []}],
        toolNames: [],
        modelAnswer: '测试回答',
        capturedAt: '2026-12-21T13:00:00Z',
      })

    render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/operations/agent-context-overview']}>
          <AgentContextOverviewPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )

    fireEvent.click(await screen.findByRole('button', {name: /审\s*计\s*正\s*文/}))
    const reasonInput = await screen.findByRole('textbox', {name: /审计事由/})

    // Too short -> blocked locally without API call
    fireEvent.change(reasonInput, {target: {value: '太短'}})
    fireEvent.click(screen.getByRole('button', {name: /提交事由并查看/}))
    expect(inspectSpy).not.toHaveBeenCalled()

    // Valid reason >= 8 chars -> calls audited endpoint and renders redacted content
    fireEvent.change(reasonInput, {target: {value: '工单 INC-20261221 排查上下文裁剪与记忆注入'}})
    fireEvent.click(screen.getByRole('button', {name: /提交事由并查看/}))

    await waitFor(() =>
      expect(inspectSpy).toHaveBeenCalledWith(
        '1',
        'run-obs-1',
        '工单 INC-20261221 排查上下文裁剪与记忆注入',
      ),
    )
    expect(await screen.findByText(/测试问题 \[REDACTED\]/)).toBeInTheDocument()
  })
})
