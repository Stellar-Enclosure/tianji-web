import {act, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {agentChatTurnsApi} from '../api/agentChatTurns'
import {agentContextApi} from '../api/agentContext'
import {agentApi} from '../api/agent'
import {useAuth} from '../auth/AuthContext'
import {authorization, run} from '../test/fixtures'
import AgentRunsPage from './AgentRunsPage'

vi.mock('../auth/AuthContext', () => ({useAuth: vi.fn()}))
vi.mock('../api/agent', async original => {
  const actual = await original<typeof import('../api/agent')>()
  return {
    ...actual,
    agentApi: {
      list: vi.fn(),
      get: vi.fn(),
      result: vi.fn(),
      cancel: vi.fn(),
      listSiAgents: vi.fn(),
      listKnowledgeBases: vi.fn(),
      executeSiAgent: vi.fn(),
    },
  }
})

const auth = (tenant = '20') => ({status: 'ready' as const, authorization: authorization(tenant),
  allows: () => true, login: () => {},
  logout: async () => {}, retry: async () => {}})
const view = () => <MemoryRouter initialEntries={['/runs']}><Routes>
  <Route path="/runs" element={<AgentRunsPage />} /><Route path="/runs/:id" element={<div>详情页面</div>} />
</Routes></MemoryRouter>

describe('Agent run list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useAuth).mockReturnValue(auth())
    vi.mocked(agentApi.list).mockResolvedValue({items: [run()], nextCursor: null})
  })

  it('keeps existing run navigation without exposing a legacy direct start', async () => {
    render(view())
    expect(await screen.findByText('research')).toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '启动运行'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '查看'}))
    expect(await screen.findByText('详情页面')).toBeInTheDocument()
    expect(agentApi.list).toHaveBeenCalledWith('20', undefined, expect.any(AbortSignal))
  })

  it('opens the context from a run or a known chat run ID, without navigating or reading the body', async () => {
    const read = vi.spyOn(agentContextApi, 'getManifest').mockRejectedValue(new Error('unavailable'))
    const body = vi.spyOn(agentContextApi, 'getContent')
    render(view())
    await screen.findByText('research')
    expect(read).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', {name: '查看上下文'}))
    await waitFor(() => expect(read).toHaveBeenCalledWith('20', 'run-1', expect.any(AbortSignal)))
    expect(screen.queryByText('详情页面')).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: /Close|关闭/}))
    fireEvent.click(screen.getByRole('button', {name: '查询上下文'}))
    const field = screen.getByRole('textbox', {name: '运行 ID'})
    fireEvent.change(field, {target: {value: '../run'}})
    fireEvent.click(screen.getByRole('button', {name: '确认查询'}))
    expect(await screen.findByText('请输入有效的运行 ID')).toBeInTheDocument()
    fireEvent.change(field, {target: {value: 'chat-run-2'}})
    fireEvent.click(screen.getByRole('button', {name: '确认查询'}))
    await waitFor(() => expect(read).toHaveBeenLastCalledWith('20', 'chat-run-2', expect.any(AbortSignal)))
    expect(read).toHaveBeenCalledTimes(2)
    expect(body).not.toHaveBeenCalled()
  })

  it('opens a chat turn even when that run is absent from the ledger', async () => {
    const list = vi.spyOn(agentChatTurnsApi, 'list').mockResolvedValue([{
      chatId: 'chat-1', title: '对账历史', agentKey: 'accounting', messageCount: 2, updatedAt: '2026-12-20T01:02:03Z',
    }])
    const turns = vi.spyOn(agentChatTurnsApi, 'turns').mockResolvedValue([{
      runId: 'chat-run-42', agentKey: 'accounting', status: 'COMPLETED', modelName: 'chat-model', createdAt: '2026-12-20T01:02:03Z',
    }])
    const manifest = vi.spyOn(agentContextApi, 'getManifest').mockRejectedValue(new Error('unavailable'))
    render(view())
    expect(await screen.findByText('research')).toBeInTheDocument()
    expect(list).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('tab', {name: '会话上下文'}))
    expect(await screen.findByText('对账历史')).toBeInTheDocument()
    expect(turns).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('查看轮次'))
    expect(await screen.findByText('chat-run-42')).toBeInTheDocument()
    expect(turns).toHaveBeenCalledExactlyOnceWith('20', 'chat-1', expect.any(AbortSignal))
    expect(manifest).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('查看上下文'))
    await waitFor(() => expect(manifest).toHaveBeenCalledExactlyOnceWith('20', 'chat-run-42', expect.any(AbortSignal)))
    expect(agentApi.get).not.toHaveBeenCalled()
  })

  it('does not render a late page from the previous tenant', async () => {
    let finishOld: ((value: {items: ReturnType<typeof run>[]; nextCursor: null}) => void) | undefined
    vi.mocked(agentApi.list).mockImplementation(tenant => tenant === '20'
      ? new Promise(resolve => { finishOld = resolve })
      : Promise.resolve({items: [{...run('run-2'), definitionKey: 'new-tenant-run'}], nextCursor: null}))
    const rendered = render(view())
    await waitFor(() => expect(finishOld).toBeDefined())
    vi.mocked(useAuth).mockReturnValue(auth('21'))
    rendered.rerender(view())
    expect(await screen.findByText('new-tenant-run')).toBeInTheDocument()
    await act(async () => { finishOld?.({items: [{...run(), definitionKey: 'old-tenant-run'}], nextCursor: null}); await Promise.resolve() })
    expect(screen.queryByText('old-tenant-run')).not.toBeInTheDocument()
    expect(screen.getByText('new-tenant-run')).toBeInTheDocument()
  })

  it('opens the SI Agent playground drawer, executes via agent-flow-starter, and renders citations', async () => {
    vi.mocked(agentApi.listSiAgents).mockResolvedValue([{
      resourceId: 101,
      resourceKey: 'enterprise-knowledge-assistant',
      displayName: '星垣企业知识助手',
      description: '企业知识库检索助手',
      envCode: 'test',
      version: 1,
      contentSha256: 'a'.repeat(64),
      modelKey: 'gpt-6-luna',
      systemInstruction: 'Use RAG',
      promptKeys: ['rag-prompt'],
      skillKeys: ['ops-skill'],
      mcpServerKeys: ['yaoguang-knowledge-mcp'],
      capabilities: ['RAG'],
      ragEnabled: true,
      inputSchema: {},
      outputSchema: {},
      tags: ['rag'],
    }])
    vi.mocked(agentApi.listKnowledgeBases).mockResolvedValue([{
      id: '9001',
      name: '星垣平台知识库',
      description: '平台公共知识库',
      kbScope: 'PLATFORM_PUBLIC',
      visibility: 'PUBLIC_TENANT',
      chatModel: 'gpt-6-luna',
      embeddingModel: 'bge-m3',
      documentCount: 3,
    }])
    vi.mocked(agentApi.executeSiAgent).mockResolvedValue({
      runId: 'run-live-1',
      status: 'COMPLETED',
      agentKey: 'enterprise-knowledge-assistant',
      agentDisplayName: '星垣企业知识助手',
      agentVersion: 1,
      contentSha256: 'a'.repeat(64),
      modelName: 'gpt-6-luna',
      engine: 'agent-flow-starter',
      answer: '错误码 T1_RECON_9001 表示跨分片对账偏移（引用 chunk:77001）。',
      toolCalls: [{
        toolName: 'yaoguang_knowledge_search',
        argumentsJson: '{"query":"T1_RECON_9001"}',
        hitCount: 1,
        latencyMs: 32,
        status: 'OK',
      }],
      citations: [{
        citationIndex: 4,
        kbId: '9001',
        kbName: '星垣平台知识库',
        kbScope: 'PLATFORM_PUBLIC',
        chunkId: '77001',
        documentId: '88001',
        title: '故障排查手册',
        fileName: 'ops-runbook.md',
        headingPath: '对账异常',
        excerpt: 'T1_RECON_9001 需触发补偿任务。',
        score: 0.94,
      }],
      usage: {inputTokens: 120, outputTokens: 45, totalTokens: 165},
      durationMs: 420,
      ragExecution: {requestedMode: 'AGENTIC', effectiveMode: 'AGENTIC', searchMode: 'HYBRID', rounds: 2, toolCalls: 2, stopReason: 'SUFFICIENT_EVIDENCE', degraded: true},
    })

    render(view())
    fireEvent.click(await screen.findByRole('button', {name: /发起 Agent 试运行/}))
    await waitFor(() => expect(agentApi.listSiAgents).toHaveBeenCalledWith('20', expect.any(AbortSignal)))

    const textarea = await screen.findByPlaceholderText(/错误码 T1_RECON_9001/)
    fireEvent.mouseDown(screen.getByRole('combobox', {name: 'RAG 编排模式'}))
    fireEvent.click(await screen.findByText('Agentic · 按证据补检'))
    fireEvent.mouseDown(screen.getByRole('combobox', {name: '检索方式'}))
    fireEvent.click(await screen.findByText('混合检索'))
    fireEvent.change(textarea, {target: {value: 'T1_RECON_9001 如何处理？'}})
    const executeButton = screen.getByRole('button', {name: /执行 Agent/})
    await waitFor(() => expect(executeButton).toBeEnabled())
    fireEvent.click(executeButton)

    expect(await screen.findByText(/错误码 T1_RECON_9001 表示跨分片对账偏移/, {}, {timeout: 10_000})).toBeInTheDocument()
    expect(screen.getByText('yaoguang_knowledge_search')).toBeInTheDocument()
    expect(screen.getByText('故障排查手册')).toBeInTheDocument()
    expect(screen.getByText('[4]')).toBeInTheDocument()
    expect(screen.getByText('检索已降级')).toBeInTheDocument()
    expect(screen.getByText(/SUFFICIENT_EVIDENCE/)).toBeInTheDocument()
    expect(agentApi.executeSiAgent).toHaveBeenCalledWith('20', expect.objectContaining({
      agentKey: 'enterprise-knowledge-assistant',
      prompt: 'T1_RECON_9001 如何处理？',
      enableRag: true,
      orchestrationMode: 'AGENTIC',
      searchMode: 'HYBRID',
    }))
  })
})
