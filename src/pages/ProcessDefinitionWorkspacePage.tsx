import {isTianquanSessionSnapshot} from '../auth/tianquanSession'
import {EditOutlined, PlayCircleOutlined, PlusOutlined, ReloadOutlined, SearchOutlined} from '@ant-design/icons'
import {Alert, Badge, Button, Input, Modal, Select, Space, Splitter, Tag, Typography} from 'antd'
import {
  ApiError,
  DEFAULT_WORKSPACE_PAGE_SIZE,
  WorkspaceList,
  WorkspaceSearchField,
  WorkspaceTable,
  type WorkspaceTableColumn,
  useEmbeddedWorkbench,
  useWorkbenchLeaveGuard,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {Link, useHref, useLinkClickHandler, useLocation, useNavigate} from 'react-router-dom'
import {processDraftsApi, type DraftState, type DraftSummaryDTO, type ListProcessDraftsQuery,
  type ProcessDraftPageDTO} from '../api/processDrafts'
import {isCanonicalTenant} from '../api/client'
import {isProcessReleaseVersion} from '../api/processReleases'
import {processAutomationApi, parseStartOverridesJson, parseStartVariablesJson,
  type AutomationInstanceDTO, type AutomationStartCommand} from '../api/processAutomation'
import {processStartReceiptsApi} from '../api/processStartReceipts'
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_TYPE_CODE,
  processTaxonomyApi,
  resolveDefinitionClassification,
  type ProcessGroupDTO,
  type ProcessTaxonomyTreeDTO,
  type ProcessTypeDTO,
} from '../api/processTaxonomy'
import {
  buildFallbackGroups,
  ProcessTaxonomyModals,
  ProcessTaxonomySidebar,
  type SelectedTaxonomyFilter,
} from '../components/process/ProcessTaxonomyPanel'
import {useSyncNotify, useTianjiNotify} from '../components/GlobalNotify'
import {gatewayAuth} from '../auth/gatewayAuth'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const I18N = {
  'zh-CN': {
    title: '流程设计',
    subtitle: '查看和恢复当前身份创建的流程草稿。',
    denied: '当前身份不能访问草稿工作区。',
    backToWorkspace: '返回工作区',
    newDraftHeading: '新建草稿',
    groupRequired: '所属分组（必选）',
    groupLabel: '所属分组',
    newGroup: '新建分组',
    typeRequired: '流程类型（必选）',
    typeLabel: '流程类型',
    newType: '新建类型',
    selectTypePlaceholder: '请选择流程类型',
    noTypesPlaceholder: '该分组下暂无类型，请点击右上方新建类型',
    definitionKeyLabel: '流程定义标识',
    draftTitleLabel: '草稿标题',
    copyFromReleaseLabel: '复制自发布版本（可选）',
    createBlankBtn: '创建空稿',
    copyToDraftBtn: '复制为草稿',
    draftListAria: '流程草稿列表',
    filterDefinitionLabel: '流程定义',
    filterDefinitionPlaceholder: '流程定义标识',
    filterStateLabel: '状态',
    filterBtnAria: '筛选',
    filterBtn: '查询',
    resetBtn: '重置',
    newDraftBtn: '新建草稿',
    refreshBtn: '刷新',
    techStartBtn: '技术启动',
    currentCategory: '当前分类：{label}',
    listLoadError: '暂时无法读取草稿列表。',
    loadingText: '加载中…',
    emptyDrafts: '还没有草稿',
    colTitle: '草稿名称',
    colDefinitionKey: '定义标识',
    colGroup: '所属分组',
    colType: '流程类型',
    colState: '状态',
    colRevision: '修订',
    colCreatedAt: '创建时间（UTC）',
    colReleaseVersion: '发布版本',
    colActions: '操作',
    actionDesign: '设计',
    actionEditInfo: '编辑信息',
    actionEditInfoAria: '编辑 {key} 基本信息',
    errInvalidTitle: '请输入有效的流程名称（1–128 字符，不含控制字符）。',
    errSelectClassification: '请选择所属分组和流程类型。',
    notifyBasicInfoSavedTitle: '流程基本信息已保存',
    notifyBasicInfoSavedDesc: '已更新“{title}”的基本信息。',
    errBasicInfoConflict: '草稿修订已变化，请刷新列表后重新编辑。',
    errBasicInfoFailed: '保存流程基本信息失败，请稍后重试。',
    errStorageNotify: '无法安全保存本次创建请求，请检查浏览器会话存储设置。',
    notifyFilterInvalid: '筛选条件无效',
    errFilterInvalid: '请输入有效的流程定义标识。',
    notifyCreateFailed: '无法创建流程草稿',
    notifyCopyFromTitle: '已选择发布版作为草稿来源',
    notifyCopyFromDesc: '{key} · {version}。提交后服务器会从此精确发布版创建草稿。',
    recoveryDispatchingTitle: '正在创建草稿',
    recoveryCheckingTitle: '正在查证创建结果',
    recoveryUnknownTitle: '创建结果尚未确认',
    recoveryUnknownDesc: '创建结果仍未知。请使用原创建命令查证结果，系统不会再次提交创建请求。',
    recoveryCheckingDesc: '正在使用原命令键核对服务器记录。',
    btnVerifyCreate: '查证创建结果',
    btnDiscardAbsent: '放弃未落库记录',
    notifyStartFormErrorTitle: '技术启动校验未通过',
    notifyStartSuccessTitle: '流程实例已启动',
    notifyStartSuccessMeta: '{version} · 生效修订 {rev}',
    openStartedInstance: '打开已启动实例',
    startCheckingTitle: '正在查证原 START 回执',
    startSendingTitle: '正在提交 START',
    startUnknownTitle: '启动结果尚未确认',
    startPendingTitle: '原 START 已保留待核对',
    startPendingInMemoryDesc: '原始请求仍在本页内存。请重放同一请求或查证 APPLIED 回执。',
    startPendingReloadedDesc: '刷新后不再保留业务正文，只能查证原命令的 APPLIED 回执。',
    btnVerifyStart: '查证原 START 回执',
    btnReplayStart: '重放原 START 请求',
    errStartReceiptMissing: '服务尚未提供原 START 的 APPLIED 回执。请稍后查证，或在本页重放原请求。',
    errStartDigestMismatch: '原 START 请求摘要与内存请求不一致。仅可查证回执。',
    errStartNotActivated: '此流程定义当前没有生效版本。完成发布和生效后，可提交新的启动请求。',
    errStartActivationConflict: '启动期间生效版本发生变化。请重新确认当前生效版本后，再提交新的启动请求。',
    errStartRejected: 'START 请求未被接受。请检查字段后重新提交。',
    errStartUnknown: 'START 结果尚未确认。请使用原命令查证，或重放仍保存在本页的原请求。',
    errStartTypedJson: '启动变量或节点覆盖必须是符合限制的类型化 JSON。',
    errStartInvalidJson: '启动变量或节点覆盖 JSON 格式无效。',
    errStartCheckFields: '请检查启动定义、业务标识及关联标识。',
    errRecoveryMismatch: '上次创建结果与原请求不一致，请联系流程管理员核查。',
    errRecoveryVerifyFailed: '暂时无法核对创建结果，请稍后重试。',
    errSessionChanged: '登录状态已变化，请重新打开草稿工作区后重试。',
    errCreateInvalidFields: '请填写有效的流程定义标识、草稿标题和精确发布版本。',
    errCreateInvalidClass: '请选择有效的所属分组和流程类型。',
    errCreateBindFailed: '绑定流程分组与类型失败，请确认所选分组和类型处于启用状态后重试。',
    errCreateStorage: '无法安全保存本次创建请求，草稿尚未提交。',
    errCreateMismatch: '创建结果与原请求不一致，请使用原命令键查证。',
    errCreateForbidden: '当前无权创建草稿，或服务端尚未开启流程草稿写准入。',
    errCreateRejected: '无法创建此草稿。请检查流程标识、标题和发布版本权限后重试。',
    startModalClose: '关闭',
    startModalSubmit: '立即启动',
    startModalHint: '输入已激活流程的定义标识、业务标识、关联标识与类型化 JSON 变量，服务器将按当前已生效发布版启动流程实例。',
    startModalPreparing: '正在计算请求摘要并安全保存原命令指针…',
    startDefKeyLabel: '启动定义标识',
    startDefKeyPlaceholder: '例如：expense_approval',
    startBizKeyLabel: '业务标识',
    startBizKeyPlaceholder: '例如：biz-order-1001',
    startCorrIdLabel: '关联标识',
    startCorrIdPlaceholder: '例如：corr-order-1001',
    startVarsLabel: '启动变量 JSON',
    startOverridesLabel: 'Agent 节点覆盖 JSON（可选）',
    basicInfoTitle: '编辑流程基本信息',
    basicInfoOk: '保存基本信息',
    basicInfoCancel: '取消',
    basicInfoKeyFixed: '流程定义标识（创建后固定）',
    basicInfoNameLabel: '流程名称',
    basicInfoSealedHint: '当前草稿已封存，仅可调整所属分组与流程类型。',
    basicInfoEditGroupAria: '编辑所属分组',
    basicInfoEditTypeAria: '编辑流程类型',
  },
  'en-US': {
    title: 'Process Design',
    subtitle: '',
    denied: 'Current identity cannot access the process draft workspace.',
    backToWorkspace: 'Back to Workspace',
    newDraftHeading: 'New Draft',
    groupRequired: 'Group (Required)',
    groupLabel: 'Group',
    newGroup: 'New Group',
    typeRequired: 'Process Type (Required)',
    typeLabel: 'Process Type',
    newType: 'New Type',
    selectTypePlaceholder: 'Select a process type',
    noTypesPlaceholder: 'No types in this group yet; click New Type above',
    definitionKeyLabel: 'Process Definition Key',
    draftTitleLabel: 'Draft Title',
    copyFromReleaseLabel: 'Copy from Release Version (Optional)',
    createBlankBtn: 'Create Blank Draft',
    copyToDraftBtn: 'Copy as Draft',
    draftListAria: 'Process draft list',
    filterDefinitionLabel: 'Process Definition',
    filterDefinitionPlaceholder: 'Definition key',
    filterStateLabel: 'State',
    filterBtnAria: 'Filter',
    filterBtn: 'Search',
    resetBtn: 'Reset',
    newDraftBtn: 'New Draft',
    refreshBtn: 'Refresh',
    techStartBtn: 'Technical Start',
    currentCategory: 'Category: {label}',
    listLoadError: 'Temporarily unable to load draft list.',
    loadingText: 'Loading…',
    emptyDrafts: 'No drafts yet',
    colTitle: 'Draft Name',
    colDefinitionKey: 'Definition Key',
    colGroup: 'Group',
    colType: 'Type',
    colState: 'State',
    colRevision: 'Rev',
    colCreatedAt: 'Created At (UTC)',
    colReleaseVersion: 'Release Version',
    colActions: 'Actions',
    actionDesign: 'Design',
    actionEditInfo: 'Edit Info',
    actionEditInfoAria: 'Edit basic info for {key}',
    errInvalidTitle: 'Please enter a valid process name (1–128 characters, no control characters).',
    errSelectClassification: 'Please select a group and process type.',
    notifyBasicInfoSavedTitle: 'Process Info Saved',
    notifyBasicInfoSavedDesc: 'Updated basic info for "{title}".',
    errBasicInfoConflict: 'Draft revision changed. Refresh the list and edit again.',
    errBasicInfoFailed: 'Failed to save process info. Please retry later.',
    errStorageNotify: 'Unable to safely persist creation request. Check browser session storage settings.',
    notifyFilterInvalid: 'Invalid Filter',
    errFilterInvalid: 'Please enter a valid process definition key.',
    notifyCreateFailed: 'Unable to Create Process Draft',
    notifyCopyFromTitle: 'Release Selected as Draft Source',
    notifyCopyFromDesc: '{key} · {version}. Submitting will create a draft from this exact release.',
    recoveryDispatchingTitle: 'Creating Draft',
    recoveryCheckingTitle: 'Verifying Draft Creation',
    recoveryUnknownTitle: 'Creation Outcome Unconfirmed',
    recoveryUnknownDesc: 'Creation outcome is still unknown. Verify with the original command; no duplicate creation will be submitted.',
    recoveryCheckingDesc: 'Verifying server records with the original command key.',
    btnVerifyCreate: 'Verify Creation',
    btnDiscardAbsent: 'Discard Unpersisted Record',
    notifyStartFormErrorTitle: 'Technical Start Validation Failed',
    notifyStartSuccessTitle: 'Process Instance Started',
    notifyStartSuccessMeta: '{version} · Activation Rev {rev}',
    openStartedInstance: 'Open Started Instance',
    startCheckingTitle: 'Verifying Original START Receipt',
    startSendingTitle: 'Submitting START',
    startUnknownTitle: 'Start Outcome Unconfirmed',
    startPendingTitle: 'Original START Preserved for Verification',
    startPendingInMemoryDesc: 'Original request is still in memory. Replay the same request or verify the APPLIED receipt.',
    startPendingReloadedDesc: 'Request payload is not kept after reload; you can only verify the original APPLIED receipt.',
    btnVerifyStart: 'Verify START Receipt',
    btnReplayStart: 'Replay START Request',
    errStartReceiptMissing: 'Server has not returned an APPLIED receipt for the original START yet. Verify later or replay on this page.',
    errStartDigestMismatch: 'Original START request digest mismatches in-memory request. Receipt verification only.',
    errStartNotActivated: 'This process definition has no active release. Publish and activate a release before starting.',
    errStartActivationConflict: 'Active release changed during start. Confirm the active release and submit a new start request.',
    errStartRejected: 'START request was rejected. Check fields and resubmit.',
    errStartUnknown: 'START outcome is unconfirmed. Verify with the original command or replay the preserved request.',
    errStartTypedJson: 'Start variables or node overrides must be valid typed JSON within limits.',
    errStartInvalidJson: 'Invalid JSON syntax in start variables or node overrides.',
    errStartCheckFields: 'Please check definition key, business key, and correlation ID.',
    errRecoveryMismatch: 'Previous creation result does not match the original request. Contact a process administrator.',
    errRecoveryVerifyFailed: 'Temporarily unable to verify creation result. Please retry later.',
    errSessionChanged: 'Session state changed. Reopen the draft workspace and retry.',
    errCreateInvalidFields: 'Please enter a valid process definition key, draft title, and exact release version.',
    errCreateInvalidClass: 'Please select a valid group and process type.',
    errCreateBindFailed: 'Failed to bind group and process type. Ensure both are enabled and retry.',
    errCreateStorage: 'Unable to safely persist creation request; draft was not submitted.',
    errCreateMismatch: 'Creation result does not match the original request. Verify using the original command key.',
    errCreateForbidden: 'Not authorized to create drafts, or draft writes are not enabled on the server.',
    errCreateRejected: 'Unable to create this draft. Check definition key, title, and release permissions.',
    startModalClose: 'Close',
    startModalSubmit: 'Start Now',
    startModalHint: 'Enter an activated process definition key, business key, correlation ID, and typed JSON variables to start an instance from the active release.',
    startModalPreparing: 'Computing request digest and safely saving command pointer…',
    startDefKeyLabel: 'Definition Key',
    startDefKeyPlaceholder: 'e.g. expense_approval',
    startBizKeyLabel: 'Business Key',
    startBizKeyPlaceholder: 'e.g. biz-order-1001',
    startCorrIdLabel: 'Correlation ID',
    startCorrIdPlaceholder: 'e.g. corr-order-1001',
    startVarsLabel: 'Start Variables JSON',
    startOverridesLabel: 'Agent Node Overrides JSON (Optional)',
    basicInfoTitle: 'Edit Process Basic Info',
    basicInfoOk: 'Save Info',
    basicInfoCancel: 'Cancel',
    basicInfoKeyFixed: 'Process Definition Key (immutable)',
    basicInfoNameLabel: 'Process Name',
    basicInfoSealedHint: 'This draft is sealed; only group and process type can be changed.',
    basicInfoEditGroupAria: 'Edit group',
    basicInfoEditTypeAria: 'Edit process type',
  },
} as const satisfies BilingualDictionary

const PAGE = 'tianji.page.processDefinitions'
const CREATE = 'tianji.button.processDefinitions.create'
const COPY = 'tianji.button.processDefinitions.copy'
const SAVE_DRAFT = 'tianji.button.processDraftEditor.save'
const RECOVERY_KEY = 'tianji.process-draft-create.v1'
const START_RECOVERY_KEY = 'tianji.process-start.v2'
const CREATE_REJECTIONS: Readonly<Partial<Record<number, string>>> = {
  400: 'TIANJI_INVALID_COMMAND',
  403: 'TIANJI_PERMISSION_DENIED',
  404: 'TIANJI_RESOURCE_NOT_FOUND',
  409: 'TIANJI_DRAFT_SOURCE_UNAVAILABLE',
  413: 'TIANJI_REQUEST_TOO_LARGE',
}
const START_REJECTIONS: Readonly<Partial<Record<number, readonly string[]>>> = {
  400: ['TIANJI_INVALID_COMMAND'],
  409: ['TIANJI_PROCESS_NOT_ACTIVATED', 'TIANJI_PROCESS_ACTIVATION_CONFLICT'],
}
const START_ACTION = 'tianji.button.processDefinitions.start'
const PROCESS_READ_CODE = 'TIANJI_PROCESS_READ'
const PROCESS_START_CODE = 'TIANJI_PROCESS_START'
const STATES: readonly DraftState[] = ['EDITING', 'PUBLISHED', 'DISCARDED']
const DEFINITION_KEY = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}(?![\s\S])/
const COMMAND_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/
const CONTROL = /\p{Cc}/u
const SURROGATE = /\p{Surrogate}/u
const JAVA_SPACE_CODEPOINTS = new Set([0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
  0x2005, 0x2006, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x205f, 0x3000])
const encoder = new TextEncoder()
const recoveryFields = ['version', 'operation', 'actorFingerprint', 'tenantId', 'definitionKey', 'title', 'baseReleaseVersion', 'commandId'] as const

type CreateIntent = Readonly<{
  version: 1
  operation: 'CREATE'
  actorFingerprint: string
  tenantId: string
  definitionKey: string
  title: string
  baseReleaseVersion: string | null
  commandId: string
}>
type RecoveryState = 'dispatching' | 'checking' | 'unknown'
type StartPointer = Readonly<{
  version: 1
  operation: 'START'
  actorFingerprint: string
  tenantId: string
  commandId: string
  requestSha256: string
}>
type StartState = 'preparing' | 'checking' | 'sending' | 'unknown'
type StartedInstance = Pick<AutomationInstanceDTO, 'instanceId' | 'releaseVersion' | 'activationRevision'>
type CopyFromRelease = Readonly<{definitionKey: string; releaseVersion: string}>

function hasExactFields(value: Record<string, unknown>, fields: readonly string[]): boolean {
  const keys = Object.keys(value)
  return keys.length === fields.length && fields.every(field => Object.hasOwn(value, field))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeStartPointer(value: unknown): StartPointer | null {
  if (!isRecord(value) || !hasExactFields(value,
    ['version', 'operation', 'actorFingerprint', 'tenantId', 'commandId', 'requestSha256'])
      || value.version !== 1 || value.operation !== 'START'
      || typeof value.actorFingerprint !== 'string' || !/^[a-f0-9]{64}(?![\s\S])/.test(value.actorFingerprint)
      || typeof value.tenantId !== 'string' || !isCanonicalTenant(value.tenantId)
      || typeof value.commandId !== 'string'
      || !/^start-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/.test(value.commandId)
      || typeof value.requestSha256 !== 'string' || !/^[a-f0-9]{64}(?![\s\S])/.test(value.requestSha256)) return null
  return value as StartPointer
}

function decodeCopyFrom(value: unknown): CopyFromRelease | null {
  if (!isRecord(value) || !hasExactFields(value, ['definitionKey', 'releaseVersion'])
      || typeof value.definitionKey !== 'string' || !DEFINITION_KEY.test(value.definitionKey)
      || !isProcessReleaseVersion(value.releaseVersion)) return null
  return {definitionKey: value.definitionKey, releaseVersion: value.releaseVersion}
}

function decodeInitialTaxonomy(value: unknown): SelectedTaxonomyFilter {
  if (!isRecord(value)) return {}
  const groupCode = typeof value.groupCode === 'string' && /^pg-[A-Za-z0-9_.-]{1,125}$/.test(value.groupCode)
    ? value.groupCode
    : undefined
  const typeCode = groupCode && typeof value.typeCode === 'string' && /^pt-[A-Za-z0-9_.-]{1,125}$/.test(value.typeCode)
    ? value.typeCode
    : undefined
  return {groupCode, typeCode}
}

function isDefiniteStartRejection(failure: unknown): failure is ApiError {
  return failure instanceof ApiError && START_REJECTIONS[failure.status]?.includes(failure.code) === true
}

function isTitle(value: string): boolean {
  return value.length <= 256 && [...value].length <= 128 && !value.includes('\0')
    && !SURROGATE.test(value) && !CONTROL.test(value)
    && [...value].some(character => !isJavaWhitespace(character))
}

function isJavaWhitespace(character: string): boolean {
  const codePoint = character.codePointAt(0)
  return codePoint !== undefined && ((codePoint >= 0x09 && codePoint <= 0x0d)
    || (codePoint >= 0x1c && codePoint <= 0x20) || JAVA_SPACE_CODEPOINTS.has(codePoint))
}

function decodeIntent(value: unknown): CreateIntent | null {
  if (!isRecord(value) || !hasExactFields(value, recoveryFields) || value.version !== 1
      || typeof value.actorFingerprint !== 'string' || !/^[a-f0-9]{64}(?![\s\S])/.test(value.actorFingerprint)
      || typeof value.tenantId !== 'string' || !isCanonicalTenant(value.tenantId)
      || value.operation !== 'CREATE'
      || typeof value.definitionKey !== 'string' || !DEFINITION_KEY.test(value.definitionKey)
      || typeof value.title !== 'string' || !isTitle(value.title)
      || !(value.baseReleaseVersion === null || isProcessReleaseVersion(value.baseReleaseVersion))
      || typeof value.commandId !== 'string' || !COMMAND_ID.test(value.commandId)) return null
  return value as CreateIntent
}

async function actorFingerprint(issuer: string, subject: string): Promise<string> {
  const payload = encoder.encode(JSON.stringify(['TIANJI_PROCESS_DRAFT_OWNER_V1', issuer, subject]))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', payload)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function isExactRecovery(summary: DraftSummaryDTO, intent: CreateIntent): boolean {
  return summary.definitionKey === intent.definitionKey
    && summary.baseReleaseVersion === intent.baseReleaseVersion
}

function OwnerDraftWorkspace({tenant, issuer, subject, epoch, canView, canCreate, canCopy, canSaveDraft, startEnabled}: {
  tenant: string
  issuer: string
  subject: string
  epoch: number
  canView: boolean
  canCreate: boolean
  canCopy: boolean
  canSaveDraft: boolean
  startEnabled: boolean
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const {locale, t} = useTianjiPageI18n('processDefinitions', I18N)
  const tRef = useRef(t)
  useLayoutEffect(() => { tRef.current = t }, [t])
  const isNew = location.pathname === '/process-definitions/new'
  const isWorkspace = location.pathname === '/process-definitions' || isNew
  const copyFrom = canCopy && isNew && isRecord(location.state)
    ? decodeCopyFrom(location.state.copyFrom) : null
  const initialTaxonomy = isNew && isRecord(location.state)
    ? decodeInitialTaxonomy(location.state.selectedTaxonomy) : {}
  const [fingerprint, setFingerprint] = useState<string>()
  const [storageReady, setStorageReady] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [recovery, setRecovery] = useState<CreateIntent | null>(null)
  const [recoveryState, setRecoveryState] = useState<RecoveryState>()
  const [recoveryError, setRecoveryError] = useState<string>()
  const [recoveryConfirmedAbsent, setRecoveryConfirmedAbsent] = useState(false)
  const [definitionInput, setDefinitionInput] = useState(() => copyFrom?.definitionKey ?? '')
  const [title, setTitle] = useState('')
  const [baseReleaseVersion, setBaseReleaseVersion] = useState(() => copyFrom?.releaseVersion ?? '')
  const [startDefinitionKey, setStartDefinitionKey] = useState('')
  const [startBusinessKey, setStartBusinessKey] = useState('')
  const [startCorrelationId, setStartCorrelationId] = useState('')
  const [startVariablesSource, setStartVariablesSource] = useState('{}')
  const [startOverridesSource, setStartOverridesSource] = useState('')
  const [startPointer, setStartPointer] = useState<StartPointer | null>(null)
  const [startPointerReady, setStartPointerReady] = useState(false)
  const [startState, setStartState] = useState<StartState>()
  const [startError, setStartError] = useState<string>()
  const [started, setStarted] = useState<StartedInstance>()
  // The global notification holder renders outside the router. Resolve navigation in the workspace.
  const startedPath = started ? '/process-instances/' + encodeURIComponent(started.instanceId) : '/process-instances'
  const startedHref = useHref(startedPath)
  const openStarted = useLinkClickHandler(startedPath)
  const [pendingStartBody, setPendingStartBody] = useState<AutomationStartCommand>()
  const [startFormError, setStartFormError] = useState<string>()
  const copyStateCaptured = useRef(false)
  const [formError, setFormError] = useState<string>()
  const [filters, setFilters] = useState<{definitionKey?: string; groupCode?: string; typeCode?: string; state: DraftState}>({state: 'EDITING'})
  const [taxonomyTree, setTaxonomyTree] = useState<ProcessTaxonomyTreeDTO>()
  const [taxonomyLoaded, setTaxonomyLoaded] = useState(false)
  const [selectedTaxonomy, setSelectedTaxonomy] = useState<SelectedTaxonomyFilter>(() => initialTaxonomy)
  const [newGroupCode, setNewGroupCode] = useState(() => initialTaxonomy.groupCode ?? DEFAULT_GROUP_CODE)
  const [newTypeCode, setNewTypeCode] = useState(() => initialTaxonomy.typeCode ?? DEFAULT_TYPE_CODE)
  const [userTouchedClassification, setUserTouchedClassification] = useState(false)
  const [groupModal, setGroupModal] = useState<Readonly<{mode: 'create'} | {mode: 'edit'; group: ProcessGroupDTO}> | null>(null)
  const [typeModal, setTypeModal] = useState<Readonly<{mode: 'create'; group: ProcessGroupDTO} | {mode: 'edit'; group: ProcessGroupDTO; item: ProcessTypeDTO}> | null>(null)
  const [bindModal, setBindModal] = useState<Readonly<{definitionKey: string; groupCode: string; typeCode: string}> | null>(null)
  const [basicInfoModal, setBasicInfoModal] = useState<Readonly<{
    draft: DraftSummaryDTO
    initialGroupCode: string
    initialTypeCode: string
  }> | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editGroupCode, setEditGroupCode] = useState('')
  const [editTypeCode, setEditTypeCode] = useState('')
  const [basicInfoSaving, setBasicInfoSaving] = useState(false)
  const [startModalOpen, setStartModalOpen] = useState(false)
  const [dismissedStartCommandId, setDismissedStartCommandId] = useState<string>()
  const [notify, notifyHolder] = useTianjiNotify()
  const [filterError, setFilterError] = useState<string>()
  const [filterDefinition, setFilterDefinition] = useState('')
  const [filterState, setFilterState] = useState<DraftState>('EDITING')
  const [pageCursor, setPageCursor] = useState<string>()
  const [previousCursors, setPreviousCursors] = useState<(string | undefined)[]>([])
  const [draftPage, setDraftPage] = useState<ProcessDraftPageDTO>()
  const [listFailure, setListFailure] = useState(false)
  const [loading, setLoading] = useState(true)
  const alive = useRef(false)
  const listController = useRef<AbortController | null>(null)
  const taxonomyController = useRef<AbortController | null>(null)
  const recoveryController = useRef<AbortController | null>(null)
  const createController = useRef<AbortController | null>(null)
  const startController = useRef<AbortController | null>(null)
  const startInFlight = useRef(false)
  const currentCanStart = useRef(false)
  const sequence = useRef(0)

  const isCurrent = useCallback(() => alive.current && gatewayAuth.context.epoch === epoch, [epoch])
  const isStartScopeCurrent = useCallback(() => isCurrent() && currentCanStart.current, [isCurrent])

  useEffect(() => {
    if (!copyFrom || copyStateCaptured.current) return
    copyStateCaptured.current = true
    navigate(location.pathname, {replace: true, state: null})
  }, [copyFrom, location.pathname, navigate])

  const reloadTaxonomy = useCallback(() => {
    if (!canView) return
    const controller = new AbortController()
    taxonomyController.current?.abort()
    taxonomyController.current = controller
    void processTaxonomyApi.tree(tenant, controller.signal).then(result => {
      if (isCurrent() && !controller.signal.aborted) {
        setTaxonomyTree(result)
        setTaxonomyLoaded(true)
      }
    }).catch(() => {
      // Keep built-in fallback group/type selectable when taxonomy service is unreachable or unmocked.
    }).finally(() => {
      if (taxonomyController.current === controller) taxonomyController.current = null
    })
  }, [canView, isCurrent, tenant])

  useEffect(() => {
    reloadTaxonomy()
    return () => {
      taxonomyController.current?.abort()
      taxonomyController.current = null
    }
  }, [reloadTaxonomy])

  const availableGroups = useMemo(() => buildFallbackGroups(taxonomyTree, locale), [locale, taxonomyTree])
  const effectiveNewGroupCode = useMemo(() => {
    if (!userTouchedClassification) {
      const existing = definitionInput && taxonomyTree?.definitions.find(item => item.definitionKey === definitionInput)
      if (existing) return existing.groupCode
      if (selectedTaxonomy.groupCode && availableGroups.some(g => g.groupCode === selectedTaxonomy.groupCode)) {
        return selectedTaxonomy.groupCode
      }
    }
    return newGroupCode
  }, [availableGroups, definitionInput, newGroupCode, selectedTaxonomy.groupCode, taxonomyTree, userTouchedClassification])

  const selectedNewGroup = useMemo(
    () => availableGroups.find(item => item.groupCode === effectiveNewGroupCode),
    [availableGroups, effectiveNewGroupCode],
  )

  const effectiveNewTypeCode = useMemo(() => {
    if (!userTouchedClassification) {
      const existing = definitionInput && taxonomyTree?.definitions.find(item => item.definitionKey === definitionInput)
      if (existing) return existing.typeCode
      if (selectedTaxonomy.groupCode && selectedNewGroup?.groupCode === selectedTaxonomy.groupCode) {
        const preferredType = selectedTaxonomy.typeCode
          ? selectedNewGroup.types.find(item => item.typeCode === selectedTaxonomy.typeCode)
          : (selectedNewGroup.types.find(item => item.enabled) ?? selectedNewGroup.types[0])
        return preferredType?.typeCode ?? ''
      }
    }
    return newTypeCode
  }, [definitionInput, newTypeCode, selectedNewGroup, selectedTaxonomy.groupCode, selectedTaxonomy.typeCode, taxonomyTree, userTouchedClassification])
  const canStart = canView && startEnabled
  const {embedded, activeTabKey} = useEmbeddedWorkbench()
  useWorkbenchLeaveGuard(activeTabKey ?? 'tianji:process-definitions', {
    dirty: Boolean(recovery || startPointer),
    pendingMutation: recoveryState === 'dispatching'
      || recoveryState === 'checking'
      || startState === 'preparing'
      || startState === 'checking'
      || startState === 'sending',
  })

  useLayoutEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      sequence.current += 1
      listController.current?.abort()
      taxonomyController.current?.abort()
      recoveryController.current?.abort()
      createController.current?.abort()
      startController.current?.abort()
      listController.current = null
      taxonomyController.current = null
      recoveryController.current = null
      createController.current = null
      startController.current = null
      startInFlight.current = false
    }
  }, [])

  useLayoutEffect(() => { currentCanStart.current = canStart }, [canStart])

  useEffect(() => {
    let active = true
    void actorFingerprint(issuer, subject).then(value => {
      if (active && isCurrent()) setFingerprint(value)
    }).catch(() => {
      if (active && isCurrent()) {
        setStorageError(true)
        setStorageReady(true)
      }
    })
    return () => { active = false }
  }, [issuer, subject, isCurrent])

  const removeStartPointer = useCallback((intent: StartPointer) => {
    try {
      const stored = decodeStartPointer(JSON.parse(sessionStorage.getItem(START_RECOVERY_KEY) ?? 'null'))
      if (stored && stored.actorFingerprint === intent.actorFingerprint
          && stored.tenantId === intent.tenantId && stored.commandId === intent.commandId) {
        sessionStorage.removeItem(START_RECOVERY_KEY)
      }
    } catch {
      setStorageError(true)
    }
  }, [])

  const verifyStartReceipt = useCallback(async (intent: StartPointer) => {
    if (!isStartScopeCurrent() || !fingerprint || intent.actorFingerprint !== fingerprint || intent.tenantId !== tenant) return
    setStartState('checking')
    setStartError(undefined)
    const request = new AbortController()
    startController.current?.abort()
    startController.current = request
    try {
      const receipt = await processStartReceiptsApi.get(tenant, {
        commandId: intent.commandId, requestSha256: intent.requestSha256,
      }, request.signal)
      if (!isStartScopeCurrent() || request.signal.aborted) return
      removeStartPointer(intent)
      setStartPointer(null)
      setPendingStartBody(undefined)
      navigate('/process-instances/' + encodeURIComponent(receipt.instanceId))
    } catch {
      if (!isStartScopeCurrent() || request.signal.aborted) return
      setStartState('unknown')
      setStartError(tRef.current('errStartReceiptMissing'))
    } finally {
      if (startController.current === request) startController.current = null
    }
  }, [fingerprint, isStartScopeCurrent, navigate, removeStartPointer, tenant])

  useEffect(() => {
    if (!fingerprint) return
    let active = true
    void Promise.resolve().then(() => {
      if (!active || !isCurrent()) return
      try {
        const raw = sessionStorage.getItem(START_RECOVERY_KEY)
        if (!raw) {
          setStartPointerReady(true)
          return
        }
        const intent = decodeStartPointer(JSON.parse(raw))
        if (!intent || intent.actorFingerprint !== fingerprint || intent.tenantId !== tenant) {
          sessionStorage.removeItem(START_RECOVERY_KEY)
          setStartPointerReady(true)
          return
        }
        setStartPointer(intent)
        setStartState('unknown')
        setStartPointerReady(true)
        if (canStart) void verifyStartReceipt(intent)
      } catch {
        setStorageError(true)
        setStartPointerReady(true)
      }
    })
    return () => { active = false }
  }, [canStart, fingerprint, isCurrent, tenant, verifyStartReceipt])

  const transmitStart = async (intent: StartPointer, body: AutomationStartCommand, heldInFlightGuard = false): Promise<void> => {
    if ((!heldInFlightGuard && startInFlight.current) || !isStartScopeCurrent() || !fingerprint
        || intent.actorFingerprint !== fingerprint || intent.tenantId !== tenant) return
    startInFlight.current = true
    setStartState('sending')
    setStartError(undefined)
    setPendingStartBody(body)
    const request = new AbortController()
    startController.current?.abort()
    startController.current = request
    try {
      const digest = await processAutomationApi.startRequestSha256(body)
      if (!isStartScopeCurrent() || request.signal.aborted) return
      if (digest !== intent.requestSha256) {
        setStartState('unknown')
        setStartError(tRef.current('errStartDigestMismatch'))
        return
      }
      const result = await processAutomationApi.start(tenant, body, request.signal)
      if (!isStartScopeCurrent() || request.signal.aborted) return
      removeStartPointer(intent)
      setStartPointer(null)
      setPendingStartBody(undefined)
      setStartState(undefined)
      setStarted({instanceId: result.instanceId, releaseVersion: result.releaseVersion,
        activationRevision: result.activationRevision})
    } catch (failure) {
      if (!isStartScopeCurrent() || request.signal.aborted) return
      if (isDefiniteStartRejection(failure)) {
        removeStartPointer(intent)
        setStartPointer(null)
        setPendingStartBody(undefined)
        setStartState(undefined)
        setStartFormError(failure.code === 'TIANJI_PROCESS_NOT_ACTIVATED'
          ? tRef.current('errStartNotActivated')
          : failure.code === 'TIANJI_PROCESS_ACTIVATION_CONFLICT'
            ? tRef.current('errStartActivationConflict')
            : tRef.current('errStartRejected'))
      } else {
        setStartPointer(intent)
        setStartState('unknown')
        setStartError(tRef.current('errStartUnknown'))
      }
    } finally {
      if (startController.current === request) startController.current = null
      startInFlight.current = false
    }
  }

  const submitStart = async () => {
    if (!isStartScopeCurrent() || startInFlight.current || startPointer
        || !startPointerReady || storageError || !fingerprint || !globalThis.crypto?.randomUUID) return
    startInFlight.current = true
    setStartState('preparing')
    setStartFormError(undefined)
    setStartError(undefined)
    try {
      const variables = parseStartVariablesJson(startVariablesSource)
      const overrides = startOverridesSource.trim() ? parseStartOverridesJson(startOverridesSource) : undefined
      const command: AutomationStartCommand = {
        definitionKey: startDefinitionKey,
        businessKey: startBusinessKey,
        commandId: 'start-' + globalThis.crypto.randomUUID(),
        correlationId: startCorrelationId,
        variables,
        ...(overrides === undefined ? {} : {agentTaskOverrides: overrides}),
      }
      const requestSha256 = await processAutomationApi.startRequestSha256(command)
      if (!isStartScopeCurrent()) {
        setStartState(undefined)
        return
      }
      const intent: StartPointer = {
        version: 1, operation: 'START', actorFingerprint: fingerprint, tenantId: tenant,
        commandId: command.commandId, requestSha256,
      }
      sessionStorage.setItem(START_RECOVERY_KEY, JSON.stringify(intent))
      if (!isStartScopeCurrent()) {
        removeStartPointer(intent)
        setStartState(undefined)
        return
      }
      setStartPointer(intent)
      await transmitStart(intent, command, true)
    } catch (failure) {
      if (!isStartScopeCurrent()) {
        setStartState(undefined)
        return
      }
      if (failure instanceof DOMException && failure.name === 'SecurityError') setStorageError(true)
      setStartFormError(failure instanceof Error && failure.message === '流程类型化数据无效'
        ? t('errStartTypedJson')
        : failure instanceof SyntaxError ? t('errStartInvalidJson')
          : t('errStartCheckFields'))
      setStartState(undefined)
    } finally {
      startInFlight.current = false
    }
  }

  const removeRecovery = useCallback((commandId: string) => {
    try {
      const current = sessionStorage.getItem(RECOVERY_KEY)
      if (!current) return
      const parsed = decodeIntent(JSON.parse(current))
      if (parsed?.commandId === commandId && parsed.tenantId === tenant
          && parsed.actorFingerprint === fingerprint) sessionStorage.removeItem(RECOVERY_KEY)
    } catch {
      setStorageError(true)
    }
  }, [fingerprint, tenant])

  const verifyRecovery = useCallback(async (intent: CreateIntent) => {
    if (!isCurrent() || intent.actorFingerprint !== fingerprint || intent.tenantId !== tenant) return
    recoveryController.current?.abort()
    const request = new AbortController()
    recoveryController.current = request
    setRecoveryState('checking')
    setRecoveryError(undefined)
    setRecoveryConfirmedAbsent(false)
    try {
      const result = await processDraftsApi.list(tenant, {creationCommandId: intent.commandId}, request.signal)
      if (!isCurrent() || request.signal.aborted) return
      const found = result.items[0]
      if (!found) {
        setRecoveryConfirmedAbsent(true)
        setRecoveryState('unknown')
        return
      }
      if (!isExactRecovery(found, intent)) {
        setRecoveryConfirmedAbsent(false)
        setRecoveryError(tRef.current('errRecoveryMismatch'))
        setRecoveryState('unknown')
        return
      }
      setRecoveryConfirmedAbsent(false)
      removeRecovery(intent.commandId)
      navigate('/process-definitions/drafts/' + encodeURIComponent(found.draftId))
    } catch {
      if (!isCurrent() || request.signal.aborted) return
      setRecoveryConfirmedAbsent(false)
      setRecoveryState('unknown')
      setRecoveryError(tRef.current('errRecoveryVerifyFailed'))
    } finally {
      if (recoveryController.current === request) recoveryController.current = null
    }
  }, [fingerprint, isCurrent, navigate, removeRecovery, tenant])

  const discardUncreatedRecovery = (intent: CreateIntent) => {
    if (!isCurrent() || intent.actorFingerprint !== fingerprint || intent.tenantId !== tenant) return
    recoveryController.current?.abort()
    recoveryController.current = null
    removeRecovery(intent.commandId)
    setRecovery(null)
    setRecoveryState(undefined)
    setRecoveryError(undefined)
    setRecoveryConfirmedAbsent(false)
  }

  useEffect(() => {
    if (!fingerprint) return
    let active = true
    void Promise.resolve().then(() => {
      if (!active || !isCurrent()) return
      try {
        const stored = sessionStorage.getItem(RECOVERY_KEY)
        if (!stored) {
          setStorageReady(true)
          return
        }
        const candidate = decodeIntent(JSON.parse(stored))
        if (!candidate || candidate.actorFingerprint !== fingerprint || candidate.tenantId !== tenant) {
          sessionStorage.removeItem(RECOVERY_KEY)
          setStorageReady(true)
          return
        }
        if (!canView) {
          setStorageReady(true)
          return
        }
        setRecovery(candidate)
        setStorageReady(true)
        void verifyRecovery(candidate)
      } catch {
        setStorageError(true)
        setStorageReady(true)
      }
    })
    return () => { active = false }
  }, [canView, fingerprint, isCurrent, tenant, verifyRecovery])

  useEffect(() => {
    if (!canView || !isWorkspace || isNew || !storageReady
        || recoveryState === 'checking' || recoveryState === 'dispatching') return
    const request = new AbortController()
    const requestSequence = ++sequence.current
    listController.current?.abort()
    listController.current = request
    const query: ListProcessDraftsQuery = {
      ...(filters.definitionKey ? {definitionKey: filters.definitionKey} : {}),
      ...(filters.groupCode ? {groupCode: filters.groupCode} : {}),
      ...(filters.typeCode ? {typeCode: filters.typeCode} : {}),
      state: filters.state,
      limit: DEFAULT_WORKSPACE_PAGE_SIZE,
      ...(pageCursor ? {cursor: pageCursor} : {}),
    }
    void processDraftsApi.list(tenant, query, request.signal).then(result => {
      if (isCurrent() && !request.signal.aborted && sequence.current === requestSequence) {
        setDraftPage(result)
        setLoading(false)
      }
    }).catch(() => {
      if (isCurrent() && !request.signal.aborted && sequence.current === requestSequence) {
        setDraftPage(undefined)
        setListFailure(true)
        setLoading(false)
      }
    }).finally(() => {
      if (listController.current === request) listController.current = null
      if (isCurrent() && sequence.current === requestSequence) setLoading(false)
    })
    return () => {
      request.abort()
      if (listController.current === request) listController.current = null
      sequence.current += 1
    }
  }, [canView, filters, isNew, isWorkspace, isCurrent, pageCursor, recoveryState, storageError, storageReady, tenant])

  const submitCreate = async (copy: boolean) => {
    if (!isCurrent()) {
      setFormError(t('errSessionChanged'))
      return
    }
    if (createController.current || !canCreate || copy && !canCopy || recovery || recoveryState !== undefined
        || !storageReady || storageError || !fingerprint || !globalThis.crypto?.randomUUID) return
    const definitionKey = definitionInput
    const capturedTitle = title
    const sourceVersion = copy ? baseReleaseVersion : ''
    const invalidDefinition = !DEFINITION_KEY.test(definitionKey)
    const invalidTitle = !isTitle(capturedTitle)
    const invalidRelease = copy && !isProcessReleaseVersion(sourceVersion)
    if (invalidDefinition || invalidTitle || invalidRelease) {
      setFormError(t('errCreateInvalidFields'))
      return
    }
    if (!effectiveNewGroupCode || !effectiveNewTypeCode) {
      setFormError(t('errCreateInvalidClass'))
      return
    }
    setFormError(undefined)
    const commandUuid = globalThis.crypto.randomUUID()
    if (taxonomyLoaded) {
      try {
        await processTaxonomyApi.bindClassification(tenant, definitionKey, {
          groupCode: effectiveNewGroupCode,
          typeCode: effectiveNewTypeCode,
          commandId: `bind-${commandUuid}`,
        })
        if (!isCurrent()) return
      } catch {
        if (!isCurrent()) return
        setFormError(t('errCreateBindFailed'))
        return
      }
    }
    const intent: CreateIntent = {
      version: 1, operation: 'CREATE', actorFingerprint: fingerprint, tenantId: tenant, definitionKey, title: capturedTitle,
      baseReleaseVersion: copy ? sourceVersion : null, commandId: commandUuid,
    }
    try {
      sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(intent))
    } catch {
      setStorageError(true)
      setFormError(t('errCreateStorage'))
      return
    }
    setRecovery(intent)
    setRecoveryState('dispatching')
    const request = new AbortController()
    createController.current = request
    try {
      const result = await processDraftsApi.create(tenant, definitionKey, {
        title: capturedTitle, baseReleaseVersion: intent.baseReleaseVersion, commandId: intent.commandId,
      }, request.signal)
      if (!isCurrent() || request.signal.aborted) return
      if (!isExactRecovery(result, intent)) {
        setRecoveryState('unknown')
        setRecoveryError(t('errCreateMismatch'))
        void verifyRecovery(intent)
        return
      }
      removeRecovery(intent.commandId)
      navigate('/process-definitions/drafts/' + encodeURIComponent(result.draftId))
    } catch (failure) {
      if (!isCurrent() || request.signal.aborted) return
      if (failure instanceof ApiError && CREATE_REJECTIONS[failure.status] === failure.code) {
        removeRecovery(intent.commandId)
        setRecovery(null)
        setRecoveryState(undefined)
        setRecoveryConfirmedAbsent(false)
        setFormError(failure.status === 403
          ? t('errCreateForbidden')
          : t('errCreateRejected'))
      } else {
        void verifyRecovery(intent)
      }
    } finally {
      if (createController.current === request) createController.current = null
    }
  }

  const applyFilters = () => {
    if (filterDefinition && !DEFINITION_KEY.test(filterDefinition)) {
      setFilterError(t('errFilterInvalid'))
      return
    }
    setFilterError(undefined)
    setFilters({
      definitionKey: filterDefinition || undefined,
      groupCode: selectedTaxonomy.groupCode,
      typeCode: selectedTaxonomy.typeCode,
      state: filterState,
    })
    setPreviousCursors([])
    setPageCursor(undefined)
    setDraftPage(undefined)
    setLoading(true)
    setListFailure(false)
  }

  const resetFilters = () => {
    setFilterError(undefined)
    setFilterDefinition('')
    setFilterState('EDITING')
    setSelectedTaxonomy({})
    setFilters({state: 'EDITING'})
    setPreviousCursors([])
    setPageCursor(undefined)
    setDraftPage(undefined)
    setLoading(true)
    setListFailure(false)
  }

  const selectTaxonomyNode = (next: SelectedTaxonomyFilter) => {
    setSelectedTaxonomy(next)
    setFilters(current => ({
      definitionKey: current.definitionKey,
      groupCode: next.groupCode,
      typeCode: next.typeCode,
      state: current.state,
    }))
    setPreviousCursors([])
    setPageCursor(undefined)
    setDraftPage(undefined)
    setLoading(true)
    setListFailure(false)
  }

  const refreshDrafts = () => {
    reloadTaxonomy()
    setDraftPage(undefined)
    setPageCursor(undefined)
    setPreviousCursors([])
    setListFailure(false)
    setLoading(true)
    setFilters(current => ({...current}))
  }

  const goNext = () => {
    const next = draftPage?.nextCursor
    if (!next || loading) return
    setPreviousCursors(cursors => [...cursors, pageCursor])
    setPageCursor(next)
    setLoading(true)
    setDraftPage(undefined)
  }

  const goPrevious = () => {
    if (!previousCursors.length || loading) return
    const previous = previousCursors[previousCursors.length - 1]
    setPreviousCursors(cursors => cursors.slice(0, -1))
    setPageCursor(previous)
    setDraftPage(undefined)
    setLoading(true)
  }

  const columns: WorkspaceTableColumn<DraftSummaryDTO>[] = useMemo(() => [
    {
      title: t('colTitle'),
      dataIndex: 'title',
      key: 'title',
      fieldType: 'text',
      strong: true,
      width: 220,
      render: (_, draft) => (
        <Link to={'/process-definitions/drafts/' + encodeURIComponent(draft.draftId)}>{draft.title}</Link>
      ),
    },
    {title: t('colDefinitionKey'), dataIndex: 'definitionKey', fieldType: 'text', code: true, width: 170},
    {
      title: t('colGroup'),
      key: 'groupName',
      fieldType: 'text',
      width: 130,
      render: (_, draft) => {
        const resolved = resolveDefinitionClassification(draft.definitionKey, taxonomyTree)
        return <Tag color={resolved.builtInFallback ? 'default' : 'blue'} style={{margin: 0}}>{resolved.groupName}</Tag>
      },
    },
    {
      title: t('colType'),
      key: 'typeName',
      fieldType: 'text',
      width: 140,
      render: (_, draft) => {
        const resolved = resolveDefinitionClassification(draft.definitionKey, taxonomyTree)
        return <Tag color={resolved.builtInFallback ? 'default' : 'geekblue'} style={{margin: 0}}>{resolved.typeName}</Tag>
      },
    },
    {
      title: t('colState'),
      dataIndex: 'state',
      key: 'state',
      fieldType: 'enum',
      filterOptions: STATES.map(state => ({label: state, value: state})),
      width: 120,
      render: (_, draft) => <Tag style={{margin: 0}}>{draft.state}</Tag>,
    },
    {title: t('colRevision'), dataIndex: 'revision', fieldType: 'number', align: 'right', mono: true, width: 90},
    {
      title: t('colCreatedAt'),
      dataIndex: 'createdAt',
      key: 'createdAt',
      fieldType: 'datetime',
      width: 220,
      render: (_, draft) => <time dateTime={draft.createdAt}>{draft.createdAt}</time>,
    },
    {
      title: t('colReleaseVersion'),
      dataIndex: 'publishedReleaseVersion',
      key: 'publishedReleaseVersion',
      fieldType: 'text',
      mono: true,
      width: 160,
      render: (_, draft) => draft.publishedReleaseVersion ?? '—',
    },
    {
      title: t('colActions'),
      key: 'actions',
      isAction: true,
      width: 156,
      render: (_, draft) => {
        const resolved = resolveDefinitionClassification(draft.definitionKey, taxonomyTree)
        const canEditMeta = canCreate || canSaveDraft
        return (
          <Space size="small">
            <Link to={'/process-definitions/drafts/' + encodeURIComponent(draft.draftId)}>{t('actionDesign')}</Link>
            {canEditMeta && (
              <Button
                type="link"
                size="small"
                style={{padding: 0}}
                icon={<EditOutlined aria-hidden="true" />}
                aria-label={t('actionEditInfoAria', {key: draft.definitionKey})}
                onClick={() => {
                  setEditTitle(draft.title)
                  setEditGroupCode(resolved.groupCode)
                  setEditTypeCode(resolved.typeCode)
                  setBasicInfoModal({
                    draft,
                    initialGroupCode: resolved.groupCode,
                    initialTypeCode: resolved.typeCode,
                  })
                }}
              >
                {t('actionEditInfo')}
              </Button>
            )}
          </Space>
        )
      },
    },
  ], [canCreate, canSaveDraft, t, taxonomyTree])

  const openEditGroup = useMemo(
    () => availableGroups.find(item => item.groupCode === editGroupCode),
    [availableGroups, editGroupCode],
  )

  const submitBasicInfo = async () => {
    if (!basicInfoModal || basicInfoSaving) return
    const {draft, initialGroupCode, initialTypeCode} = basicInfoModal
    const canEditTitle = draft.state === 'EDITING' && canSaveDraft && draft.availableActions.includes('SAVE')
    const trimmedTitle = editTitle.trim()
    const titleChanged = canEditTitle && trimmedTitle !== draft.title
    const classificationChanged = canCreate && (editGroupCode !== initialGroupCode || editTypeCode !== initialTypeCode)

    if (canEditTitle && !isTitle(trimmedTitle)) {
      notify.warning(t('errInvalidTitle'))
      return
    }
    if (canCreate && (!editGroupCode || !editTypeCode)) {
      notify.warning(t('errSelectClassification'))
      return
    }
    if (!titleChanged && !classificationChanged) {
      setBasicInfoModal(null)
      return
    }

    setBasicInfoSaving(true)
    try {
      if (titleChanged) {
        const latest = await processDraftsApi.get(tenant, draft.draftId)
        await processDraftsApi.save(tenant, draft.draftId, {
          commandId: 'meta-' + (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : String(Date.now())),
          expectedRevision: latest.revision,
          title: trimmedTitle,
          content: latest.content,
        })
      }
      if (classificationChanged) {
        await processTaxonomyApi.bindClassification(tenant, draft.definitionKey, {
          groupCode: editGroupCode,
          typeCode: editTypeCode,
          commandId: 'pd-bind-' + (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : String(Date.now())),
        })
      }
      notify.success({
        title: t('notifyBasicInfoSavedTitle'),
        description: t('notifyBasicInfoSavedDesc', {title: canEditTitle ? trimmedTitle : draft.title}),
      })
      setBasicInfoModal(null)
      refreshDrafts()
    } catch (failure) {
      notify.error(failure instanceof ApiError && failure.status === 409
        ? t('errBasicInfoConflict')
        : t('errBasicInfoFailed'))
    } finally {
      setBasicInfoSaving(false)
    }
  }

  const selectedTaxonomyLabel = useMemo(() => {
    if (!selectedTaxonomy.groupCode) return undefined
    const matchedGroup = availableGroups.find(item => item.groupCode === selectedTaxonomy.groupCode)
    const gName = matchedGroup?.name ?? selectedTaxonomy.groupCode
    if (!selectedTaxonomy.typeCode) return gName
    const matchedType = matchedGroup?.types.find(item => item.typeCode === selectedTaxonomy.typeCode)
    return `${gName} / ${matchedType?.name ?? selectedTaxonomy.typeCode}`
  }, [availableGroups, selectedTaxonomy.groupCode, selectedTaxonomy.typeCode])

  useSyncNotify(
    'workspace-storage-error',
    canView && storageError
      ? {level: 'error', signature: 'storage', title: t('errStorageNotify'), duration: 0}
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-filter-error',
    canView && !isNew && filterError
      ? {level: 'warning', signature: filterError, title: t('notifyFilterInvalid'), description: filterError}
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-create-form-error',
    canView && isNew && formError
      ? {level: 'error', signature: formError, title: t('notifyCreateFailed'), description: formError}
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-copy-from',
    canView && isNew && canCopy && copyFrom
      ? {
        level: 'info',
        signature: `${copyFrom.definitionKey}:${copyFrom.releaseVersion}`,
        title: t('notifyCopyFromTitle'),
        description: t('notifyCopyFromDesc', {key: copyFrom.definitionKey, version: copyFrom.releaseVersion}),
      }
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-create-recovery',
    canView && recovery
      ? {
        level: recoveryState === 'unknown' ? 'warning' : 'info',
        signature: `${recovery.commandId}:${recoveryState ?? 'none'}:${recoveryError ?? ''}:${recoveryConfirmedAbsent}`,
        title: recoveryState === 'dispatching'
          ? t('recoveryDispatchingTitle')
          : recoveryState === 'checking'
            ? t('recoveryCheckingTitle')
            : t('recoveryUnknownTitle'),
        description: recoveryError ?? (recoveryState === 'unknown'
          ? t('recoveryUnknownDesc')
          : t('recoveryCheckingDesc')),
        duration: 0,
        actions: recoveryState === 'unknown' ? (
          <Space wrap>
            <Button size="small" type="primary" onClick={() => void verifyRecovery(recovery)}>
              {t('btnVerifyCreate')}
            </Button>
            {recoveryConfirmedAbsent && (
              <Button size="small" onClick={() => discardUncreatedRecovery(recovery)}>
                {t('btnDiscardAbsent')}
              </Button>
            )}
          </Space>
        ) : undefined,
      }
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-start-form-error',
    canView && canStart && !isNew && startFormError
      ? {level: 'error', signature: startFormError, title: t('notifyStartFormErrorTitle'), description: startFormError}
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-start-success',
    canView && canStart && !isNew && started && !startPointer
      ? {
        level: 'success',
        signature: `${started.instanceId}:${started.releaseVersion}:${started.activationRevision}`,
        title: t('notifyStartSuccessTitle'),
        description: (
          <Space orientation="vertical" size={4}>
            <span>{t('notifyStartSuccessMeta', {version: started.releaseVersion, rev: started.activationRevision})}</span>
            <Typography.Link href={startedHref} onClick={openStarted}>{t('openStartedInstance')}</Typography.Link>
          </Space>
        ),
        duration: 8,
      }
      : null,
    notify,
  )

  useSyncNotify(
    'workspace-start-recovery',
    canView && canStart && !isNew && startPointer
      ? {
        level: startState === 'unknown' ? 'warning' : 'info',
        signature: `${startPointer.commandId}:${startState ?? 'none'}:${startError ?? ''}:${Boolean(pendingStartBody)}`,
        title: startState === 'checking'
          ? t('startCheckingTitle')
          : startState === 'sending'
            ? t('startSendingTitle')
            : startState === 'unknown'
              ? t('startUnknownTitle')
              : t('startPendingTitle'),
        description: startError ?? (pendingStartBody
          ? t('startPendingInMemoryDesc')
          : t('startPendingReloadedDesc')),
        duration: 0,
        actions: (
          <Space wrap>
            <Button
              size="small"
              disabled={startState === 'checking' || startState === 'sending'}
              onClick={() => void verifyStartReceipt(startPointer)}
            >
              {t('btnVerifyStart')}
            </Button>
            {pendingStartBody && (
              <Button
                size="small"
                type="primary"
                disabled={startState === 'checking' || startState === 'sending'}
                onClick={() => void transmitStart(startPointer, pendingStartBody)}
              >
                {t('btnReplayStart')}
              </Button>
            )}
          </Space>
        ),
      }
      : null,
    notify,
  )

  if (!canView) return <Alert type="warning" showIcon title={t('denied')} />
  if (!isWorkspace) return null

  const startBusy = startState === 'preparing' || startState === 'sending' || startState === 'checking'
  const autoOpenStart = Boolean(startPointer && dismissedStartCommandId !== startPointer.commandId)
  const isStartModalVisible = canStart && !isNew && (startModalOpen || autoOpenStart)
  const closeStartModal = () => {
    if (startBusy) return
    if (startPointer) setDismissedStartCommandId(startPointer.commandId)
    setStartModalOpen(false)
  }

  const draftListView = (
    <WorkspaceList
      ariaLabel={t('draftListAria')}
      preserveTableOnEmpty
      filters={(
        <div className="se-tl-search-layout" onKeyDown={event => {
          if (event.key === 'Enter' && (event.target as HTMLElement | null)?.tagName === 'INPUT') {
            applyFilters()
          }
        }}>
          <div className="se-tl-search-grid">
            <WorkspaceSearchField label={t('filterDefinitionLabel')} htmlFor="draft-filter-definition">
              <Input
                id="draft-filter-definition"
                aria-label={t('filterDefinitionLabel')}
                autoComplete="off"
                maxLength={128}
                placeholder={t('filterDefinitionPlaceholder')}
                value={filterDefinition}
                onChange={event => setFilterDefinition(event.target.value)}
              />
            </WorkspaceSearchField>
            <WorkspaceSearchField label={t('filterStateLabel')} htmlFor="draft-filter-state">
              <Select
                id="draft-filter-state"
                aria-label={t('filterStateLabel')}
                value={filterState}
                style={{width: '100%', minWidth: 130}}
                options={STATES.map(state => ({value: state, label: state}))}
                onChange={(state: DraftState) => setFilterState(state)}
              />
            </WorkspaceSearchField>
          </div>
          <div className="se-tl-search-actions">
            <Button
              type="primary"
              icon={<SearchOutlined aria-hidden="true" />}
              aria-label={t('filterBtnAria')}
              onClick={applyFilters}
            >
              {t('filterBtn')}
            </Button>
            <Button onClick={resetFilters}>{t('resetBtn')}</Button>
          </div>
        </div>
      )}
      actions={(
        <Space wrap align="center">
          {canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined aria-hidden="true" />}
              aria-label={t('newDraftBtn')}
              onClick={() => navigate(
                '/process-definitions/new',
                selectedTaxonomy.groupCode ? {state: {selectedTaxonomy}} : undefined,
              )}
            >
              {t('newDraftBtn')}
            </Button>
          )}
          <Button icon={<ReloadOutlined aria-hidden="true" />} aria-label={t('refreshBtn')} onClick={refreshDrafts}>
            {t('refreshBtn')}
          </Button>
          {canStart && (
            <Badge dot={Boolean(startPointer)} offset={[-2, 2]}>
              <Button
                icon={<PlayCircleOutlined aria-hidden="true" />}
                aria-label={t('techStartBtn')}
                onClick={() => {
                  setDismissedStartCommandId(undefined)
                  setStartModalOpen(true)
                }}
              >
                {t('techStartBtn')}
              </Button>
            </Badge>
          )}
          {selectedTaxonomyLabel && (
            <Tag
              closable
              color="blue"
              style={{margin: 0}}
              onClose={event => {
                event.preventDefault()
                selectTaxonomyNode({})
              }}
            >
              {t('currentCategory', {label: selectedTaxonomyLabel})}
            </Tag>
          )}
        </Space>
      )}
      pageState={{
        loading: false,
        error: listFailure ? new Error(t('listLoadError')) : null,
        empty: false,
        onRetry: refreshDrafts,
      }}
      table={(
        <WorkspaceTable<DraftSummaryDTO>
          rowKey="draftId"
          loading={loading}
          dataSource={draftPage?.items ? [...draftPage.items] : []}
          locale={{emptyText: loading ? t('loadingText') : t('emptyDrafts')}}
          columns={columns}
        />
      )}
      pagination={{
        mode: 'cursor',
        hasMore: !loading && Boolean(draftPage?.nextCursor),
        hasPrevious: !loading && previousCursors.length > 0,
        onNext: goNext,
        onPrevious: goPrevious,
      }}
    />
  )

  return (
    <section
      aria-labelledby={embedded ? undefined : 'process-definition-workspace-heading'}
      aria-label={embedded ? t('title') : undefined}
      className={isNew ? 'page-stack' : 'workspace-list-page'}
    >
      {notifyHolder}
      {(!embedded || isNew) && (
        <header className="page-heading" style={{flex: '0 0 auto'}}>
          {!embedded && (
            <div>
              <Typography.Title level={2} id="process-definition-workspace-heading">{t('title')}</Typography.Title>
              {t('subtitle') && <Typography.Text type="secondary">{t('subtitle')}</Typography.Text>}
            </div>
          )}
          {isNew && (
            <Space>
              <Button onClick={() => { setLoading(true); navigate('/process-definitions') }}>{t('backToWorkspace')}</Button>
            </Space>
          )}
        </header>
      )}

      {isNew ? recovery ? null : <section aria-labelledby="new-draft-heading">
        <Typography.Title level={3} id="new-draft-heading">{t('newDraftHeading')}</Typography.Title>
        <div className="surface-card" style={{padding: 20, background: '#fff', borderRadius: 8, border: '1px solid #e3e8f1'}}>
          <Space orientation="vertical" size="middle" className="full-width">
            <div className="taxonomy-select-grid">
              <div>
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
                  <label htmlFor="draft-group-select">{t('groupRequired')}</label>
                  {canCreate && (
                    <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => setGroupModal({mode: 'create'})}>
                      {t('newGroup')}
                    </Button>
                  )}
                </div>
                <Select
                  id="draft-group-select"
                  aria-label={t('groupLabel')}
                  className="full-width"
                  disabled={!!recovery || !canCreate}
                  value={effectiveNewGroupCode || undefined}
                  options={availableGroups
                    .filter(group => group.enabled || group.groupCode === effectiveNewGroupCode)
                    .map(group => ({value: group.groupCode, label: group.name}))}
                  onChange={(value: string) => {
                    setUserTouchedClassification(true)
                    setNewGroupCode(value)
                    const nextGroup = availableGroups.find(item => item.groupCode === value)
                    const firstType = nextGroup?.types.find(item => item.enabled) ?? nextGroup?.types[0]
                    setNewTypeCode(firstType?.typeCode ?? '')
                  }}
                />
              </div>
              <div>
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
                  <label htmlFor="draft-type-select">{t('typeRequired')}</label>
                  {canCreate && selectedNewGroup && (
                    <Button
                      type="link"
                      size="small"
                      icon={<PlusOutlined />}
                      onClick={() => setTypeModal({mode: 'create', group: selectedNewGroup})}
                    >
                      {t('newType')}
                    </Button>
                  )}
                </div>
                <Select
                  id="draft-type-select"
                  aria-label={t('typeLabel')}
                  className="full-width"
                  disabled={!!recovery || !canCreate}
                  value={effectiveNewTypeCode || undefined}
                  placeholder={selectedNewGroup?.types.length ? t('selectTypePlaceholder') : t('noTypesPlaceholder')}
                  options={(selectedNewGroup?.types ?? [])
                    .filter(item => item.enabled || item.typeCode === effectiveNewTypeCode)
                    .map(item => ({value: item.typeCode, label: item.name}))}
                  onChange={(value: string) => {
                    setUserTouchedClassification(true)
                    setNewTypeCode(value)
                  }}
                />
              </div>
            </div>
            <label htmlFor="draft-definition-key">{t('definitionKeyLabel')}</label>
            <Input id="draft-definition-key" autoComplete="off" maxLength={128} value={definitionInput}
              onChange={event => setDefinitionInput(event.target.value)} disabled={!!recovery || !canCreate} />
            <label htmlFor="draft-title">{t('draftTitleLabel')}</label>
            <Input id="draft-title" autoComplete="off" maxLength={256} value={title}
              onChange={event => setTitle(event.target.value)} disabled={!!recovery || !canCreate} />
            {canCopy && <>
              <label htmlFor="draft-base-release">{t('copyFromReleaseLabel')}</label>
              <Input id="draft-base-release" autoComplete="off" maxLength={128} value={baseReleaseVersion}
                onChange={event => setBaseReleaseVersion(event.target.value)} disabled={!!recovery} />
            </>}
            <Space wrap>
              {canCreate && <Button type="primary" onClick={() => void submitCreate(false)}
                disabled={!storageReady || storageError || !!recovery || recoveryState !== undefined}>
                {t('createBlankBtn')}
              </Button>}
              {canCopy && <Button onClick={() => void submitCreate(true)}
                disabled={!storageReady || storageError || !!recovery || recoveryState !== undefined}>
                {t('copyToDraftBtn')}
              </Button>}
            </Space>
          </Space>
        </div>
      </section> : (
        <Splitter className="tj-splitter">
          <Splitter.Panel defaultSize={268} min={216} max={380} className="tj-splitter-left">
            <ProcessTaxonomySidebar
              tree={taxonomyTree}
              selected={selectedTaxonomy}
              canManage={canCreate}
              onSelect={selectTaxonomyNode}
              onCreateGroup={() => setGroupModal({mode: 'create'})}
              onEditGroup={group => setGroupModal({mode: 'edit', group})}
              onCreateType={group => setTypeModal({mode: 'create', group})}
              onEditType={(group, item) => setTypeModal({mode: 'edit', group, item})}
            />
          </Splitter.Panel>
          <Splitter.Panel className="tj-splitter-right">
            {draftListView}
          </Splitter.Panel>
        </Splitter>
      )}

      {canStart && !isNew && (
        <Modal
          title={t('techStartBtn')}
          open={isStartModalVisible}
          width={600}
          closable={!startBusy}
          mask={{closable: !startBusy}}
          onCancel={closeStartModal}
          footer={(
            <Space>
              <Button onClick={closeStartModal} disabled={startBusy}>
                {t('startModalClose')}
              </Button>
              <Button
                type="primary"
                aria-label={t('startModalSubmit')}
                loading={startState === 'preparing' || startState === 'sending'}
                disabled={!startPointerReady || storageError || !!startPointer || startState !== undefined}
                onClick={() => void submitStart()}
              >
                {t('startModalSubmit')}
              </Button>
            </Space>
          )}
        >
          <Space orientation="vertical" size="small" className="full-width">
            <Typography.Text type="secondary" style={{fontSize: 13}}>
              {t('startModalHint')}
            </Typography.Text>
            {startState === 'preparing' && (
              <Typography.Text role="status" type="secondary" style={{display: 'block'}}>
                {t('startModalPreparing')}
              </Typography.Text>
            )}
            <div>
              <label htmlFor="start-definition-key">{t('startDefKeyLabel')}</label>
              <Input
                id="start-definition-key"
                autoComplete="off"
                maxLength={128}
                placeholder={t('startDefKeyPlaceholder')}
                value={startDefinitionKey}
                disabled={!!startPointer || !startPointerReady || storageError}
                onChange={event => setStartDefinitionKey(event.target.value)}
              />
            </div>
            <div className="taxonomy-select-grid">
              <div>
                <label htmlFor="start-business-key">{t('startBizKeyLabel')}</label>
                <Input
                  id="start-business-key"
                  autoComplete="off"
                  maxLength={255}
                  placeholder={t('startBizKeyPlaceholder')}
                  value={startBusinessKey}
                  disabled={!!startPointer || !startPointerReady || storageError}
                  onChange={event => setStartBusinessKey(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="start-correlation-id">{t('startCorrIdLabel')}</label>
                <Input
                  id="start-correlation-id"
                  autoComplete="off"
                  maxLength={128}
                  placeholder={t('startCorrIdPlaceholder')}
                  value={startCorrelationId}
                  disabled={!!startPointer || !startPointerReady || storageError}
                  onChange={event => setStartCorrelationId(event.target.value)}
                />
              </div>
            </div>
            <div>
              <label htmlFor="start-variables-json">{t('startVarsLabel')}</label>
              <Input.TextArea
                id="start-variables-json"
                aria-label={t('startVarsLabel')}
                rows={4}
                className="process-editor-source"
                spellCheck={false}
                value={startVariablesSource}
                disabled={!!startPointer || !startPointerReady || storageError}
                onChange={event => setStartVariablesSource(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="start-overrides-json">{t('startOverridesLabel')}</label>
              <Input.TextArea
                id="start-overrides-json"
                aria-label={t('startOverridesLabel')}
                rows={3}
                className="process-editor-source"
                spellCheck={false}
                value={startOverridesSource}
                disabled={!!startPointer || !startPointerReady || storageError}
                onChange={event => setStartOverridesSource(event.target.value)}
              />
            </div>
          </Space>
        </Modal>
      )}

      {basicInfoModal !== null && (
        <Modal
          title={t('basicInfoTitle')}
          open
          okText={t('basicInfoOk')}
          cancelText={t('basicInfoCancel')}
          confirmLoading={basicInfoSaving}
          onCancel={() => { if (!basicInfoSaving) setBasicInfoModal(null) }}
          onOk={() => void submitBasicInfo()}
          destroyOnHidden
        >
          <Space orientation="vertical" size="middle" className="full-width">
            <div>
              <Typography.Text type="secondary" style={{fontSize: 12, display: 'block', marginBottom: 4}}>
                {t('basicInfoKeyFixed')}
              </Typography.Text>
              <Typography.Text code>{basicInfoModal.draft.definitionKey}</Typography.Text>
            </div>
            <div>
              <label htmlFor="edit-draft-title" style={{display: 'block', marginBottom: 4}}>{t('basicInfoNameLabel')}</label>
              <Input
                id="edit-draft-title"
                aria-label={t('basicInfoNameLabel')}
                autoComplete="off"
                maxLength={256}
                value={editTitle}
                disabled={basicInfoSaving || basicInfoModal.draft.state !== 'EDITING' || !canSaveDraft || !basicInfoModal.draft.availableActions.includes('SAVE')}
                onChange={event => setEditTitle(event.target.value)}
              />
              {basicInfoModal.draft.state !== 'EDITING' && (
                <Typography.Text type="secondary" style={{fontSize: 12}}>
                  {t('basicInfoSealedHint')}
                </Typography.Text>
              )}
            </div>
            {canCreate && (
              <div className="taxonomy-select-grid">
                <div>
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4}}>
                    <label htmlFor="edit-draft-group">{t('groupLabel')}</label>
                    <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => setGroupModal({mode: 'create'})}>
                      {t('newGroup')}
                    </Button>
                  </div>
                  <Select
                    id="edit-draft-group"
                    aria-label={t('basicInfoEditGroupAria')}
                    className="full-width"
                    disabled={basicInfoSaving}
                    value={editGroupCode || undefined}
                    options={availableGroups
                      .filter(g => g.enabled || g.groupCode === editGroupCode)
                      .map(g => ({value: g.groupCode, label: g.name}))}
                    onChange={(val: string) => {
                      setEditGroupCode(val)
                      const nextGroup = availableGroups.find(item => item.groupCode === val)
                      const firstType = nextGroup?.types.find(item => item.enabled) ?? nextGroup?.types[0]
                      setEditTypeCode(firstType?.typeCode ?? '')
                    }}
                  />
                </div>
                <div>
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4}}>
                    <label htmlFor="edit-draft-type">{t('typeLabel')}</label>
                    {openEditGroup && (
                      <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => setTypeModal({mode: 'create', group: openEditGroup})}>
                        {t('newType')}
                      </Button>
                    )}
                  </div>
                  <Select
                    id="edit-draft-type"
                    aria-label={t('basicInfoEditTypeAria')}
                    className="full-width"
                    disabled={basicInfoSaving}
                    value={editTypeCode || undefined}
                    options={(openEditGroup?.types ?? [])
                      .filter(tItem => tItem.enabled || tItem.typeCode === editTypeCode)
                      .map(tItem => ({value: tItem.typeCode, label: tItem.name}))}
                    onChange={(val: string) => setEditTypeCode(val)}
                  />
                </div>
              </div>
            )}
          </Space>
        </Modal>
      )}

      {(groupModal !== null || typeModal !== null || bindModal !== null) && (
        <ProcessTaxonomyModals
          tenant={tenant}
          canManage={canCreate}
          groups={availableGroups}
          groupModal={groupModal}
          onCloseGroupModal={() => setGroupModal(null)}
          onGroupSaved={savedGroup => {
            setTaxonomyLoaded(true)
            reloadTaxonomy()
            if (basicInfoModal) {
              setEditGroupCode(savedGroup.groupCode)
              const firstType = savedGroup.types.find(item => item.enabled) ?? savedGroup.types[0]
              setEditTypeCode(firstType?.typeCode ?? '')
            }
            if (isNew) {
              setUserTouchedClassification(true)
              setNewGroupCode(savedGroup.groupCode)
              const firstType = savedGroup.types.find(item => item.enabled) ?? savedGroup.types[0]
              setNewTypeCode(firstType?.typeCode ?? '')
            }
          }}
          typeModal={typeModal}
          onCloseTypeModal={() => setTypeModal(null)}
          onTypeSaved={savedType => {
            setTaxonomyLoaded(true)
            reloadTaxonomy()
            if (basicInfoModal) {
              setEditGroupCode(savedType.groupCode)
              setEditTypeCode(savedType.typeCode)
            }
            if (isNew) {
              setUserTouchedClassification(true)
              setNewGroupCode(savedType.groupCode)
              setNewTypeCode(savedType.typeCode)
            }
          }}
          bindModal={bindModal}
          onCloseBindModal={() => setBindModal(null)}
          onClassificationBound={() => {
            setTaxonomyLoaded(true)
            reloadTaxonomy()
            refreshDrafts()
          }}
          onOpenQuickGroup={() => setGroupModal({mode: 'create'})}
          onOpenQuickType={group => setTypeModal({mode: 'create', group})}
        />
      )}
    </section>
  )
}

export default function ProcessDefinitionWorkspacePage() {
  const {status, authorization: current, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processDefinitions', I18N)
  const location = useLocation()
  if (status !== 'ready' && status !== 'forbidden' || !current || !isCanonicalTenant(current.identity.tenantId)) {
    return <Alert type="warning" showIcon message={t('denied')} />
  }
  const {identity, binding} = current
  const canView = status === 'ready' && allows(PAGE)
  const canCreate = canView && allows(CREATE)
  const canCopy = canView && allows(COPY)
  const canSaveDraft = canView && allows(SAVE_DRAFT)
  const canStart = canView && allows(START_ACTION)
    && (isTianquanSessionSnapshot(current.snapshot) || (current.snapshot.permissionCodes.includes(PROCESS_READ_CODE)
      && current.snapshot.permissionCodes.includes(PROCESS_START_CODE)))
  const key = JSON.stringify([identity.issuer, identity.subject, identity.tenantId, binding.requestEpoch, canView, location.pathname])
  return <OwnerDraftWorkspace key={key} tenant={identity.tenantId} issuer={identity.issuer} subject={identity.subject}
    epoch={binding.requestEpoch} canView={canView} canCreate={canCreate} canCopy={canCopy} canSaveDraft={canSaveDraft} startEnabled={canStart} />
}
