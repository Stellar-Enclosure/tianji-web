import {ArrowLeftOutlined} from '@ant-design/icons'
import {DEFAULT_WORKSPACE_PAGE_SIZE, WorkspaceList, WorkspaceTable} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Button, Space, Typography} from 'antd'
import {useEffect, useState, type ReactNode} from 'react'
import {agentChatTurnsApi, CHAT_LIMIT, type OwnedChat, type OwnedTurn} from '../../api/agentChatTurns'
import {useTianjiPageI18n, type BilingualDictionary} from '../../i18n/tianshuI18n'

const I18N = {
  'zh-CN': {
    chats: '我的会话', turns: '会话轮次', back: '返回会话', view: '查看轮次', context: '查看上下文',
    updated: '最后更新', time: '回复时间', title: '会话标题', count: '消息数', run: '运行 ID',
    model: '模型', state: '状态', actions: '操作', noChat: '暂无会话', noTurn: '当前会话暂无已记录运行 ID 的回复',
    failed: '读取会话记录失败，请重试。', limited: '最近 {count} 个会话',
  },
  'en-US': {
    chats: 'My chats', turns: 'Chat turns', back: 'Back to chats', view: 'View turns', context: 'View context',
    updated: 'Last updated', time: 'Reply time', title: 'Chat title', count: 'Messages', run: 'Run ID',
    model: 'Model', state: 'Status', actions: 'Actions', noChat: 'No chats yet', noTurn: 'No replies with a run ID in this chat',
    failed: 'Unable to load chat history. Please retry.', limited: 'Latest {count} chats',
  },
} as const satisfies BilingualDictionary

type Props = {tenant: string; lookup: ReactNode; onOpen: (runId: string) => void}

export function AgentChatContextList(props: Props) {
  const [chat, select] = useState<OwnedChat>()
  return <ChatList key={chat?.chatId ?? ''} {...props} chat={chat} select={select} />
}

function ChatList({tenant, lookup, onOpen, chat, select}: Props & {chat?: OwnedChat; select: (chat?: OwnedChat) => void}) {
  const {locale, t} = useTianjiPageI18n('agentChatContext', I18N)
  const [result, setResult] = useState<{chats: OwnedChat[]} | {turns: OwnedTurn[]} | 'error'>()
  const [revision, setRevision] = useState(0)
  const [current, setCurrent] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_WORKSPACE_PAGE_SIZE)
  const refresh = () => {
    setResult(undefined)
    setCurrent(1)
    setRevision(v => v + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    const request = chat
      ? agentChatTurnsApi.turns(tenant, chat.chatId, signal).then(turns => ({turns}))
      : agentChatTurnsApi.list(tenant, signal).then(chats => ({chats}))
    void request.then(value => {
      if (!signal.aborted) setResult(value)
    }).catch(() => {
      if (!signal.aborted) setResult('error')
    })
    return () => controller.abort()
  }, [chat, tenant, revision])

  const chats = result && result !== 'error' && 'chats' in result ? result.chats : []
  const turns = result && result !== 'error' && 'turns' in result ? result.turns : []
  const total = chat ? turns.length : chats.length
  const start = (current - 1) * pageSize
  const date = (value: string) => new Date(value).toLocaleString(locale)
  return <WorkspaceList ariaLabel={chat ? t('turns') : t('chats')} preserveTableOnEmpty
    actions={<Space wrap>
      {chat && <Button icon={<ArrowLeftOutlined />} onClick={() => select()}>{t('back')}</Button>}
      {lookup}
      {chat && <Typography.Text strong ellipsis={{tooltip: chat.title}} style={{maxWidth: 280}}>{chat.title || chat.chatId}</Typography.Text>}
      {chats.length === CHAT_LIMIT && <Typography.Text type="secondary">{t('limited', {count: CHAT_LIMIT})}</Typography.Text>}
    </Space>}
    onRefresh={refresh}
    pagination={{mode: 'page', current, pageSize, total, onChange: (page, size) => {
      setPageSize(size)
      setCurrent(size === pageSize ? page : 1)
    }}}
    pageState={{loading: !result, empty: false, error: result === 'error' ? new Error(t('failed')) : null, onRetry: refresh}}
    table={chat
      ? <WorkspaceTable<OwnedTurn> key="turns" rowKey="runId" dataSource={turns.slice(start, start + pageSize)}
          locale={{emptyText: t('noTurn')}} columns={[
            {title: t('time'), dataIndex: 'createdAt', width: 180, fieldType: 'datetime', render: date},
            {title: 'Agent', dataIndex: 'agentKey', width: 200, fieldType: 'text', strong: true},
            {title: t('model'), dataIndex: 'modelName', width: 160, fieldType: 'text'},
            {title: t('state'), dataIndex: 'status', width: 130, fieldType: 'enum'},
            {title: t('run'), dataIndex: 'runId', width: 220, fieldType: 'text', code: true},
            {title: t('actions'), isAction: true, key: 'actions', width: 128, render: (_, row) =>
              <Button type="link" size="small" onClick={() => onOpen(row.runId)}>{t('context')}</Button>},
          ]} />
      : <WorkspaceTable<OwnedChat> key="chats" rowKey="chatId" dataSource={chats.slice(start, start + pageSize)}
          locale={{emptyText: t('noChat')}} columns={[
            {title: t('title'), dataIndex: 'title', width: 260, fieldType: 'text', strong: true},
            {title: 'Agent', dataIndex: 'agentKey', width: 220, fieldType: 'text'},
            {title: t('count'), dataIndex: 'messageCount', width: 105, fieldType: 'number'},
            {title: t('updated'), dataIndex: 'updatedAt', width: 180, fieldType: 'datetime', render: date},
            {title: t('actions'), isAction: true, key: 'actions', width: 120, render: (_, row) =>
              <Button type="link" size="small" onClick={() => select(row)}>{t('view')}</Button>},
          ]} />}
  />
}
