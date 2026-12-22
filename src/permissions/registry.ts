import {allowsSnapshotRequirement, type PermissionSnapshot, type PermissionSnapshotContext} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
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
  'tianji.button.memoryCenter.viewContext',
  'tianji.page.dashboard',
  'tianji.page.agentContextOverview',
  'tianji.menu.agentContextOverview',
])
export const permissionResource = (key: string): TianjiResource => agentPermissions.has(key) ? 'agent' : 'process'

// Unified Tianquan grants use the platform catalog. Legacy OAuth clients still use
// the independently published resource registry above.
const definitions = 'tianji.page.defs'
const instancePages = ['tianji.page.processInstances', 'tianji.page.processCorrelations'] as const
const edit = 'tianji:proc:edit'
const publish = 'tianji:proc:publish'
const memory = 'tianji.page.memoryCenter'
const context = 'tianji.page.agentContextOverview'
const pageKeys = {
  'tianji.page.dashboard': ['tianji.page.dashboard'],
  'tianji.page.processDefinitions': [definitions],
  'tianji.page.processDraftEditor': [definitions],
  'tianji.page.processInstances': ['tianji.page.processInstances'],
  'tianji.page.processInstance': instancePages,
  'tianji.page.runs': ['tianji.page.runs'],
  'tianji.page.runDetail': ['tianji.page.runs'],
  'tianji.page.memoryCenter': [memory],
  'tianji.page.cases': ['tianji.page.cases'],
  'tianji.page.caseDetail': ['tianji.page.cases'],
  'tianji.page.workerFailures': ['tianji.page.workerFailures'],
  'tianji.page.processReleases': ['tianji.page.processReleases'],
  'tianji.page.processCorrelations': ['tianji.page.processCorrelations'],
  'tianji.page.agentContextOverview': [context],
} satisfies Record<string, readonly string[]>
const actionKeys: Readonly<Record<string, readonly (readonly string[])[]>> = {
  'tianji.button.processDefinitions.create': [[definitions, edit]],
  'tianji.button.processDefinitions.copy': [[definitions, edit]],
  'tianji.button.processDefinitions.start': instancePages.map(page => [page]),
  'tianji.button.processDraftEditor.save': [[definitions, edit]],
  'tianji.button.processDraftEditor.validate': [[definitions, edit]],
  'tianji.button.processDraftEditor.publish': [[definitions, publish]],
  'tianji.button.processDraftEditor.discard': [[definitions, edit]],
  'tianji.button.processActivation.activate': [[definitions, publish]],
  'tianji.button.processNode.retry': instancePages.map(page => [page]),
  'tianji.button.processInstance.cancel': instancePages.map(page => [page]),
  'tianji.button.runDetail.cancel': [['tianji.page.runs']],
  'tianji.button.memoryCenter.edit': [[memory, 'tianji:agent:memory:manage-self']],
  'tianji.button.memoryCenter.forget': [[memory, 'tianji:agent:memory:manage-self']],
  'tianji.button.memoryCenter.toggleProfile': [[memory, 'tianji:agent:memory:manage-self']],
  'tianji.button.memoryCenter.viewContext': [[memory, 'tianji:agent:context:read-self']],
  'tianji.button.caseDetail.actPlanItem': [['tianji.page.cases']],
}
const catalogPages: Readonly<Record<string, readonly string[]>> = pageKeys
export function allowsTianquanResource(resource: string, snapshot: PermissionSnapshot, binding: PermissionSnapshotContext): boolean {
  const pageKey = resource.replace('tianji.menu.', 'tianji.page.')
  const alternatives = resource === 'tianji.app.console'
    ? Object.values(catalogPages).flat().map(page => [page])
    : actionKeys[resource] ?? catalogPages[pageKey]?.map(page => [page]) ?? []
  return alternatives.some(codes => allowsSnapshotRequirement(snapshot, binding, {mode: 'ALL', codes}))
}
