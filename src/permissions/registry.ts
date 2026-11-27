import {FrontendResourceRegistry} from '@stellar-enclosure/stellar-enclosure-tianquan-jianshen-react-sdk'
import type {TianjiResource} from '../auth/gatewayAuth'
import {references} from './references'
import {resources} from './resources'

export const resourceRegistry = new FrontendResourceRegistry(resources, references)
const agentPermissions = new Set(['tianji.page.runs', 'tianji.page.runDetail', 'tianji.menu.runs', 'tianji.button.runDetail.cancel'])
export const permissionResource = (key: string): TianjiResource => agentPermissions.has(key) ? 'agent' : 'process'
