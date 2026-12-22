import type { AppPageDescriptor } from '@stellar-enclosure/stellar-enclosure-web-shared'
import type { TianjiLocale } from '../i18n/tianshuI18n'

export interface TianjiWorkbenchRoute {
  readonly id: string
  readonly resourceKey?: string
  readonly pattern: string
  readonly title: string
  readonly titleEn: string
  readonly groupKey?: string
  readonly groupLabel?: string
  readonly groupLabelEn?: string
  readonly navVisible: boolean
  readonly legacyHandoff?: boolean
  readonly identityParams: readonly string[]
  readonly queryKeys: readonly string[]
}

export interface TianjiRouteMatch {
  readonly route: TianjiWorkbenchRoute
  readonly params: Record<string, string>
}

export interface TianjiPermissionChecker {
  readonly allows: (resourceKey: string) => boolean
}

export const tianjiWorkbenchRoutes: readonly TianjiWorkbenchRoute[] = [
  {
    id: 'tianji.page.dashboard',
    resourceKey: 'tianji.page.dashboard',
    pattern: '/workbench',
    title: '编排运行总览',
    titleEn: 'Orchestration Overview',
    navVisible: true,
    identityParams: [],
    queryKeys: [],
  },
  {
    id: 'tianji.page.defs',
    resourceKey: 'tianji.page.processDefinitions',
    pattern: '/process-definitions',
    title: '流程设计',
    titleEn: 'Process Design',
    groupKey: 'design',
    groupLabel: '编排设计',
    groupLabelEn: 'Orchestration Design',
    navVisible: true,
    identityParams: [],
    queryKeys: ['tab'],
  },
  {
    id: 'tianji.page.processDefinitions.new',
    resourceKey: 'tianji.page.processDefinitions',
    pattern: '/process-definitions/new',
    title: '新建流程草稿',
    titleEn: 'New Process Draft',
    groupKey: 'design',
    groupLabel: '编排设计',
    groupLabelEn: 'Orchestration Design',
    navVisible: false,
    identityParams: [],
    queryKeys: [],
  },
  {
    id: 'tianji.page.processDraftEditor',
    resourceKey: 'tianji.page.processDraftEditor',
    pattern: '/process-definitions/drafts/:draftId',
    title: '流程草稿编辑器',
    titleEn: 'Process Draft Editor',
    groupKey: 'design',
    groupLabel: '编排设计',
    groupLabelEn: 'Orchestration Design',
    navVisible: false,
    identityParams: ['draftId'],
    queryKeys: [],
  },
  {
    id: 'tianji.page.processInstances',
    resourceKey: 'tianji.page.processInstances',
    pattern: '/process-instances',
    title: '流程实例',
    titleEn: 'Process Instances',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: true,
    identityParams: [],
    queryKeys: [],
  },
  {
    id: 'tianji.page.processInstance',
    resourceKey: 'tianji.page.processInstance',
    pattern: '/process-instances/:instanceId',
    title: '流程实例详情',
    titleEn: 'Process Instance Details',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: false,
    identityParams: ['instanceId'],
    queryKeys: [],
  },
  {
    id: 'tianji.page.runs',
    resourceKey: 'tianji.page.runs',
    pattern: '/runs',
    title: '运行记录',
    titleEn: 'Agent Runs',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: true,
    identityParams: [],
    queryKeys: ['status', 'tab'],
  },
  {
    id: 'tianji.page.runDetail',
    resourceKey: 'tianji.page.runDetail',
    pattern: '/runs/:runId',
    title: '运行详情',
    titleEn: 'Run Details',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: false,
    identityParams: ['runId'],
    queryKeys: ['tab'],
  },
  {
    id: 'tianji.page.memoryCenter',
    resourceKey: 'tianji.page.memoryCenter',
    pattern: '/agent-memory',
    title: '记忆中心',
    titleEn: 'Memory Center',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: true,
    identityParams: [],
    queryKeys: ['tab', 'scope'],
  },
  {
    id: 'tianji.page.cases',
    resourceKey: 'tianji.page.cases',
    pattern: '/cases',
    title: '案件计划项',
    titleEn: 'Case Plan Items',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: true,
    identityParams: [],
    queryKeys: ['caseInstanceId'],
  },
  {
    id: 'tianji.page.caseDetail',
    resourceKey: 'tianji.page.caseDetail',
    pattern: '/cases/:caseInstanceId',
    title: '案件详情',
    titleEn: 'Case Details',
    groupKey: 'runtime',
    groupLabel: '运行监控',
    groupLabelEn: 'Runtime Monitoring',
    navVisible: false,
    identityParams: ['caseInstanceId'],
    queryKeys: [],
  },
  {
    id: 'tianji.page.workerFailures',
    resourceKey: 'tianji.page.workerFailures',
    pattern: '/operations/worker-failures',
    title: 'Worker 失败观察',
    titleEn: 'Worker Failure Observations',
    groupKey: 'operations',
    groupLabel: '运维诊断',
    groupLabelEn: 'Operations & Diagnostics',
    navVisible: true,
    identityParams: [],
    queryKeys: ['status'],
  },
  {
    id: 'tianji.page.processReleases',
    resourceKey: 'tianji.page.processReleases',
    pattern: '/operations/process-releases',
    title: '流程发布元数据',
    titleEn: 'Process Release Metadata',
    groupKey: 'operations',
    groupLabel: '运维诊断',
    groupLabelEn: 'Operations & Diagnostics',
    navVisible: true,
    identityParams: [],
    queryKeys: [],
  },
  {
    id: 'tianji.page.processCorrelations',
    resourceKey: 'tianji.page.processCorrelations',
    pattern: '/operations/process-correlations',
    title: '流程关联查询',
    titleEn: 'Process Correlation Lookup',
    groupKey: 'operations',
    groupLabel: '运维诊断',
    groupLabelEn: 'Operations & Diagnostics',
    navVisible: false,
    identityParams: [],
    queryKeys: [],
  },
  {
    id: 'tianji.page.agentContextOverview',
    resourceKey: 'tianji.page.agentContextOverview',
    pattern: '/operations/agent-context-overview',
    title: 'Agent 上下文与记忆',
    titleEn: 'Agent Context & Memory',
    groupKey: 'operations',
    groupLabel: '运维诊断',
    groupLabelEn: 'Operations & Diagnostics',
    navVisible: true,
    identityParams: [],
    queryKeys: ['agentKey'],
  },
  {
    id: 'tianji.legacy.tasks',
    pattern: '/tasks',
    title: '此能力由业务平台提供',
    titleEn: 'Provided by the Business Platform',
    navVisible: false,
    legacyHandoff: true,
    identityParams: [],
    queryKeys: [],
  },
  {
    id: 'tianji.legacy.taskDetail',
    pattern: '/tasks/:taskId',
    title: '此能力由业务平台提供',
    titleEn: 'Provided by the Business Platform',
    navVisible: false,
    legacyHandoff: true,
    identityParams: ['taskId'],
    queryKeys: [],
  },
  {
    id: 'tianji.legacy.memory',
    pattern: '/memory',
    title: '此能力由业务平台提供',
    titleEn: 'Provided by the Business Platform',
    navVisible: false,
    legacyHandoff: true,
    identityParams: [],
    queryKeys: [],
  },
] as const

const catalogOrder: readonly string[] = [
  'tianji.page.dashboard',
  'tianji.page.defs',
  'tianji.page.processReleases',
  'tianji.page.processInstances',
  'tianji.page.processCorrelations',
  'tianji.page.workerFailures',
  'tianji.page.runs',
  'tianji.page.memoryCenter',
  'tianji.page.agentContextOverview',
  'tianji.page.cases',
]

export const canAccessTianjiRoute = (
  checker: TianjiPermissionChecker,
  route: TianjiWorkbenchRoute,
): boolean => {
  if (route.legacyHandoff) return true
  if (!route.resourceKey) return false
  return checker.allows(route.resourceKey)
}

export const buildTianjiCatalogPages = (
  checker: TianjiPermissionChecker,
  locale: TianjiLocale = 'zh-CN',
): AppPageDescriptor[] => {
  const isEn = locale === 'en-US'
  const byId = new Map(tianjiWorkbenchRoutes.map((route) => [route.id, route]))
  const descriptors: AppPageDescriptor[] = []
  for (const id of catalogOrder) {
    const route = byId.get(id)
    if (!route || !canAccessTianjiRoute(checker, route)) continue
    const correlationOnly = id === 'tianji.page.processCorrelations' && !checker.allows('tianji.page.processInstances')
    if (!route.navVisible && !correlationOnly) continue
    descriptors.push({
      pageId: route.id,
      pattern: route.pattern,
      label: isEn ? route.titleEn : route.title,
      ...(route.groupKey
        ? { groupKey: route.groupKey, groupLabel: isEn ? route.groupLabelEn : route.groupLabel }
        : {}),
      identityParams: route.identityParams,
      queryKeys: route.queryKeys,
    })
  }
  return descriptors
}

const scorePattern = (pattern: string): number =>
  pattern
    .split('/')
    .filter(Boolean)
    .reduce((score, segment) => score * 10 + (segment.startsWith(':') ? 1 : 2), 0)

const sortedRoutes = [...tianjiWorkbenchRoutes].sort(
  (left, right) => scorePattern(right.pattern) - scorePattern(left.pattern),
)

export const matchTianjiRoute = (path: string): TianjiRouteMatch | null => {
  const raw = path.split('?')[0] ?? path
  const normalized = raw === '/' || raw === '/dashboard' ? '/workbench' : raw
  for (const route of sortedRoutes) {
    const routeSegments = route.pattern.split('/').filter(Boolean)
    const pathSegments = normalized.split('/').filter(Boolean)
    if (routeSegments.length !== pathSegments.length) continue
    const params: Record<string, string> = {}
    let matched = true
    for (let index = 0; index < routeSegments.length; index += 1) {
      const routeSegment = routeSegments[index]!
      const pathSegment = pathSegments[index]!
      if (routeSegment.startsWith(':')) {
        params[routeSegment.slice(1)] = decodeURIComponent(pathSegment)
      } else if (routeSegment !== pathSegment) {
        matched = false
        break
      }
    }
    if (matched) {
      return { route, params }
    }
  }
  return null
}
