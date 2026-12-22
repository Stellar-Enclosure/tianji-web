import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {agentMemoryCenterApi} from '../api/agentMemoryCenter'
import {TianjiNotifyProvider} from '../components/GlobalNotify'
import {authorization} from '../test/fixtures'
import AgentMemoryCenterPage from './AgentMemoryCenterPage'

const mockedAuth = vi.hoisted(() => ({
  status: 'ready' as const,
  authorization: null as ReturnType<typeof authorization> | null,
  allows: vi.fn<(resource: string) => boolean>(() => true),
  login: () => {},
  logout: async () => {},
  retry: async () => {},
}))

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockedAuth,
}))

vi.mock('../components/agent/RunContextDrawer', () => ({
  RunContextDrawer: ({runId, onClose}: {runId?: string; onClose: () => void}) => runId
    ? <section role="dialog" aria-label="上下文"><span>{runId}</span><button onClick={onClose}>关闭上下文</button></section>
    : null,
}))

describe('AgentMemoryCenterPage', () => {
  beforeEach(() => {
    mockedAuth.authorization = authorization('1', ['TIANJI_AGENT_READ'])
    mockedAuth.allows.mockImplementation(() => true)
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
    await waitFor(() => expect(toggleSpy).toHaveBeenCalledWith('1', false, expect.any(AbortSignal)))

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
        expect.any(AbortSignal),
      ),
    )

    // Switch to Agent-private tab
    fireEvent.click(screen.getByRole('tab', {name: /按 Agent/}))
    expect(await screen.findByText('在运维排障助手中固定按根因与止血命令两段表格输出')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel').querySelector('.se-tl-page [data-workspace-table="true"]')).toBeInTheDocument()

    // Switch to Access & Gate Logs tab
    fireEvent.click(screen.getByRole('tab', {name: /访问与门禁日志/}))
    expect(await screen.findByText('SECRET_DETECTED')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel').querySelector('.se-tl-page [data-workspace-table="true"]')).toBeInTheDocument()

    // Switch to Who Viewed My Content audit trail tab
    fireEvent.click(screen.getByRole('tab', {name: /谁查看过我的内容/}))
    expect(await screen.findByText('sre-auditor')).toBeInTheDocument()
    expect(screen.getByText('工单 INC-998 核查上下文压缩摘要')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel').querySelector('.se-tl-page [data-workspace-table="true"]')).toBeInTheDocument()
  })

  it('renders the shared workspace table and applies lookup criteria only after confirmation', async () => {
    const {container} = render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/agent-memory?tab=profile']}>
          <AgentMemoryCenterPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )
    expect(await screen.findByText('用户偏好所有技术总结用精炼的三点列表呈现')).toBeInTheDocument()
    expect(container.querySelector('.se-tl-page [data-region="table"] [data-workspace-table="true"]')).toBeInTheDocument()
    expect(agentMemoryCenterApi.listAccessLogs).not.toHaveBeenCalled()
    expect(agentMemoryCenterApi.listAuditTrail).not.toHaveBeenCalled()

    fireEvent.click(within(container.querySelector<HTMLElement>('[data-region="toolbar"]')!).getByText(/^查\s*询$/))
    const keyword = screen.getByLabelText('记忆内容或主题')
    fireEvent.change(keyword, {target: {value: '精炼'}})
    expect(agentMemoryCenterApi.listItems).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText(/^取\s*消$/))
    expect(agentMemoryCenterApi.listItems).toHaveBeenCalledTimes(1)

    fireEvent.click(within(container.querySelector<HTMLElement>('[data-region="toolbar"]')!).getByText(/^查\s*询$/))
    expect(screen.getByLabelText('记忆内容或主题')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('记忆内容或主题'), {target: {value: '精炼'}})
    fireEvent.click(screen.getByText(/^确\s*认\s*查\s*询$/))
    await waitFor(() => expect(agentMemoryCenterApi.listItems).toHaveBeenLastCalledWith(
      '1', expect.objectContaining({scopeId: 'user:profile', keyword: '精炼'}), expect.any(AbortSignal),
    ))
  })

  it('shows a recoverable audit-trail error without pretending that no inspections occurred', async () => {
    vi.mocked(agentMemoryCenterApi.listAuditTrail).mockRejectedValueOnce(new Error('Unavailable'))
    render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/agent-memory?tab=audit-trail']}>
          <AgentMemoryCenterPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('暂无管理员或审计人员查看过您的上下文或记忆内容')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /重\s*试/}))
    expect(await screen.findByText('sre-auditor')).toBeInTheDocument()
  })


  it('opens a permitted source run context in place and clears it with the previous identity', async () => {
    const tree = (
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/agent-memory']}>
          <AgentMemoryCenterPage />
        </MemoryRouter>
      </TianjiNotifyProvider>
    )
    const {rerender} = render(tree)
    const memory = await screen.findByText('用户偏好所有技术总结用精炼的三点列表呈现')
    fireEvent.click(screen.getByRole('button', {name: '查看上下文'}))
    expect(within(screen.getByRole('dialog', {name: '上下文'})).getByText('run-1')).toBeInTheDocument()
    expect(memory).toBeInTheDocument()

    const originalAuth = mockedAuth.authorization!
    mockedAuth.authorization = {...originalAuth, identity: {...originalAuth.identity, subject: 'another-user'}}
    vi.mocked(agentMemoryCenterApi.listItems).mockResolvedValue([])
    rerender(
      <TianjiNotifyProvider>
        <MemoryRouter>
          <AgentMemoryCenterPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )
    expect(screen.queryByRole('dialog', {name: '上下文'})).not.toBeInTheDocument()
    expect(screen.queryByText('用户偏好所有技术总结用精炼的三点列表呈现')).not.toBeInTheDocument()
    expect(await screen.findByText('当前作用域下暂无有效长期记忆')).toBeInTheDocument()
  })

  it('does not expose context lookup when the run-detail page is unavailable', async () => {
    mockedAuth.allows.mockImplementation(resource => resource !== 'tianji.page.runDetail')
    render(
      <TianjiNotifyProvider>
        <MemoryRouter initialEntries={['/agent-memory?tab=logs']}>
          <AgentMemoryCenterPage />
        </MemoryRouter>
      </TianjiNotifyProvider>,
    )
    expect(await screen.findByText('SECRET_DETECTED')).toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '查看上下文'})).not.toBeInTheDocument()
    expect(agentMemoryCenterApi.listItems).not.toHaveBeenCalled()
    expect(agentMemoryCenterApi.getOverview).not.toHaveBeenCalled()
  })

})
