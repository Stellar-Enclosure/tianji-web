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
import {ProcessActivationPanel} from './ProcessActivationPanel'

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

function definiteMutationError(failure: unknown): string | null {
  if (!(failure instanceof ApiError) || DEFINITE_MUTATION_REJECTIONS[failure.status] !== failure.code) return null
  if (failure.status === 403) return '当前无权执行此草稿写操作，或服务端尚未开启流程草稿写准入。'
  if (failure.status === 413) return '草稿内容超出服务端允许大小，请精简后重试。'
  return '草稿请求格式或版本参数无效，请检查字段后重试。'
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
  ['inputSchemaSource', '输入结构 JSON'],
  ['outputSchemaSource', '输出结构 JSON'],
  ['nodeBindingsSource', '节点绑定 JSON'],
  ['eventRoutesSource', '事件路由 JSON'],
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

function randomCommandId(prefix: string): string {
  if (!globalThis.crypto?.randomUUID) throw new Error('当前环境无法创建安全命令标识')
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

function commandLabel(operation: Operation): string {
  if (operation === 'SAVE') return '原暂存命令'
  if (operation === 'PUBLISH') return '原发布命令'
  return '原放弃命令'
}

export function ProcessDraftEditorPage() {
  const {draftId = ''} = useParams()
  const {status, authorization, allows} = useAuth('process')
  if (status !== 'ready' || !authorization || !isCanonicalTenant(authorization.identity.tenantId)
      || !allows(PAGE) || authorization.binding.requestEpoch !== gatewayAuth.context.epoch) {
    return <Alert type="warning" showIcon title="当前身份不能访问此草稿。" />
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
    setMessage(`${commandLabel(pointer.operation)}已确认，原结果修订 ${receipt.resultRevision}。当前稿为修订 ${draft.revision}。`)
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
    setMessage(`${commandLabel(pointer.operation)}尚无可见回执，正在查询原命令。`)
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
        setMessage('原命令仍待确认。查询结果没有提供匹配回执，请保留原命令并稍后查证。')
      } else if (matched && (applyToCurrent || wasClean) && generationBeforeLookup === bufferGeneration.current
          && (bodyBeforeLookup?.bufferGeneration === undefined
            || bodyBeforeLookup.bufferGeneration === generationBeforeLookup)) {
        setBuffer(toBuffer(draft))
      }
    } catch {
      if (!isCurrent(controller, serial)) return
      setMutationState('unknown')
      setMessage('原命令仍待确认。当前查询失败，没有重放或修改原命令。')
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
          setMessage(`${commandLabel(savedPointer.operation)}仍待确认。已恢复服务器已保存稿，未重放本地正文。`)
        }
      }).catch(failure => {
        if (!active || !isCurrent(controller, serial)) return
        const denied = failure instanceof ApiError && [401, 403, 404].includes(failure.status)
        setEditorState({phase: 'unavailable', message: denied
          ? '当前无法访问此草稿。' : '暂时无法读取草稿，请稍后重试。'})
      }).finally(() => {
        if (request.current === controller) request.current = null
      })
    }).catch(() => {
      if (active && isCurrent()) setEditorState({phase: 'unavailable', message: '无法验证草稿所属身份。'})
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

  const availableGroups = useMemo(() => buildFallbackGroups(taxonomyTree), [taxonomyTree])

  const writePointer = useCallback((pointer: RecoveryPointer) => {
    try {
      sessionStorage.setItem(recoveryKey(tenantId, draftId), JSON.stringify(pointer))
      pointerRef.current = pointer
      setPending(pointer)
      return true
    } catch {
      setStorageError(true)
      setFormError('无法安全保存此命令的恢复引用，因此没有发送请求。')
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
    setMessage('服务端拒绝了此修订操作。正在读取当前服务器稿，您的本地编辑仍会保留。')
    try {
      const latest = await processDraftsApi.get(tenantId, draftId, undefined, controller.signal)
      if (!isCurrent(controller)) return
      setServerRevision(latest)
      setMessage(`服务器当前为修订 ${latest.revision}。本地编辑仍保留，可明确查看并重载服务器稿。`)
    } catch {
      if (isCurrent(controller)) setMessage('服务器拒绝了此修订操作，当前稿读取失败。本地编辑仍保留，可稍后重新读取。')
    } finally {
      if (isCurrent(controller)) setMutationState('idle')
    }
  }, [clearIntentAndMessage, draftId, isCurrent, tenantId])

  const handleUnknown = useCallback(async (pointer: RecoveryPointer) => {
    setMutationState('unknown')
    setMessage(`${commandLabel(pointer.operation)}结果尚未确认。请查询原命令，或在原正文仍保留时使用同一命令重试。`)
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
        ? `原暂存命令已确认修订 ${result.revision}，当前服务器稿为修订 ${current.revision}。`
        : `已暂存修订 ${result.revision}。`)
    } catch (failure) {
      if (!isCurrent(controller)) return
      const definiteError = definiteMutationError(failure)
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
        commandId: randomCommandId('draft-save'), expectedRevision: current.revision,
        title: currentBuffer.title, content: effectiveContent,
      }
      prepared = prepareDraftSave(draftId, command)
    } catch {
      preparing.current = false
      setFormError('草稿内容或请求超出可暂存范围。请检查标题和原始文本。')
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
        ? '草稿修订已变化。请重新读取后再校验。' : '暂时无法校验此已保存修订。')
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
      setMessage(`已发布修订 ${outcome.publishedRevision}，发布版本 ${outcome.releaseVersion}。`)
      setPublicationDrawerOpen(true)
    } catch (failure) {
      if (!isCurrent(controller)) return
      const definiteError = definiteMutationError(failure)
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
      setMessage(`已放弃修订 ${result.revision}，正在返回流程工作区。`)
      allowNextNavigation.current = true
      navigate('/process-definitions')
    } catch (failure) {
      if (!isCurrent(controller)) return
      const definiteError = definiteMutationError(failure)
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
        setMessage(`服务器当前为修订 ${latest.revision}。本地编辑仍保留，可明确查看并重载服务器稿。`)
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
        setEditorState({phase: 'unavailable', message: '当前无法访问此草稿。'})
      } else {
        setFormError('暂时无法重新读取服务器稿。')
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
    setMessage(`已重载服务器修订 ${serverRevision.revision}。`)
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
      setMessage('发布目标、草稿修订或校验结果已变化。请重新校验并再次确认。')
      return
    }
    if (!fingerprint) {
      setFormError('无法验证草稿所属身份。没有发送发布请求。')
      return
    }
    let commandId: string
    try {
      commandId = randomCommandId('draft-publish')
    } catch {
      setFormError('当前环境无法创建发布命令标识。')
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
      setMessage('草稿修订已变化。请重新读取后再次确认放弃。')
      return
    }
    if (!fingerprint) {
      setFormError('无法验证草稿所属身份。没有发送放弃请求。')
      return
    }
    let commandId: string
    try {
      commandId = randomCommandId('draft-discard')
    } catch {
      setFormError('当前环境无法创建放弃命令标识。')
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
      title: preset === 'oa_approval' ? '已载入 OA 审批分流模板' : '已载入生产告警诊断与处置模板',
      description: '已自动生成全局输入/输出结构、节点字段映射与排他网关条件，可直接暂存并校验。',
    })
  }

  const validationIssues = useMemo(() => validation && !validation.valid ? validation.issues : [], [validation])

  const publishDisabledReason = useMemo(() => {
    if (!currentDraft || currentDraft.state !== 'EDITING') return undefined
    if (canPublish) return undefined
    if (dirty) return '当前有未暂存修改，请先点击“暂存修订”保存后再校验并发布。'
    if (pending || requiresReload) return '请先处理当前未决命令或重载最新服务器修订。'
    if (!validation || validation.revision !== currentDraft.revision || validation.contentSha256 !== currentDraft.contentSha256) {
      return '发布前请先点击“校验已保存修订”，确认当前已保存版本通过模型校验。'
    }
    if (!validation.valid) return '当前修订存在模型校验问题，请根据校验明细修正并重新暂存、校验后再发布。'
    if (!releaseVersion.trim()) return '请在“发布版本号”输入版本号（如 v1.0.0 或 1.0.0）后点击发布。'
    if (!isProcessReleaseVersion(releaseVersion)) return '发布版本号格式无效（需以字母或数字开头，仅支持字母、数字、_、.、-）。'
    return '当前身份暂无发布权限或正在执行请求。'
  }, [canPublish, currentDraft, dirty, pending, releaseVersion, requiresReload, validation])

  const messageNotifyLevel: NotifyLevel = useMemo(() => {
    if (!message) return 'info'
    if (mutationState === 'unknown' || pending || serverRevision || message.includes('变化') || message.includes('修正')) {
      return 'warning'
    }
    if (message.startsWith('已暂存修订') || message.startsWith('已发布修订')) {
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
        title: '会话恢复存储受限',
        description: '浏览器无法安全保存恢复引用。草稿内容仍留在当前页面，写操作已停用。',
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
        title: '流程草稿操作失败',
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
        title: messageNotifyLevel === 'success' ? '操作成功' : messageNotifyLevel === 'warning' ? '请注意' : '提示',
        description: message,
        duration: (pending || serverRevision) ? 0 : (messageNotifyLevel === 'warning' ? 6 : 4),
        actions: (pending || serverRevision) ? (
          <Space wrap>
            {pending && (
              <>
                <Button size="small" onClick={checkOriginal} disabled={mutationState === 'checking'}>
                  查询原命令
                </Button>
                {(pendingBodyAvailable || pending.operation !== 'SAVE') && (
                  <Button size="small" type="primary" onClick={retryOriginal} disabled={mutationState !== 'unknown'}>
                    用同一命令重试
                  </Button>
                )}
              </>
            )}
            {serverRevision && (
              <Button size="small" onClick={() => setReloadOpen(true)}>
                查看并重载服务器修订 {serverRevision.revision}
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
          title: '模型校验通过',
          description: `当前已保存版本已通过校验（编译器 ${validation.compilerVersion}），填写发布版本号后即可发布。`,
        }
        : {
          level: 'warning',
          signature: `invalid:${validation.revision}:${validation.contentSha256}:${validation.issues.length}`,
          title: '模型校验发现需要修正的问题',
          description: `共发现 ${validation.issues.length} 项校验问题，请查看下方校验问题明细修正后再暂存并校验。`,
        }
      : null,
    notify,
  )

  if (editorState.phase === 'loading') return <section className="page-stack" aria-labelledby="process-draft-editor-title">
    {notifyHolder}
    <div className="page-heading"><Typography.Title id="process-draft-editor-title" level={2}>流程草稿编辑</Typography.Title></div>
    <Spin tip="正在恢复已保存草稿" />
  </section>
  if (editorState.phase === 'unavailable') return <section className="page-stack" aria-labelledby="process-draft-editor-title">
    {notifyHolder}
    <div className="page-heading"><Typography.Title id="process-draft-editor-title" level={2}>流程草稿编辑</Typography.Title></div>
    <Alert type="warning" showIcon title={editorState.message} />
  </section>

  const stateLabel = currentDraft?.state === 'PUBLISHED' ? '已发布封存' : currentDraft?.state === 'DISCARDED' ? '已放弃' : '编辑中'
  const resolvedClassification = currentDraft ? resolveDefinitionClassification(currentDraft.definitionKey, taxonomyTree) : undefined

  return <section className="tj-draft-ide process-draft-editor" aria-labelledby={embedded ? undefined : 'process-draft-editor-title'} aria-label={embedded ? '编辑流程草稿' : undefined}>
    {notifyHolder}
    <header className="tj-ide-topbar">
      <Space wrap size={6} align="center">
        <Button
          size="small"
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/process-definitions')}
        >
          返回列表
        </Button>
        <Tooltip title="流程名称与分类可在外部流程定义列表点击“编辑信息”调整">
          <span
            id={embedded ? undefined : 'process-draft-editor-title'}
            className="tj-ide-topbar__title"
            data-testid="draft-header-title"
          >
            {draftBuffer?.title || currentDraft?.title || '未命名流程'}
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
            <span>当前为已保存修订</span>{' '}<strong>{currentDraft.revision}</strong>
          </Tag>
        )}
        {currentDraft?.state === 'EDITING' && dirty && <Tag color="warning" style={{margin: 0}}>尚有未暂存修改</Tag>}
        {currentDraft && (
          <Popover
            title="草稿技术元数据"
            trigger={['hover', 'click']}
            content={(
              <Space orientation="vertical" size={4} style={{fontSize: 12, maxWidth: 420}}>
                <div>定义标识：<Typography.Text code>{currentDraft.definitionKey}</Typography.Text></div>
                <div>来源发布版本：{currentDraft.baseReleaseVersion ?? '新建草稿'}</div>
                <div>内容摘要：<Typography.Text code copyable>{currentDraft.contentSha256}</Typography.Text></div>
              </Space>
            )}
          >
            <Button size="small" type="text" icon={<InfoCircleOutlined />} aria-label="草稿元数据" />
          </Popover>
        )}
      </Space>

      {currentDraft && draftBuffer && (
        <Segmented
          size="small"
          aria-label="设计器视图切换"
          value={designTab}
          options={[
            {value: 'visual', label: '图形化编排'},
            {value: 'dmn', label: `DMN 决策表 (${(draftBuffer.content.models ?? []).filter(m => m.type === 'DMN').length})`},
            {value: 'source', label: '源码视图 (高级)'},
          ]}
          onChange={val => setDesignTab(val as 'visual' | 'dmn' | 'source')}
        />
      )}

      <Space wrap size={6} align="center">
        {currentDraft && draftBuffer && contentEditable && (
          <>
            <Space.Compact size="small">
              <Button size="small" onClick={fillMinimalTemplate}>填充最小可发布模板</Button>
              <Dropdown
                menu={{
                  items: [
                    {key: 'oa_approval', label: 'OA 审批分流示例模板'},
                    {key: 'ops_alert', label: '生产告警诊断与处置模板'},
                  ],
                  onClick: ({key}) => applyScenarioPreset(key as ScenarioPresetKind),
                }}
              >
                <Button size="small" icon={<DownOutlined />} aria-label="更多场景模板" />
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
                  const dmnXml = serializeDmnXml(createDefaultDmnModel(dmnKey, `业务决策表 ${dmnCount}`))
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
                新建 DMN 决策表
              </Button>
            )}
            {designTab === 'source' && (
              <>
                <Button size="small" onClick={() => changeContent(source => ({...source, models: [
                  ...(source.models ?? []), {type: 'BPMN', definitionKey: (source.models?.length ?? 0) === 0 ? currentDraft.definitionKey : '', xml: ''},
                ]}))}>添加 BPMN 模型</Button>
                <Button size="small" onClick={() => changeContent(source => ({...source, models: [
                  ...(source.models ?? []), {type: 'DMN', definitionKey: '', xml: ''},
                ]}))}>添加 DMN 模型</Button>
              </>
            )}
          </>
        )}

        {currentDraft?.state === 'EDITING' && (
          <>
            <Button size="small" type="primary" onClick={saveBuffer} disabled={!canSave}>
              {mutationState === 'saving' ? '正在暂存' : `暂存修订 ${currentDraft.revision}`}
            </Button>
            <Button size="small" onClick={() => void startValidation()} disabled={!canValidate}>
              {mutationState === 'validating' ? '正在校验' : '校验已保存修订'}
            </Button>
            <Space.Compact size="small">
              <Input
                size="small"
                id="draft-release-version"
                aria-label="发布版本号"
                placeholder="发布版本号 (如 v1.0.0)"
                style={{width: 152}}
                value={releaseVersion}
                maxLength={128}
                disabled={pending?.operation === 'PUBLISH' || pending?.operation === 'DISCARD'}
                onChange={event => setReleaseVersion(event.target.value)}
              />
              <Tooltip title={publishDisabledReason}>
                <span>
                  <Button size="small" onClick={openPublishConfirmation} disabled={!canPublish}>发布已保存修订</Button>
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
            {validation.valid ? '校验结果: 通过' : `校验问题 (${validationIssues.length})`}
          </Button>
        )}

        {currentDraft?.publication && (
          <Button
            size="small"
            type="primary"
            ghost
            onClick={() => setPublicationDrawerOpen(true)}
          >
            已发布 {currentDraft.publication.releaseVersion} · 生效管理
          </Button>
        )}

        <Button
          size="small"
          onClick={() => void queryCurrent()}
          aria-label="重新读取服务器稿"
          aria-busy={mutationState === 'reading'}
          loading={mutationState === 'reading'}
          disabled={mutationState !== 'idle' || dirty && !requiresReload || !!pending || !!serverRevision}
        >
          重新读取服务器稿
        </Button>

        {currentDraft?.state === 'EDITING' && (
          <Button size="small" danger onClick={openDiscardConfirmation} disabled={!canDiscard}>
            放弃草稿
          </Button>
        )}
        {currentDraft && currentDraft.state !== 'EDITING' && (
          <Typography.Text type="secondary" style={{fontSize: 12}}>此草稿已封存</Typography.Text>
        )}
      </Space>
    </header>

    {currentDraft && draftBuffer && (
      <div className="tj-ide-stage" aria-label="草稿正文">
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
                description="当前草稿尚未包含 DMN 决策表。点击右上方“新建 DMN 决策表”即可通过可视化表格配置业务规则。"
              />
            )}
            {(draftBuffer.content.models ?? []).map((model, index) => {
              if (model.type !== 'DMN') return null
              return (
                <div key={`dmn-${index}`}>
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
                    <Typography.Text strong>DMN 决策表 #{index + 1}</Typography.Text>
                    {contentEditable && (
                      <Button
                        size="small"
                        danger
                        onClick={() => changeContent(source => ({
                          ...source,
                          models: (source.models ?? []).filter((_, row) => row !== index),
                        }))}
                      >
                        移除此决策表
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
              description="模型内容尚未设置。选择 BPMN 或 DMN 可创建模型草稿。" />}
            {draftBuffer.content.models?.map((model, index) => <section key={`${index}-${model.type}`} className="surface-card" style={{padding: 12, border: '1px solid #eef2f7', borderRadius: 8}}>
              <div className="page-heading">
                <Typography.Title level={4} style={{marginBottom: 8}}>{model.type} 模型 {index + 1}</Typography.Title>
                {contentEditable && <Button size="small" danger onClick={() => changeContent(source => ({...source,
                  models: (source.models ?? []).filter((_, row) => row !== index)}))}>移除模型 {index + 1}</Button>}
              </div>
              <div style={{display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: 10, marginBottom: 8}}>
                <div>
                  <label htmlFor={`model-type-${index}`}>模型类型</label>
                  <Select id={`model-type-${index}`} aria-label={`模型类型 ${index + 1}`} className="full-width" value={model.type}
                    disabled={!contentEditable} options={[{value: 'BPMN', label: 'BPMN'}, {value: 'DMN', label: 'DMN'}]}
                    onChange={type => changeContent(source => ({...source,
                      models: (source.models ?? []).map((row, position) => position === index ? {...row, type} : row)}))} />
                </div>
                <div>
                  <label htmlFor={`model-key-${index}`}>模型定义键 {index + 1}</label>
                  <Input id={`model-key-${index}`} aria-label={`模型定义键 ${index + 1}`} value={model.definitionKey} maxLength={128}
                    disabled={!contentEditable} onChange={event => changeContent(source => ({...source,
                      models: (source.models ?? []).map((row, position) => position === index
                        ? {...row, definitionKey: event.target.value} : row)}))} />
                </div>
              </div>
              <label htmlFor={`model-source-${index}`}>{model.type} 模型 {index + 1} XML</label>
              <Input.TextArea id={`model-source-${index}`} aria-label={`${model.type} 模型 ${index + 1} XML`}
                className="process-editor-source" rows={12} spellCheck={false} value={model.xml}
                disabled={!contentEditable} onChange={event => changeContent(source => ({...source,
                  models: (source.models ?? []).map((row, position) => position === index
                    ? {...row, xml: event.target.value} : row)}))} />
            </section>)}

            <Divider style={{margin: '4px 0'}} />
            <Typography.Title level={4} style={{margin: 0}}>输入、输出与节点配置 JSON</Typography.Title>
            {contentFields.map(([field, label]) => {
              const value = draftBuffer.content[field]
              return <section key={field} style={{display: 'grid', gap: 6}}>
                <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
                  <label htmlFor={`draft-source-${field}`}>{label}</label>
                  <Checkbox checked={value === null} disabled={!contentEditable}
                    onChange={event => {
                      const checked = event.target.checked
                      changeContent(source => ({...source, [field]: checked ? null : ''}))
                    }}>不设置{label}</Checkbox>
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
            <strong id="draft-validation-title" style={{fontSize: 13}}>已保存修订校验</strong>
            <Tag color={validation.valid ? 'success' : 'warning'} style={{margin: 0}}>
              {validation.valid ? '校验合法' : `${validationIssues.length} 项待修正`}
            </Tag>
            <Typography.Text type="secondary" style={{fontSize: 12}}>
              修订 {validation.revision} · 编译器 {validation.compilerVersion}
              {validation.sourceManifestSha256 ? ` · 来源摘要 ${validation.sourceManifestSha256.slice(0, 16)}…` : ''}
            </Typography.Text>
          </Space>
          <Button
            size="small"
            type="text"
            icon={<CloseOutlined />}
            aria-label="收起校验面板"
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
            <Typography.Text type="secondary">当前修订已通过编译器校验。</Typography.Text>
          )
        ) : (
          <ul style={{margin: 0, paddingInlineStart: 18}}>
            {validationIssues.map((issue, index) => (
              <li key={`${issue.path}-${index}`} style={{marginBottom: 4}}>
                <Typography.Text code>{issue.path}</Typography.Text>
                {issue.nodeId && <> · 节点 {issue.nodeId}</>}
                {' · '}{issue.message}{' · '}<Tag color="warning" style={{margin: 0}}>{issue.code}</Tag>
              </li>
            ))}
          </ul>
        )}
      </section>
    )}

    {currentDraft?.publication && (publicationDrawerOpen || currentDraft.state === 'PUBLISHED') && (
      <section className="tj-ide-dock tj-ide-dock--Tall" aria-label="已发布成果">
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8}}>
          <Space size={8} wrap>
            <strong style={{fontSize: 13}}>已发布成果与生效状态</strong>
            <Tag color="success" style={{margin: 0}}>{currentDraft.publication.releaseVersion}</Tag>
            <Typography.Text type="secondary" style={{fontSize: 12}}>
              已发布修订 {currentDraft.publication.publishedRevision}
            </Typography.Text>
          </Space>
          {currentDraft.state !== 'PUBLISHED' && (
            <Button
              size="small"
              type="text"
              icon={<CloseOutlined />}
              aria-label="收起生效面板"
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

    <Modal title="确认发布固定修订" open={publishOpen} okText="确认发布" cancelText="返回编辑"
      onCancel={() => setPublishOpen(false)} onOk={confirmPublish}>
      <Space orientation="vertical">
        <Typography.Text>发布版本：{publishConfirmation?.releaseVersion}</Typography.Text>
        <Typography.Text>草稿修订：{publishConfirmation?.expectedRevision}</Typography.Text>
        <Typography.Text>内容摘要：{publishConfirmation?.expectedContentSha256}</Typography.Text>
      </Space>
    </Modal>

    <Modal title="确认放弃此草稿" open={discardOpen} okText="确认放弃" cancelText="继续编辑"
      onCancel={() => setDiscardOpen(false)} onOk={confirmDiscard}>
      <Typography.Paragraph>只放弃当前编辑稿修订 {discardConfirmation?.expectedRevision}。草稿来源发布和已发布版本不会改变。
        {dirty && ' 此页面未暂存的本地修改也会随本次放弃清除。'}
      </Typography.Paragraph>
    </Modal>

    <Modal title="重载服务器修订" open={reloadOpen} okText={`用修订 ${serverRevision?.revision ?? ''} 替换本地编辑`}
      cancelText="保留本地编辑" onCancel={() => setReloadOpen(false)} onOk={confirmReload}>
      <Typography.Paragraph>当前服务器稿为修订 {serverRevision?.revision}。重载会替换此页面中的未暂存标题与正文。</Typography.Paragraph>
    </Modal>

    <Modal title="离开草稿编辑" open={blocker.state === 'blocked'} okText="离开此页" cancelText="留在此页"
      onCancel={() => blocker.reset?.()} onOk={() => blocker.proceed?.()}>
      <Typography.Paragraph>此草稿存在未暂存修改或结果待确认。离开后，未暂存正文不会保存在浏览器中。</Typography.Paragraph>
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
