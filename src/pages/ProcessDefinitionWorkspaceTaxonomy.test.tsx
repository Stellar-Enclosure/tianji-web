import {fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter, Route, Routes} from 'react-router-dom'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {processDraftsApi} from '../api/processDrafts'
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_TYPE_CODE,
  processTaxonomyApi,
  type ProcessTaxonomyTreeDTO,
} from '../api/processTaxonomy'
import {useAuth} from '../auth/AuthContext'
import {authorization} from '../test/fixtures'
import ProcessDefinitionWorkspacePage from './ProcessDefinitionWorkspacePage'

vi.mock('../auth/AuthContext', () => ({useAuth: vi.fn()}))
vi.mock('../api/processDrafts', async original => {
  const actual = await original<typeof import('../api/processDrafts')>()
  return {...actual, processDraftsApi: {list: vi.fn(), create: vi.fn(), get: vi.fn(), save: vi.fn()}}
})
vi.mock('../api/processTaxonomy', async original => {
  const actual = await original<typeof import('../api/processTaxonomy')>()
  return {
    ...actual,
    processTaxonomyApi: {
      tree: vi.fn(),
      createGroup: vi.fn(),
      updateGroup: vi.fn(),
      createType: vi.fn(),
      updateType: vi.fn(),
      getClassification: vi.fn(),
      bindClassification: vi.fn(),
    },
  }
})

const NOW = '2026-12-15T02:00:00.000000Z'
const SAMPLE_TREE: ProcessTaxonomyTreeDTO = {
  observedAt: NOW,
  groups: [
    {
      groupCode: DEFAULT_GROUP_CODE,
      name: '默认分组',
      description: null,
      builtIn: true,
      enabled: true,
      definitionCount: 1,
      createdAt: NOW,
      updatedAt: NOW,
      types: [{
        typeCode: DEFAULT_TYPE_CODE,
        groupCode: DEFAULT_GROUP_CODE,
        name: '未分类',
        description: null,
        builtIn: true,
        enabled: true,
        definitionCount: 1,
        createdAt: NOW,
        updatedAt: NOW,
      }],
    },
    {
      groupCode: 'pg-finance-001',
      name: '财务审批',
      description: '财务报销',
      builtIn: false,
      enabled: true,
      definitionCount: 2,
      createdAt: NOW,
      updatedAt: NOW,
      types: [{
        typeCode: 'pt-expense-001',
        groupCode: 'pg-finance-001',
        name: '费用报销',
        description: null,
        builtIn: false,
        enabled: true,
        definitionCount: 2,
        createdAt: NOW,
        updatedAt: NOW,
      }],
    },
  ],
  definitions: [{
    definitionKey: 'expense_flow',
    groupCode: 'pg-finance-001',
    groupName: '财务审批',
    typeCode: 'pt-expense-001',
    typeName: '费用报销',
    builtInFallback: false,
    updatedAt: NOW,
  }],
}

describe('ProcessDefinitionWorkspacePage taxonomy integration', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
    const frame = authorization('20', ['TIANJI_PROCESS_RELEASE_PUBLISH', 'TIANJI_PROCESS_RELEASE_READ'])
    vi.mocked(useAuth).mockReturnValue({
      status: 'ready',
      authorization: frame,
      allows: () => true,
      login: () => {},
      logout: async () => {},
      retry: async () => {},
    })
    vi.mocked(processTaxonomyApi.tree).mockResolvedValue(SAMPLE_TREE)
    vi.mocked(processDraftsApi.list).mockResolvedValue({
      observedAt: NOW,
      items: [{
        draftId: 'pd-expense-1',
        definitionKey: 'expense_flow',
        title: '差旅报销主流程',
        baseReleaseVersion: null,
        state: 'EDITING',
        revision: 1,
        contentSha256: 'a'.repeat(64),
        publishedReleaseVersion: null,
        createdAt: NOW,
        updatedAt: NOW,
        availableActions: ['SAVE', 'VALIDATE', 'PUBLISH', 'DISCARD'],
      }],
      nextCursor: null,
    })
  })

  it('renders two-level group/type tree, filters drafts on selection, and creates groups/types without code fields', async () => {
    vi.mocked(processTaxonomyApi.createGroup).mockResolvedValue({
      groupCode: 'pg-hr-001',
      name: '人事协同',
      description: '人事相关流程',
      builtIn: false,
      enabled: true,
      definitionCount: 0,
      createdAt: NOW,
      updatedAt: NOW,
      types: [],
    })
    vi.mocked(processTaxonomyApi.createType).mockResolvedValue({
      typeCode: 'pt-travel-001',
      groupCode: 'pg-finance-001',
      name: '差旅补助',
      description: null,
      builtIn: false,
      enabled: true,
      definitionCount: 0,
      createdAt: NOW,
      updatedAt: NOW,
    })

    render(
      <MemoryRouter initialEntries={['/process-definitions']}>
        <Routes>
          <Route path="/process-definitions/*" element={<ProcessDefinitionWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('差旅报销主流程')).toBeInTheDocument()
    const treeItems = await screen.findAllByRole('treeitem')
    expect(treeItems.map(el => el.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('财务审批'), expect.stringContaining('费用报销')]),
    )

    fireEvent.click(within(screen.getByRole('tree')).getByText('费用报销'))
    await waitFor(() => expect(processDraftsApi.list).toHaveBeenLastCalledWith(
      '20',
      {groupCode: 'pg-finance-001', typeCode: 'pt-expense-001', state: 'EDITING', limit: 20},
      expect.any(AbortSignal),
    ))

    fireEvent.click(screen.getByRole('button', {name: '新建分组'}))
    fireEvent.change(await screen.findByLabelText('分组名称'), {target: {value: '人事协同'}})
    expect(screen.queryByLabelText(/编码/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '创建分组'}))
    await waitFor(() => expect(processTaxonomyApi.createGroup).toHaveBeenCalledWith('20', {
      name: '人事协同',
      description: null,
      commandId: expect.stringMatching(/^pg-create-/),
    }))

    fireEvent.click(screen.getByRole('button', {name: '在 财务审批 下新建类型'}))
    fireEvent.change(await screen.findByLabelText('流程类型名称'), {target: {value: '差旅补助'}})
    fireEvent.click(screen.getByRole('button', {name: '创建类型'}))
    await waitFor(() => expect(processTaxonomyApi.createType).toHaveBeenCalledWith('20', 'pg-finance-001', {
      name: '差旅补助',
      description: null,
      commandId: expect.stringMatching(/^pt-create-/),
    }))
  })

  it('binds selected group and type when creating a new draft', async () => {
    vi.mocked(processTaxonomyApi.bindClassification).mockResolvedValue({
      definitionKey: 'budget_apply',
      groupCode: 'pg-finance-001',
      groupName: '财务审批',
      typeCode: 'pt-expense-001',
      typeName: '费用报销',
      builtInFallback: false,
      updatedAt: NOW,
    })
    vi.mocked(processDraftsApi.create).mockResolvedValue({
      draftId: 'pd-budget-1',
      definitionKey: 'budget_apply',
      title: '预算申请',
      baseReleaseVersion: null,
      state: 'EDITING',
      revision: 1,
      contentSha256: 'b'.repeat(64),
      publishedReleaseVersion: null,
      createdAt: NOW,
      updatedAt: NOW,
      availableActions: ['SAVE', 'VALIDATE', 'PUBLISH', 'DISCARD'],
    })

    render(
      <MemoryRouter initialEntries={['/process-definitions']}>
        <Routes>
          <Route path="/process-definitions/*" element={<ProcessDefinitionWorkspacePage />} />
          <Route path="/process-definitions/drafts/:draftId" element={<div>进入编辑器</div>} />
        </Routes>
      </MemoryRouter>,
    )

    await screen.findByText('差旅报销主流程')
    fireEvent.click(within(screen.getByRole('tree')).getByText('费用报销'))
    fireEvent.click(screen.getByRole('button', {name: '新建草稿'}))

    expect(await screen.findByRole('heading', {name: '新建草稿'})).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', {name: '创建空稿'})).toBeEnabled())
    fireEvent.change(screen.getByLabelText('流程定义标识'), {target: {value: 'budget_apply'}})
    fireEvent.change(screen.getByLabelText('草稿标题'), {target: {value: '预算申请'}})
    fireEvent.click(screen.getByRole('button', {name: '创建空稿'}))

    await waitFor(() => expect(processTaxonomyApi.bindClassification).toHaveBeenCalledWith('20', 'budget_apply', {
      groupCode: 'pg-finance-001',
      typeCode: 'pt-expense-001',
      commandId: expect.stringMatching(/^bind-/),
    }))
    expect(await screen.findByText('进入编辑器')).toBeInTheDocument()
  })

  it('edits process basic info (title and classification) from the outer list modal', async () => {
    const emptyContent = {
      models: null,
      inputSchemaSource: null,
      outputSchemaSource: null,
      nodeBindingsSource: null,
      eventRoutesSource: null,
    }
    vi.mocked(processDraftsApi.get).mockResolvedValue({
      draftId: 'pd-expense-1',
      definitionKey: 'expense_flow',
      title: '差旅报销主流程',
      baseReleaseVersion: null,
      state: 'EDITING',
      revision: 3,
      contentSha256: 'a'.repeat(64),
      publishedReleaseVersion: null,
      createdAt: NOW,
      updatedAt: NOW,
      availableActions: ['SAVE', 'VALIDATE', 'PUBLISH', 'DISCARD'],
      baseSourceManifestSha256: null,
      content: emptyContent,
      lastCommandId: 'save-3',
      publication: null,
      commandReceipt: null,
    })
    vi.mocked(processDraftsApi.save).mockResolvedValue({
      draftId: 'pd-expense-1',
      state: 'EDITING',
      revision: 4,
      contentSha256: 'c'.repeat(64),
      updatedAt: NOW,
      commandId: 'meta-1',
    })
    vi.mocked(processTaxonomyApi.bindClassification).mockResolvedValue({
      definitionKey: 'expense_flow',
      groupCode: DEFAULT_GROUP_CODE,
      groupName: '默认分组',
      typeCode: DEFAULT_TYPE_CODE,
      typeName: '未分类',
      builtInFallback: false,
      updatedAt: NOW,
    })

    render(
      <MemoryRouter initialEntries={['/process-definitions']}>
        <Routes>
          <Route path="/process-definitions/*" element={<ProcessDefinitionWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('差旅报销主流程')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '编辑 expense_flow 基本信息'}))

    expect(await screen.findByRole('dialog', {name: '编辑流程基本信息'})).toBeInTheDocument()
    const titleInput = screen.getByLabelText('流程名称')
    expect(titleInput).toHaveValue('差旅报销主流程')
    fireEvent.change(titleInput, {target: {value: '差旅与招待报销流程'}})
    fireEvent.click(screen.getByRole('button', {name: '保存基本信息'}))

    await waitFor(() => expect(processDraftsApi.save).toHaveBeenCalledWith('20', 'pd-expense-1', {
      commandId: expect.stringMatching(/^meta-/),
      expectedRevision: 3,
      title: '差旅与招待报销流程',
      content: emptyContent,
    }))
    expect(await screen.findByText('流程基本信息已保存')).toBeInTheDocument()
  })
})
