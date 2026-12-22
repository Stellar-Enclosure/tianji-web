import {useEmbeddedWorkbench} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Drawer, Space, Typography} from 'antd'
import {isRunId} from '../../api/agent'
import {useAuth} from '../../auth/AuthContext'
import {useTianjiPageI18n} from '../../i18n/tianshuI18n'
import {RunContextObservabilityPanel} from './RunContextObservabilityPanel'

const I18N = {
  'zh-CN': {title: '本轮上下文与记忆'},
  'en-US': {title: 'Turn context and memory'},
} as const

export function RunContextDrawer({runId, onClose}: {runId?: string; onClose: () => void}) {
  const {t} = useTianjiPageI18n('runContextDrawer', I18N)
  const {authorization, allows, status} = useAuth('agent')
  const {active} = useEmbeddedWorkbench()
  if (!runId || !isRunId(runId) || !active || status !== 'ready' || !authorization || !allows('tianji.page.runDetail')) return null
  const {identity, binding} = authorization
  return <Drawer open onClose={onClose} size="min(960px, 100vw)"
    title={<Space wrap>{t('title')}<Typography.Text code copyable>{runId}</Typography.Text></Space>}>
    <RunContextObservabilityPanel
      key={JSON.stringify([identity.issuer, identity.tenantId, identity.subject, binding.requestEpoch, runId])}
      tenant={identity.tenantId} runId={runId} active={active} />
  </Drawer>
}
