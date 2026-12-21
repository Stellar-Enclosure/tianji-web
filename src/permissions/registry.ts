import {FrontendResourceRegistry} from '@stellar-enclosure/stellar-enclosure-tianquan-jianshen-react-sdk'
import type {TianjiResource} from '../auth/gatewayAuth'
import {references} from './references'
import {resources} from './resources'

export const resourceRegistry = new FrontendResourceRegistry(resources, references)
const agentPermissions = new Set([
  'tianji.page.runs',
  'tianji.page.runDetail',
  'tianji.menu.runs',
  'tianji.button.runDetail.cancel',
  'tianji.page.memoryCenter',
  'tianji.menu.memoryCenter',
  'tianji.button.memoryCenter.edit',
  'tianji.button.memoryCenter.forget',
  'tianji.button.memoryCenter.toggleProfile',
  'tianji.page.agentContextOverview',
  'tianji.menu.agentContextOverview',
])
export const permissionResource = (key: string): TianjiResource => agentPermissions.has(key) ? 'agent' : 'process'
