import {EditOutlined, FolderOpenOutlined, PlusOutlined, TagOutlined} from '@ant-design/icons'
import {ApiError} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Alert, Badge, Button, Input, Modal, Select, Space, Switch, Tag, Typography} from 'antd'
import {useMemo, useState} from 'react'
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_GROUP_NAME,
  DEFAULT_TYPE_CODE,
  DEFAULT_TYPE_NAME,
  processTaxonomyApi,
  type ProcessDefinitionClassificationDTO,
  type ProcessGroupDTO,
  type ProcessTaxonomyTreeDTO,
  type ProcessTypeDTO,
} from '../../api/processTaxonomy'

export type SelectedTaxonomyFilter = Readonly<{
  groupCode?: string
  typeCode?: string
}>

function nextCommandId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
  return `${prefix}-${uuid}`
}

export function buildFallbackGroups(tree: ProcessTaxonomyTreeDTO | undefined): readonly ProcessGroupDTO[] {
  if (tree && tree.groups.length > 0) return tree.groups
  const epoch = '1970-01-01T00:00:00.000000Z'
  return [{
    groupCode: DEFAULT_GROUP_CODE,
    name: DEFAULT_GROUP_NAME,
    description: '系统内置默认分组',
    builtIn: true,
    enabled: true,
    definitionCount: 0,
    createdAt: epoch,
    updatedAt: epoch,
    types: [{
      typeCode: DEFAULT_TYPE_CODE,
      groupCode: DEFAULT_GROUP_CODE,
      name: DEFAULT_TYPE_NAME,
      description: '系统内置未分类类型',
      builtIn: true,
      enabled: true,
      definitionCount: 0,
      createdAt: epoch,
      updatedAt: epoch,
    }],
  }]
}

export function ProcessTaxonomyModals({
  tenant,
  canManage,
  groups,
  groupModal,
  onCloseGroupModal,
  onGroupSaved,
  typeModal,
  onCloseTypeModal,
  onTypeSaved,
  bindModal,
  onCloseBindModal,
  onClassificationBound,
  onOpenQuickGroup,
  onOpenQuickType,
}: {
  tenant: string
  canManage: boolean
  groups: readonly ProcessGroupDTO[]
  groupModal: Readonly<{mode: 'create'} | {mode: 'edit'; group: ProcessGroupDTO}> | null
  onCloseGroupModal: () => void
  onGroupSaved: (group: ProcessGroupDTO) => void
  typeModal: Readonly<{mode: 'create'; group: ProcessGroupDTO} | {mode: 'edit'; group: ProcessGroupDTO; item: ProcessTypeDTO}> | null
  onCloseTypeModal: () => void
  onTypeSaved: (item: ProcessTypeDTO) => void
  bindModal: Readonly<{definitionKey: string; groupCode: string; typeCode: string}> | null
  onCloseBindModal: () => void
  onClassificationBound: (bound: ProcessDefinitionClassificationDTO) => void
  onOpenQuickGroup?: () => void
  onOpenQuickType?: (group: ProcessGroupDTO) => void
}) {
  const [groupName, setGroupName] = useState('')
  const [groupDescription, setGroupDescription] = useState('')
  const [groupEnabled, setGroupEnabled] = useState(true)
  const [groupSaving, setGroupSaving] = useState(false)
  const [groupError, setGroupError] = useState<string>()

  const [typeName, setTypeName] = useState('')
  const [typeDescription, setTypeDescription] = useState('')
  const [typeEnabled, setTypeEnabled] = useState(true)
  const [typeSaving, setTypeSaving] = useState(false)
  const [typeError, setTypeError] = useState<string>()

  const [bindGroupCode, setBindGroupCode] = useState('')
  const [bindTypeCode, setBindTypeCode] = useState('')
  const [bindSaving, setBindSaving] = useState(false)
  const [bindError, setBindError] = useState<string>()

  const [lastGroupModal, setLastGroupModal] = useState(groupModal)
  if (groupModal !== lastGroupModal) {
    setLastGroupModal(groupModal)
    setGroupError(undefined)
    if (groupModal?.mode === 'edit') {
      setGroupName(groupModal.group.name)
      setGroupDescription(groupModal.group.description ?? '')
      setGroupEnabled(groupModal.group.enabled)
    } else {
      setGroupName('')
      setGroupDescription('')
      setGroupEnabled(true)
    }
  }

  const [lastTypeModal, setLastTypeModal] = useState(typeModal)
  if (typeModal !== lastTypeModal) {
    setLastTypeModal(typeModal)
    setTypeError(undefined)
    if (typeModal?.mode === 'edit') {
      setTypeName(typeModal.item.name)
      setTypeDescription(typeModal.item.description ?? '')
      setTypeEnabled(typeModal.item.enabled)
    } else {
      setTypeName('')
      setTypeDescription('')
      setTypeEnabled(true)
    }
  }

  const [lastBindModal, setLastBindModal] = useState(bindModal)
  if (bindModal !== lastBindModal) {
    setLastBindModal(bindModal)
    setBindError(undefined)
    setBindGroupCode(bindModal?.groupCode ?? DEFAULT_GROUP_CODE)
    setBindTypeCode(bindModal?.typeCode ?? DEFAULT_TYPE_CODE)
  }

  const activeBindGroup = useMemo(
    () => groups.find(item => item.groupCode === bindGroupCode),
    [bindGroupCode, groups],
  )

  const submitGroup = async () => {
    if (!groupModal || !canManage || groupSaving) return
    if (!groupName.trim()) {
      setGroupError('请填写分组名称。')
      return
    }
    setGroupSaving(true)
    setGroupError(undefined)
    try {
      const saved = groupModal.mode === 'create'
        ? await processTaxonomyApi.createGroup(tenant, {
          name: groupName.trim(),
          description: groupDescription.trim() ? groupDescription.trim() : null,
          commandId: nextCommandId('pg-create'),
        })
        : await processTaxonomyApi.updateGroup(tenant, groupModal.group.groupCode, {
          name: groupName.trim(),
          description: groupDescription.trim() ? groupDescription.trim() : null,
          enabled: groupEnabled,
          commandId: nextCommandId('pg-update'),
        })
      onGroupSaved(saved)
      onCloseGroupModal()
    } catch (failure) {
      setGroupError(failure instanceof ApiError && failure.status === 409
        ? '分组名称已存在，请更换其他名称。'
        : '保存分组失败，请检查名称后重试。')
    } finally {
      setGroupSaving(false)
    }
  }

  const submitType = async () => {
    if (!typeModal || !canManage || typeSaving) return
    if (!typeName.trim()) {
      setTypeError('请填写流程类型名称。')
      return
    }
    setTypeSaving(true)
    setTypeError(undefined)
    try {
      const saved = typeModal.mode === 'create'
        ? await processTaxonomyApi.createType(tenant, typeModal.group.groupCode, {
          name: typeName.trim(),
          description: typeDescription.trim() ? typeDescription.trim() : null,
          commandId: nextCommandId('pt-create'),
        })
        : await processTaxonomyApi.updateType(tenant, typeModal.group.groupCode, typeModal.item.typeCode, {
          name: typeName.trim(),
          description: typeDescription.trim() ? typeDescription.trim() : null,
          enabled: typeEnabled,
          commandId: nextCommandId('pt-update'),
        })
      onTypeSaved(saved)
      onCloseTypeModal()
    } catch (failure) {
      setTypeError(failure instanceof ApiError && failure.status === 409
        ? '同一分组下已存在同名流程类型，请更换名称。'
        : '保存流程类型失败，请检查名称后重试。')
    } finally {
      setTypeSaving(false)
    }
  }

  const submitBind = async () => {
    if (!bindModal || !canManage || bindSaving) return
    if (!bindGroupCode || !bindTypeCode) {
      setBindError('请选择所属分组和流程类型。')
      return
    }
    setBindSaving(true)
    setBindError(undefined)
    try {
      const saved = await processTaxonomyApi.bindClassification(tenant, bindModal.definitionKey, {
        groupCode: bindGroupCode,
        typeCode: bindTypeCode,
        commandId: nextCommandId('pd-bind'),
      })
      onClassificationBound(saved)
      onCloseBindModal()
    } catch {
      setBindError('保存流程分类归属失败，请确认所选分组与类型有效后重试。')
    } finally {
      setBindSaving(false)
    }
  }

  return (
    <>
      <Modal
        title={groupModal?.mode === 'edit' ? '编辑流程分组' : '新建流程分组'}
        open={groupModal !== null}
        okText={groupModal?.mode === 'edit' ? '保存分组' : '创建分组'}
        cancelText="取消"
        confirmLoading={groupSaving}
        onCancel={onCloseGroupModal}
        onOk={() => void submitGroup()}
        destroyOnHidden
      >
        <Space orientation="vertical" size="small" className="full-width">
          {groupError && <Alert type="error" showIcon message={groupError} />}
          <label htmlFor="taxonomy-group-name">分组名称</label>
          <Input
            id="taxonomy-group-name"
            aria-label="分组名称"
            autoComplete="off"
            maxLength={64}
            placeholder="例如：财务审批、人事协同"
            value={groupName}
            onChange={event => setGroupName(event.target.value)}
          />
          <label htmlFor="taxonomy-group-desc">分组说明（可选）</label>
          <Input.TextArea
            id="taxonomy-group-desc"
            aria-label="分组说明（可选）"
            rows={3}
            maxLength={256}
            placeholder="简要说明该分组涵盖的业务领域"
            value={groupDescription}
            onChange={event => setGroupDescription(event.target.value)}
          />
          {groupModal?.mode === 'edit' && !groupModal.group.builtIn && (
            <Space>
              <label htmlFor="taxonomy-group-enabled">启用状态</label>
              <Switch
                id="taxonomy-group-enabled"
                checked={groupEnabled}
                onChange={checked => setGroupEnabled(checked)}
              />
            </Space>
          )}
        </Space>
      </Modal>

      <Modal
        title={typeModal?.mode === 'edit' ? '编辑流程类型' : '新建流程类型'}
        open={typeModal !== null}
        okText={typeModal?.mode === 'edit' ? '保存类型' : '创建类型'}
        cancelText="取消"
        confirmLoading={typeSaving}
        onCancel={onCloseTypeModal}
        onOk={() => void submitType()}
        destroyOnHidden
      >
        <Space orientation="vertical" size="small" className="full-width">
          {typeError && <Alert type="error" showIcon message={typeError} />}
          <div>
            <Typography.Text type="secondary">所属分组：</Typography.Text>
            <Tag color="blue" style={{marginInlineStart: 6}}>{typeModal?.group.name}</Tag>
          </div>
          <label htmlFor="taxonomy-type-name">流程类型名称</label>
          <Input
            id="taxonomy-type-name"
            aria-label="流程类型名称"
            autoComplete="off"
            maxLength={64}
            placeholder="例如：差旅报销、预算调整"
            value={typeName}
            onChange={event => setTypeName(event.target.value)}
          />
          <label htmlFor="taxonomy-type-desc">类型说明（可选）</label>
          <Input.TextArea
            id="taxonomy-type-desc"
            aria-label="类型说明（可选）"
            rows={3}
            maxLength={256}
            placeholder="说明该类型的适用流程场景"
            value={typeDescription}
            onChange={event => setTypeDescription(event.target.value)}
          />
          {typeModal?.mode === 'edit' && !typeModal.item.builtIn && (
            <Space>
              <label htmlFor="taxonomy-type-enabled">启用状态</label>
              <Switch
                id="taxonomy-type-enabled"
                checked={typeEnabled}
                onChange={checked => setTypeEnabled(checked)}
              />
            </Space>
          )}
        </Space>
      </Modal>

      <Modal
        title={bindModal ? `调整流程分类 · ${bindModal.definitionKey}` : '调整流程分类'}
        open={bindModal !== null}
        okText="保存分类"
        cancelText="取消"
        confirmLoading={bindSaving}
        onCancel={onCloseBindModal}
        onOk={() => void submitBind()}
        destroyOnHidden
      >
        <Space orientation="vertical" size="small" className="full-width">
          {bindError && <Alert type="error" showIcon message={bindError} />}
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            <label htmlFor="rebind-group-select">所属分组</label>
            {onOpenQuickGroup && (
              <Button type="link" size="small" icon={<PlusOutlined />} onClick={onOpenQuickGroup}>
                新建分组
              </Button>
            )}
          </div>
          <Select
            id="rebind-group-select"
            aria-label="调整所属分组"
            className="full-width"
            value={bindGroupCode || undefined}
            options={groups.filter(g => g.enabled || g.groupCode === bindGroupCode).map(group => ({
              value: group.groupCode,
              label: group.name,
            }))}
            onChange={(nextGroup: string) => {
              setBindGroupCode(nextGroup)
              const matched = groups.find(item => item.groupCode === nextGroup)
              const firstEnabled = matched?.types.find(item => item.enabled) ?? matched?.types[0]
              setBindTypeCode(firstEnabled?.typeCode ?? '')
            }}
          />
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            <label htmlFor="rebind-type-select">流程类型</label>
            {onOpenQuickType && activeBindGroup && (
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => onOpenQuickType(activeBindGroup)}
              >
                新建类型
              </Button>
            )}
          </div>
          <Select
            id="rebind-type-select"
            aria-label="调整流程类型"
            className="full-width"
            value={bindTypeCode || undefined}
            placeholder={activeBindGroup?.types.length ? '请选择流程类型' : '该分组下暂无类型，请先新建类型'}
            options={(activeBindGroup?.types ?? [])
              .filter(item => item.enabled || item.typeCode === bindTypeCode)
              .map(item => ({value: item.typeCode, label: item.name}))}
            onChange={(nextType: string) => setBindTypeCode(nextType)}
          />
        </Space>
      </Modal>
    </>
  )
}

export function ProcessTaxonomySidebar({
  tree,
  selected,
  canManage,
  onSelect,
  onCreateGroup,
  onEditGroup,
  onCreateType,
  onEditType,
}: {
  tree: ProcessTaxonomyTreeDTO | undefined
  selected: SelectedTaxonomyFilter
  canManage: boolean
  onSelect: (next: SelectedTaxonomyFilter) => void
  onCreateGroup: () => void
  onEditGroup: (group: ProcessGroupDTO) => void
  onCreateType: (group: ProcessGroupDTO) => void
  onEditType: (group: ProcessGroupDTO, item: ProcessTypeDTO) => void
}) {
  const groups = useMemo(() => buildFallbackGroups(tree), [tree])
  const totalCount = useMemo(
    () => groups.reduce((acc, item) => acc + item.definitionCount, 0),
    [groups],
  )
  const allActive = !selected.groupCode && !selected.typeCode

  return (
    <aside aria-label="流程分类导航" className="taxonomy-sidebar surface-card">
      <div className="taxonomy-sidebar__header">
        <Typography.Text strong>流程分组与类型</Typography.Text>
        {canManage && (
          <Button
            type="link"
            size="small"
            icon={<PlusOutlined aria-hidden="true" />}
            aria-label="新建分组"
            onClick={onCreateGroup}
          >
            新建分组
          </Button>
        )}
      </div>

      <div className="taxonomy-tree" role="tree" aria-label="流程分组树">
        <button
          type="button"
          role="treeitem"
          aria-selected={allActive}
          className={`taxonomy-tree__item taxonomy-tree__item--root${allActive ? ' is-active' : ''}`}
          onClick={() => onSelect({})}
        >
          <span className="taxonomy-tree__label">全部流程</span>
          <Badge count={totalCount} showZero color="#8c9bab" />
        </button>

        {groups.map(group => {
          const groupSelected = selected.groupCode === group.groupCode && !selected.typeCode
          return (
            <div key={group.groupCode} className="taxonomy-tree__group">
              <div className={`taxonomy-tree__row${groupSelected ? ' is-active' : ''}`}>
                <button
                  type="button"
                  role="treeitem"
                  aria-selected={groupSelected}
                  className="taxonomy-tree__item"
                  onClick={() => onSelect({groupCode: group.groupCode})}
                >
                  <FolderOpenOutlined aria-hidden="true" style={{color: '#1677ff'}} />
                  <span className="taxonomy-tree__label" title={group.description ?? group.name}>
                    {group.name}
                    {!group.enabled && <Tag style={{marginInlineStart: 4}}>停用</Tag>}
                  </span>
                  <Badge count={group.definitionCount} showZero color={groupSelected ? '#1677ff' : '#d0d7e2'} />
                </button>
                {canManage && (
                  <span className="taxonomy-tree__actions">
                    <Button
                      type="text"
                      size="small"
                      icon={<PlusOutlined aria-hidden="true" />}
                      title={`在 ${group.name} 下新建类型`}
                      aria-label={`在 ${group.name} 下新建类型`}
                      onClick={() => onCreateType(group)}
                    />
                    {!group.builtIn && (
                      <Button
                        type="text"
                        size="small"
                        icon={<EditOutlined aria-hidden="true" />}
                        title={`编辑分组 ${group.name}`}
                        aria-label={`编辑分组 ${group.name}`}
                        onClick={() => onEditGroup(group)}
                      />
                    )}
                  </span>
                )}
              </div>

              {group.types.length > 0 && (
                <div className="taxonomy-tree__children" role="group">
                  {group.types.map(item => {
                    const typeSelected = selected.groupCode === group.groupCode && selected.typeCode === item.typeCode
                    return (
                      <div key={item.typeCode} className={`taxonomy-tree__row taxonomy-tree__row--child${typeSelected ? ' is-active' : ''}`}>
                        <button
                          type="button"
                          role="treeitem"
                          aria-selected={typeSelected}
                          className="taxonomy-tree__item"
                          onClick={() => onSelect({groupCode: group.groupCode, typeCode: item.typeCode})}
                        >
                          <TagOutlined aria-hidden="true" style={{color: '#64748b'}} />
                          <span className="taxonomy-tree__label" title={item.description ?? item.name}>
                            {item.name}
                            {!item.enabled && <Tag style={{marginInlineStart: 4}}>停用</Tag>}
                          </span>
                          <Badge count={item.definitionCount} showZero color={typeSelected ? '#1677ff' : '#e2e8f0'} />
                        </button>
                        {canManage && !item.builtIn && (
                          <span className="taxonomy-tree__actions">
                            <Button
                              type="text"
                              size="small"
                              icon={<EditOutlined aria-hidden="true" />}
                              title={`编辑类型 ${item.name}`}
                              aria-label={`编辑类型 ${item.name}`}
                              onClick={() => onEditType(group, item)}
                            />
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </aside>
  )
}
