import {
  ApiError,
  useEmbeddedWorkbench,
  useWorkbenchLeaveGuard,
} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {ArrowLeftOutlined, CloseOutlined, DownOutlined, InfoCircleOutlined, PlusOutlined} from '@ant-design/icons'
import {Alert, Button, Checkbox, Divider, Dropdown, Empty, Input, Modal, Popover, Segmented, Select, Space, Spin, Tag, Tooltip, Typography} from 'antd'
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {useBlocker, useBeforeUnload, useNavigate, useParams} from 'react-router-dom'
import {prepareDraftSave, processDraftsApi, type DraftCommandReceiptDTO, type DraftContentVO,
  type DraftValidationResultDTO, type PreparedDraftSave,
  type ProcessDraftDTO, type PublishProcessDraftCommand, type SaveProcessDraftCommand} from '../api/processDrafts'
import {
  processTaxonomyApi,
  resolveDefinitionClassification,
  type ProcessGroupDTO,
  type ProcessTaxonomyTreeDTO,
  type ProcessTypeDTO,
} from '../api/processTaxonomy'
import {isCanonicalTenant} from '../api/client'
import {isProcessReleaseVersion} from '../api/processReleases'
import {ProcessGraph} from '../components/process/ProcessGraph'
import {ProcessGraphList} from '../components/process/ProcessGraphList'
import {buildFallbackGroups, ProcessTaxonomyModals} from '../components/process/ProcessTaxonomyPanel'
import {DmnDecisionTableEditor} from '../components/process/designer/DmnDecisionTableEditor'
import {
  createScenarioPresetDocument,
  serializeVisualDocumentToDraftContent,
  type ScenarioPresetKind,
} from '../components/process/designer/bpmnCodec'
import {createDefaultDmnModel, serializeDmnXml} from '../components/process/designer/dmnCodec'
import {canParseDraftVisually, ProcessVisualDesigner} from '../components/process/designer/ProcessVisualDesigner'
import {useSyncNotify, useTianjiNotify, type NotifyLevel} from '../components/GlobalNotify'
import {gatewayAuth} from '../auth/gatewayAuth'
import {useAuth} from '../auth/AuthContext'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'
import {ProcessActivationPanel} from './ProcessActivationPanel'

const I18N = {
  'zh-CN': {
    denied: '当前身份不能访问此草稿。',
    pageTitle: '流程草稿编辑',
    editDraftAria: '编辑流程草稿',
    loadingDraft: '正在恢复已保存草稿',
    errForbiddenWrite: '当前无权执行此草稿写操作，或服务端尚未开启流程草稿写准入。',
    errTooLarge: '草稿内容超出服务端允许大小，请精简后重试。',
    errInvalidCommand: '草稿请求格式或版本参数无效，请检查字段后重试。',
    errNoCryptoCmd: '当前环境无法创建安全命令标识',
    cmdSave: '原暂存命令',
    cmdPublish: '原发布命令',
    cmdDiscard: '原放弃命令',
    msgRecoveredConfirmed: '{cmd}已确认，原结果修订 {resultRev}。当前稿为修订 {currentRev}。',
    msgCheckingOriginal: '{cmd}尚无可见回执，正在查询原命令。',
    msgStillUnconfirmed: '原命令仍待确认。查询结果没有提供匹配回执，请保留原命令并稍后查证。',
    msgQueryFailedUnconfirmed: '原命令仍待确认。当前查询失败，没有重放或修改原命令。',
    msgRestoredPending: '{cmd}仍待确认。已恢复服务器已保存稿，未重放本地正文。',
    errUnavailableDenied: '当前无法访问此草稿。',
    errUnavailableRead: '暂时无法读取草稿，请稍后重试。',
    errVerifyOwner: '无法验证草稿所属身份。',
    errSaveRecoveryPointer: '无法安全保存此命令的恢复引用，因此没有发送请求。',
    msgConflictReading: '服务端拒绝了此修订操作。正在读取当前服务器稿，您的本地编辑仍会保留。',
    msgConflictLoaded: '服务器当前为修订 {rev}。本地编辑仍保留，可明确查看并重载服务器稿。',
    msgConflictLoadFailed: '服务器拒绝了此修订操作，当前稿读取失败。本地编辑仍保留，可稍后重新读取。',
    msgUnknownOutcome: '{cmd}结果尚未确认。请查询原命令，或在原正文仍保留时使用同一命令重试。',
    msgSavedAhead: '原暂存命令已确认修订 {resultRev}，当前服务器稿为修订 {currentRev}。',
    msgSavedRev: '已暂存修订 {rev}。',
    errSaveOutOfBounds: '草稿内容或请求超出可暂存范围。请检查标题和原始文本。',
    errValidateConflict: '草稿修订已变化。请重新读取后再校验。',
    errValidateFailed: '暂时无法校验此已保存修订。',
    msgPublishedRev: '已发布修订 {rev}，发布版本 {version}。',
    msgDiscardedRev: '已放弃修订 {rev}，正在返回流程工作区。',
    errReloadServer: '暂时无法重新读取服务器稿。',
    msgReloadedRev: '已重载服务器修订 {rev}。',
    msgPublishTargetChanged: '发布目标、草稿修订或校验结果已变化。请重新校验并再次确认。',
    errPublishOwner: '无法验证草稿所属身份。没有发送发布请求。',
    errPublishCmdId: '当前环境无法创建发布命令标识。',
    msgDiscardRevChanged: '草稿修订已变化。请重新读取后再次确认放弃。',
    errDiscardOwner: '无法验证草稿所属身份。没有发送放弃请求。',
    errDiscardCmdId: '当前环境无法创建放弃命令标识。',
    presetOaTitle: '已载入 OA 审批分流模板',
    presetOpsTitle: '已载入生产告警诊断与处置模板',
    presetDesc: '已自动生成全局输入/输出结构、节点字段映射与排他网关条件，可直接暂存并校验。',
    pubDisabledDirty: '当前有未暂存修改，请先点击“暂存修订”保存后再校验并发布。',
    pubDisabledPending: '请先处理当前未决命令或重载最新服务器修订。',
    pubDisabledNeedValidate: '发布前请先点击“校验已保存修订”，确认当前已保存版本通过模型校验。',
    pubDisabledInvalid: '当前修订存在模型校验问题，请根据校验明细修正并重新暂存、校验后再发布。',
    pubDisabledNoVersion: '请在“发布版本号”输入版本号（如 v1.0.0 或 1.0.0）后点击发布。',
    pubDisabledBadVersion: '发布版本号格式无效（需以字母或数字开头，仅支持字母、数字、_、.、-）。',
    pubDisabledNoPerm: '当前身份暂无发布权限或正在执行请求。',
    notifyStorageTitle: '会话恢复存储受限',
    notifyStorageDesc: '浏览器无法安全保存恢复引用。草稿内容仍留在当前页面，写操作已停用。',
    notifyFormErrorTitle: '流程草稿操作失败',
    notifySuccessTitle: '操作成功',
    notifyWarnTitle: '请注意',
    notifyInfoTitle: '提示',
    btnCheckOriginal: '查询原命令',
    btnRetryOriginal: '用同一命令重试',
    btnReloadServerRev: '查看并重载服务器修订 {rev}',
    notifyValPassTitle: '模型校验通过',
    notifyValPassDesc: '当前已保存版本已通过校验（编译器 {compiler}），填写发布版本号后即可发布。',
    notifyValFailTitle: '模型校验发现需要修正的问题',
    notifyValFailDesc: '共发现 {count} 项校验问题，请查看下方校验问题明细修正后再暂存并校验。',
    statePublished: '已发布封存',
    stateDiscarded: '已放弃',
    stateEditing: '编辑中',
    btnBackList: '返回列表',
    titleTooltip: '流程名称与分类可在外部流程定义列表点击“编辑信息”调整',
    untitledProcess: '未命名流程',
    currentSavedRev: '当前为已保存修订',
    unsavedChangesTag: '尚有未暂存修改',
    metaPopoverTitle: '草稿技术元数据',
    metaDefKey: '定义标识：',
    metaBaseRelease: '来源发布版本：{version}',
    metaBaseNew: '新建草稿',
    metaDigest: '内容摘要：',
    metaAria: '草稿元数据',
    tabAria: '设计器视图切换',
    tabVisual: '图形化编排',
    tabDmn: 'DMN 决策表 ({count})',
    tabSource: '源码视图 (高级)',
    btnMinimalTemplate: '填充最小可发布模板',
    presetOaLabel: 'OA 审批分流示例模板',
    presetOpsLabel: '生产告警诊断与处置模板',
    morePresetsAria: '更多场景模板',
    dmnDefaultName: '业务决策表 {index}',
    btnNewDmn: '新建 DMN 决策表',
    btnAddBpmn: '添加 BPMN 模型',
    btnAddDmn: '添加 DMN 模型',
    btnSaving: '正在暂存',
    btnSaveRev: '暂存修订 {rev}',
    btnValidating: '正在校验',
    btnValidate: '校验已保存修订',
    releaseVersionAria: '发布版本号',
    releaseVersionPlaceholder: '发布版本号 (如 v1.0.0)',
    btnPublish: '发布已保存修订',
    btnValPass: '校验结果: 通过',
    btnValIssues: '校验问题 ({count})',
    btnPublishedActivation: '已发布 {version} · 生效管理',
    btnReloadServer: '重新读取服务器稿',
    btnDiscard: '放弃草稿',
    sealedHint: '此草稿已封存',
    draftBodyAria: '草稿正文',
    emptyDmn: '当前草稿尚未包含 DMN 决策表。点击右上方“新建 DMN 决策表”即可通过可视化表格配置业务规则。',
    dmnTableHeading: 'DMN 决策表 #{index}',
    btnRemoveDmn: '移除此决策表',
    emptySourceModels: '模型内容尚未设置。选择 BPMN 或 DMN 可创建模型草稿。',
    sourceModelHeading: '{type} 模型 {index}',
    btnRemoveModel: '移除模型 {index}',
    modelTypeLabel: '模型类型',
    modelTypeAria: '模型类型 {index}',
    modelKeyLabel: '模型定义键 {index}',
    modelXmlLabel: '{type} 模型 {index} XML',
    jsonSectionHeading: '输入、输出与节点配置 JSON',
    fieldInputSchema: '输入结构 JSON',
    fieldOutputSchema: '输出结构 JSON',
    fieldNodeBindings: '节点绑定 JSON',
    fieldEventRoutes: '事件路由 JSON',
    unsetField: '不设置{label}',
    valDockTitle: '已保存修订校验',
    valDockValid: '校验合法',
    valDockInvalid: '{count} 项待修正',
    valDockMeta: '修订 {rev} · 编译器 {compiler}',
    valDockDigest: ' · 来源摘要 {digest}…',
    valDockCloseAria: '收起校验面板',
    valPassedFallback: '当前修订已通过编译器校验。',
    valNodePrefix: ' · 节点 {nodeId}',
    pubDockAria: '已发布成果',
    pubDockTitle: '已发布成果与生效状态',
    pubDockRev: '已发布修订 {rev}',
    pubDockCloseAria: '收起生效面板',
    publishModalTitle: '确认发布固定修订',
    publishModalOk: '确认发布',
    publishModalCancel: '返回编辑',
    publishModalVersion: '发布版本：{version}',
    publishModalRev: '草稿修订：{rev}',
    publishModalDigest: '内容摘要：{sha}',
    discardModalTitle: '确认放弃此草稿',
    discardModalOk: '确认放弃',
    discardModalCancel: '继续编辑',
    discardModalBody: '只放弃当前编辑稿修订 {rev}。草稿来源发布和已发布版本不会改变。',
    discardModalDirtySuffix: ' 此页面未暂存的本地修改也会随本次放弃清除。',
    reloadModalTitle: '重载服务器修订',
    reloadModalOk: '用修订 {rev} 替换本地编辑',
    reloadModalCancel: '保留本地编辑',
    reloadModalBody: '当前服务器稿为修订 {rev}。重载会替换此页面中的未暂存标题与正文。',
    leaveModalTitle: '离开草稿编辑',
    leaveModalOk: '离开此页',
    leaveModalCancel: '留在此页',
    leaveModalBody: '此草稿存在未暂存修改或结果待确认。离开后，未暂存正文不会保存在浏览器中。',
  },
  'en-US': {
    denied: 'Current identity cannot access this draft.',
    pageTitle: 'Process Draft Editor',
    editDraftAria: 'Edit process draft',
    loadingDraft: 'Loading saved draft',
    errForbiddenWrite: 'Not authorized to modify this draft, or draft writes are not enabled on the server.',
    errTooLarge: 'Draft content exceeds the server size limit. Reduce content and retry.',
    errInvalidCommand: 'Invalid draft request format or version parameter. Check fields and retry.',
    errNoCryptoCmd: 'Unable to create a secure command ID in this environment',
    cmdSave: 'Original save command',
    cmdPublish: 'Original publish command',
    cmdDiscard: 'Original discard command',
    msgRecoveredConfirmed: '{cmd} confirmed (result revision {resultRev}). Current draft is at revision {currentRev}.',
    msgCheckingOriginal: '{cmd} has no visible receipt yet; verifying original command.',
    msgStillUnconfirmed: 'Original command is still unconfirmed. No matching receipt found; keep the command and verify later.',
    msgQueryFailedUnconfirmed: 'Original command is still unconfirmed. Lookup failed without replaying or altering the command.',
    msgRestoredPending: '{cmd} is still unconfirmed. Restored server saved draft without replaying local content.',
    errUnavailableDenied: 'Unable to access this draft.',
    errUnavailableRead: 'Temporarily unable to load draft. Please retry later.',
    errVerifyOwner: 'Unable to verify draft ownership.',
    errSaveRecoveryPointer: 'Unable to safely persist command recovery pointer; no request was sent.',
    msgConflictReading: 'Server rejected this revision update. Reading latest server draft; your local edits are preserved.',
    msgConflictLoaded: 'Server is at revision {rev}. Local edits are preserved; you can inspect and reload the server revision.',
    msgConflictLoadFailed: 'Server rejected this revision update and reloading failed. Local edits are preserved; retry later.',
    msgUnknownOutcome: '{cmd} outcome is unconfirmed. Verify the original command or retry while content is preserved.',
    msgSavedAhead: 'Original save confirmed at revision {resultRev}; current server draft is revision {currentRev}.',
    msgSavedRev: 'Saved revision {rev}.',
    errSaveOutOfBounds: 'Draft content or request exceeds saveable bounds. Check title and raw source.',
    errValidateConflict: 'Draft revision changed. Reload before validating.',
    errValidateFailed: 'Temporarily unable to validate this saved revision.',
    msgPublishedRev: 'Published revision {rev} as release {version}.',
    msgDiscardedRev: 'Discarded revision {rev}; returning to workspace.',
    errReloadServer: 'Temporarily unable to reload server draft.',
    msgReloadedRev: 'Reloaded server revision {rev}.',
    msgPublishTargetChanged: 'Release version, draft revision, or validation result changed. Re-validate and confirm again.',
    errPublishOwner: 'Unable to verify draft ownership; publish request was not sent.',
    errPublishCmdId: 'Unable to create a publish command ID in this environment.',
    msgDiscardRevChanged: 'Draft revision changed. Reload before confirming discard.',
    errDiscardOwner: 'Unable to verify draft ownership; discard request was not sent.',
    errDiscardCmdId: 'Unable to create a discard command ID in this environment.',
    presetOaTitle: 'Loaded OA Approval Routing Template',
    presetOpsTitle: 'Loaded Production Alert Diagnosis & Remediation Template',
    presetDesc: 'Generated global I/O schemas, node field mappings, and XOR conditions. Ready to save and validate.',
    pubDisabledDirty: 'Unsaved changes exist. Save the draft before validating and publishing.',
    pubDisabledPending: 'Resolve pending commands or reload the latest server revision first.',
    pubDisabledNeedValidate: 'Validate the saved revision before publishing.',
    pubDisabledInvalid: 'Current revision has validation issues. Fix them, save, and re-validate before publishing.',
    pubDisabledNoVersion: 'Enter a release version (e.g. v1.0.0 or 1.0.0) before publishing.',
    pubDisabledBadVersion: 'Invalid release version format (must start with letter/digit; allows letters, digits, _, ., -).',
    pubDisabledNoPerm: 'Missing publish permission or a request is already in progress.',
    notifyStorageTitle: 'Session Recovery Storage Restricted',
    notifyStorageDesc: 'Browser cannot safely persist recovery pointers. Draft content remains in page; write actions are disabled.',
    notifyFormErrorTitle: 'Draft Operation Failed',
    notifySuccessTitle: 'Success',
    notifyWarnTitle: 'Attention',
    notifyInfoTitle: 'Notice',
    btnCheckOriginal: 'Verify Original Command',
    btnRetryOriginal: 'Retry Same Command',
    btnReloadServerRev: 'Review & Reload Server Rev {rev}',
    notifyValPassTitle: 'Validation Passed',
    notifyValPassDesc: 'Saved revision passed validation (compiler {compiler}). Enter a release version to publish.',
    notifyValFailTitle: 'Validation Found Issues',
    notifyValFailDesc: 'Found {count} validation issue(s). Review details below, fix, save, and re-validate.',
    statePublished: 'Published',
    stateDiscarded: 'Discarded',
    stateEditing: 'Editing',
    btnBackList: 'Back to List',
    titleTooltip: 'Edit process name and category via "Edit Info" on the process definitions list',
    untitledProcess: 'Untitled Process',
    currentSavedRev: 'Saved Rev',
    unsavedChangesTag: 'Unsaved Changes',
    metaPopoverTitle: 'Draft Technical Metadata',
    metaDefKey: 'Definition Key: ',
    metaBaseRelease: 'Base Release: {version}',
    metaBaseNew: 'New Draft',
    metaDigest: 'Content Digest: ',
    metaAria: 'Draft metadata',
    tabAria: 'Designer view switch',
    tabVisual: 'Visual Designer',
    tabDmn: 'DMN Tables ({count})',
    tabSource: 'Source View (Advanced)',
    btnMinimalTemplate: 'Fill Minimal Publishable Template',
    presetOaLabel: 'OA Approval Routing Preset',
    presetOpsLabel: 'Ops Alert Diagnosis & Remediation Preset',
    morePresetsAria: 'More scenario presets',
    dmnDefaultName: 'Business Decision Table {index}',
    btnNewDmn: 'New DMN Table',
    btnAddBpmn: 'Add BPMN Model',
    btnAddDmn: 'Add DMN Model',
    btnSaving: 'Saving…',
    btnSaveRev: 'Save Rev {rev}',
    btnValidating: 'Validating…',
    btnValidate: 'Validate Saved Rev',
    releaseVersionAria: 'Release version',
    releaseVersionPlaceholder: 'Release version (e.g. v1.0.0)',
    btnPublish: 'Publish Saved Rev',
    btnValPass: 'Validation: Passed',
    btnValIssues: 'Validation Issues ({count})',
    btnPublishedActivation: 'Published {version} · Activation',
    btnReloadServer: 'Reload Server Draft',
    btnDiscard: 'Discard Draft',
    sealedHint: 'This draft is sealed',
    draftBodyAria: 'Draft content',
    emptyDmn: 'No DMN decision tables in this draft yet. Click "New DMN Table" above to configure business rules visually.',
    dmnTableHeading: 'DMN Decision Table #{index}',
    btnRemoveDmn: 'Remove Decision Table',
    emptySourceModels: 'No model sources configured. Add a BPMN or DMN model to start.',
    sourceModelHeading: '{type} Model {index}',
    btnRemoveModel: 'Remove Model {index}',
    modelTypeLabel: 'Model Type',
    modelTypeAria: 'Model Type {index}',
    modelKeyLabel: 'Model Definition Key {index}',
    modelXmlLabel: '{type} Model {index} XML',
    jsonSectionHeading: 'Input, Output & Node Configuration JSON',
    fieldInputSchema: 'Input Schema JSON',
    fieldOutputSchema: 'Output Schema JSON',
    fieldNodeBindings: 'Node Bindings JSON',
    fieldEventRoutes: 'Event Routes JSON',
    unsetField: 'Unset {label}',
    valDockTitle: 'Saved Revision Validation',
    valDockValid: 'Valid',
    valDockInvalid: '{count} issue(s) to fix',
    valDockMeta: 'Rev {rev} · Compiler {compiler}',
    valDockDigest: ' · Source Digest {digest}…',
    valDockCloseAria: 'Close validation panel',
    valPassedFallback: 'Current revision passed compiler validation.',
    valNodePrefix: ' · Node {nodeId}',
    pubDockAria: 'Published artifact',
    pubDockTitle: 'Published Release & Activation',
    pubDockRev: 'Published Rev {rev}',
    pubDockCloseAria: 'Close activation panel',
    publishModalTitle: 'Confirm Publish Pinned Revision',
    publishModalOk: 'Confirm Publish',
    publishModalCancel: 'Back to Editor',
    publishModalVersion: 'Release Version: {version}',
    publishModalRev: 'Draft Revision: {rev}',
    publishModalDigest: 'Content Digest: {sha}',
    discardModalTitle: 'Confirm Discard Draft',
    discardModalOk: 'Confirm Discard',
    discardModalCancel: 'Keep Editing',
    discardModalBody: 'Discards only editing revision {rev}. Source and published releases will not be affected.',
    discardModalDirtySuffix: ' Unsaved local changes on this page will also be cleared.',
    reloadModalTitle: 'Reload Server Revision',
    reloadModalOk: 'Replace Local Edits with Rev {rev}',
    reloadModalCancel: 'Keep Local Edits',
    reloadModalBody: 'Server is at revision {rev}. Reloading will replace unsaved title and content on this page.',
    leaveModalTitle: 'Leave Draft Editor',
    leaveModalOk: 'Leave Page',
    leaveModalCancel: 'Stay on Page',
    leaveModalBody: 'This draft has unsaved changes or pending confirmation. Unsaved content will not be kept in the browser after leaving.',
  },
} as const satisfies BilingualDictionary

const PAGE = 'tianji.page.processDraftEditor'
const SAVE_ACTION = 'tianji.button.processDraftEditor.save'
const VALIDATE_ACTION = 'tianji.button.processDraftEditor.validate'
const PUBLISH_ACTION = 'tianji.button.processDraftEditor.publish'
const DISCARD_ACTION = 'tianji.button.processDraftEditor.discard'
const RECOVERY_PREFIX = 'tianji.process-draft-editor.v1'
const COMMAND_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/
const SHA256 = /^[a-f0-9]{64}(?![\s\S])/
const KNOWN_CONFLICTS = new Set(['TIANJI_DRAFT_VERSION_CONFLICT', 'TIANJI_DRAFT_STATE_CONFLICT'])
const DEFINITE_MUTATION_REJECTIONS: Readonly<Partial<Record<number, string>>> = {
  400: 'TIANJI_INVALID_COMMAND',
  403: 'TIANJI_PERMISSION_DENIED',
  413: 'TIANJI_REQUEST_TOO_LARGE',
}
const EMPTY_OBJECT_SCHEMA_SOURCE = '{\n  "type": "object",\n  "properties": {},\n  "required": [],\n  "additionalProperties": false\n}'

type DraftI18nT = ReturnType<typeof useTianjiPageI18n<keyof typeof I18N['zh-CN']>>['t']

function definiteMutationError(failure: unknown, t: DraftI18nT): string | null {
  if (!(failure instanceof ApiError) || DEFINITE_MUTATION_REJECTIONS[failure.status] !== failure.code) return null
  if (failure.status === 403) return t('errForbiddenWrite')
  if (failure.status === 413) return t('errTooLarge')
  return t('errInvalidCommand')
}

function escapeXmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function minimalBpmnXml(definitionKey: string, title: string): string {
  const safeId = escapeXmlAttr(definitionKey)
  const safeName = escapeXmlAttr(title.trim() || definitionKey)
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" id="definitions" targetNamespace="https://stellar.egon.top/tianji/bpmn">',
    `  <process id="${safeId}" name="${safeName}" isExecutable="true">`,
    '    <startEvent id="start" name="开始"/>',
    '    <sequenceFlow id="flow_start_end" sourceRef="start" targetRef="end"/>',
    '    <endEvent id="end" name="结束"/>',
    '  </process>',
    '</definitions>',
  ].join('\n')
}

type Operation = 'SAVE' | 'PUBLISH' | 'DISCARD'
type RecoveryPointer = Readonly<{
  version: 1
  operation: Operation
  actorFingerprint: string
  tenantId: string
  draftId: string
  commandId: string
  expectedRevision: number
  expectedContentSha256: string
  releaseVersion: string | null
}>
type EditorBuffer = Readonly<{title: string; content: DraftContentVO}>
type EditorState = Readonly<{phase: 'loading'}>
  | Readonly<{phase: 'unavailable'; message: string}>
  | Readonly<{phase: 'loaded'; draft: ProcessDraftDTO}>
type MutationState = 'idle' | 'saving' | 'validating' | 'publishing' | 'discarding' | 'checking' | 'reading' | 'unknown'
type PendingBody = Readonly<{
  pointer: RecoveryPointer
  save?: SaveProcessDraftCommand
  publication?: PublishProcessDraftCommand
  discard?: Readonly<{commandId: string; expectedRevision: number}>
  bufferGeneration?: number
}>

const contentFields = [
  ['inputSchemaSource', 'fieldInputSchema'],
  ['outputSchemaSource', 'fieldOutputSchema'],
  ['nodeBindingsSource', 'fieldNodeBindings'],
  ['eventRoutesSource', 'fieldEventRoutes'],
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodePointer(value: unknown, tenantId: string, draftId: string, actorFingerprint: string): RecoveryPointer | null {
  if (!isRecord(value)) return null
  const fields = ['version', 'operation', 'actorFingerprint', 'tenantId', 'draftId', 'commandId',
    'expectedRevision', 'expectedContentSha256', 'releaseVersion']
  if (Object.keys(value).length !== fields.length || !fields.every(field => Object.hasOwn(value, field))
      || value.version !== 1 || !['SAVE', 'PUBLISH', 'DISCARD'].includes(String(value.operation))
      || value.actorFingerprint !== actorFingerprint || value.tenantId !== tenantId || value.draftId !== draftId
      || typeof value.commandId !== 'string' || !COMMAND_ID.test(value.commandId)
      || typeof value.expectedRevision !== 'number' || !Number.isSafeInteger(value.expectedRevision) || value.expectedRevision < 1
      || typeof value.expectedContentSha256 !== 'string' || !SHA256.test(value.expectedContentSha256)
      || !(value.releaseVersion === null || typeof value.releaseVersion === 'string' && isProcessReleaseVersion(value.releaseVersion))
      || (value.operation === 'PUBLISH') !== (value.releaseVersion !== null)) return null
  return value as RecoveryPointer
}

function recoveryKey(tenantId: string, draftId: string): string {
  return `${RECOVERY_PREFIX}:${encodeURIComponent(tenantId)}:${encodeURIComponent(draftId)}`
}

function randomCommandId(prefix: string, errMsg: string): string {
  if (!globalThis.crypto?.randomUUID) throw new Error(errMsg)
  return `${prefix}-${globalThis.crypto.randomUUID()}`
}

async function ownerFingerprint(issuer: string, subject: string): Promise<string> {
  const source = new TextEncoder().encode(JSON.stringify(['TIANJI_PROCESS_DRAFT_OWNER_V1', issuer, subject]))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', source)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function toBuffer(draft: ProcessDraftDTO): EditorBuffer {
  return {title: draft.title, content: {
    models: draft.content.models === null ? null : draft.content.models.map(model => ({...model})),
    inputSchemaSource: draft.content.inputSchemaSource,
    outputSchemaSource: draft.content.outputSchemaSource,
    nodeBindingsSource: draft.content.nodeBindingsSource,
    eventRoutesSource: draft.content.eventRoutesSource,
  }}
}

function bufferMatchesDraft(buffer: EditorBuffer, draft: ProcessDraftDTO): boolean {
  if (buffer.title !== draft.title) return false
  const left = buffer.content
  const right = draft.content
  if (left.inputSchemaSource !== right.inputSchemaSource || left.outputSchemaSource !== right.outputSchemaSource
      || left.nodeBindingsSource !== right.nodeBindingsSource || left.eventRoutesSource !== right.eventRoutesSource) return false
  if (left.models === null || right.models === null) return left.models === right.models
  return left.models.length === right.models.length && left.models.every((model, index) => {
    const other = right.models?.[index]
    return other !== undefined && model.type === other.type && model.definitionKey === other.definitionKey && model.xml === other.xml
  })
}

function commandReceiptMatches(receipt: DraftCommandReceiptDTO | null, pointer: RecoveryPointer): boolean {
  return receipt !== null && receipt.commandId === pointer.commandId && receipt.operation === pointer.operation
    && receipt.resultRevision === pointer.expectedRevision + 1
    && receipt.releaseVersion === pointer.releaseVersion
}

function commandLabel(operation: Operation, t: DraftI18nT): string {
  if (operation === 'SAVE') return t('cmdSave')
  if (operation === 'PUBLISH') return t('cmdPublish')
  return t('cmdDiscard')
}

export function ProcessDraftEditorPage() {
  const {draftId = ''} = useParams()
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processDraftEditor', I18N)
  if (status !== 'ready' || !authorization || !isCanonicalTenant(authorization.identity.tenantId)
      || !allows(PAGE) || authorization.binding.requestEpoch !== gatewayAuth.context.epoch) {
    return <Alert type="warning" showIcon title={t('denied')} />
  }
  const {identity, binding} = authorization
  const ownerKey = JSON.stringify([identity.issuer, identity.subject, identity.tenantId, binding.requestEpoch, draftId])
  return <DraftEditor key={ownerKey} draftId={draftId} tenantId={identity.tenantId} issuer={identity.issuer}
    subject={identity.subject} epoch={binding.requestEpoch} />
}

function DraftEditor({draftId, tenantId, issuer, subject, epoch}: {
  draftId: string
  tenantId: string
  issuer: string
  subject: string
  epoch: number
}) {
  const {embedded, activeTabKey} = useEmbeddedWorkbench()
  const {allows} = useAuth()
  const {locale, t} = useTianjiPageI18n('processDraftEditor', I18N)
  const tRef = useRef(t)
  useLayoutEffect(() => { tRef.current = t }, [t])
  const navigate = useNavigate()
  const currentAllows = useRef(allows)
  const request = useRef<AbortController | null>(null)
  const alive = useRef(false)
  const inFlight = useRef(false)
  const allowNextNavigation = useRef(false)
  const sequence = useRef(0)
  const bufferGeneration = useRef(0)
  const savedRef = useRef<ProcessDraftDTO | undefined>(undefined)
  const pointerRef = useRef<RecoveryPointer | undefined>(undefined)
  const pendingBodyRef = useRef<PendingBody | undefined>(undefined)
  const [editorState, setEditorState] = useState<EditorState>({phase: 'loading'})
  const [buffer, setBuffer] = useState<EditorBuffer>()
  const [mutationState, setMutationState] = useState<MutationState>('idle')
  const [pending, setPending] = useState<RecoveryPointer>()
  const [validation, setValidation] = useState<DraftValidationResultDTO | undefined>(undefined)
  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(undefined)
  const [message, setMessage] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | undefined>(undefined)
  const [storageError, setStorageError] = useState(false)
  const [requiresReload, setRequiresReload] = useState(false)
  const [serverRevision, setServerRevision] = useState<ProcessDraftDTO | undefined>(undefined)
  const [reloadOpen, setReloadOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [releaseVersion, setReleaseVersion] = useState('')
  const [fingerprint, setFingerprint] = useState<string | undefined>(undefined)
  const [pendingBodyAvailable, setPendingBodyAvailable] = useState(false)
  const [publishConfirmation, setPublishConfirmation] = useState<Readonly<{
    releaseVersion: string; expectedRevision: number; expectedContentSha256: string
  }> | undefined>(undefined)
  const [discardConfirmation, setDiscardConfirmation] = useState<Readonly<{
    expectedRevision: number; expectedContentSha256: string
  }> | undefined>(undefined)
  const [designTab, setDesignTab] = useState<'visual' | 'dmn' | 'source'>('visual')
  const [taxonomyTree, setTaxonomyTree] = useState<ProcessTaxonomyTreeDTO>()
  const [groupModal, setGroupModal] = useState<Readonly<{mode: 'create'} | {mode: 'edit'; group: ProcessGroupDTO}> | null>(null)
  const [typeModal, setTypeModal] = useState<Readonly<{mode: 'create'; group: ProcessGroupDTO} | {mode: 'edit'; group: ProcessGroupDTO; item: ProcessTypeDTO}> | null>(null)
  const [bindModal, setBindModal] = useState<Readonly<{definitionKey: string; groupCode: string; typeCode: string}> | null>(null)
  const [validationDrawerOpen, setValidationDrawerOpen] = useState(false)
  const [publicationDrawerOpen, setPublicationDrawerOpen] = useState(false)
  const [notify, notifyHolder] = useTianjiNotify()
  const preparing = useRef(false)

  const currentDraft = editorState.phase === 'loaded' ? editorState.draft : undefined
  const draftBuffer = buffer
  const contentEditable = currentDraft?.state === 'EDITING'
    && pending?.operation !== 'PUBLISH' && pending?.operation !== 'DISCARD'
  const dirty = currentDraft !== undefined && draftBuffer !== undefined && !bufferMatchesDraft(draftBuffer, currentDraft)
  const canLeave = dirty || pending !== undefined
  useWorkbenchLeaveGuard(activeTabKey ?? `tianji:draft:${draftId}`, {
    dirty,
    pendingMutation: pending !== undefined
      || mutationState === 'saving'
      || mutationState === 'publishing'
      || mutationState === 'discarding',
  })
  const blocker = useBlocker(({currentLocation, nextLocation}) => alive.current
    && gatewayAuth.context.epoch === epoch && !allowNextNavigation.current && canLeave
    && currentLocation.pathname !== nextLocation.pathname)
  useBeforeUnload(event => {
    if (!alive.current || gatewayAuth.context.epoch !== epoch || !canLeave) return
    event.preventDefault()
    event.returnValue = ''
  })

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])

  const isCurrent = useCallback((controller?: AbortController, serial?: number) => alive.current
    && gatewayAuth.context.epoch === epoch && currentAllows.current(PAGE)
    && (controller === undefined || !controller.signal.aborted)
    && (serial === undefined || sequence.current === serial), [epoch])

  useLayoutEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      sequence.current += 1
      request.current?.abort()
      request.current = null
      inFlight.current = false
    }
  }, [])

  const setDraft = useCallback((draft: ProcessDraftDTO) => {
    savedRef.current = draft
    setEditorState({phase: 'loaded', draft})
  }, [])

  const clearPointer = useCallback((pointer: RecoveryPointer) => {
    try {
      const key = recoveryKey(tenantId, draftId)
      const decoded = decodePointer(JSON.parse(sessionStorage.getItem(key) ?? 'null'), tenantId, draftId, pointer.actorFingerprint)
      if (decoded?.commandId === pointer.commandId) sessionStorage.removeItem(key)
    } catch {
      setStorageError(true)
    }
    if (pointerRef.current?.commandId === pointer.commandId) pointerRef.current = undefined
    if (pendingBodyRef.current?.pointer.commandId === pointer.commandId) {
      pendingBodyRef.current = undefined
      setPendingBodyAvailable(false)
    }
    setPending(current => current?.commandId === pointer.commandId ? undefined : current)
  }, [draftId, tenantId])

  const applyCurrentDraft = useCallback((draft: ProcessDraftDTO) => {
    setDraft(draft)
    setBuffer(toBuffer(draft))
    setDesignTab(canParseDraftVisually(draft.content, draft.definitionKey, draft.title) ? 'visual' : 'source')
    bufferGeneration.current += 1
    setValidation(undefined)
  }, [setDraft])

  const confirmRecoveredOperation = useCallback((draft: ProcessDraftDTO, pointer: RecoveryPointer): boolean => {
    const receipt = draft.commandReceipt
    if (receipt === null || !commandReceiptMatches(receipt, pointer)) return false
    if (pointer.operation === 'PUBLISH' && (!draft.publication
        || draft.publication.commandId !== pointer.commandId || draft.publication.releaseVersion !== pointer.releaseVersion)) return false
    clearPointer(pointer)
    setMutationState('idle')
    setMessage(tRef.current('msgRecoveredConfirmed', {
      cmd: commandLabel(pointer.operation, tRef.current),
      resultRev: receipt.resultRevision,
      currentRev: draft.revision,
    }))
    if (pointer.operation === 'DISCARD' && draft.state === 'DISCARDED') {
      allowNextNavigation.current = true
      navigate('/process-definitions')
    }
    return true
  }, [clearPointer, navigate])

  const recoverOperation = useCallback(async (pointer: RecoveryPointer, applyToCurrent = true) => {
    const generationBeforeLookup = bufferGeneration.current
    const wasClean = !!savedRef.current && !!draftBuffer && !dirty
    const bodyBeforeLookup = pendingBodyRef.current
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    const serial = ++sequence.current
    setMutationState('checking')
    setMessage(tRef.current('msgCheckingOriginal', {cmd: commandLabel(pointer.operation, tRef.current)}))
    try {
      const draft = await processDraftsApi.get(tenantId, draftId, pointer.commandId, controller.signal)
      if (!isCurrent(controller, serial)) return
      setDraft(draft)
      const matched = commandReceiptMatches(draft.commandReceipt, pointer)
        && (pointer.operation !== 'PUBLISH' || draft.publication?.commandId === pointer.commandId
          && draft.publication.releaseVersion === pointer.releaseVersion)
      const confirmed = confirmRecoveredOperation(draft, pointer)
      if (!confirmed) {
        setMutationState('unknown')
        setMessage(tRef.current('msgStillUnconfirmed'))
      } else if (matched && (applyToCurrent || wasClean) && generationBeforeLookup === bufferGeneration.current
          && (bodyBeforeLookup?.bufferGeneration === undefined
            || bodyBeforeLookup.bufferGeneration === generationBeforeLookup)) {
        setBuffer(toBuffer(draft))
      }
    } catch {
      if (!isCurrent(controller, serial)) return
      setMutationState('unknown')
      setMessage(tRef.current('msgQueryFailedUnconfirmed'))
    } finally {
      if (request.current === controller) request.current = null
    }
  }, [confirmRecoveredOperation, dirty, draftBuffer, draftId, isCurrent, setDraft, tenantId])

  useEffect(() => {
    let active = true
    void ownerFingerprint(issuer, subject).then(fingerprint => {
      if (!active || !isCurrent()) return
      setFingerprint(fingerprint)
      let savedPointer: RecoveryPointer | null = null
      try {
        const key = recoveryKey(tenantId, draftId)
        const stored = sessionStorage.getItem(key)
        if (stored !== null) {
          savedPointer = decodePointer(JSON.parse(stored) as unknown, tenantId, draftId, fingerprint)
          if (!savedPointer) sessionStorage.removeItem(key)
        }
      } catch {
        setStorageError(true)
      }
      if (savedPointer) {
        pointerRef.current = savedPointer
        setPending(savedPointer)
      }
      const controller = new AbortController()
      request.current = controller
      const serial = ++sequence.current
      void processDraftsApi.get(tenantId, draftId, savedPointer?.commandId, controller.signal).then(draft => {
        if (!active || !isCurrent(controller, serial)) return
        setDraft(draft)
        setBuffer(toBuffer(draft))
        setDesignTab(canParseDraftVisually(draft.content, draft.definitionKey, draft.title) ? 'visual' : 'source')
        bufferGeneration.current += 1
        if (savedPointer) {
          if (confirmRecoveredOperation(draft, savedPointer)) return
          setMutationState('unknown')
          setMessage(tRef.current('msgRestoredPending', {cmd: commandLabel(savedPointer.operation, tRef.current)}))
        }
      }).catch(failure => {
        if (!active || !isCurrent(controller, serial)) return
        const denied = failure instanceof ApiError && [401, 403, 404].includes(failure.status)
        setEditorState({phase: 'unavailable', message: denied
          ? tRef.current('errUnavailableDenied') : tRef.current('errUnavailableRead')})
      }).finally(() => {
        if (request.current === controller) request.current = null
      })
    }).catch(() => {
      if (active && isCurrent()) setEditorState({phase: 'unavailable', message: tRef.current('errVerifyOwner')})
    })
    return () => { active = false }
  }, [confirmRecoveredOperation, draftId, isCurrent, issuer, setDraft, subject, tenantId])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    void processTaxonomyApi.tree(tenantId, controller.signal).then(result => {
      if (active && isCurrent()) setTaxonomyTree(result)
    }).catch(() => {
      // Fallback classification display when taxonomy endpoint is unreachable or unmocked.
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [isCurrent, tenantId])

  const reloadTaxonomy = useCallback(() => {
    void processTaxonomyApi.tree(tenantId).then(result => {
      if (isCurrent()) setTaxonomyTree(result)
    }).catch(() => {})
  }, [isCurrent, tenantId])

  const availableGroups = useMemo(() => buildFallbackGroups(taxonomyTree, locale), [locale, taxonomyTree])

  const writePointer = useCallback((pointer: RecoveryPointer) => {
    try {
      sessionStorage.setItem(recoveryKey(tenantId, draftId), JSON.stringify(pointer))
      pointerRef.current = pointer
      setPending(pointer)
      return true
    } catch {
      setStorageError(true)
      setFormError(tRef.current('errSaveRecoveryPointer'))
      return false
    }
  }, [draftId, tenantId])

  const beginRequest = useCallback(() => {
    if (inFlight.current) return undefined
    inFlight.current = true
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    return controller
  }, [])

  const endRequest = useCallback((controller: AbortController) => {
    if (request.current === controller) request.current = null
    inFlight.current = false
  }, [])

  const clearIntentAndMessage = useCallback((pointer: RecoveryPointer) => {
    clearPointer(pointer)
    setMutationState('idle')
    setMessage(undefined)
  }, [clearPointer])

  const refreshAfterConflict = useCallback(async (pointer: RecoveryPointer, controller: AbortController) => {
    clearIntentAndMessage(pointer)
    setValidation(undefined)
    setRequiresReload(true)
    setMutationState('reading')
    setMessage(tRef.current('msgConflictReading'))
    try {
      const latest = await processDraftsApi.get(tenantId, draftId, undefined, controller.signal)
      if (!isCurrent(controller)) return
      setServerRevision(latest)
      setMessage(tRef.current('msgConflictLoaded', {rev: latest.revision}))
    } catch {
      if (isCurrent(controller)) setMessage(tRef.current('msgConflictLoadFailed'))
    } finally {
      if (isCurrent(controller)) setMutationState('idle')
    }
  }, [clearIntentAndMessage, draftId, isCurrent, tenantId])

  const handleUnknown = useCallback(async (pointer: RecoveryPointer) => {
    setMutationState('unknown')
    setMessage(tRef.current('msgUnknownOutcome', {cmd: commandLabel(pointer.operation, tRef.current)}))
    await recoverOperation(pointer, false)
  }, [recoverOperation])

  const sendSave = useCallback(async (pendingSave: PendingBody, alreadyStored = false) => {
    const body = pendingSave.save
    if (!body || !isCurrent() || inFlight.current || !currentAllows.current(SAVE_ACTION)) return
    const controller = beginRequest()
    if (!controller) return
    const pointer = pendingSave.pointer
    if (!alreadyStored && !writePointer(pointer)) {
      endRequest(controller)
      return
    }
    pendingBodyRef.current = pendingSave
    setPendingBodyAvailable(true)
    setMutationState('saving')
    setFormError(undefined)
    setMessage(undefined)
    try {
      const result = await processDraftsApi.save(tenantId, draftId, body, controller.signal)
      if (!isCurrent(controller)) return
      const current = savedRef.current
      if (!current) return
      let next = current
      if (current.revision === body.expectedRevision) {
        next = {...current, title: body.title, content: body.content,
          revision: result.revision, contentSha256: result.contentSha256, updatedAt: result.updatedAt,
          lastCommandId: result.commandId, state: result.state, commandReceipt: null}
        setDraft(next)
      }
      setValidation(undefined)
      if (bufferGeneration.current === pendingSave.bufferGeneration) setBuffer(toBuffer(next))
      clearPointer(pointer)
      setMutationState('idle')
      setMessage(current.revision > result.revision
        ? tRef.current('msgSavedAhead', {resultRev: result.revision, currentRev: current.revision})
        : tRef.current('msgSavedRev', {rev: result.revision}))
    } catch (failure) {
      if (!isCurrent(controller)) return
      const definiteError = definiteMutationError(failure, tRef.current)
      if (definiteError !== null) {
        clearIntentAndMessage(pointer)
        setFormError(definiteError)
      } else if (failure instanceof ApiError && failure.status === 409 && KNOWN_CONFLICTS.has(failure.code)) {
        await refreshAfterConflict(pointer, controller)
      } else {
        await handleUnknown(pointer)
      }
    } finally {
      endRequest(controller)
    }
  }, [beginRequest, clearIntentAndMessage, clearPointer, draftId, endRequest, handleUnknown, isCurrent, refreshAfterConflict,
    setDraft, tenantId, writePointer])

  const saveBuffer = useCallback(() => {
    const current = savedRef.current
    const currentBuffer = draftBuffer
    if (!current || !currentBuffer || !fingerprint || !currentAllows.current(SAVE_ACTION)
        || !current.availableActions.includes('SAVE') || current.state !== 'EDITING'
        || inFlight.current || preparing.current || pending || pointerRef.current || requiresReload || storageError) return
    preparing.current = true
    const capturedGeneration = bufferGeneration.current
    const effectiveContent: DraftContentVO = designTab === 'visual' && currentBuffer.content.models === null
      ? {
        models: [{type: 'BPMN', definitionKey: current.definitionKey, xml: minimalBpmnXml(current.definitionKey, currentBuffer.title)}],
        inputSchemaSource: currentBuffer.content.inputSchemaSource?.trim() ? currentBuffer.content.inputSchemaSource : EMPTY_OBJECT_SCHEMA_SOURCE,
        outputSchemaSource: currentBuffer.content.outputSchemaSource?.trim() ? currentBuffer.content.outputSchemaSource : EMPTY_OBJECT_SCHEMA_SOURCE,
        nodeBindingsSource: currentBuffer.content.nodeBindingsSource?.trim() ? currentBuffer.content.nodeBindingsSource : '[]',
        eventRoutesSource: currentBuffer.content.eventRoutesSource?.trim() ? currentBuffer.content.eventRoutesSource : '[]',
      }
      : currentBuffer.content
    let prepared: PreparedDraftSave
    try {
      const command: SaveProcessDraftCommand = {
        commandId: randomCommandId('draft-save', tRef.current('errNoCryptoCmd')), expectedRevision: current.revision,
        title: currentBuffer.title, content: effectiveContent,
      }
      prepared = prepareDraftSave(draftId, command)
    } catch {
      preparing.current = false
      setFormError(tRef.current('errSaveOutOfBounds'))
      return
    }
    setFormError(undefined)
    const pointer: RecoveryPointer = {
      version: 1, operation: 'SAVE', actorFingerprint: fingerprint, tenantId, draftId,
      commandId: prepared.body.commandId, expectedRevision: current.revision,
      expectedContentSha256: current.contentSha256, releaseVersion: null,
    }
    const captured: PendingBody = {pointer, save: prepared.body, bufferGeneration: capturedGeneration}
    preparing.current = false
    if (!isCurrent() || !currentAllows.current(SAVE_ACTION)) return
    void sendSave(captured)
  }, [designTab, draftBuffer, draftId, fingerprint, isCurrent, pending, requiresReload, sendSave, storageError, tenantId])

  const startValidation = useCallback(async () => {
    const current = savedRef.current
    if (!current || !currentAllows.current(VALIDATE_ACTION) || !current.availableActions.includes('VALIDATE')
        || current.state === 'DISCARDED' || dirty || inFlight.current || pending || pointerRef.current || requiresReload) return
    const controller = beginRequest()
    if (!controller) return
    const serial = ++sequence.current
    const generationAtStart = bufferGeneration.current
    setMutationState('validating')
    setFormError(undefined)
    setMessage(undefined)
    try {
      const result = await processDraftsApi.validate(tenantId,
        {draftId, expectedRevision: current.revision, expectedContentSha256: current.contentSha256}, controller.signal)
      if (!isCurrent(controller, serial)) return
      const latest = savedRef.current
      if (!latest || latest.revision !== result.revision || latest.contentSha256 !== result.contentSha256
          || generationAtStart !== bufferGeneration.current) return
      setValidation(result)
      setSelectedNodeId(undefined)
      setMessage(undefined)
      setValidationDrawerOpen(true)
    } catch (failure) {
      if (!isCurrent(controller, serial)) return
      setFormError(failure instanceof ApiError && failure.status === 409
        ? tRef.current('errValidateConflict') : tRef.current('errValidateFailed'))
    } finally {
      endRequest(controller)
      if (isCurrent()) setMutationState('idle')
    }
  }, [beginRequest, dirty, draftId, endRequest, isCurrent, pending, requiresReload, tenantId])

  const sendPublication = useCallback(async (pendingPublication: PendingBody, alreadyStored = false) => {
    if (!pendingPublication.publication || !isCurrent() || inFlight.current
        || !currentAllows.current(PUBLISH_ACTION)) return
    const current = savedRef.current
    const result = validation
    const command = pendingPublication.publication
    const pointer = pendingPublication.pointer
    const replayingOriginal = alreadyStored && pointerRef.current?.commandId === pointer.commandId
    if (!current || (!replayingOriginal && (pointerRef.current || pending || requiresReload))) return
    if (!replayingOriginal && (!result?.valid || dirty || !current.availableActions.includes('PUBLISH')
        || current.state !== 'EDITING' || command.expectedRevision !== current.revision
        || command.expectedContentSha256 !== current.contentSha256 || result.revision !== current.revision
        || result.contentSha256 !== current.contentSha256)) return
    const controller = beginRequest()
    if (!controller) return
    if (!alreadyStored && !writePointer(pointer)) {
      endRequest(controller)
      return
    }
    pendingBodyRef.current = pendingPublication
    setPendingBodyAvailable(true)
    setPublishOpen(false)
    setMutationState('publishing')
    setFormError(undefined)
    try {
      const outcome = await processDraftsApi.publish(tenantId, command, controller.signal)
      if (!isCurrent(controller)) return
      const sealed: ProcessDraftDTO = {...current, state: 'PUBLISHED', revision: outcome.draftRevision,
        publishedReleaseVersion: outcome.releaseVersion, updatedAt: outcome.publishedAt,
        lastCommandId: outcome.commandId, publication: outcome, availableActions: ['VALIDATE'], commandReceipt: null}
      setDraft(sealed)
      savedRef.current = sealed
      clearPointer(pointer)
      setMutationState('idle')
      setMessage(tRef.current('msgPublishedRev', {rev: outcome.publishedRevision, version: outcome.releaseVersion}))
      setPublicationDrawerOpen(true)
    } catch (failure) {
      if (!isCurrent(controller)) return
      const definiteError = definiteMutationError(failure, tRef.current)
      if (definiteError !== null) {
        clearIntentAndMessage(pointer)
        setFormError(definiteError)
      } else if (failure instanceof ApiError && failure.status === 409 && KNOWN_CONFLICTS.has(failure.code)) {
        await refreshAfterConflict(pointer, controller)
      } else {
        await handleUnknown(pointer)
      }
    } finally {
      endRequest(controller)
    }
  }, [beginRequest, clearIntentAndMessage, clearPointer, dirty, endRequest, handleUnknown, isCurrent, refreshAfterConflict,
    pending, requiresReload, setDraft, tenantId, validation, writePointer])

  const sendDiscard = useCallback(async (pendingDiscard: PendingBody, alreadyStored = false) => {
    if (!pendingDiscard.discard || !isCurrent() || inFlight.current || !currentAllows.current(DISCARD_ACTION)) return
    const current = savedRef.current
    const command = pendingDiscard.discard
    const pointer = pendingDiscard.pointer
    const replayingOriginal = alreadyStored && pointerRef.current?.commandId === pointer.commandId
    if (!current || (!replayingOriginal && (pointerRef.current || pending || requiresReload))) return
    if (!replayingOriginal && (current.state !== 'EDITING' || !current.availableActions.includes('DISCARD')
        || command.expectedRevision !== current.revision || pointer.expectedContentSha256 !== current.contentSha256)) return
    const controller = beginRequest()
    if (!controller) return
    if (!alreadyStored && !writePointer(pointer)) {
      endRequest(controller)
      return
    }
    pendingBodyRef.current = pendingDiscard
    setPendingBodyAvailable(true)
    setDiscardOpen(false)
    setMutationState('discarding')
    setFormError(undefined)
    try {
      const result = await processDraftsApi.discard(tenantId, draftId, command, controller.signal)
      if (!isCurrent(controller)) return
      const closed: ProcessDraftDTO = {...current, state: 'DISCARDED', revision: result.revision,
        contentSha256: result.contentSha256, updatedAt: result.updatedAt, lastCommandId: result.commandId,
        publication: null, publishedReleaseVersion: null, availableActions: [], commandReceipt: null}
      setDraft(closed)
      savedRef.current = closed
      clearPointer(pointer)
      setMutationState('idle')
      setMessage(tRef.current('msgDiscardedRev', {rev: result.revision}))
      allowNextNavigation.current = true
      navigate('/process-definitions')
    } catch (failure) {
      if (!isCurrent(controller)) return
      const definiteError = definiteMutationError(failure, tRef.current)
      if (definiteError !== null) {
        clearIntentAndMessage(pointer)
        setFormError(definiteError)
      } else if (failure instanceof ApiError && failure.status === 409 && KNOWN_CONFLICTS.has(failure.code)) {
        await refreshAfterConflict(pointer, controller)
      } else {
        await handleUnknown(pointer)
      }
    } finally {
      endRequest(controller)
    }
  }, [beginRequest, clearIntentAndMessage, clearPointer, draftId, endRequest, handleUnknown, isCurrent, navigate, pending,
    refreshAfterConflict, requiresReload, setDraft, tenantId, writePointer])

  const retryOriginal = () => {
    const body = pendingBodyRef.current
    const pointer = pending ?? pointerRef.current
    if (!pointer || inFlight.current || preparing.current) return
    if (body?.pointer.commandId === pointer.commandId && body.save) void sendSave(body, true)
    else if (body?.pointer.commandId === pointer.commandId && body.publication) void sendPublication(body, true)
    else if (body?.pointer.commandId === pointer.commandId && body.discard) void sendDiscard(body, true)
    else if (pointer.operation === 'PUBLISH' && pointer.releaseVersion) {
      void sendPublication({pointer, publication: {draftId, expectedRevision: pointer.expectedRevision,
        expectedContentSha256: pointer.expectedContentSha256, releaseVersion: pointer.releaseVersion,
        commandId: pointer.commandId}}, true)
    } else if (pointer.operation === 'DISCARD') {
      void sendDiscard({pointer, discard: {commandId: pointer.commandId, expectedRevision: pointer.expectedRevision}}, true)
    }
  }

  const checkOriginal = () => {
    const pointer = pointerRef.current
    if (!pointer || inFlight.current || preparing.current) return
    void recoverOperation(pointer)
  }

  const queryCurrent = async () => {
    if (!isCurrent() || pointerRef.current || serverRevision || dirty && !requiresReload) return
    const controller = beginRequest()
    if (!controller) return
    const generationAtStart = bufferGeneration.current
    setMutationState('reading')
    setFormError(undefined)
    try {
      const latest = await processDraftsApi.get(tenantId, draftId, undefined, controller.signal)
      if (!isCurrent(controller)) return
      if (requiresReload || generationAtStart !== bufferGeneration.current) {
        setRequiresReload(true)
        setServerRevision(latest)
        setMessage(t('msgConflictLoaded', {rev: latest.revision}))
      } else {
        applyCurrentDraft(latest)
        setMessage(undefined)
      }
    } catch (failure) {
      if (!isCurrent(controller)) return
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) {
        savedRef.current = undefined
        setBuffer(undefined)
        setValidation(undefined)
        setEditorState({phase: 'unavailable', message: t('errUnavailableDenied')})
      } else {
        setFormError(t('errReloadServer'))
      }
    } finally {
      endRequest(controller)
      if (isCurrent(controller)) setMutationState('idle')
    }
  }

  const confirmReload = () => {
    if (!serverRevision || !isCurrent()) return
    applyCurrentDraft(serverRevision)
    setReloadOpen(false)
    setMessage(t('msgReloadedRev', {rev: serverRevision.revision}))
    setRequiresReload(false)
    setServerRevision(undefined)
  }

  const updateBuffer = (update: (current: EditorBuffer) => EditorBuffer) => {
    bufferGeneration.current += 1
    setFormError(undefined)
    setValidation(undefined)
    setBuffer(current => {
      if (!current) return current
      return update(current)
    })
  }

  const changeContent = (update: (current: DraftContentVO) => DraftContentVO) => {
    updateBuffer(current => ({...current, content: update(current.content)}))
  }

  const fillMinimalTemplate = () => {
    if (!currentDraft || !draftBuffer) return
    changeContent(source => {
      const hasModels = source.models !== null && source.models.length > 0
      const nextModels = hasModels
        ? source.models.map((row, idx) => idx === 0 && row.type === 'BPMN' && !row.definitionKey.trim() && !row.xml.trim()
          ? {type: 'BPMN' as const, definitionKey: currentDraft.definitionKey, xml: minimalBpmnXml(currentDraft.definitionKey, draftBuffer.title)}
          : row)
        : [{type: 'BPMN' as const, definitionKey: currentDraft.definitionKey, xml: minimalBpmnXml(currentDraft.definitionKey, draftBuffer.title)}]
      return {
        models: nextModels,
        inputSchemaSource: source.inputSchemaSource?.trim() ? source.inputSchemaSource : EMPTY_OBJECT_SCHEMA_SOURCE,
        outputSchemaSource: source.outputSchemaSource?.trim() ? source.outputSchemaSource : EMPTY_OBJECT_SCHEMA_SOURCE,
        nodeBindingsSource: source.nodeBindingsSource?.trim() ? source.nodeBindingsSource : '[]',
        eventRoutesSource: source.eventRoutesSource?.trim() ? source.eventRoutesSource : '[]',
      }
    })
  }

  const canSave = !!currentDraft && currentDraft.state === 'EDITING' && currentDraft.availableActions.includes('SAVE')
    && allows(SAVE_ACTION) && !storageError && !pending && !requiresReload && mutationState === 'idle' && dirty
  const canValidate = !!currentDraft && currentDraft.state !== 'DISCARDED' && currentDraft.availableActions.includes('VALIDATE')
    && allows(VALIDATE_ACTION) && !dirty && !pending && !requiresReload && mutationState === 'idle'
  const canPublish = !!currentDraft && currentDraft.state === 'EDITING' && currentDraft.availableActions.includes('PUBLISH')
    && allows(PUBLISH_ACTION) && !dirty && validation?.valid === true
    && validation.revision === currentDraft.revision && validation.contentSha256 === currentDraft.contentSha256
    && !pending && !requiresReload && mutationState === 'idle'
    && isProcessReleaseVersion(releaseVersion)
  const canDiscard = !!currentDraft && currentDraft.state === 'EDITING' && currentDraft.availableActions.includes('DISCARD')
    && allows(DISCARD_ACTION) && !pending && !requiresReload && mutationState === 'idle'

  const openPublishConfirmation = () => {
    const current = savedRef.current
    if (!current || !canPublish) return
    setPublishConfirmation({releaseVersion, expectedRevision: current.revision,
      expectedContentSha256: current.contentSha256})
    setPublishOpen(true)
  }

  const confirmPublish = () => {
    const current = savedRef.current
    const confirmation = publishConfirmation
    if (!current || !confirmation || !isCurrent() || !currentAllows.current(PUBLISH_ACTION)
        || !current.availableActions.includes('PUBLISH') || current.state !== 'EDITING'
        || dirty || !validation?.valid || validation.revision !== confirmation.expectedRevision
        || validation.contentSha256 !== confirmation.expectedContentSha256
        || current.revision !== confirmation.expectedRevision || current.contentSha256 !== confirmation.expectedContentSha256
        || releaseVersion !== confirmation.releaseVersion || !isProcessReleaseVersion(confirmation.releaseVersion)
        || inFlight.current || preparing.current || pointerRef.current || requiresReload) {
      setPublishOpen(false)
      setMessage(t('msgPublishTargetChanged'))
      return
    }
    if (!fingerprint) {
      setFormError(t('errPublishOwner'))
      return
    }
    let commandId: string
    try {
      commandId = randomCommandId('draft-publish', t('errNoCryptoCmd'))
    } catch {
      setFormError(t('errPublishCmdId'))
      return
    }
    const command: PublishProcessDraftCommand = {
      draftId, expectedRevision: confirmation.expectedRevision,
      expectedContentSha256: confirmation.expectedContentSha256,
      releaseVersion: confirmation.releaseVersion, commandId,
    }
    const pointer: RecoveryPointer = {version: 1, operation: 'PUBLISH', actorFingerprint: fingerprint,
      tenantId, draftId, commandId, expectedRevision: command.expectedRevision,
      expectedContentSha256: command.expectedContentSha256, releaseVersion: command.releaseVersion}
    void sendPublication({pointer, publication: command})
  }

  const openDiscardConfirmation = () => {
    const current = savedRef.current
    if (!current || !canDiscard) return
    setDiscardConfirmation({expectedRevision: current.revision, expectedContentSha256: current.contentSha256})
    setDiscardOpen(true)
  }

  const confirmDiscard = () => {
    const current = savedRef.current
    const confirmation = discardConfirmation
    if (!current || !confirmation || !isCurrent() || !currentAllows.current(DISCARD_ACTION)
        || !current.availableActions.includes('DISCARD') || current.state !== 'EDITING'
        || current.revision !== confirmation.expectedRevision || current.contentSha256 !== confirmation.expectedContentSha256
        || inFlight.current || preparing.current || pointerRef.current || requiresReload) {
      setDiscardOpen(false)
      setMessage(t('msgDiscardRevChanged'))
      return
    }
    if (!fingerprint) {
      setFormError(t('errDiscardOwner'))
      return
    }
    let commandId: string
    try {
      commandId = randomCommandId('draft-discard', t('errNoCryptoCmd'))
    } catch {
      setFormError(t('errDiscardCmdId'))
      return
    }
    const command = {commandId, expectedRevision: confirmation.expectedRevision}
    const pointer: RecoveryPointer = {version: 1, operation: 'DISCARD', actorFingerprint: fingerprint,
      tenantId, draftId, commandId, expectedRevision: confirmation.expectedRevision,
      expectedContentSha256: confirmation.expectedContentSha256, releaseVersion: null}
    void sendDiscard({pointer, discard: command})
  }

  const applyScenarioPreset = (preset: ScenarioPresetKind) => {
    if (!currentDraft || !draftBuffer || !contentEditable) return
    if (preset === 'minimal') {
      fillMinimalTemplate()
      return
    }
    const presetDoc = createScenarioPresetDocument(preset, currentDraft.definitionKey, draftBuffer.title)
    changeContent(source => serializeVisualDocumentToDraftContent(presetDoc, source, 0))
    setDesignTab('visual')
    notify.success({
      title: preset === 'oa_approval' ? t('presetOaTitle') : t('presetOpsTitle'),
      description: t('presetDesc'),
    })
  }

  const validationIssues = useMemo(() => validation && !validation.valid ? validation.issues : [], [validation])

  const publishDisabledReason = useMemo(() => {
    if (!currentDraft || currentDraft.state !== 'EDITING') return undefined
    if (canPublish) return undefined
    if (dirty) return t('pubDisabledDirty')
    if (pending || requiresReload) return t('pubDisabledPending')
    if (!validation || validation.revision !== currentDraft.revision || validation.contentSha256 !== currentDraft.contentSha256) {
      return t('pubDisabledNeedValidate')
    }
    if (!validation.valid) return t('pubDisabledInvalid')
    if (!releaseVersion.trim()) return t('pubDisabledNoVersion')
    if (!isProcessReleaseVersion(releaseVersion)) return t('pubDisabledBadVersion')
    return t('pubDisabledNoPerm')
  }, [canPublish, currentDraft, dirty, pending, releaseVersion, requiresReload, t, validation])

  const messageNotifyLevel: NotifyLevel = useMemo(() => {
    if (!message) return 'info'
    if (mutationState === 'unknown' || pending || serverRevision
        || message.includes('变化') || message.includes('修正') || message.includes('changed') || message.includes('fix')) {
      return 'warning'
    }
    if (message.startsWith('已暂存修订') || message.startsWith('已发布修订')
        || message.startsWith('Saved revision') || message.startsWith('Published revision')) {
      return 'success'
    }
    return 'info'
  }, [message, mutationState, pending, serverRevision])

  useSyncNotify(
    'draft-storage-error',
    editorState.phase === 'loaded' && storageError
      ? {
        level: 'warning',
        signature: 'storage-error',
        title: t('notifyStorageTitle'),
        description: t('notifyStorageDesc'),
        duration: 0,
      }
      : null,
    notify,
  )

  useSyncNotify(
    'draft-form-error',
    editorState.phase === 'loaded' && formError
      ? {
        level: 'error',
        signature: formError,
        title: t('notifyFormErrorTitle'),
        description: formError,
      }
      : null,
    notify,
  )

  useSyncNotify(
    'draft-status-message',
    editorState.phase === 'loaded' && message
      ? {
        level: messageNotifyLevel,
        signature: `${message}:${mutationState}:${pending?.commandId ?? ''}:${pendingBodyAvailable}:${serverRevision?.revision ?? ''}`,
        title: messageNotifyLevel === 'success' ? t('notifySuccessTitle') : messageNotifyLevel === 'warning' ? t('notifyWarnTitle') : t('notifyInfoTitle'),
        description: message,
        duration: (pending || serverRevision) ? 0 : (messageNotifyLevel === 'warning' ? 6 : 4),
        actions: (pending || serverRevision) ? (
          <Space wrap>
            {pending && (
              <>
                <Button size="small" onClick={checkOriginal} disabled={mutationState === 'checking'}>
                  {t('btnCheckOriginal')}
                </Button>
                {(pendingBodyAvailable || pending.operation !== 'SAVE') && (
                  <Button size="small" type="primary" onClick={retryOriginal} disabled={mutationState !== 'unknown'}>
                    {t('btnRetryOriginal')}
                  </Button>
                )}
              </>
            )}
            {serverRevision && (
              <Button size="small" onClick={() => setReloadOpen(true)}>
                {t('btnReloadServerRev', {rev: serverRevision.revision})}
              </Button>
            )}
          </Space>
        ) : undefined,
      }
      : null,
    notify,
  )

  useSyncNotify(
    'draft-validation-outcome',
    editorState.phase === 'loaded' && validation
      ? validation.valid
        ? {
          level: 'success',
          signature: `valid:${validation.revision}:${validation.contentSha256}`,
          title: t('notifyValPassTitle'),
          description: t('notifyValPassDesc', {compiler: validation.compilerVersion}),
        }
        : {
          level: 'warning',
          signature: `invalid:${validation.revision}:${validation.contentSha256}:${validation.issues.length}`,
          title: t('notifyValFailTitle'),
          description: t('notifyValFailDesc', {count: validation.issues.length}),
        }
      : null,
    notify,
  )

  if (editorState.phase === 'loading') return <section className="page-stack" aria-labelledby="process-draft-editor-title">
    {notifyHolder}
    <div className="page-heading"><Typography.Title id="process-draft-editor-title" level={2}>{t('pageTitle')}</Typography.Title></div>
    <Spin description={t('loadingDraft')} />
  </section>
  if (editorState.phase === 'unavailable') return <section className="page-stack" aria-labelledby="process-draft-editor-title">
    {notifyHolder}
    <div className="page-heading"><Typography.Title id="process-draft-editor-title" level={2}>{t('pageTitle')}</Typography.Title></div>
    <Alert type="warning" showIcon title={editorState.message} />
  </section>

  const stateLabel = currentDraft?.state === 'PUBLISHED' ? t('statePublished') : currentDraft?.state === 'DISCARDED' ? t('stateDiscarded') : t('stateEditing')
  const resolvedClassification = currentDraft ? resolveDefinitionClassification(currentDraft.definitionKey, taxonomyTree) : undefined

  return <section className="tj-draft-ide process-draft-editor" aria-labelledby={embedded ? undefined : 'process-draft-editor-title'} aria-label={embedded ? t('editDraftAria') : undefined}>
    {notifyHolder}
    <header className="tj-ide-topbar">
      <Space wrap size={6} align="center">
        <Button
          size="small"
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/process-definitions')}
        >
          {t('btnBackList')}
        </Button>
        <Tooltip title={t('titleTooltip')}>
          <span
            id={embedded ? undefined : 'process-draft-editor-title'}
            className="tj-ide-topbar__title"
            data-testid="draft-header-title"
          >
            {draftBuffer?.title || currentDraft?.title || t('untitledProcess')}
          </span>
        </Tooltip>
        {currentDraft && <Typography.Text code style={{fontSize: 12}}>{currentDraft.definitionKey}</Typography.Text>}
        {resolvedClassification && (
          <Tag color={resolvedClassification.builtInFallback ? 'default' : 'geekblue'} style={{margin: 0}}>
            {resolvedClassification.groupName} / {resolvedClassification.typeName}
          </Tag>
        )}
        <Tag color={currentDraft?.state === 'EDITING' ? 'processing' : 'default'} style={{margin: 0}}>{stateLabel}</Tag>
        {currentDraft && (
          <Tag style={{margin: 0}}>
            <span>{t('currentSavedRev')}</span>{' '}<strong>{currentDraft.revision}</strong>
          </Tag>
        )}
        {currentDraft?.state === 'EDITING' && dirty && <Tag color="warning" style={{margin: 0}}>{t('unsavedChangesTag')}</Tag>}
        {currentDraft && (
          <Popover
            title={t('metaPopoverTitle')}
            trigger={['hover', 'click']}
            content={(
              <Space orientation="vertical" size={4} style={{fontSize: 12, maxWidth: 420}}>
                <div>{t('metaDefKey')}<Typography.Text code>{currentDraft.definitionKey}</Typography.Text></div>
                <div>{t('metaBaseRelease', {version: currentDraft.baseReleaseVersion ?? t('metaBaseNew')})}</div>
                <div>{t('metaDigest')}<Typography.Text code copyable>{currentDraft.contentSha256}</Typography.Text></div>
              </Space>
            )}
          >
            <Button size="small" type="text" icon={<InfoCircleOutlined />} aria-label={t('metaAria')} />
          </Popover>
        )}
      </Space>

      {currentDraft && draftBuffer && (
        <Segmented
          size="small"
          aria-label={t('tabAria')}
          value={designTab}
          options={[
            {value: 'visual', label: t('tabVisual')},
            {value: 'dmn', label: t('tabDmn', {count: (draftBuffer.content.models ?? []).filter(m => m.type === 'DMN').length})},
            {value: 'source', label: t('tabSource')},
          ]}
          onChange={val => setDesignTab(val as 'visual' | 'dmn' | 'source')}
        />
      )}

      <Space wrap size={6} align="center">
        {currentDraft && draftBuffer && contentEditable && (
          <>
            <Space.Compact size="small">
              <Button size="small" onClick={fillMinimalTemplate}>{t('btnMinimalTemplate')}</Button>
              <Dropdown
                menu={{
                  items: [
                    {key: 'oa_approval', label: t('presetOaLabel')},
                    {key: 'ops_alert', label: t('presetOpsLabel')},
                  ],
                  onClick: ({key}) => applyScenarioPreset(key as ScenarioPresetKind),
                }}
              >
                <Button size="small" icon={<DownOutlined />} aria-label={t('morePresetsAria')} />
              </Dropdown>
            </Space.Compact>
            {designTab === 'dmn' && (
              <Button
                size="small"
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => changeContent(source => {
                  const dmnCount = (source.models ?? []).filter(m => m.type === 'DMN').length + 1
                  const dmnKey = `${currentDraft.definitionKey}_rule_${dmnCount}`
                  const dmnXml = serializeDmnXml(createDefaultDmnModel(dmnKey, t('dmnDefaultName', {index: dmnCount})))
                  const baseModels = source.models && source.models.length > 0
                    ? [...source.models]
                    : [{type: 'BPMN' as const, definitionKey: currentDraft.definitionKey, xml: minimalBpmnXml(currentDraft.definitionKey, draftBuffer.title)}]
                  return {
                    ...source,
                    models: [...baseModels, {type: 'DMN' as const, definitionKey: dmnKey, xml: dmnXml}],
                    inputSchemaSource: source.inputSchemaSource?.trim() ? source.inputSchemaSource : EMPTY_OBJECT_SCHEMA_SOURCE,
                    outputSchemaSource: source.outputSchemaSource?.trim() ? source.outputSchemaSource : EMPTY_OBJECT_SCHEMA_SOURCE,
                    nodeBindingsSource: source.nodeBindingsSource?.trim() ? source.nodeBindingsSource : '[]',
                    eventRoutesSource: source.eventRoutesSource?.trim() ? source.eventRoutesSource : '[]',
                  }
                })}
              >
                {t('btnNewDmn')}
              </Button>
            )}
            {designTab === 'source' && (
              <>
                <Button size="small" onClick={() => changeContent(source => ({...source, models: [
                  ...(source.models ?? []), {type: 'BPMN', definitionKey: (source.models?.length ?? 0) === 0 ? currentDraft.definitionKey : '', xml: ''},
                ]}))}>{t('btnAddBpmn')}</Button>
                <Button size="small" onClick={() => changeContent(source => ({...source, models: [
                  ...(source.models ?? []), {type: 'DMN', definitionKey: '', xml: ''},
                ]}))}>{t('btnAddDmn')}</Button>
              </>
            )}
          </>
        )}

        {currentDraft?.state === 'EDITING' && (
          <>
            <Button size="small" type="primary" onClick={saveBuffer} disabled={!canSave}>
              {mutationState === 'saving' ? t('btnSaving') : t('btnSaveRev', {rev: currentDraft.revision})}
            </Button>
            <Button size="small" onClick={() => void startValidation()} disabled={!canValidate}>
              {mutationState === 'validating' ? t('btnValidating') : t('btnValidate')}
            </Button>
            <Space.Compact size="small">
              <Input
                size="small"
                id="draft-release-version"
                aria-label={t('releaseVersionAria')}
                placeholder={t('releaseVersionPlaceholder')}
                style={{width: 152}}
                value={releaseVersion}
                maxLength={128}
                disabled={pending?.operation === 'PUBLISH' || pending?.operation === 'DISCARD'}
                onChange={event => setReleaseVersion(event.target.value)}
              />
              <Tooltip title={publishDisabledReason}>
                <span>
                  <Button size="small" onClick={openPublishConfirmation} disabled={!canPublish}>{t('btnPublish')}</Button>
                </span>
              </Tooltip>
            </Space.Compact>
          </>
        )}

        {validation && (
          <Button
            size="small"
            onClick={() => setValidationDrawerOpen(true)}
          >
            {validation.valid ? t('btnValPass') : t('btnValIssues', {count: validationIssues.length})}
          </Button>
        )}

        {currentDraft?.publication && (
          <Button
            size="small"
            type="primary"
            ghost
            onClick={() => setPublicationDrawerOpen(true)}
          >
            {t('btnPublishedActivation', {version: currentDraft.publication.releaseVersion})}
          </Button>
        )}

        <Button
          size="small"
          onClick={() => void queryCurrent()}
          aria-label={t('btnReloadServer')}
          aria-busy={mutationState === 'reading'}
          loading={mutationState === 'reading'}
          disabled={mutationState !== 'idle' || dirty && !requiresReload || !!pending || !!serverRevision}
        >
          {t('btnReloadServer')}
        </Button>

        {currentDraft?.state === 'EDITING' && (
          <Button size="small" danger onClick={openDiscardConfirmation} disabled={!canDiscard}>
            {t('btnDiscard')}
          </Button>
        )}
        {currentDraft && currentDraft.state !== 'EDITING' && (
          <Typography.Text type="secondary" style={{fontSize: 12}}>{t('sealedHint')}</Typography.Text>
        )}
      </Space>
    </header>

    {currentDraft && draftBuffer && (
      <div className="tj-ide-stage" aria-label={t('draftBodyAria')}>
        {designTab === 'visual' && (
          <ProcessVisualDesigner
            definitionKey={currentDraft.definitionKey}
            title={draftBuffer.title}
            content={draftBuffer.content}
            editable={contentEditable}
            tenant={tenantId}
            onChangeContent={nextContent => changeContent(() => nextContent)}
            onSwitchToSource={() => setDesignTab('source')}
          />
        )}

        {designTab === 'dmn' && (
          <div className="tj-ide-scroll-pane">
            {(draftBuffer.content.models ?? []).filter(m => m.type === 'DMN').length === 0 && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t('emptyDmn')}
              />
            )}
            {(draftBuffer.content.models ?? []).map((model, index) => {
              if (model.type !== 'DMN') return null
              return (
                <div key={`dmn-${index}`}>
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
                    <Typography.Text strong>{t('dmnTableHeading', {index: index + 1})}</Typography.Text>
                    {contentEditable && (
                      <Button
                        size="small"
                        danger
                        onClick={() => changeContent(source => ({
                          ...source,
                          models: (source.models ?? []).filter((_, row) => row !== index),
                        }))}
                      >
                        {t('btnRemoveDmn')}
                      </Button>
                    )}
                  </div>
                  <DmnDecisionTableEditor
                    definitionKey={model.definitionKey}
                    xml={model.xml}
                    editable={contentEditable}
                    onChange={(nextKey, nextXml) => changeContent(source => ({
                      ...source,
                      models: (source.models ?? []).map((row, pos) =>
                        pos === index ? {type: 'DMN', definitionKey: nextKey, xml: nextXml} : row),
                    }))}
                  />
                </div>
              )
            })}
          </div>
        )}

        {designTab === 'source' && (
          <div className="tj-ide-scroll-pane">
            {draftBuffer.content.models === null && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={t('emptySourceModels')} />}
            {draftBuffer.content.models?.map((model, index) => <section key={`${index}-${model.type}`} className="surface-card" style={{padding: 12, border: '1px solid #eef2f7', borderRadius: 8}}>
              <div className="page-heading">
                <Typography.Title level={4} style={{marginBottom: 8}}>{t('sourceModelHeading', {type: model.type, index: index + 1})}</Typography.Title>
                {contentEditable && <Button size="small" danger onClick={() => changeContent(source => ({...source,
                  models: (source.models ?? []).filter((_, row) => row !== index)}))}>{t('btnRemoveModel', {index: index + 1})}</Button>}
              </div>
              <div style={{display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: 10, marginBottom: 8}}>
                <div>
                  <label htmlFor={`model-type-${index}`}>{t('modelTypeLabel')}</label>
                  <Select id={`model-type-${index}`} aria-label={t('modelTypeAria', {index: index + 1})} className="full-width" value={model.type}
                    disabled={!contentEditable} options={[{value: 'BPMN', label: 'BPMN'}, {value: 'DMN', label: 'DMN'}]}
                    onChange={type => changeContent(source => ({...source,
                      models: (source.models ?? []).map((row, position) => position === index ? {...row, type} : row)}))} />
                </div>
                <div>
                  <label htmlFor={`model-key-${index}`}>{t('modelKeyLabel', {index: index + 1})}</label>
                  <Input id={`model-key-${index}`} aria-label={t('modelKeyLabel', {index: index + 1})} value={model.definitionKey} maxLength={128}
                    disabled={!contentEditable} onChange={event => changeContent(source => ({...source,
                      models: (source.models ?? []).map((row, position) => position === index
                        ? {...row, definitionKey: event.target.value} : row)}))} />
                </div>
              </div>
              <label htmlFor={`model-source-${index}`}>{t('modelXmlLabel', {type: model.type, index: index + 1})}</label>
              <Input.TextArea id={`model-source-${index}`} aria-label={t('modelXmlLabel', {type: model.type, index: index + 1})}
                className="process-editor-source" rows={12} spellCheck={false} value={model.xml}
                disabled={!contentEditable} onChange={event => changeContent(source => ({...source,
                  models: (source.models ?? []).map((row, position) => position === index
                    ? {...row, xml: event.target.value} : row)}))} />
            </section>)}

            <Divider style={{margin: '4px 0'}} />
            <Typography.Title level={4} style={{margin: 0}}>{t('jsonSectionHeading')}</Typography.Title>
            {contentFields.map(([field, labelKey]) => {
              const label = t(labelKey)
              const value = draftBuffer.content[field]
              return <section key={field} style={{display: 'grid', gap: 6}}>
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                  <label htmlFor={`draft-source-${field}`}>{label}</label>
                  <Checkbox checked={value === null} disabled={!contentEditable}
                    onChange={event => {
                      const checked = event.target.checked
                      changeContent(source => ({...source, [field]: checked ? null : ''}))
                    }}>{t('unsetField', {label})}</Checkbox>
                </div>
                <Input.TextArea id={`draft-source-${field}`} className="process-editor-source" rows={6} spellCheck={false}
                  value={value ?? ''} disabled={!contentEditable || value === null}
                  onChange={event => changeContent(source => ({...source, [field]: event.target.value}))} />
              </section>
            })}
          </div>
        )}
      </div>
    )}

    {validation && validationDrawerOpen && (
      <section className="tj-ide-dock" aria-labelledby="draft-validation-title">
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8}}>
          <Space size={8} wrap>
            <strong id="draft-validation-title" style={{fontSize: 13}}>{t('valDockTitle')}</strong>
            <Tag color={validation.valid ? 'success' : 'warning'} style={{margin: 0}}>
              {validation.valid ? t('valDockValid') : t('valDockInvalid', {count: validationIssues.length})}
            </Tag>
            <Typography.Text type="secondary" style={{fontSize: 12}}>
              {t('valDockMeta', {rev: validation.revision, compiler: validation.compilerVersion})}
              {validation.sourceManifestSha256 ? t('valDockDigest', {digest: validation.sourceManifestSha256.slice(0, 16)}) : ''}
            </Typography.Text>
          </Space>
          <Button
            size="small"
            type="text"
            icon={<CloseOutlined />}
            aria-label={t('valDockCloseAria')}
            onClick={() => setValidationDrawerOpen(false)}
          />
        </div>
        {validation.valid ? (
          validation.graph ? (
            <Space orientation="vertical" size="small" className="full-width">
              <ProcessGraph graph={validation.graph} executions={[]} selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId} />
              <ProcessGraphList graph={validation.graph} executions={[]} selectedNodeId={selectedNodeId}
                onSelectNode={setSelectedNodeId} />
            </Space>
          ) : (
            <Typography.Text type="secondary">{t('valPassedFallback')}</Typography.Text>
          )
        ) : (
          <ul style={{margin: 0, paddingInlineStart: 18}}>
            {validationIssues.map((issue, index) => (
              <li key={`${issue.path}-${index}`} style={{marginBottom: 4}}>
                <Typography.Text code>{issue.path}</Typography.Text>
                {issue.nodeId && <>{t('valNodePrefix', {nodeId: issue.nodeId})}</>}
                {' · '}{issue.message}{' · '}<Tag color="warning" style={{margin: 0}}>{issue.code}</Tag>
              </li>
            ))}
          </ul>
        )}
      </section>
    )}

    {currentDraft?.publication && (publicationDrawerOpen || currentDraft.state === 'PUBLISHED') && (
      <section className="tj-ide-dock tj-ide-dock--Tall" aria-label={t('pubDockAria')}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8}}>
          <Space size={8} wrap>
            <strong style={{fontSize: 13}}>{t('pubDockTitle')}</strong>
            <Tag color="success" style={{margin: 0}}>{currentDraft.publication.releaseVersion}</Tag>
            <Typography.Text type="secondary" style={{fontSize: 12}}>
              {t('pubDockRev', {rev: currentDraft.publication.publishedRevision})}
            </Typography.Text>
          </Space>
          {currentDraft.state !== 'PUBLISHED' && (
            <Button
              size="small"
              type="text"
              icon={<CloseOutlined />}
              aria-label={t('pubDockCloseAria')}
              onClick={() => setPublicationDrawerOpen(false)}
            />
          )}
        </div>
        <div style={{display: 'grid', gap: 10, minWidth: 0}}>
          <ProcessActivationPanel
            definitionKey={currentDraft.definitionKey}
            releaseVersion={currentDraft.publication.releaseVersion}
            baseReleaseVersion={currentDraft.baseReleaseVersion}
          />
        </div>
      </section>
    )}

    <Modal title={t('publishModalTitle')} open={publishOpen} okText={t('publishModalOk')} cancelText={t('publishModalCancel')}
      onCancel={() => setPublishOpen(false)} onOk={confirmPublish}>
      <Space orientation="vertical">
        <Typography.Text>{t('publishModalVersion', {version: publishConfirmation?.releaseVersion ?? ''})}</Typography.Text>
        <Typography.Text>{t('publishModalRev', {rev: publishConfirmation?.expectedRevision ?? ''})}</Typography.Text>
        <Typography.Text>{t('publishModalDigest', {sha: publishConfirmation?.expectedContentSha256 ?? ''})}</Typography.Text>
      </Space>
    </Modal>

    <Modal title={t('discardModalTitle')} open={discardOpen} okText={t('discardModalOk')} cancelText={t('discardModalCancel')}
      onCancel={() => setDiscardOpen(false)} onOk={confirmDiscard}>
      <Typography.Paragraph>{t('discardModalBody', {rev: discardConfirmation?.expectedRevision ?? ''})}
        {dirty && t('discardModalDirtySuffix')}
      </Typography.Paragraph>
    </Modal>

    <Modal title={t('reloadModalTitle')} open={reloadOpen} okText={t('reloadModalOk', {rev: serverRevision?.revision ?? ''})}
      cancelText={t('reloadModalCancel')} onCancel={() => setReloadOpen(false)} onOk={confirmReload}>
      <Typography.Paragraph>{t('reloadModalBody', {rev: serverRevision?.revision ?? ''})}</Typography.Paragraph>
    </Modal>

    <Modal title={t('leaveModalTitle')} open={blocker.state === 'blocked'} okText={t('leaveModalOk')} cancelText={t('leaveModalCancel')}
      onCancel={() => blocker.reset?.()} onOk={() => blocker.proceed?.()}>
      <Typography.Paragraph>{t('leaveModalBody')}</Typography.Paragraph>
    </Modal>

    {(groupModal !== null || typeModal !== null || bindModal !== null) && (
      <ProcessTaxonomyModals
        tenant={tenantId}
        canManage={allows(SAVE_ACTION)}
        groups={availableGroups}
        groupModal={groupModal}
        onCloseGroupModal={() => setGroupModal(null)}
        onGroupSaved={reloadTaxonomy}
        typeModal={typeModal}
        onCloseTypeModal={() => setTypeModal(null)}
        onTypeSaved={reloadTaxonomy}
        bindModal={bindModal}
        onCloseBindModal={() => setBindModal(null)}
        onClassificationBound={reloadTaxonomy}
        onOpenQuickGroup={() => setGroupModal({mode: 'create'})}
        onOpenQuickType={group => setTypeModal({mode: 'create', group})}
      />
    )}
  </section>
}

export default ProcessDraftEditorPage
