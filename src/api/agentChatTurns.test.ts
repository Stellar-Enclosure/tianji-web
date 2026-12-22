import {afterEach, describe, expect, it, vi} from 'vitest'
import {agentChatTurnsApi} from './agentChatTurns'
import {agentContextApi} from './agentContext'
import {requestJson} from './client'

vi.mock('./client', () => ({requestJson: vi.fn()}))
const request = vi.mocked(requestJson)
const signal = new AbortController().signal
const time = '2026-12-20T10:00:00Z'

describe('Owned chat context', () => {
  afterEach(() => vi.resetAllMocks())

  it('projects only navigation metadata, selecting the newest assistant runs first', async () => {
    const chat = {chatId: 'chat-1', title: 'My chat', agentKey: 'support', messageCount: 4, updatedAt: time}
    request.mockResolvedValueOnce({items: [{...chat, lastMessagePreview: 'private preview'}]})
    await expect(agentChatTurnsApi.list('20', signal)).resolves.toEqual([chat])
    expect(request).toHaveBeenCalledWith('/api/tianji/v1/agent-runs/chats?limit=100', '20', {cache: 'no-store', signal})
    const turn = {agentKey: 'support', modelName: 'test', status: 'COMPLETED', createdAt: time}
    request.mockResolvedValueOnce({chatId: chat.chatId, messages: [
      {role: 'user', content: 'question'}, {...turn, role: 'assistant', runId: 'run-1', content: 'answer'},
      {role: 'assistant', runId: null}, {...turn, role: 'assistant', runId: 'run-2', attachments: [{}]},
    ]})
    await expect(agentChatTurnsApi.turns('20', chat.chatId, signal)).resolves.toEqual([
      {...turn, runId: 'run-2'}, {...turn, runId: 'run-1'},
    ])
    expect(request).toHaveBeenLastCalledWith('/api/tianji/v1/agent-runs/chats/chat-1', '20', {cache: 'no-store', signal})
  })

  it('rejects unrelated or malformed chat, manifest and content responses', async () => {
    await expect(agentChatTurnsApi.turns('20', '../foreign', signal)).rejects.toThrow()
    expect(request).not.toHaveBeenCalled()
    request.mockResolvedValueOnce({chatId: 'chat-2', messages: []})
    await expect(agentChatTurnsApi.turns('20', 'chat-1', signal)).rejects.toThrow()
    request.mockResolvedValue({runId: 'other', agentKey: 'support'})
    await expect(agentContextApi.getManifest('20', 'run-1', signal)).rejects.toThrow('不匹配')
    await expect(agentContextApi.getContent('20', 'run-1', signal)).rejects.toThrow('不匹配')
  })
})
