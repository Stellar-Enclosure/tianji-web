import {isTianquanSessionSnapshot} from '../auth/tianquanSession'
import {ApiError, WorkspaceTable, type WorkspaceTableColumn} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {allowsSnapshotRequirement} from '@stellar-enclosure/stellar-enclosure-web-shared/permissions'
import {Alert, Button, Descriptions, Empty, Modal, Space, Tag, Typography} from 'antd'
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {isProcessReleaseVersion} from '../api/processReleases'
import {processActivationsApi, type ActivationCommand, type ActivationPageDTO,
  type AutomationActivationDTO} from '../api/processActivations'
import {gatewayAuth} from '../auth/gatewayAuth'
import {useAuth} from '../auth/AuthContext'
import {useSyncNotify, useTianjiNotify} from '../components/GlobalNotify'
import {useTianjiPageI18n, type BilingualDictionary} from '../i18n/tianshuI18n'

const ACTIVATE_BUTTON = 'tianji.button.processActivation.activate'
const READ_REQUIREMENT = {mode: 'ALL', codes: ['TIANJI_PROCESS_RELEASE_READ']} as const
const ACTIVATE_REQUIREMENT = {
  mode: 'ALL', codes: ['TIANJI_PROCESS_RELEASE_READ', 'TIANJI_PROCESS_RELEASE_ACTIVATE'],
} as const
const STORAGE_PREFIX = 'tianji.process-activation.v1'
const KNOWN_REJECTIONS = new Set(['TIANJI_PROCESS_VERSION_CONFLICT', 'TIANJI_PROCESS_ACTIVATION_CONFLICT'])
const MAX_REVISION = 999_999_999_999_999

const I18N = {
  'zh-CN': {
    title: '流程生效状态',
    subtitle: '发布版本与当前生效版本分别确认。',
    cannotView: '当前无法查看流程生效状态。',
    cannotViewRecords: '当前无法查看流程生效记录。',
    unavailableCurrent: '暂时无法读取当前生效版本。',
    unavailableConfirm: '暂时无法确认原生效命令。',
    errMismatch: '原命令回执与已保存的生效意图不一致，仍需核查。',
    errMissingReceipt: '原生效命令尚无可见回执。可以再次查证，或用同一命令重试。',
    errLookupFailed: '原命令仍待确认。查询失败没有改变原命令。',
    errCheckingConflict: '当前生效版本已变化，正在查证原命令。',
    errConflictReloaded: '当前生效版本已变化。已重新读取当前状态，请再次确认后使用新命令。',
    errConflictLookupFailed: '冲突后原命令仍待确认。请保留并查证原命令。',
    errUnknown: '生效结果尚未确认。请查证原命令，不要创建第二条生效命令。',
    errUnknownMissing: '原命令尚无回执。可以查证或使用同一命令重试。',
    errConfirmChanged: '当前生效版本或目标发布已变化。请重新读取并再次确认。',
    errStorageFailed: '无法安全保留生效命令。没有发送生效请求。',
    colRevision: '生效修订',
    revisionPrefix: '修订 {rev}',
    colReleaseVersion: '发布版本',
    colActivatedAt: '命令时间（上海）',
    colCommandId: '命令',
    notifyStatusHint: '生效状态提示',
    notifyCannotActivate: '无法设为生效版本',
    notifyUnknownTitle: '生效结果尚未确认',
    notifyUnknownDesc: '请先查证原生效命令或使用同一命令重试。',
    btnVerifyOriginal: '查证原命令',
    btnRetryOriginal: '用同一命令重试',
    notifySuccessTitle: '此命令已生效',
    notifySuccessVersion: '命令生效版本',
    btnActivate: '设为生效',
    btnReload: '重新读取',
    descPublishedVersion: '已发布版本',
    descPendingVersion: '待生效发布版本',
    descCurrentVersion: '当前生效版本',
    noActivationYet: '尚无生效修订',
    unconfirmed: '尚未确认',
    descCurrentRevision: '当前生效修订',
    descActivatedAt: '生效时间（上海）',
    baseDiffersWarning: '当前生效版本与此草稿的来源版本不同，请确认切换影响。',
    loadingCurrent: '正在读取当前生效状态',
    notActiveTag: '当前未生效',
    notActiveHint: '尚无可见的流程生效修订。',
    checkingOriginal: '正在查证原生效命令',
    sendingOriginal: '正在提交原生效命令',
    emptyHistory: '暂无可见的生效历史记录',
    historyFirstPage: '历史首页',
    historyMore: '更多生效历史',
    modalTitle: '确认设为当前生效版本',
    modalOk: '确认生效',
    modalCancel: '返回',
    modalTargetRelease: '目标发布版本：{version}',
    modalExpectedRev: '确认时的当前生效修订：{rev}',
    modalBaseDiffers: '当前生效版本已与此稿来源版本不同。确认后会替换当前指针。',
    modalStaleConfirm: '当前生效版本或目标已变化，请返回并重新确认。',
  },
  'en-US': {
    title: 'Process Activation Status',
    subtitle: '',
    cannotView: 'Unable to view process activation status.',
    cannotViewRecords: 'Unable to view process activation records.',
    unavailableCurrent: 'Temporarily unable to read current active release.',
    unavailableConfirm: 'Temporarily unable to verify original activation command.',
    errMismatch: 'Original command receipt does not match saved activation intent. Verification required.',
    errMissingReceipt: 'No visible receipt for the original activation command yet. Verify again or retry with the same command.',
    errLookupFailed: 'Original command is still unconfirmed. Lookup failure did not alter the original command.',
    errCheckingConflict: 'Current active release changed; verifying the original command.',
    errConflictReloaded: 'Current active release changed. Latest state reloaded; re-confirm to send a new command.',
    errConflictLookupFailed: 'Original command remains unconfirmed after conflict. Keep and verify the original command.',
    errUnknown: 'Activation outcome is unconfirmed. Verify the original command instead of creating a second one.',
    errUnknownMissing: 'No receipt yet for the original command. Verify or retry using the same command.',
    errConfirmChanged: 'Current active release or target release changed. Reload and confirm again.',
    errStorageFailed: 'Unable to safely persist activation command. No request was sent.',
    colRevision: 'Activation Rev',
    revisionPrefix: 'Rev {rev}',
    colReleaseVersion: 'Release Version',
    colActivatedAt: 'Command Time (Shanghai)',
    colCommandId: 'Command',
    notifyStatusHint: 'Activation Status Notice',
    notifyCannotActivate: 'Unable to Activate Release',
    notifyUnknownTitle: 'Activation Outcome Unconfirmed',
    notifyUnknownDesc: 'Verify the original activation command or retry using the same command.',
    btnVerifyOriginal: 'Verify Original Command',
    btnRetryOriginal: 'Retry Same Command',
    notifySuccessTitle: 'Activation Applied',
    notifySuccessVersion: 'Activated Release',
    btnActivate: 'Set Active',
    btnReload: 'Reload',
    descPublishedVersion: 'Published Release',
    descPendingVersion: 'Release to Activate',
    descCurrentVersion: 'Current Active Release',
    noActivationYet: 'No active revision yet',
    unconfirmed: 'Unconfirmed',
    descCurrentRevision: 'Current Active Revision',
    descActivatedAt: 'Activated At (Shanghai)',
    baseDiffersWarning: 'Current active release differs from this draft\'s base release. Verify impact before switching.',
    loadingCurrent: 'Loading current activation status',
    notActiveTag: 'Not Active',
    notActiveHint: 'No visible process activation revisions yet.',
    checkingOriginal: 'Verifying original activation command',
    sendingOriginal: 'Submitting original activation command',
    emptyHistory: 'No visible activation history records',
    historyFirstPage: 'First Page',
    historyMore: 'Load More History',
    modalTitle: 'Confirm Set as Active Release',
    modalOk: 'Confirm Activation',
    modalCancel: 'Back',
    modalTargetRelease: 'Target Release Version: {version}',
    modalExpectedRev: 'Current Active Revision at Confirmation: {rev}',
    modalBaseDiffers: 'Current active release differs from this draft\'s source release. Confirming will replace the active pointer.',
    modalStaleConfirm: 'Current active release or target changed. Go back and confirm again.',
  },
} as const satisfies BilingualDictionary

type ActivationIntent = Readonly<{
  version: 1
  operation: 'ACTIVATE'
  actorFingerprint: string
  tenantId: string
  definitionKey: string
  releaseVersion: string
  expectedActivationRevision: number
  commandId: string
}>

type ReadState =
  | Readonly<{phase: 'loading'}>
  | Readonly<{phase: 'unavailable'; message: string}>
  | Readonly<{phase: 'denied'; message: string}>
  | Readonly<{phase: 'loaded'; page: ActivationPageDTO}>

type IntentState = 'checking' | 'sending' | 'unknown'
type Confirmation = Readonly<{releaseVersion: string; expectedActivationRevision: number}>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeIntent(value: unknown, tenantId: string, definitionKey: string, actorFingerprint: string): ActivationIntent | null {
  if (!isRecord(value) || Object.keys(value).length !== 8
      || value.version !== 1 || value.operation !== 'ACTIVATE'
      || value.actorFingerprint !== actorFingerprint || value.tenantId !== tenantId
      || value.definitionKey !== definitionKey
      || !isProcessReleaseVersion(value.releaseVersion)
      || typeof value.expectedActivationRevision !== 'number'
      || !Number.isSafeInteger(value.expectedActivationRevision) || value.expectedActivationRevision < 0
      || value.expectedActivationRevision > MAX_REVISION
      || typeof value.commandId !== 'string' || !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}(?![\s\S])/.test(value.commandId)) return null
  return value as ActivationIntent
}

async function ownerFingerprint(issuer: string, subject: string): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(['TIANJI_PROCESS_ACTIVATION_OWNER_V1', issuer, subject]))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function storageKey(tenantId: string, definitionKey: string): string {
  return STORAGE_PREFIX + ':' + encodeURIComponent(tenantId) + ':' + encodeURIComponent(definitionKey)
}

function isDenied(failure: unknown): boolean {
  return failure instanceof ApiError && ([401, 403, 404].includes(failure.status)
    || failure.status === 409 && failure.code === 'TIANJI_TENANT_CONTEXT_CHANGED')
}

export type ProcessActivationPanelProps = Readonly<{
  definitionKey: string
  releaseVersion: string
  baseReleaseVersion?: string | null
}>

export function ProcessActivationPanel({definitionKey, releaseVersion, baseReleaseVersion}: ProcessActivationPanelProps) {
  const {status, authorization, allows} = useAuth('process')
  const {t} = useTianjiPageI18n('processActivation', I18N)
  const canRead = status === 'ready' && !!authorization
    && allowsSnapshotRequirement(authorization.snapshot, authorization.binding, isTianquanSessionSnapshot(authorization.snapshot)
      ? {mode: 'ANY', codes: ['tianji.page.defs', 'tianji.page.processReleases']} : READ_REQUIREMENT)
  if (!canRead || !authorization) {
    return <section aria-label={t('title')}>
      <Alert type="warning" showIcon title={t('cannotView')} />
    </section>
  }
  const {identity, binding} = authorization
  const permissionGrant = allowsSnapshotRequirement(authorization.snapshot, authorization.binding, isTianquanSessionSnapshot(authorization.snapshot)
    ? {mode: 'ALL', codes: ['tianji.page.defs', 'tianji:proc:publish']} : ACTIVATE_REQUIREMENT)
  const canActivate = permissionGrant && allows(ACTIVATE_BUTTON)
  const ownerScope = JSON.stringify([identity.issuer, identity.subject, identity.tenantId, binding.requestEpoch, definitionKey])
  return <ActivationObservation key={ownerScope} tenantId={identity.tenantId} issuer={identity.issuer}
    subject={identity.subject} epoch={binding.requestEpoch} definitionKey={definitionKey} releaseVersion={releaseVersion}
    baseReleaseVersion={baseReleaseVersion ?? null} canActivate={canActivate} />
}

export default ProcessActivationPanel

function ActivationObservation({tenantId, issuer, subject, epoch, definitionKey, releaseVersion, baseReleaseVersion,
                                canActivate}: {
  tenantId: string
  issuer: string
  subject: string
  epoch: number
  definitionKey: string
  releaseVersion: string
  baseReleaseVersion: string | null
  canActivate: boolean
}) {
  const {allows} = useAuth()
  const {locale, t} = useTianjiPageI18n('processActivation', I18N)
  const tRef = useRef(t)
  useLayoutEffect(() => { tRef.current = t }, [t])
  const displayTime = useMemo(() => new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
  }), [locale])

  const storeKey = storageKey(tenantId, definitionKey)
  const [actorHash, setActorHash] = useState<string>()
  const [readState, setReadState] = useState<ReadState>({phase: 'loading'})
  const [intent, setIntent] = useState<ActivationIntent>()
  const [intentState, setIntentState] = useState<IntentState>()
  const [commandReceipt, setCommandReceipt] = useState<AutomationActivationDTO>()
  const [storageReady, setStorageReady] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const [posting, setPosting] = useState(false)
  const [writeError, setWriteError] = useState<string>()
  const [historyPage, setHistoryPage] = useState<ActivationPageDTO>()
  const [historyCursor, setHistoryCursor] = useState<string>()
  const [notify, notifyHolder] = useTianjiNotify()
  const alive = useRef(false)
  const inFlight = useRef(false)
  const readController = useRef<AbortController | null>(null)
  const commandController = useRef<AbortController | null>(null)
  const sequence = useRef(0)
  const currentAllows = useRef(allows)

  const isCurrent = useCallback((request?: AbortController, serial?: number) => alive.current
    && gatewayAuth.context.epoch === epoch
    && (request === undefined || !request.signal.aborted)
    && (serial === undefined || serial === sequence.current), [epoch])

  const canMutateNow = useCallback(() => canActivate && currentAllows.current(ACTIVATE_BUTTON)
    && gatewayAuth.context.epoch === epoch, [canActivate, epoch])

  useLayoutEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      sequence.current += 1
      readController.current?.abort()
      commandController.current?.abort()
      readController.current = null
      commandController.current = null
    }
  }, [])

  useLayoutEffect(() => { currentAllows.current = allows }, [allows])

  const clearIntent = useCallback((commandId: string, fingerprint: string) => {
    try {
      const raw = sessionStorage.getItem(storeKey)
      if (!raw) return
      const value: unknown = JSON.parse(raw)
      if (isRecord(value) && value.commandId === commandId && value.tenantId === tenantId
          && value.definitionKey === definitionKey && value.actorFingerprint === fingerprint) {
        sessionStorage.removeItem(storeKey)
      }
    } catch {
      setStorageError(true)
    }
  }, [definitionKey, storeKey, tenantId])

  const applyCommandPage = useCallback((page: ActivationPageDTO, pending: ActivationIntent, fingerprint: string) => {
    setReadState({phase: 'loaded', page})
    const receipt = page.items.find(item => item.commandId === pending.commandId)
    if (!receipt) return 'missing'
    if (receipt.releaseVersion !== pending.releaseVersion
        || receipt.expectedActivationRevision !== pending.expectedActivationRevision) {
      setWriteError(tRef.current('errMismatch'))
      return 'mismatch'
    }
    setCommandReceipt(receipt)
    clearIntent(pending.commandId, fingerprint)
    setIntent(undefined)
    setIntentState(undefined)
    setWriteError(undefined)
    return 'applied'
  }, [clearIntent])

  const readCurrent = useCallback(async (cursor?: string) => {
    if (!isCurrent()) return
    readController.current?.abort()
    const request = new AbortController()
    const serial = ++sequence.current
    readController.current = request
    setReadState({phase: 'loading'})
    try {
      const query = cursor === undefined ? {limit: 20} : {limit: 20, cursor}
      let page: ActivationPageDTO
      try {
        page = await processActivationsApi.list(tenantId, definitionKey, query, request.signal)
      } catch (failure) {
        if (!cursor || !isCurrent(request, serial) || !(failure instanceof ApiError) || failure.status !== 400) throw failure
        page = await processActivationsApi.list(tenantId, definitionKey, {limit: 20}, request.signal)
        cursor = undefined
      }
      if (!isCurrent(request, serial)) return
      setReadState({phase: 'loaded', page})
      setHistoryPage(page)
      setHistoryCursor(cursor)
    } catch (failure) {
      if (!isCurrent(request, serial)) return
      setReadState(isDenied(failure)
        ? {phase: 'denied', message: tRef.current('cannotViewRecords')}
        : {phase: 'unavailable', message: tRef.current('unavailableCurrent')})
    } finally {
      if (readController.current === request) readController.current = null
    }
  }, [definitionKey, isCurrent, tenantId])

  const lookupCommand = useCallback(async (pending: ActivationIntent, fingerprint: string) => {
    if (!isCurrent() || pending.actorFingerprint !== fingerprint || pending.tenantId !== tenantId
        || pending.definitionKey !== definitionKey) return
    readController.current?.abort()
    const request = new AbortController()
    const serial = ++sequence.current
    readController.current = request
    setIntentState('checking')
    setWriteError(undefined)
    try {
      const page = await processActivationsApi.list(tenantId, definitionKey,
        {commandId: pending.commandId}, request.signal)
      if (!isCurrent(request, serial)) return
      const result = applyCommandPage(page, pending, fingerprint)
      if (result !== 'applied') {
        setIntentState('unknown')
        if (result === 'missing') setWriteError(tRef.current('errMissingReceipt'))
      }
    } catch (failure) {
      if (!isCurrent(request, serial)) return
      setReadState(isDenied(failure)
        ? {phase: 'denied', message: tRef.current('cannotViewRecords')}
        : {phase: 'unavailable', message: tRef.current('unavailableConfirm')})
      setIntentState('unknown')
      setWriteError(tRef.current('errLookupFailed'))
    } finally {
      if (readController.current === request) readController.current = null
    }
  }, [applyCommandPage, definitionKey, isCurrent, tenantId])

  useEffect(() => {
    let active = true
    void ownerFingerprint(issuer, subject).then(fingerprint => {
      if (!active || !isCurrent()) return
      setActorHash(fingerprint)
      try {
        const raw = sessionStorage.getItem(storeKey)
        if (raw) {
          const decoded = decodeIntent(JSON.parse(raw) as unknown, tenantId, definitionKey, fingerprint)
          if (decoded) {
            setIntent(decoded)
            setIntentState('checking')
            void lookupCommand(decoded, fingerprint)
            setStorageReady(true)
            return
          }
          sessionStorage.removeItem(storeKey)
        }
        setStorageReady(true)
        void readCurrent()
      } catch {
        setStorageError(true)
        setStorageReady(true)
        void readCurrent()
      }
    }).catch(() => {
      if (!active || !isCurrent()) return
      setStorageError(true)
      setStorageReady(true)
      void readCurrent()
    })
    return () => { active = false }
  }, [definitionKey, isCurrent, issuer, lookupCommand, readCurrent, storeKey, subject, tenantId])

  const sendActivation = async (pending: ActivationIntent, fingerprint: string) => {
    if (!alive.current || !canMutateNow() || !isCurrent() || inFlight.current
        || pending.actorFingerprint !== fingerprint || pending.tenantId !== tenantId
        || pending.definitionKey !== definitionKey) return
    inFlight.current = true
    setPosting(true)
    setIntent(pending)
    setIntentState('sending')
    setWriteError(undefined)
    setDialogOpen(false)
    const request = new AbortController()
    commandController.current = request
    const command: ActivationCommand = {
      releaseVersion: pending.releaseVersion,
      expectedActivationRevision: pending.expectedActivationRevision,
      commandId: pending.commandId,
    }
    try {
      const receipt = await processActivationsApi.activate(tenantId, definitionKey, command, request.signal)
      if (!isCurrent(request)) return
      clearIntent(pending.commandId, fingerprint)
      setIntent(undefined)
      setIntentState(undefined)
      setCommandReceipt(receipt)
      setWriteError(undefined)
      void readCurrent()
    } catch (failure) {
      if (!isCurrent(request)) return
      if (failure instanceof ApiError && failure.status === 409 && KNOWN_REJECTIONS.has(failure.code)) {
        setIntent(pending)
        setIntentState('checking')
        setWriteError(tRef.current('errCheckingConflict'))
        const serial = ++sequence.current
        try {
          const page = await processActivationsApi.list(tenantId, definitionKey,
            {commandId: pending.commandId}, request.signal)
          if (!isCurrent(request, serial)) return
          const result = applyCommandPage(page, pending, fingerprint)
          if (result === 'applied') return
          if (result === 'mismatch') {
            setIntentState('unknown')
            return
          }
          clearIntent(pending.commandId, fingerprint)
          setIntent(undefined)
          setIntentState(undefined)
          setReadState({phase: 'loaded', page})
          setWriteError(tRef.current('errConflictReloaded'))
        } catch (lookupFailure) {
          if (!isCurrent(request)) return
          setIntentState('unknown')
          setReadState(isDenied(lookupFailure)
            ? {phase: 'denied', message: tRef.current('cannotViewRecords')}
            : {phase: 'unavailable', message: tRef.current('unavailableCurrent')})
          setWriteError(tRef.current('errConflictLookupFailed'))
        }
      } else {
        setIntent(pending)
        setIntentState('unknown')
        setWriteError(tRef.current('errUnknown'))
        try {
          const page = await processActivationsApi.list(tenantId, definitionKey,
            {commandId: pending.commandId}, request.signal)
          if (!isCurrent(request)) return
          const result = applyCommandPage(page, pending, fingerprint)
          if (result !== 'applied') {
            setIntent(pending)
            setIntentState('unknown')
            if (result === 'missing') setWriteError(tRef.current('errUnknownMissing'))
          }
        } catch {
          if (!isCurrent(request)) return
          setIntentState('unknown')
        }
      }
    } finally {
      if (commandController.current === request) commandController.current = null
      inFlight.current = false
      if (isCurrent()) setPosting(false)
    }
  }

  const confirmNew = (confirmed: Confirmation) => {
    if (!canMutateNow() || !isCurrent() || inFlight.current || !actorHash || !storageReady || storageError
        || intent || readState.phase !== 'loaded' || !globalThis.crypto?.randomUUID) return
    const currentRevision = readState.page.current?.revision ?? 0
    if (confirmed.releaseVersion !== releaseVersion || confirmed.expectedActivationRevision !== currentRevision) {
      setDialogOpen(false)
      setWriteError(t('errConfirmChanged'))
      return
    }
    const pending: ActivationIntent = {
      version: 1,
      operation: 'ACTIVATE',
      actorFingerprint: actorHash,
      tenantId,
      definitionKey,
      releaseVersion: confirmed.releaseVersion,
      expectedActivationRevision: confirmed.expectedActivationRevision,
      commandId: 'activate-' + globalThis.crypto.randomUUID(),
    }
    try {
      sessionStorage.setItem(storeKey, JSON.stringify(pending))
    } catch {
      setStorageError(true)
      setWriteError(t('errStorageFailed'))
      return
    }
    setIntent(pending)
    void sendActivation(pending, actorHash)
  }

  const openConfirmation = () => {
    if (!canMutateNow() || !mutationAllowed || readState.phase !== 'loaded') return
    setWriteError(undefined)
    setConfirmation({
      releaseVersion,
      expectedActivationRevision: readState.page.current?.revision ?? 0,
    })
    setDialogOpen(true)
  }

  const confirmationIsCurrent = confirmation !== undefined && readState.phase === 'loaded'
    && confirmation.releaseVersion === releaseVersion
    && confirmation.expectedActivationRevision === (readState.page.current?.revision ?? 0)

  const retryOriginal = () => {
    if (intent && intentState === 'unknown' && actorHash && canActivate) {
      void sendActivation(intent, actorHash)
    }
  }

  const checkOriginal = () => {
    if (intent && actorHash) void lookupCommand(intent, actorHash)
  }

  const page = readState.phase === 'loaded' ? readState.page : undefined
  const current = page?.current ?? null
  const mutationAllowed = canActivate && isProcessReleaseVersion(releaseVersion)
    && storageReady && !storageError && !intent && !posting
    && page !== undefined && page.definitionKey === definitionKey
    && (current === null || current.revision < MAX_REVISION)
  const baseDiffersFromCurrent = baseReleaseVersion !== null && current !== null
    && baseReleaseVersion !== current.releaseVersion

  const visibleHistory = page && (historyPage ?? page)
  const columns: WorkspaceTableColumn<AutomationActivationDTO>[] = useMemo(() => [
    {
      title: t('colRevision'),
      dataIndex: 'revision',
      key: 'revision',
      fieldType: 'number',
      align: 'right',
      mono: true,
      width: 110,
      render: (value: number) => t('revisionPrefix', {rev: value}),
    },
    {title: t('colReleaseVersion'), dataIndex: 'releaseVersion', key: 'releaseVersion', fieldType: 'text', strong: true, width: 160},
    {
      title: t('colActivatedAt'),
      dataIndex: 'activatedAt',
      key: 'activatedAt',
      fieldType: 'datetime',
      width: 200,
      render: (value: string) => <time dateTime={value} title={value}>{displayTime.format(new Date(value))}</time>,
    },
    {
      title: t('colCommandId'),
      dataIndex: 'commandId',
      key: 'commandId',
      fieldType: 'text',
      code: true,
      width: 220,
      render: (value: string) => <Typography.Text code>{value}</Typography.Text>,
    },
  ], [displayTime, t])

  useSyncNotify(
    'activation-write-error',
    writeError
      ? {
        level: intentState ? 'warning' : 'error',
        signature: `${intentState ?? 'none'}:${writeError}`,
        title: intentState ? t('notifyStatusHint') : t('notifyCannotActivate'),
        description: writeError,
      }
      : null,
    notify,
  )

  useSyncNotify(
    'activation-unknown-intent',
    intent && intentState === 'unknown'
      ? {
        level: 'warning',
        signature: `${intent.commandId}:${posting}:${readState.phase}`,
        title: t('notifyUnknownTitle'),
        description: t('notifyUnknownDesc'),
        duration: 0,
        actions: (
          <Space wrap>
            <Button size="small" onClick={checkOriginal} disabled={posting || readState.phase === 'loading'}>{t('btnVerifyOriginal')}</Button>
            <Button size="small" type="primary" onClick={retryOriginal} disabled={!canActivate || posting || readState.phase === 'loading'}>
              {t('btnRetryOriginal')}
            </Button>
          </Space>
        ),
      }
      : null,
    notify,
  )

  useSyncNotify(
    'activation-receipt-success',
    commandReceipt
      ? {
        level: 'success',
        signature: `${commandReceipt.commandId}:${commandReceipt.revision}`,
        title: t('notifySuccessTitle'),
        description: (
          <Space wrap>
            <span>{t('notifySuccessVersion')}</span>
            <Tag color="success">{commandReceipt.releaseVersion}</Tag>
            <span>{t('revisionPrefix', {rev: commandReceipt.revision})}</span>
          </Space>
        ),
      }
      : null,
    notify,
  )

  return <section aria-labelledby="process-activation-title" style={{display: 'grid', gap: 14, minWidth: 0}}>
    {notifyHolder}
    <header className="page-heading">
      <div>
        <Typography.Title level={3} id="process-activation-title">{t('title')}</Typography.Title>
        {t('subtitle') && <Typography.Text type="secondary">{t('subtitle')}</Typography.Text>}
      </div>
      <Space wrap>
        {canActivate && <Button type="primary" onClick={openConfirmation} disabled={!mutationAllowed}>
          {t('btnActivate')}
        </Button>}
        <Button onClick={() => { void readCurrent() }}
          disabled={readState.phase === 'loading' || intentState === 'checking' || posting}>
          {t('btnReload')}
        </Button>
      </Space>
    </header>

    <Descriptions size="small" bordered column={{xs: 1, sm: 2}}>
      <Descriptions.Item label={t('descPublishedVersion')}>{releaseVersion}</Descriptions.Item>
      <Descriptions.Item label={t('descPendingVersion')}>{releaseVersion}</Descriptions.Item>
      <Descriptions.Item label={t('descCurrentVersion')}>{current ? current.releaseVersion : page ? t('noActivationYet') : t('unconfirmed')}</Descriptions.Item>
      {current && <Descriptions.Item label={t('descCurrentRevision')}>{t('revisionPrefix', {rev: current.revision})}</Descriptions.Item>}
      {current && <Descriptions.Item label={t('descActivatedAt')}><time dateTime={current.activatedAt} title={current.activatedAt}>{displayTime.format(new Date(current.activatedAt))}</time></Descriptions.Item>}
    </Descriptions>

    {baseDiffersFromCurrent && <Tag color="warning" style={{justifySelf: 'start', margin: 0}}>
      {t('baseDiffersWarning')}
    </Tag>}
    {readState.phase === 'loading' && <div role="status">{t('loadingCurrent')}</div>}
    {readState.phase === 'denied' && <Alert type="warning" showIcon title={readState.message} />}
    {readState.phase === 'unavailable' && <Alert type="warning" showIcon title={readState.message} />}
    {readState.phase === 'loaded' && !current && page?.items.length === 0 && (
      <Space size={6} wrap>
        <Tag style={{margin: 0}}>{t('notActiveTag')}</Tag>
        <Typography.Text type="secondary" style={{fontSize: 12}}>{t('notActiveHint')}</Typography.Text>
      </Space>
    )}
    {intent && intentState === 'checking' && <div role="status">{t('checkingOriginal')}</div>}
    {intent && intentState === 'sending' && <div role="status">{t('sendingOriginal')}</div>}

    {visibleHistory?.items.length ? <WorkspaceTable<AutomationActivationDTO> rowKey="commandId" columns={columns}
      dataSource={[...visibleHistory.items]} />
      : visibleHistory && <Empty description={t('emptyHistory')} />}
    {visibleHistory && (historyCursor || visibleHistory.nextCursor) && <Space wrap>
      {historyCursor && <Button disabled={posting || intentState === 'checking'} onClick={() => { void readCurrent() }}>{t('historyFirstPage')}</Button>}
      {visibleHistory.nextCursor && <Button disabled={posting || intentState === 'checking'}
        onClick={() => { void readCurrent(visibleHistory.nextCursor ?? undefined) }}>{t('historyMore')}</Button>}
    </Space>}

    <Modal title={t('modalTitle')} open={dialogOpen} okText={t('modalOk')} cancelText={t('modalCancel')}
      confirmLoading={posting} destroyOnHidden onCancel={() => setDialogOpen(false)}
      okButtonProps={{disabled: !mutationAllowed || !confirmationIsCurrent}} onOk={() => {
        if (!confirmation || !confirmationIsCurrent) {
          setDialogOpen(false)
          setWriteError(t('errConfirmChanged'))
          return
        }
        confirmNew(confirmation)
      }}>
      {page && <Space orientation="vertical" className="full-width">
        <Typography.Text>{t('modalTargetRelease', {version: confirmation?.releaseVersion ?? releaseVersion})}</Typography.Text>
        <Typography.Text>{t('modalExpectedRev', {rev: confirmation?.expectedActivationRevision ?? current?.revision ?? 0})}</Typography.Text>
        {baseDiffersFromCurrent && <Alert type="warning" showIcon
          message={t('modalBaseDiffers')} />}
      </Space>}
      {!confirmationIsCurrent && <Alert type="warning" showIcon title={t('modalStaleConfirm')} />}
    </Modal>
  </section>
}
