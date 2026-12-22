import {isRunId} from './agent'
import {requestJson} from './client'

export type OwnedChat = Readonly<{
  chatId: string
  title: string
  agentKey: string
  messageCount: number
  updatedAt: string
}>

export type OwnedTurn = Readonly<{
  runId: string
  agentKey: string
  modelName: string
  status: string
  createdAt: string
}>

const BASE = '/api/tianji/v1/agent-runs/chats'
export const CHAT_LIMIT = 100
const isChatId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isInstant = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value))
const invalid = (): never => { throw new Error('会话记录格式无效') }

// The chat endpoints also return message text and attachments. Keep only navigation metadata.
export const agentChatTurnsApi = {
  async list(tenant: string, signal: AbortSignal): Promise<OwnedChat[]> {
    const data = await requestJson<unknown>(BASE + '?limit=' + CHAT_LIMIT, tenant, {cache: 'no-store', signal})
    if (!isRecord(data) || !Array.isArray(data.items)) return invalid()
    return data.items.map(item => {
      if (!isRecord(item) || !isChatId(item.chatId) || typeof item.title !== 'string'
        || typeof item.agentKey !== 'string' || typeof item.messageCount !== 'number'
        || !Number.isSafeInteger(item.messageCount) || item.messageCount < 0 || !isInstant(item.updatedAt)) return invalid()
      return {chatId: item.chatId, title: item.title, agentKey: item.agentKey,
        messageCount: item.messageCount, updatedAt: item.updatedAt}
    })
  },
  async turns(tenant: string, chatId: string, signal: AbortSignal): Promise<OwnedTurn[]> {
    if (!isChatId(chatId)) return invalid()
    const data = await requestJson<unknown>(BASE + '/' + encodeURIComponent(chatId), tenant, {cache: 'no-store', signal})
    if (!isRecord(data) || data.chatId !== chatId || !Array.isArray(data.messages)) return invalid()
    const turns: OwnedTurn[] = []
    for (const message of data.messages) {
      if (!isRecord(message) || typeof message.role !== 'string') return invalid()
      if (message.role !== 'assistant' || !message.runId) continue
      if (typeof message.runId !== 'string' || !isRunId(message.runId) || !isInstant(message.createdAt)) return invalid()
      turns.push({
        runId: message.runId, createdAt: message.createdAt,
        agentKey: typeof message.agentKey === 'string' ? message.agentKey : '',
        modelName: typeof message.modelName === 'string' ? message.modelName : '',
        status: typeof message.status === 'string' ? message.status : '',
      })
    }
    return turns.reverse()
  },
}
