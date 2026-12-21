import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {agentMemoryCenterApi} from '../api/agentMemoryCenter'
import {TianjiNotifyProvider} from '../components/GlobalNotify'
import {authorization} from '../test/fixtures'
import AgentMemoryCenterPage from './AgentMemoryCenterPage'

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

describe('AgentMemoryCenterPage', () => {
  beforeEach(() => {
    mockedAuth.authorization = authorization('1', ['TIANJI_AGENT_READ'])
    vi.spyOn(agentMemoryCenterApi, 'getOverview').mockResolvedValue({
      profileEnabled: true,
      profileCount: 1,
      totalActiveCount: 2,
      recentGateDropsCount: 1,
      agentScopes: [
        {
          scopeId: 'agent:ops-incident-triage-agent',
          agentKey: 'ops-incident-triage-agent',
          activeCount: 1,
          updatedAt: '2026-12-21T12:00:00Z',
        },
      ],
    })
    vi.spyOn(agentMemoryCenterApi, 'listItems').mockResolvedValue([
      {
        memoryId: 'mem-prof-1',
        scopeId: 'user:profile',
        kind: 'PREFERENCE',
        subKind: 'PREFERENCE',
        topicKey: 'output_format',
        text: '用户偏好所有技术总结用精炼的三点列表呈现',
        revision: 1,
        state: 'ACTIVE',
        confidence: 0.94,
        sensitivity: 'INTERNAL',
        sourceAgentKey: 'enterprise-knowledge-assistant',
        sourceChatId: 'chat-1',
        sourceRunId: 'run-1',
        reasonCode: 'AUTO_CONFIRMED',
        createdAt: '2026-12-21T11:50:00Z',
        updatedAt: '2026-12-21T11:50:00Z',
        expiresAt: '2027-06-19T11:50:00Z',
        lastRecalledAt: '2026-12-21T11:55:00Z',
        recallCount: 2,
        recalledByAgents: ['enterprise-knowledge-assistant', 'ops-incident-triage-agent'],
      },
      {
        memoryId: 'mem-agent-1',
        scopeId: 'agent:ops-incident-triage-agent',
        kind: 'PREFERENCE',
        subKind: 'PREFERENCE',
        topicKey: 'output_format',
        text: '在运维排障助手中固定按根因与止血命令两段表格输出',
        revision: 1,
        state: 'ACTIVE',
        confidence: 0.96,
        sensitivity: 'INTERNAL',
        sourceAgentKey: 'ops-incident-triage-agent',
        sourceChatId: 'chat-2',
        sourceRunId: 'run-2',
        reasonCode: 'AUTO_CONFIRMED',
        createdAt: '2026-12-21T11:58:00Z',
        updatedAt: '2026-12-21T11:58:00Z',
        expiresAt: '2027-06-19T11:58:00Z',
        lastRecalledAt: null,
        recallCount: 0,
        recalledByAgents: [],
      },
    ])
    vi.spyOn(agentMemoryCenterApi, 'listAccessLogs').mockResolvedValue([
      {
        logId: 101,
        scopeId: 'user:profile',
        memoryId: null,
        memoryRevision: null,
        agentKey: 'portal-general-assistant',
        chatId: 'chat-3',
        runId: 'run-3',
        action: 'DROP_GATE',
        reasonCode: 'SECRET_DETECTED',
        score: null,
        confidence: 0.95,
        details: {},
        createdAt: '2026-12-21T12:01:00Z',
      },
    ])
    vi.spyOn(agentMemoryCenterApi, 'listAuditTrail').mockResolvedValue([
      {
        auditId: 501,
        viewerSubject: 'sre-auditor',
        resourceKind: 'CONTEXT_CONTENT',
        targetRunId: 'run-1',
        targetScopeId: null,
        targetMemoryId: null,
        reason: '工单 INC-998 核查上下文压缩摘要',
        createdAt: '2026-12-21T12:10:00Z',
      },
    ])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders dual-scope personal memories, toggles cross-Agent profile sharing, and edits memory text', async () => {
    const toggleSpy = vi.spyOn(agentMemoryCenterApi, 'setProfilePreference').mockResolvedValue({
      profileEnabled: false,
      updatedAt: '2026-12-21T12:05:00Z',
    })
    const editSpy = vi.spyOn(agentMemoryCenterApi, 'updateItem').mockResolvedValue({
      memoryId: 'mem-prof-1',
      scopeId: 'user:profile',
      kind: 'PREFERENCE',
      subKind: 'PREFERENCE',
      topicKey: 'output_format',
      text: '用户偏好所有技术总结用四点结构化列表呈现',
      revision: 2,
      state: 'ACTIVE',
      confidence: 1,
      sensitivity: 'INTERNAL',
      sourceAgentKey: 'enterprise-knowledge-assistant',
      sourceChatId: 'chat-1',
      sourceRunId: 'run-1',
      reasonCode: 'USER_EDITED',
      createdAt: '2026-12-21T11:50:00Z',
      updatedAt: '2026-12-21T12:06:00Z',
      expiresAt: '2027-06-19T11:50:00Z',
      lastRecalledAt: null,
      recallCount: 2,
      recalledByAgents: ['enterprise-knowledge-assistant'],
    })

    render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/agent-memory']}>
          <AgentMemoryCenterPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )

    expect(await screen.findByText('用户偏好所有技术总结用精炼的三点列表呈现')).toBeInTheDocument()

    // Toggle cross-Agent profile switch
    const profileSwitch = screen.getByRole('switch', {name: '允许各智能体读取与写入我的通用画像'})
    fireEvent.click(profileSwitch)
    await waitFor(() => expect(toggleSpy).toHaveBeenCalledWith('1', false))

    // Edit memory item
    fireEvent.click(await screen.findByRole('button', {name: /编\s*辑/}))
    const textarea = await screen.findByRole('textbox', {name: '记忆文本'})
    fireEvent.change(textarea, {target: {value: '用户偏好所有技术总结用四点结构化列表呈现'}})
    fireEvent.click(screen.getByRole('button', {name: /保\s*存\s*修\s*订/}))
    await waitFor(() =>
      expect(editSpy).toHaveBeenCalledWith(
        '1',
        'user:profile',
        'mem-prof-1',
        '用户偏好所有技术总结用四点结构化列表呈现',
      ),
    )

    // Switch to Agent-private tab
    fireEvent.click(screen.getByRole('tab', {name: /按 Agent/}))
    expect(await screen.findByText('在运维排障助手中固定按根因与止血命令两段表格输出')).toBeInTheDocument()

    // Switch to Access & Gate Logs tab
    fireEvent.click(screen.getByRole('tab', {name: /访问与门禁日志/}))
    expect(await screen.findByText('SECRET_DETECTED')).toBeInTheDocument()

    // Switch to Who Viewed My Content audit trail tab
    fireEvent.click(screen.getByRole('tab', {name: /谁查看过我的内容/}))
    expect(await screen.findByText('sre-auditor')).toBeInTheDocument()
    expect(screen.getByText('工单 INC-998 核查上下文压缩摘要')).toBeInTheDocument()
  })
})
