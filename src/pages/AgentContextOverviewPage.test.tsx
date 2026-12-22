import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {agentObservabilityAdminApi} from '../api/agentObservabilityAdmin'
import type {TurnContextContent} from '../api/agentContext'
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

  it('shows recent turns as a single workspace list and applies a query only on confirmation', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: false,
      canAuditMemories: false,
      totalTurns: 14,
      totalCompactions: 1,
      totalMemoryRecalls: 5,
      totalMemoryWrites: 3,
      totalGateDrops: 1,
      agents: [],
    })
    const list = vi.mocked(agentObservabilityAdminApi.listRuns)
    const {container} = render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/operations/agent-context-overview?agentKey=bookmarked-agent']}>
          <AgentContextOverviewPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )

    expect(await screen.findByText('u-91ab44cd')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('1', expect.objectContaining({agentKey: 'bookmarked-agent'}), expect.any(AbortSignal))
    expect(container.querySelectorAll('[data-region="table"]')).toHaveLength(1)
    expect(container.querySelector('[data-workspace-table="true"]')).toBeInTheDocument()
    expect(container.querySelector('[data-region="toolbar"]')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', {name: /^查\s*询$/}))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByRole('combobox', {name: 'Agent'}), {target: {value: 'another-agent'}})
    expect(list).toHaveBeenCalledTimes(1)
    fireEvent.click(within(dialog).getByRole('button', {name: /应用查询/}))
    await waitFor(() => expect(list).toHaveBeenLastCalledWith('1', expect.objectContaining({agentKey: 'another-agent'}), expect.any(AbortSignal)))
    await screen.findByText('u-91ab44cd')
    fireEvent.click(screen.getByRole('button', {name: /^查\s*询$/}))
    const nextDialog = await screen.findByRole('dialog')
    expect(within(nextDialog).getByRole('combobox', {name: 'Agent'})).toHaveValue('another-agent')
    fireEvent.click(within(nextDialog).getByRole('button', {name: /重\s*置/}))
    fireEvent.click(within(nextDialog).getByRole('button', {name: /^关\s*闭$/}))
    expect(list).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', {name: /^查\s*询$/}))
    const resetDialog = await screen.findByRole('dialog')
    fireEvent.click(within(resetDialog).getByRole('button', {name: /重\s*置/}))
    fireEvent.click(within(resetDialog).getByRole('button', {name: /应用查询/}))
    await waitFor(() => expect(list).toHaveBeenLastCalledWith('1', expect.objectContaining({agentKey: undefined}), expect.any(AbortSignal)))
  })

  it('switches to the aggregate table and drills into the selected Agent without stacking tables', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: false, canAuditMemories: false,
      totalTurns: 1, totalCompactions: 0, totalMemoryRecalls: 0, totalMemoryWrites: 0, totalGateDrops: 0,
      agents: [{
        agentKey: 'portal-general-assistant', turnCount: 1, distinctUsers: 1, avgInputTokens: 1310,
        p95InputTokens: 1310, cachedTokensRatio: 0, trimTurnCount: 0, compactionTurnCount: 0,
        recalledMemoryHits: 0, autoWrittenCount: 0, gateDropCount: 0, avgZones: {}, lastTurnAt: null,
      }],
    })
    const {container} = render(
      <MemoryRouter><AgentContextOverviewPage /></MemoryRouter>,
    )
    await screen.findByText('u-91ab44cd')
    fireEvent.click(screen.getByRole('radio', {name: 'Agent 汇总'}))
    const drillDown = await screen.findByRole('button', {name: '查看轮次'})
    expect(screen.queryByText('u-91ab44cd')).not.toBeInTheDocument()
    expect(container.querySelectorAll('[data-workspace-table="true"]')).toHaveLength(1)
    fireEvent.click(drillDown)
    await waitFor(() => expect(agentObservabilityAdminApi.listRuns).toHaveBeenLastCalledWith(
      '1', expect.objectContaining({agentKey: 'portal-general-assistant'}), expect.any(AbortSignal),
    ))
    expect(await screen.findByText('u-91ab44cd')).toBeInTheDocument()
  })

  it('clears unsuccessful refresh results and retries the same filter', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: false, canAuditMemories: false,
      totalTurns: 1, totalCompactions: 0, totalMemoryRecalls: 0, totalMemoryWrites: 0, totalGateDrops: 0, agents: [],
    })
    const list = vi.mocked(agentObservabilityAdminApi.listRuns)
    render(<MemoryRouter initialEntries={['/?agentKey=existing-agent']}><AgentContextOverviewPage /></MemoryRouter>)
    await screen.findByText('u-91ab44cd')
    list.mockRejectedValueOnce(new Error('query failed'))
    fireEvent.click(screen.getByRole('button', {name: /刷\s*新/}))
    const retry = await screen.findByRole('button', {name: /^重\s*试$/})
    expect(screen.queryByText('u-91ab44cd')).not.toBeInTheDocument()
    fireEvent.click(retry)
    expect(await screen.findByText('u-91ab44cd')).toBeInTheDocument()
    expect(list).toHaveBeenLastCalledWith('1', expect.objectContaining({agentKey: 'existing-agent'}), expect.any(AbortSignal))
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
        expect.any(AbortSignal),
      ),
    )
    expect(await screen.findByText(/测试问题 \[REDACTED\]/)).toBeInTheDocument()
  })

  it('aborts inspection when closed and rejects a delayed response after the current identity changes', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: true, canAuditMemories: true,
      totalTurns: 1, totalCompactions: 0, totalMemoryRecalls: 0, totalMemoryWrites: 0, totalGateDrops: 0, agents: [],
    })
    let finishInspection!: (value: TurnContextContent) => void
    const inspect = vi.spyOn(agentObservabilityAdminApi, 'inspectRunContent')
      .mockImplementation(() => new Promise(resolve => { finishInspection = resolve }))
    const {rerender} = render(<MemoryRouter><AgentContextOverviewPage /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', {name: /审\s*计\s*正\s*文/}))
    fireEvent.change(screen.getByRole('textbox', {name: /审计事由/}), {target: {value: '检查运行上下文审计记录'}})
    fireEvent.click(screen.getByRole('button', {name: /提交事由并查看/}))
    await waitFor(() => expect(inspect).toHaveBeenCalledTimes(1))
    const signal = inspect.mock.calls[0]?.[3]
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', {name: /^关\s*闭$/}))
    expect(signal?.aborted).toBe(true)
    // Reopen and submit again under the original identity, then change subject within the tenant.
    fireEvent.click(screen.getByRole('button', {name: /审\s*计\s*正\s*文/}))
    fireEvent.change(screen.getByRole('textbox', {name: /审计事由/}), {target: {value: '检查新的审计事由与记录'}})
    fireEvent.click(screen.getByRole('button', {name: /提交事由并查看/}))
    await waitFor(() => expect(inspect).toHaveBeenCalledTimes(2))
    const original = authorization('1', ['TIANJI_AGENT_READ'])
    mockedAuth.authorization = {
      identity: {...original.identity, subject: 'another-subject'},
      snapshot: {...original.snapshot, subject: 'another-subject'},
      binding: {...original.binding, subject: 'another-subject'},
    }
    rerender(<MemoryRouter><AgentContextOverviewPage /></MemoryRouter>)
    expect(inspect.mock.calls[1]?.[3]?.aborted).toBe(true)
    await act(async () => finishInspection({
      schemaVersion: 1, runId: 'run-obs-1', chatId: 'chat-obs-1', agentKey: 'portal-general-assistant', agentVersion: 3,
      modelAlias: 'gemini-3-8-flash', systemInstruction: '旧身份的敏感内容', rollingSummary: '', userMemoryBlock: '',
      retrievedEvidenceBlock: '', messages: [], toolNames: [], modelAnswer: '', capturedAt: '2026-12-21T13:00:00Z',
    }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('旧身份的敏感内容')).not.toBeInTheDocument()
  })

  it('audits current active memories only on explicit submission and renders them in a workspace table', async () => {
    vi.spyOn(agentObservabilityAdminApi, 'getAgentsSummary').mockResolvedValue({
      canInspectContextContent: false, canAuditMemories: true,
      totalTurns: 1, totalCompactions: 0, totalMemoryRecalls: 0, totalMemoryWrites: 0, totalGateDrops: 0, agents: [],
    })
    const inspect = vi.spyOn(agentObservabilityAdminApi, 'inspectRunMemories').mockResolvedValue({
      auditId: 12,
      runId: 'run-obs-1',
      userPseudonym: 'u-91ab44cd',
      items: [{
        memoryId: 'mem-1', scopeId: 'user:profile', kind: 'PREFERENCE', subKind: null, topicKey: 'format',
        text: '审计后可见的当前长期记忆', revision: 1, state: 'ACTIVE', confidence: 1,
        sensitivity: 'INTERNAL', sourceAgentKey: 'portal-general-assistant', sourceChatId: 'chat-obs-1',
        sourceRunId: 'run-obs-1', reasonCode: null, createdAt: '2026-12-21T13:00:00Z',
        updatedAt: '2026-12-21T13:00:00Z', expiresAt: '2027-06-21T13:00:00Z', lastRecalledAt: null,
        recallCount: 0, recalledByAgents: [],
      }],
    })
    render(<MemoryRouter><AgentContextOverviewPage /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', {name: /审\s*计\s*记\s*忆/}))
    const dialog = await screen.findByRole('dialog')
    expect(inspect).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', {name: /审\s*计\s*正\s*文/})).not.toBeInTheDocument()
    fireEvent.change(within(dialog).getByRole('textbox', {name: /审计事由/}), {target: {value: '工单排查有效长期记忆'}})
    fireEvent.click(within(dialog).getByRole('button', {name: /提交事由并查看/}))
    expect(await within(dialog).findByText('审计后可见的当前长期记忆')).toBeInTheDocument()
    expect(dialog.querySelector('[data-workspace-table="true"]')).toBeInTheDocument()
    expect(inspect).toHaveBeenCalledWith('1', 'run-obs-1', '工单排查有效长期记忆', undefined, expect.any(AbortSignal))
  })
})
