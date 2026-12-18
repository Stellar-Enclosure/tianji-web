import {
  AppstoreOutlined,
  EditOutlined,
  FolderOpenOutlined,
  FolderOutlined,
  PlusOutlined,
  SearchOutlined,
  TagOutlined,
} from '@ant-design/icons'
import {ApiError} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {Button, Card, Empty, Input, Modal, Select, Space, Switch, Tag, Tooltip, Tree, Typography, type TreeDataNode} from 'antd'
import {useMemo, useState, type Key} from 'react'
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
import {useTianjiLocale, type TianjiLocale} from '../../i18n/tianshuI18n'
import {useTianjiNotify} from '../GlobalNotify'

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

export function buildFallbackGroups(
  tree: ProcessTaxonomyTreeDTO | undefined,
  locale: TianjiLocale = 'zh-CN',
): readonly ProcessGroupDTO[] {
  if (tree && tree.groups.length > 0) return tree.groups
  const isEn = locale === 'en-US'
  const epoch = '1970-01-01T00:00:00.000000Z'
  return [{
    groupCode: DEFAULT_GROUP_CODE,
    name: isEn ? 'Default Group' : DEFAULT_GROUP_NAME,
    description: isEn ? 'Built-in default group' : '系统内置默认分组',
    builtIn: true,
    enabled: true,
    definitionCount: 0,
    createdAt: epoch,
    updatedAt: epoch,
    types: [{
      typeCode: DEFAULT_TYPE_CODE,
      groupCode: DEFAULT_GROUP_CODE,
      name: isEn ? 'Uncategorized' : DEFAULT_TYPE_NAME,
      description: isEn ? 'Built-in uncategorized type' : '系统内置未分类类型',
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
  const {isEn} = useTianjiLocale()
  const [notify, notifyHolder] = useTianjiNotify()
  const [groupName, setGroupName] = useState('')
  const [groupDescription, setGroupDescription] = useState('')
  const [groupEnabled, setGroupEnabled] = useState(true)
  const [groupSaving, setGroupSaving] = useState(false)

  const [typeName, setTypeName] = useState('')
  const [typeDescription, setTypeDescription] = useState('')
  const [typeEnabled, setTypeEnabled] = useState(true)
  const [typeSaving, setTypeSaving] = useState(false)

  const [bindGroupCode, setBindGroupCode] = useState('')
  const [bindTypeCode, setBindTypeCode] = useState('')
  const [bindSaving, setBindSaving] = useState(false)

  const [lastGroupModal, setLastGroupModal] = useState(groupModal)
  if (groupModal !== lastGroupModal) {
    setLastGroupModal(groupModal)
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
      notify.warning(isEn ? 'Please enter a group name.' : '请填写分组名称。')
      return
    }
    setGroupSaving(true)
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
      notify.success(groupModal.mode === 'create'
        ? {
          title: isEn ? 'Process group created' : '流程分组已创建',
          description: isEn
            ? `Group "${saved.name}" created. You can now add process types under it.`
            : `分组“${saved.name}”创建成功，可在其下继续新建流程类型。`,
        }
        : {
          title: isEn ? 'Process group saved' : '流程分组已保存',
          description: isEn ? `Group "${saved.name}" has been updated.` : `分组“${saved.name}”已更新。`,
        })
      onGroupSaved(saved)
      onCloseGroupModal()
    } catch (failure) {
      notify.error(failure instanceof ApiError && failure.status === 409
        ? (isEn ? 'A group with this name already exists. Choose another name.' : '分组名称已存在，请更换其他名称。')
        : (isEn ? 'Failed to save group. Check the name and retry.' : '保存分组失败，请检查名称后重试。'))
    } finally {
      setGroupSaving(false)
    }
  }

  const submitType = async () => {
    if (!typeModal || !canManage || typeSaving) return
    if (!typeName.trim()) {
      notify.warning(isEn ? 'Please enter a process type name.' : '请填写流程类型名称。')
      return
    }
    setTypeSaving(true)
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
      notify.success(typeModal.mode === 'create'
        ? {
          title: isEn ? 'Process type created' : '流程类型已创建',
          description: isEn
            ? `Added type "${saved.name}" under "${typeModal.group.name}".`
            : `已在“${typeModal.group.name}”下新增类型“${saved.name}”。`,
        }
        : {
          title: isEn ? 'Process type saved' : '流程类型已保存',
          description: isEn ? `Type "${saved.name}" has been updated.` : `类型“${saved.name}”已更新。`,
        })
      onTypeSaved(saved)
      onCloseTypeModal()
    } catch (failure) {
      notify.error(failure instanceof ApiError && failure.status === 409
        ? (isEn ? 'A process type with this name already exists in this group.' : '同一分组下已存在同名流程类型，请更换名称。')
        : (isEn ? 'Failed to save process type. Check the name and retry.' : '保存流程类型失败，请检查名称后重试。'))
    } finally {
      setTypeSaving(false)
    }
  }

  const submitBind = async () => {
    if (!bindModal || !canManage || bindSaving) return
    if (!bindGroupCode || !bindTypeCode) {
      notify.warning(isEn ? 'Please select both a group and a process type.' : '请选择所属分组和流程类型。')
      return
    }
    setBindSaving(true)
    try {
      const saved = await processTaxonomyApi.bindClassification(tenant, bindModal.definitionKey, {
        groupCode: bindGroupCode,
        typeCode: bindTypeCode,
        commandId: nextCommandId('pd-bind'),
      })
      notify.success({
        title: isEn ? 'Process classification updated' : '流程分类已更新',
        description: isEn
          ? `${saved.definitionKey} is now assigned to "${saved.groupName} / ${saved.typeName}".`
          : `${saved.definitionKey} 已归属至“${saved.groupName} / ${saved.typeName}”。`,
      })
      onClassificationBound(saved)
      onCloseBindModal()
    } catch {
      notify.error(isEn
        ? 'Failed to update classification. Ensure the selected group and type are valid.'
        : '保存流程分类归属失败，请确认所选分组与类型有效后重试。')
    } finally {
      setBindSaving(false)
    }
  }

  return (
    <>
      {notifyHolder}
      <Modal
        title={groupModal?.mode === 'edit' ? (isEn ? 'Edit Process Group' : '编辑流程分组') : (isEn ? 'New Process Group' : '新建流程分组')}
        open={groupModal !== null}
        okText={groupModal?.mode === 'edit' ? (isEn ? 'Save Group' : '保存分组') : (isEn ? 'Create Group' : '创建分组')}
        cancelText={isEn ? 'Cancel' : '取消'}
        confirmLoading={groupSaving}
        onCancel={onCloseGroupModal}
        onOk={() => void submitGroup()}
        destroyOnHidden
      >
        <Space orientation="vertical" size="small" className="full-width">
          <label htmlFor="taxonomy-group-name">{isEn ? 'Group Name' : '分组名称'}</label>
          <Input
            id="taxonomy-group-name"
            aria-label={isEn ? 'Group Name' : '分组名称'}
            autoComplete="off"
            maxLength={64}
            placeholder={isEn ? 'e.g. Finance Approval, HR Operations' : '例如：财务审批、人事协同'}
            value={groupName}
            onChange={event => setGroupName(event.target.value)}
          />
          <label htmlFor="taxonomy-group-desc">{isEn ? 'Description (Optional)' : '分组说明（可选）'}</label>
          <Input.TextArea
            id="taxonomy-group-desc"
            aria-label={isEn ? 'Description (Optional)' : '分组说明（可选）'}
            rows={3}
            maxLength={256}
            placeholder={isEn ? 'Briefly describe the business domain of this group' : '简要说明该分组涵盖的业务领域'}
            value={groupDescription}
            onChange={event => setGroupDescription(event.target.value)}
          />
          {groupModal?.mode === 'edit' && !groupModal.group.builtIn && (
            <Space>
              <label htmlFor="taxonomy-group-enabled">{isEn ? 'Enabled' : '启用状态'}</label>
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
        title={typeModal?.mode === 'edit' ? (isEn ? 'Edit Process Type' : '编辑流程类型') : (isEn ? 'New Process Type' : '新建流程类型')}
        open={typeModal !== null}
        okText={typeModal?.mode === 'edit' ? (isEn ? 'Save Type' : '保存类型') : (isEn ? 'Create Type' : '创建类型')}
        cancelText={isEn ? 'Cancel' : '取消'}
        confirmLoading={typeSaving}
        onCancel={onCloseTypeModal}
        onOk={() => void submitType()}
        destroyOnHidden
      >
        <Space orientation="vertical" size="small" className="full-width">
          <div>
            <Typography.Text type="secondary">{isEn ? 'Group:' : '所属分组：'}</Typography.Text>
            <Tag color="blue" style={{marginInlineStart: 6}}>{typeModal?.group.name}</Tag>
          </div>
          <label htmlFor="taxonomy-type-name">{isEn ? 'Process Type Name' : '流程类型名称'}</label>
          <Input
            id="taxonomy-type-name"
            aria-label={isEn ? 'Process Type Name' : '流程类型名称'}
            autoComplete="off"
            maxLength={64}
            placeholder={isEn ? 'e.g. Travel Expense, Budget Adjustment' : '例如：差旅报销、预算调整'}
            value={typeName}
            onChange={event => setTypeName(event.target.value)}
          />
          <label htmlFor="taxonomy-type-desc">{isEn ? 'Description (Optional)' : '类型说明（可选）'}</label>
          <Input.TextArea
            id="taxonomy-type-desc"
            aria-label={isEn ? 'Description (Optional)' : '类型说明（可选）'}
            rows={3}
            maxLength={256}
            placeholder={isEn ? 'Describe applicable process scenarios for this type' : '说明该类型的适用流程场景'}
            value={typeDescription}
            onChange={event => setTypeDescription(event.target.value)}
          />
          {typeModal?.mode === 'edit' && !typeModal.item.builtIn && (
            <Space>
              <label htmlFor="taxonomy-type-enabled">{isEn ? 'Enabled' : '启用状态'}</label>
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
        title={bindModal
          ? (isEn ? `Update Classification · ${bindModal.definitionKey}` : `调整流程分类 · ${bindModal.definitionKey}`)
          : (isEn ? 'Update Classification' : '调整流程分类')}
        open={bindModal !== null}
        okText={isEn ? 'Save Classification' : '保存分类'}
        cancelText={isEn ? 'Cancel' : '取消'}
        confirmLoading={bindSaving}
        onCancel={onCloseBindModal}
        onOk={() => void submitBind()}
        destroyOnHidden
      >
        <Space orientation="vertical" size="small" className="full-width">
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
            <label htmlFor="rebind-group-select">{isEn ? 'Group' : '所属分组'}</label>
            {onOpenQuickGroup && (
              <Button type="link" size="small" icon={<PlusOutlined />} onClick={onOpenQuickGroup}>
                {isEn ? 'New Group' : '新建分组'}
              </Button>
            )}
          </div>
          <Select
            id="rebind-group-select"
            aria-label={isEn ? 'Select group' : '调整所属分组'}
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
            <label htmlFor="rebind-type-select">{isEn ? 'Process Type' : '流程类型'}</label>
            {onOpenQuickType && activeBindGroup && (
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => onOpenQuickType(activeBindGroup)}
              >
                {isEn ? 'New Type' : '新建类型'}
              </Button>
            )}
          </div>
          <Select
            id="rebind-type-select"
            aria-label={isEn ? 'Select process type' : '调整流程类型'}
            className="full-width"
            value={bindTypeCode || undefined}
            placeholder={activeBindGroup?.types.length
              ? (isEn ? 'Select a process type' : '请选择流程类型')
              : (isEn ? 'No types in this group yet; create one first' : '该分组下暂无类型，请先新建类型')}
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
  const {locale, isEn} = useTianjiLocale()
  const groups = useMemo(() => buildFallbackGroups(tree, locale), [locale, tree])
  const [keyword, setKeyword] = useState('')
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<ReadonlySet<string>>(() => new Set())
  const normalizedKeyword = keyword.trim().toLowerCase()

  const totalCount = useMemo(
    () => groups.reduce((acc, item) => acc + item.definitionCount, 0),
    [groups],
  )

  const filteredGroups = useMemo(() => {
    if (!normalizedKeyword) return groups
    return groups.flatMap(group => {
      const groupHit = group.name.toLowerCase().includes(normalizedKeyword)
        || (group.description ?? '').toLowerCase().includes(normalizedKeyword)
      if (groupHit) return [group]
      const matchingTypes = group.types.filter(
        item => item.name.toLowerCase().includes(normalizedKeyword)
          || (item.description ?? '').toLowerCase().includes(normalizedKeyword),
      )
      return matchingTypes.length > 0 ? [{...group, types: matchingTypes}] : []
    })
  }, [groups, normalizedKeyword])

  const allGroupKeys = useMemo(
    () => filteredGroups.map(group => `group:${group.groupCode}`),
    [filteredGroups],
  )

  const expandedKeys = useMemo<Key[]>(() => {
    if (normalizedKeyword) return allGroupKeys
    return allGroupKeys.filter(key => !collapsedGroupKeys.has(key))
  }, [allGroupKeys, collapsedGroupKeys, normalizedKeyword])

  const expandedSet = useMemo(() => new Set(expandedKeys.map(String)), [expandedKeys])

  const selectedTreeKey = selected.groupCode && selected.typeCode
    ? `type:${selected.groupCode}:${selected.typeCode}`
    : selected.groupCode
      ? `group:${selected.groupCode}`
      : 'all'

  const allProcessesLabel = isEn ? 'All Processes' : '全部流程'

  const treeData = useMemo<TreeDataNode[]>(() => {
    const nodes: TreeDataNode[] = []
    if (!normalizedKeyword || allProcessesLabel.toLowerCase().includes(normalizedKeyword)) {
      nodes.push({
        key: 'all',
        isLeaf: true,
        title: (
          <div className="tj-tree-node">
            <span className="tj-tree-node__main">
              <AppstoreOutlined className="tj-tree-node__icon" style={{color: '#315acb'}} aria-hidden="true" />
              <span className="tj-tree-node__label">{allProcessesLabel}</span>
            </span>
            <span className="tj-tree-node__meta">
              <span className="tj-tree-count">{totalCount}</span>
            </span>
          </div>
        ),
      })
    }

    for (const group of filteredGroups) {
      const gKey = `group:${group.groupCode}`
      const isExpanded = expandedSet.has(gKey) && group.types.length > 0
      nodes.push({
        key: gKey,
        isLeaf: group.types.length === 0,
        title: (
          <div className="tj-tree-node" title={group.description ?? group.name}>
            <span className="tj-tree-node__main">
              {isExpanded
                ? <FolderOpenOutlined className="tj-tree-node__icon" style={{color: group.enabled ? '#315acb' : '#94a3b8'}} aria-hidden="true" />
                : <FolderOutlined className="tj-tree-node__icon" style={{color: group.enabled ? '#315acb' : '#94a3b8'}} aria-hidden="true" />}
              <span className="tj-tree-node__label">{group.name}</span>
              {!group.enabled && <Tag style={{margin: 0, fontSize: 11, lineHeight: '16px', paddingInline: 4}}>{isEn ? 'Disabled' : '停用'}</Tag>}
            </span>
            <span className="tj-tree-node__meta">
              {canManage && (
                <span className="tj-tree-node__actions" onClick={e => e.stopPropagation()}>
                  <Tooltip title={isEn ? `New type under "${group.name}"` : `在“${group.name}”下新建类型`}>
                    <Button
                      type="text"
                      size="small"
                      className="tj-tree-action-btn"
                      icon={<PlusOutlined aria-hidden="true" />}
                      aria-label={isEn ? `New type under ${group.name}` : `在 ${group.name} 下新建类型`}
                      onClick={event => {
                        event.stopPropagation()
                        onCreateType(group)
                      }}
                    />
                  </Tooltip>
                  {!group.builtIn && (
                    <Tooltip title={isEn ? `Edit group "${group.name}"` : `编辑分组“${group.name}”`}>
                      <Button
                        type="text"
                        size="small"
                        className="tj-tree-action-btn"
                        icon={<EditOutlined aria-hidden="true" />}
                        aria-label={isEn ? `Edit group ${group.name}` : `编辑分组 ${group.name}`}
                        onClick={event => {
                          event.stopPropagation()
                          onEditGroup(group)
                        }}
                      />
                    </Tooltip>
                  )}
                </span>
              )}
              <span className="tj-tree-count">{group.definitionCount}</span>
            </span>
          </div>
        ),
        children: group.types.map(item => ({
          key: `type:${group.groupCode}:${item.typeCode}`,
          isLeaf: true,
          title: (
            <div className="tj-tree-node" title={item.description ?? item.name}>
              <span className="tj-tree-node__main">
                <TagOutlined className="tj-tree-node__icon" style={{color: item.enabled ? '#64748b' : '#94a3b8'}} aria-hidden="true" />
                <span className="tj-tree-node__label">{item.name}</span>
                {!item.enabled && <Tag style={{margin: 0, fontSize: 11, lineHeight: '16px', paddingInline: 4}}>{isEn ? 'Disabled' : '停用'}</Tag>}
              </span>
              <span className="tj-tree-node__meta">
                {canManage && !item.builtIn && (
                  <span className="tj-tree-node__actions" onClick={e => e.stopPropagation()}>
                    <Tooltip title={isEn ? `Edit type "${item.name}"` : `编辑类型“${item.name}”`}>
                      <Button
                        type="text"
                        size="small"
                        className="tj-tree-action-btn"
                        icon={<EditOutlined aria-hidden="true" />}
                        aria-label={isEn ? `Edit type ${item.name}` : `编辑类型 ${item.name}`}
                        onClick={event => {
                          event.stopPropagation()
                          onEditType(group, item)
                        }}
                      />
                    </Tooltip>
                  </span>
                )}
                <span className="tj-tree-count">{item.definitionCount}</span>
              </span>
            </div>
          ),
        })),
      })
    }

    return nodes
  }, [allProcessesLabel, canManage, expandedSet, filteredGroups, isEn, normalizedKeyword, onCreateType, onEditGroup, onEditType, totalCount])

  return (
    <Card
      size="small"
      title={isEn ? 'Categories' : '流程分类'}
      role="complementary"
      aria-label={isEn ? 'Process category navigation' : '流程分类导航'}
      className="tj-side-card"
      extra={canManage ? (
        <Button
          type="link"
          size="small"
          icon={<PlusOutlined aria-hidden="true" />}
          aria-label={isEn ? 'New Group' : '新建分组'}
          style={{paddingInline: 0}}
          onClick={onCreateGroup}
        >
          {isEn ? 'New Group' : '新建分组'}
        </Button>
      ) : undefined}
    >
      <div className="tj-taxonomy-search">
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined style={{color: '#94a3b8'}} aria-hidden="true" />}
          aria-label={isEn ? 'Search groups or types' : '搜索分组或类型'}
          placeholder={isEn ? 'Search groups or types' : '搜索分组或类型'}
          value={keyword}
          onChange={event => setKeyword(event.target.value)}
        />
      </div>
      <div className="tj-taxonomy-tree-scroll" aria-label={isEn ? 'Process group tree' : '流程分组树'}>
        {treeData.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{marginBlock: 24}}
            description={isEn ? 'No matching groups or types' : '未找到匹配的分组或类型'}
          />
        ) : (
          <Tree
            blockNode
            className="tj-taxonomy-tree"
            expandedKeys={expandedKeys}
            selectedKeys={[selectedTreeKey]}
            treeData={treeData}
            onExpand={nextKeys => {
              if (normalizedKeyword) return
              const nextSet = new Set(nextKeys.map(String))
              const nextCollapsed = new Set<string>()
              for (const gKey of allGroupKeys) {
                if (!nextSet.has(gKey)) nextCollapsed.add(gKey)
              }
              setCollapsedGroupKeys(nextCollapsed)
            }}
            onSelect={(_keys, info) => {
              const rawKey = String(info.node.key)
              if (rawKey === 'all') {
                onSelect({})
              } else if (rawKey.startsWith('group:')) {
                onSelect({groupCode: rawKey.slice('group:'.length)})
              } else if (rawKey.startsWith('type:')) {
                const rest = rawKey.slice('type:'.length)
                const sep = rest.indexOf(':')
                if (sep > 0) {
                  onSelect({groupCode: rest.slice(0, sep), typeCode: rest.slice(sep + 1)})
                }
              }
            }}
          />
        )}
      </div>
    </Card>
  )
}
