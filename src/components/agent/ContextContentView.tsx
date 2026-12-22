import {Card, Collapse, Space, Tag, Typography} from 'antd'
import type {TurnContextContent} from '../../api/agentContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../../i18n/tianshuI18n'

const I18N = {
  'zh-CN': {
    summary: '滚动摘要', memory: '注入的长期记忆', evidence: '检索证据', empty: '本轮未注入',
    system: '系统指令（含摘要）', messages: '本轮组装消息', tools: '可用工具', answer: '模型回答',
    emptyAnswer: '未记录回答', emptyMessages: '未记录消息', previous: '历史消息', current: '本轮输入（含注入内容）',
  },
  'en-US': {
    summary: 'Rolling summary', memory: 'Injected long-term memory', evidence: 'Retrieved evidence', empty: 'Not included',
    system: 'System instructions including summary', messages: 'Assembled messages', tools: 'Available tools',
    answer: 'Model answer', emptyAnswer: 'No answer recorded', emptyMessages: 'No messages recorded',
    previous: 'History', current: 'Current input including injected content',
  },
} as const satisfies BilingualDictionary

export function ContextContentView({content}: {content: TurnContextContent}) {
  const {t} = useTianjiPageI18n('runContextContent', I18N)
  const sections = [
    ['Z1', t('summary'), content.rollingSummary],
    ['Z2', t('memory'), content.userMemoryBlock],
    ['Z3', t('evidence'), content.retrievedEvidenceBlock],
  ]
  return <Space orientation="vertical" size="middle" className="full-width" style={{minWidth: 0, overflowWrap: 'anywhere'}}>
    {sections.map(([zone, label, text]) => <div key={zone}>
      <Tag>{zone}</Tag><Typography.Text strong>{label}</Typography.Text>
      {text ? <pre className="output-text">{text}</pre> : <Typography.Text type="secondary"> · {t('empty')}</Typography.Text>}
    </div>)}
    {content.systemInstruction && <Collapse size="small" items={[{
      key: 'system', label: t('system'), children: <pre className="output-text">{content.systemInstruction}</pre>,
    }]} />}
    {content.toolNames.length > 0 && <Space wrap>
      <Typography.Text strong>{t('tools')}</Typography.Text>
      {content.toolNames.map(name => <Tag key={name}>{name}</Tag>)}
    </Space>}
    <Typography.Text strong>{t('messages')}</Typography.Text>
    {content.messages.length === 0 && <Typography.Text type="secondary">{t('emptyMessages')}</Typography.Text>}
    {content.messages.map((message, index) => (
      <Card key={index} size="small">
        <Space wrap>
          <Tag color={message.zone === 'Z5' ? 'processing' : 'default'}>{message.zone}</Tag>
          <Typography.Text strong>{message.role}</Typography.Text>
          {message.zone === 'Z4' && t('previous')}
          {message.zone === 'Z5' && t('current')}
        </Space>
        <pre className="event-summary">{message.content}</pre>
        {message.toolCalls.length > 0 && <pre className="event-summary">{JSON.stringify(message.toolCalls, null, 2)}</pre>}
      </Card>
    ))}
    <div>
      <Typography.Text strong>{t('answer')}</Typography.Text>
      <pre className="output-text">{content.modelAnswer || t('emptyAnswer')}</pre>
    </div>
  </Space>
}
