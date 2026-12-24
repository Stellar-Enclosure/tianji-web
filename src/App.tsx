import {AppstoreOutlined, AuditOutlined, BulbOutlined, DashboardOutlined, FileSearchOutlined, FileTextOutlined, FolderOpenOutlined, LogoutOutlined, WarningOutlined} from '@ant-design/icons'
import {
  bridgeFail,
  bridgeOk,
  DashboardLoading,
  EmbeddedWorkbench,
  EnterpriseLayout,
  type EnterpriseLayoutConfig,
  type WorkbenchHost,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {Alert, Button, Card, ConfigProvider, Result, Spin, Tag} from 'antd'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'
import {useCallback, useEffect, useMemo, useState, type ReactNode} from 'react'
import {createBrowserRouter, createMemoryRouter, Link, matchPath, Navigate, Outlet, Route, RouterProvider, Routes, useLocation, useNavigate} from 'react-router-dom'
import {AuthProvider, useAuth, type PermissionRefreshes} from './auth/AuthContext'
import {gatewayAuth, LOGIN_CALLBACK, POPUP_CALLBACK, type TianjiResource} from './auth/gatewayAuth'
import {TianjiNotifyProvider} from './components/GlobalNotify'
import {useTianjiLocale, useTianjiPageI18n, type BilingualDictionary} from './i18n/tianshuI18n'
import {permissionResource} from './permissions/registry'
import AgentContextOverviewPage from './pages/AgentContextOverviewPage'
import AgentMemoryCenterPage from './pages/AgentMemoryCenterPage'
import AgentRunDetailPage from './pages/AgentRunDetailPage'
import AgentRunsPage from './pages/AgentRunsPage'
import CaseDetailPage from './pages/CaseDetailPage'
import DashboardPage from './pages/DashboardPage'
import WorkerFailuresPage from './pages/WorkerFailuresPage'
import DefinitionReleasePage from './pages/DefinitionReleasePage'
import ExecutionTimelinePage from './pages/ExecutionTimelinePage'
import ProcessDefinitionWorkspacePage from './pages/ProcessDefinitionWorkspacePage'
import ProcessDraftEditorPage from './pages/ProcessDraftEditorPage'
import ProcessInstancePage from './pages/ProcessInstancePage'
import {
  buildTianjiCatalogPages,
  canAccessTianjiRoute,
  matchTianjiRoute,
} from './workbench/routes'

interface WujieWorkbenchWindow extends Window {
  $wujie?: {props?: {embedded?: boolean; workbenchHost?: WorkbenchHost}}
  __WUJIE?: {props?: {workbenchHost?: WorkbenchHost}}
}

const SHELL_I18N = {
  'zh-CN': {
    platformName: '天机 · 智能编排',
    navDashboard: '编排运行总览',
    navProcessDefinitions: '流程设计',
    navProcessReleases: '流程发布元数据',
    navProcessInstances: '流程实例',
    navWorkerFailures: 'Worker 失败观察',
    navRuns: '运行记录',
    navMemoryCenter: '记忆中心',
    navAgentContextOverview: 'Agent 上下文与记忆',
    navCases: '案件计划项',
    sessionVerified: '会话已验证',
    tenantPrefix: '租户 {tenantId}',
    logout: '退出登录',
    ssoLogout: '统一退出（SSO）',
    labelMainMenu: '主导航',
    labelUserMenu: '用户菜单',
    labelOpenNavigation: '打开导航',
    labelVersion: '版本',
    pageLoadFailed: '页面加载失败',
    pageNotFound: '页面不存在',
    noAccessiblePages: '没有可访问的页面',
    pageAccessDenied: '当前身份不能访问此页面。',
    authExpiredTitle: '权限已过期',
    authForbiddenTitle: '没有访问权限',
    authErrorTitle: '暂时无法验证',
    authInvalidSessionTitle: '当前登录已失效',
    authSignInTitle: '登录天机',
    authExpiredSubTitle: '请重新验证权限。',
    authForbiddenSubTitle: '当前身份没有访问天机控制台的权限。',
    authReturnPortalSubTitle: '请返回门户重新登录。',
    authSignInSubTitle: '使用平台账号继续。',
    reverify: '重新验证',
    retry: '重试',
    signIn: '登录',
    openStandalone: '独立打开',
    authorizeInTab: '在当前页面授权',
    resourceAgent: '授权 Agent',
    resourceProcess: '授权流程',
    refreshAgent: '重新验证 Agent 权限',
    refreshProcess: '重新验证流程权限',
    verifyingSession: '正在验证会话',
    callbackFailed: '无法完成登录',
    callbackDone: '授权已返回',
    callbackPending: '正在验证登录',
    returnConsole: '返回控制台',
    legacyHandoffTitle: '此能力由业务平台提供',
    switchLang: 'EN',
  },
  'en-US': {
    platformName: 'Tianji · Orchestration',
    navDashboard: 'Orchestration Overview',
    navProcessDefinitions: 'Process Design',
    navProcessReleases: 'Process Release Metadata',
    navProcessInstances: 'Process Instances',
    navWorkerFailures: 'Worker Failure Observations',
    navRuns: 'Agent Runs',
    navMemoryCenter: 'Memory Center',
    navAgentContextOverview: 'Agent Context & Memory',
    navCases: 'Case Plan Items',
    sessionVerified: 'Session Verified',
    tenantPrefix: 'Tenant {tenantId}',
    logout: 'Sign Out',
    ssoLogout: 'SSO Sign Out',
    labelMainMenu: 'Main navigation',
    labelUserMenu: 'User menu',
    labelOpenNavigation: 'Open navigation',
    labelVersion: 'Version',
    pageLoadFailed: 'Failed to load page',
    pageNotFound: 'Page not found',
    noAccessiblePages: 'No accessible pages',
    pageAccessDenied: 'Current identity cannot access this page.',
    authExpiredTitle: 'Permissions expired',
    authForbiddenTitle: 'Access denied',
    authErrorTitle: 'Unable to verify session',
    authInvalidSessionTitle: 'Session expired',
    authSignInTitle: 'Sign in to Tianji',
    authExpiredSubTitle: 'Please re-verify your permissions.',
    authForbiddenSubTitle: 'Current identity does not have permission to access the Tianji console.',
    authReturnPortalSubTitle: 'Please return to the portal and sign in again.',
    authSignInSubTitle: 'Continue with your platform account.',
    reverify: 'Re-verify',
    retry: 'Retry',
    signIn: 'Sign In',
    openStandalone: 'Open standalone',
    authorizeInTab: 'Authorize in this tab',
    resourceAgent: 'Authorize Agent',
    resourceProcess: 'Authorize Process',
    refreshAgent: 'Re-verify Agent permissions',
    refreshProcess: 'Re-verify Process permissions',
    verifyingSession: 'Verifying session',
    callbackFailed: 'Unable to complete sign-in',
    callbackDone: 'Authorization returned',
    callbackPending: 'Verifying sign-in',
    returnConsole: 'Return to console',
    legacyHandoffTitle: 'Provided by the Business Platform',
    switchLang: '中文',
  },
} as const satisfies BilingualDictionary

const legacyBookmarks = ['/tasks', '/tasks/:taskId', '/memory'] as const
const landingPages = [
  ['tianji.page.dashboard', '/workbench'],
  ['tianji.page.processDefinitions', '/process-definitions'],
  ['tianji.page.processReleases', '/operations/process-releases'],
  ['tianji.page.processInstances', '/process-instances'],
  ['tianji.page.runs', '/runs'],
  ['tianji.page.cases', '/cases'],
  ['tianji.page.workerFailures', '/operations/worker-failures'],
  ['tianji.page.processCorrelations', '/operations/process-correlations'],
  ['tianji.page.memoryCenter', '/agent-memory'],
  ['tianji.page.agentContextOverview', '/operations/agent-context-overview'],
] as const
const loginResource = (pathname: string): TianjiResource => {
  const key = matchTianjiRoute(pathname)?.route.resourceKey
  return key ? permissionResource(key) : 'agent'
}

export function createConsoleRouter() {
  const configuredBase: string = import.meta.env.VITE_BASE_PATH ?? '/'
  if (!configuredBase.startsWith('/') || configuredBase.startsWith('//') || /[\\?#%]/.test(configuredBase)
      || /\/{2,}/.test(configuredBase) || [...configuredBase].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
      || configuredBase.split('/').some(segment => segment === '.' || segment === '..')) throw new Error('Invalid VITE_BASE_PATH')
  const basename = configuredBase === '/' ? '/' : configuredBase.replace(/\/?$/, '/')
  return createBrowserRouter([{path: '*', element: <ConsoleEntry />}], {basename})
}

export default function App({
  router,
  workbenchHost,
}: {
  readonly router?: ReturnType<typeof createConsoleRouter>
  readonly workbenchHost?: WorkbenchHost
}) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            refetchOnWindowFocus: false,
          },
        },
      }),
  )
  useEffect(() => () => qc.clear(), [qc])
  const {isEn} = useTianjiLocale()
  const runtimeWindow = window as WujieWorkbenchWindow
  const resolvedHost = workbenchHost ?? runtimeWindow.$wujie?.props?.workbenchHost ?? runtimeWindow.__WUJIE?.props?.workbenchHost
  if (resolvedHost) {
    return (
      <QueryClientProvider client={qc}>
        <ConfigProvider locale={isEn ? enUS : zhCN}>
          <TianjiWorkbenchRouter workbenchHost={resolvedHost} />
        </ConfigProvider>
      </QueryClientProvider>
    )
  }
  if (!router) {
    throw new Error('Standalone App requires router')
  }
  return (
    <QueryClientProvider client={qc}>
      <ConfigProvider locale={isEn ? enUS : zhCN}>
        <RouterProvider router={router} />
      </ConfigProvider>
    </QueryClientProvider>
  )
}

function RouteErrorView() {
  const {locale} = useTianjiLocale()
  return <Result status="error" title={SHELL_I18N[locale].pageLoadFailed} />
}

function NotFoundView() {
  const {locale} = useTianjiLocale()
  return <Result status="404" title={SHELL_I18N[locale].pageNotFound} />
}

function TianjiWorkbenchRouter({workbenchHost}: {readonly workbenchHost: WorkbenchHost}) {
  const [workbenchRouter] = useState(() =>
    createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <TianjiNotifyProvider>
              <AuthProvider>
                <TianjiWorkbenchBridge workbenchHost={workbenchHost} />
              </AuthProvider>
            </TianjiNotifyProvider>
          ),
          errorElement: <RouteErrorView />,
          children: [
            {index: true, element: <Navigate replace to="/workbench" />},
            {path: 'dashboard', element: <Navigate replace to="/workbench" />},
            {path: 'workbench', element: <RequireResource resource="tianji.page.dashboard"><DashboardPage /></RequireResource>},
            {path: '__workbench/idle', element: null},
            {path: 'process-definitions', element: <RequireResource resource="tianji.page.processDefinitions"><ProcessDefinitionWorkspacePage /></RequireResource>},
            {path: 'process-definitions/new', element: <RequireResource resource="tianji.page.processDefinitions"><ProcessDefinitionWorkspacePage /></RequireResource>},
            {path: 'process-definitions/drafts/:draftId', element: <RequireResource resource="tianji.page.processDraftEditor"><ProcessDraftEditorPage /></RequireResource>},
            {path: 'process-instances', element: <RequireResource resource="tianji.page.processInstances"><ExecutionTimelinePage instances /></RequireResource>},
            {path: 'process-instances/:instanceId', element: <RequireResource resource="tianji.page.processInstance"><ProcessInstancePage /></RequireResource>},
            {path: 'runs', element: <RequireResource resource="tianji.page.runs"><AgentRunsPage /></RequireResource>},
            {path: 'runs/:runId', element: <RequireResource resource="tianji.page.runDetail"><AgentRunDetailPage /></RequireResource>},
            {path: 'agent-memory', element: <RequireResource resource="tianji.page.memoryCenter"><AgentMemoryCenterPage /></RequireResource>},
            {path: 'cases', element: <RequireResource resource="tianji.page.cases"><CaseDetailPage /></RequireResource>},
            {path: 'cases/:caseInstanceId', element: <RequireResource resource="tianji.page.caseDetail"><CaseDetailPage /></RequireResource>},
            {path: 'operations/worker-failures', element: <RequireResource resource="tianji.page.workerFailures"><WorkerFailuresPage /></RequireResource>},
            {path: 'operations/process-releases', element: <RequireResource resource="tianji.page.processReleases"><DefinitionReleasePage /></RequireResource>},
            {path: 'operations/process-correlations', element: <RequireResource resource="tianji.page.processCorrelations"><ExecutionTimelinePage /></RequireResource>},
            {path: 'operations/agent-context-overview', element: <RequireResource resource="tianji.page.agentContextOverview"><AgentContextOverviewPage /></RequireResource>},
            {path: 'tasks', element: <LegacyBusinessHandoff />},
            {path: 'tasks/:taskId', element: <LegacyBusinessHandoff />},
            {path: 'memory', element: <LegacyBusinessHandoff />},
            {path: '*', element: <NotFoundView />},
          ],
        },
      ],
      {initialEntries: ['/__workbench/idle']},
    ),
  )

  return <RouterProvider router={workbenchRouter} />
}

function TianjiWorkbenchBridge({workbenchHost}: {readonly workbenchHost: WorkbenchHost}) {
  const {status, error, retry, authorization, allows, permissionRefreshes, refreshPermission} = useAuth()
  const {locale, t} = useTianjiPageI18n('shell', SHELL_I18N)
  const navigate = useNavigate()
  const permissionActions = permissionRefreshButtons(permissionRefreshes, refreshPermission, {
    agent: t('refreshAgent'),
    process: t('refreshProcess'),
  })

  const pages = useMemo(() => {
    if (!authorization) return []
    return buildTianjiCatalogPages({allows}, locale)
  }, [allows, authorization, locale])

  const catalogStatus = useMemo(() => {
    // Keep manual recovery visible inside Portal while protected routes stay blocked.
    if (status === 'loading' || status === 'expired' || status === 'error') return 'authorizing' as const
    if (status === 'ready') return 'ready' as const
    return 'denied' as const
  }, [status])

  const handlePresent = useCallback(async (presentation: Parameters<
    NonNullable<Parameters<typeof EmbeddedWorkbench>[0]['onPresent']>
  >[0]) => {
    if (presentation.mode !== 'show') {
      return bridgeOk()
    }
    const rawPath = presentation.target.path
    const targetPath =
      !rawPath || rawPath === '/' || rawPath === '/dashboard' || rawPath === '/workbench'
        ? '/workbench'
        : rawPath
    const matched = matchTianjiRoute(targetPath)
    if (!matched) {
      return bridgeFail('NOT_FOUND')
    }
    if (!matched.route.legacyHandoff && !canAccessTianjiRoute({allows}, matched.route)) {
      return bridgeFail('DENIED')
    }
    await navigate(`${targetPath}${presentation.target.search ?? ''}`, {replace: true})
    return bridgeOk()
  }, [allows, navigate])

  const body = status === 'loading'
    ? <div style={{width: '100%', height: '100%', padding: 12, boxSizing: 'border-box', overflowY: 'auto'}}><SessionLoading /></div>
    : status !== 'ready'
      ? (
        <main className="auth-shell">
          <Card variant="borderless" className="auth-card">
            <Result
              status={status === 'forbidden' ? '403' : status === 'error' ? 'error' : 'info'}
              title={status === 'expired' ? t('authExpiredTitle') : status === 'forbidden' ? t('authForbiddenTitle') : status === 'error' ? t('authErrorTitle') : t('authInvalidSessionTitle')}
              subTitle={error ?? (status === 'expired' ? t('authExpiredSubTitle') : status === 'forbidden' ? t('authForbiddenSubTitle') : t('authReturnPortalSubTitle'))}
              extra={status === 'error' || (status === 'expired' && !permissionActions.length)
                ? <Button onClick={() => void retry()}>{status === 'expired' ? t('reverify') : t('retry')}</Button> : permissionActions}
            />
          </Card>
        </main>
      )
      : (
        <div
          className="tianji-workbench-outlet"
          style={{
            width: '100%',
            height: '100%',
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            padding: 12,
            boxSizing: 'border-box',
          }}
        >
          <AuthorizationButtons />
          <Outlet />
        </div>
      )

  return (
    <EmbeddedWorkbench
      host={workbenchHost}
      status={catalogStatus}
      pages={pages}
      onPresent={handlePresent}
    >
      {body}
    </EmbeddedWorkbench>
  )
}

function ConsoleEntry() {
  const {pathname} = useLocation()
  const legacy = legacyBookmarks.some(path => matchPath({path, caseSensitive: true, end: true}, pathname) !== null)
  const [sessionStarted, setSessionStarted] = useState(!legacy)
  if (matchPath({path: LOGIN_CALLBACK, caseSensitive: true, end: true}, pathname)) return <OAuthCallback popup={false} />
  if (matchPath({path: POPUP_CALLBACK, caseSensitive: true, end: true}, pathname)) return <OAuthCallback popup />
  if (!sessionStarted) {
    if (legacy) return <LegacyBusinessHandoff />
    setSessionStarted(true)
  }
  return <TianjiNotifyProvider><AuthProvider><SessionRoutes legacy={legacy} /></AuthProvider></TianjiNotifyProvider>
}

function OAuthCallback({popup}: {popup: boolean}) {
  const {locale} = useTianjiLocale()
  const msg = SHELL_I18N[locale]
  const navigate = useNavigate()
  const [address] = useState(() => window.location.href)
  const [state, setState] = useState<'pending' | 'done' | 'failed'>('pending')
  useEffect(() => {
    let active = true
    void gatewayAuth.completeCallback(address, popup).then(returnTo => {
      if (!active) return
      if (returnTo) void navigate(returnTo, {replace: true})
      else setState('done')
    }, () => { if (active) setState('failed') })
    return () => { active = false }
  }, [address, popup, navigate])
  return <main className="auth-shell"><Result status={state === 'failed' ? 'error' : 'info'}
    title={state === 'failed' ? msg.callbackFailed : state === 'done' ? msg.callbackDone : msg.callbackPending}
    extra={state === 'failed' && !popup ? <Link to="/">{msg.returnConsole}</Link> : undefined} /></main>
}

function LegacyBusinessHandoff({canReturn = false}: {canReturn?: boolean}) {
  const {locale} = useTianjiLocale()
  const msg = SHELL_I18N[locale]
  return <main className="auth-shell"><Card variant="borderless" className="auth-card">
    <Result status="info" title={msg.legacyHandoffTitle}
      extra={canReturn ? <Link to="/">{msg.returnConsole}</Link> : undefined} />
  </Card></main>
}

function isDashboardPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  return normalized === '/' || normalized === '/workbench' || normalized === '/dashboard' || normalized === '/overview'
}

function SessionLoading() {
  const {locale} = useTianjiLocale()
  const {pathname} = useLocation()
  const description = SHELL_I18N[locale].verifyingSession
  if (isDashboardPath(pathname)) {
    return (
      <DashboardLoading
        loading
        description={description}
        kpiCount={6}
        chartColumns={[14, 10]}
        tableColumns={[12, 12]}
      />
    )
  }
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        flex: '1 1 0%',
        width: '100%',
        height: '100%',
        minHeight: 320,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      <Spin size="large" description={description} />
    </div>
  )
}

function SessionRoutes({legacy}: {legacy: boolean}) {
  const {status, error, login, retry, allows, standaloneUrl, missingResources, popupUnavailable, permissionRefreshes, refreshPermission} = useAuth()
  const {t} = useTianjiPageI18n('shell', SHELL_I18N)
  const {pathname} = useLocation()
  const resourceLabels: Record<TianjiResource, string> = {agent: t('resourceAgent'), process: t('resourceProcess')}
  const refreshLabels: Record<TianjiResource, string> = {agent: t('refreshAgent'), process: t('refreshProcess')}
  const permissionActions = permissionRefreshButtons(permissionRefreshes, refreshPermission, refreshLabels)
  if (legacy) return <LegacyBusinessHandoff canReturn={status === 'ready' && allows('tianji.app.console')} />
  if (status === 'loading') return <Shell><SessionLoading /></Shell>
  if (status !== 'ready') {
    return <main className="auth-shell"><Card variant="borderless" className="auth-card">
      <Result status={status === 'forbidden' ? '403' : status === 'error' ? 'error' : 'info'}
        title={status === 'expired' ? t('authExpiredTitle') : status === 'forbidden' ? t('authForbiddenTitle') : status === 'error' ? t('authErrorTitle') : t('authSignInTitle')}
        subTitle={error ?? (status === 'expired' ? t('authExpiredSubTitle') : status === 'forbidden' ? t('authForbiddenSubTitle') : t('authSignInSubTitle'))}
        extra={[
          ...(status === 'signed-out' ? [<Button key="login" type="primary" onClick={() => login(pathname, loginResource(pathname))}>{t('signIn')}</Button>,
            standaloneUrl && <a key="standalone" href={standaloneUrl} target="_blank" rel="noopener noreferrer">{t('openStandalone')}</a>]
            : [...(permissionActions.length > 0 ? permissionActions
              : [<Button key="retry" type="primary" onClick={() => void retry()}>{t('reverify')}</Button>]),
              ...authorizationButtons(missingResources, resource => login(pathname, resource), resourceLabels)]),
          popupUnavailable && <Button key="same-tab" onClick={() => login(pathname, popupUnavailable, true)}>{t('authorizeInTab')}</Button>,
        ]} />
    </Card></main>
  }
  const landing = landingPages.find(([resource]) => allows(resource))?.[1]
  return <Routes>
    <Route element={<Shell />}>
      <Route index element={landing ? <Navigate to={landing} replace /> : <Result status="403" title={t('noAccessiblePages')} />} />
      <Route path="/dashboard" element={<Navigate to="/workbench" replace />} />
      <Route path="/workbench" element={<RequireResource resource="tianji.page.dashboard"><DashboardPage /></RequireResource>} />
      <Route path="/process-definitions" element={<RequireResource resource="tianji.page.processDefinitions"><ProcessDefinitionWorkspacePage /></RequireResource>} />
      <Route path="/process-definitions/new" element={<RequireResource resource="tianji.page.processDefinitions"><ProcessDefinitionWorkspacePage /></RequireResource>} />
      <Route path="/process-definitions/drafts/:draftId" element={<RequireResource resource="tianji.page.processDraftEditor"><ProcessDraftEditorPage /></RequireResource>} />
      <Route path="/process-instances" element={<RequireResource resource="tianji.page.processInstances"><ExecutionTimelinePage instances /></RequireResource>} />
      <Route path="/process-instances/:instanceId" element={<RequireResource resource="tianji.page.processInstance"><ProcessInstancePage /></RequireResource>} />
      <Route path="/runs" element={<RequireResource resource="tianji.page.runs"><AgentRunsPage /></RequireResource>} />
      <Route path="/runs/:runId" element={<RequireResource resource="tianji.page.runDetail"><AgentRunDetailPage /></RequireResource>} />
      <Route path="/agent-memory" element={<RequireResource resource="tianji.page.memoryCenter"><AgentMemoryCenterPage /></RequireResource>} />
      <Route path="/cases" element={<RequireResource resource="tianji.page.cases"><CaseDetailPage /></RequireResource>} />
      <Route path="/cases/:caseInstanceId" element={<RequireResource resource="tianji.page.caseDetail"><CaseDetailPage /></RequireResource>} />
      <Route path="/operations/worker-failures" element={<RequireResource resource="tianji.page.workerFailures"><WorkerFailuresPage /></RequireResource>} />
      <Route path="/operations/process-releases" element={<RequireResource resource="tianji.page.processReleases"><DefinitionReleasePage /></RequireResource>} />
      <Route path="/operations/process-correlations" element={<RequireResource resource="tianji.page.processCorrelations"><ExecutionTimelinePage /></RequireResource>} />
      <Route path="/operations/agent-context-overview" element={<RequireResource resource="tianji.page.agentContextOverview"><AgentContextOverviewPage /></RequireResource>} />
      <Route path="*" element={<NotFoundView />} />
    </Route>
  </Routes>
}

function authorizationButtons(
  resources: readonly TianjiResource[] | undefined,
  login: (resource: TianjiResource) => void,
  resourceLabels: Record<TianjiResource, string>,
) {
  return (resources ?? []).map(resource =>
    <Button key={resource} onClick={() => login(resource)}>{resourceLabels[resource]}</Button>)
}

function permissionRefreshButtons(
  refreshes: Readonly<PermissionRefreshes> | undefined,
  refresh: ((resource: TianjiResource) => Promise<void>) | undefined,
  refreshLabels: Record<TianjiResource, string>,
) {
  return refresh ? (['agent', 'process'] as const).flatMap(kind => {
    const state = refreshes?.[kind]
    return state ? [<Button key={kind + '-permissions'} loading={state === 'checking'}
      onClick={() => void refresh(kind)}>{refreshLabels[kind]}</Button>] : []
  }) : []
}

function AuthorizationButtons() {
  const {login, error, missingResources, popupUnavailable, permissionRefreshes, refreshPermission} = useAuth()
  const {locale} = useTianjiLocale()
  const msg = SHELL_I18N[locale]
  const {pathname} = useLocation()
  return <>{authorizationButtons(missingResources, resource => login(pathname, resource), {agent: msg.resourceAgent, process: msg.resourceProcess})}
    {permissionRefreshButtons(permissionRefreshes, refreshPermission, {agent: msg.refreshAgent, process: msg.refreshProcess})}
    {popupUnavailable && <Button onClick={() => login(pathname, popupUnavailable, true)}>{msg.authorizeInTab}</Button>}
    {error && <span role="status">{error}</span>}</>
}

function RequireResource({resource, children}: {resource: string; children: ReactNode}) {
  const {allows, login, missingResources} = useAuth()
  const {locale} = useTianjiLocale()
  const msg = SHELL_I18N[locale]
  const {pathname} = useLocation()
  const kind = permissionResource(resource)
  if (allows(resource)) return children
  const resourceLabels: Record<TianjiResource, string> = {agent: msg.resourceAgent, process: msg.resourceProcess}
  const grant = missingResources?.includes(kind)
    ? <Button onClick={() => login(pathname, kind)}>{resourceLabels[kind]}</Button> : undefined
  return <Alert type="warning" showIcon message={msg.pageAccessDenied} action={grant} />
}

function Shell({children}: {children?: ReactNode} = {}) {
  const {authorization, allows, logout} = useAuth()
  const {t, toggleLocale} = useTianjiPageI18n('shell', SHELL_I18N)
  const embedded = (window as Window & {$wujie?: {props?: {embedded?: boolean}}}).$wujie?.props?.embedded === true
  const config: EnterpriseLayoutConfig = {
    platformName: t('platformName'),
    navigation: [
      ...(allows('tianji.page.dashboard') ? [{key: 'dashboard', label: t('navDashboard'), path: '/workbench',
        activePathPrefixes: ['/workbench', '/dashboard'], icon: <DashboardOutlined />}] : []),
      ...(allows('tianji.menu.processDefinitions') ? [{key: 'processDefinitions', label: t('navProcessDefinitions'), path: '/process-definitions',
        activePathPrefixes: ['/process-definitions'], icon: <FolderOpenOutlined />}] : []),
      ...(allows('tianji.menu.processReleases') ? [{key: 'processReleases', label: t('navProcessReleases'), path: '/operations/process-releases',
        activePathPrefixes: ['/operations/process-releases'], icon: <FileTextOutlined />}] : []),
      ...(allows('tianji.menu.processInstances') || allows('tianji.menu.processCorrelations') ? [{key: 'processInstances', label: t('navProcessInstances'),
        path: allows('tianji.menu.processInstances') ? '/process-instances' : '/operations/process-correlations',
        activePathPrefixes: ['/process-instances', '/operations/process-correlations'], icon: <FileSearchOutlined />}] : []),
      ...(allows('tianji.menu.workerFailures') ? [{key: 'workerFailures', label: t('navWorkerFailures'), path: '/operations/worker-failures',
        activePathPrefixes: ['/operations/worker-failures'], icon: <WarningOutlined />}] : []),
      ...(allows('tianji.menu.runs') ? [{key: 'runs', label: t('navRuns'), path: '/runs', activePathPrefixes: ['/runs'], icon: <AppstoreOutlined />}] : []),
      ...(allows('tianji.menu.memoryCenter') ? [{key: 'memoryCenter', label: t('navMemoryCenter'), path: '/agent-memory', activePathPrefixes: ['/agent-memory'], icon: <BulbOutlined />}] : []),
      ...(allows('tianji.menu.agentContextOverview') ? [{key: 'agentContextOverview', label: t('navAgentContextOverview'), path: '/operations/agent-context-overview', activePathPrefixes: ['/operations/agent-context-overview'], icon: <AuditOutlined />}] : []),
      ...(allows('tianji.menu.cases') ? [{key: 'cases', label: t('navCases'), path: '/cases', activePathPrefixes: ['/cases'], icon: <FolderOpenOutlined />}] : []),
    ],
    actions: authorization ? (
      <>
        <Tag color="success">{t('sessionVerified')}</Tag>
        {!embedded && <Button size="small" onClick={toggleLocale}>{t('switchLang')}</Button>}
        <AuthorizationButtons />
      </>
    ) : undefined,
    user: authorization ? {name: authorization.identity.subject, description: t('tenantPrefix', {tenantId: authorization.identity.tenantId}),
      menu: [{key: 'logout', label: t('logout'), icon: <LogoutOutlined />, onClick: () => void logout()},
        {key: 'sso-logout', label: t('ssoLogout'), icon: <LogoutOutlined />, onClick: () => void logout(true)}]} : undefined,
    footer: {version: '0.0.1'},
    labels: {mainMenu: t('labelMainMenu'), userMenu: t('labelUserMenu'), openNavigation: t('labelOpenNavigation'), version: t('labelVersion')},
    contentStyle: {
      height: '100%',
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      padding: 12,
    },
    ...(embedded ? {hideHeader: true, hideFooter: true} : {}),
  }
  return <EnterpriseLayout config={config}>{children ?? (authorization ? <Outlet /> : null)}</EnterpriseLayout>
}
