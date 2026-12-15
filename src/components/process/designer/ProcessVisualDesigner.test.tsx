import {fireEvent, render, screen, waitFor} from '@testing-library/react'
import {createMemoryRouter, RouterProvider} from 'react-router-dom'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {processDraftsApi, type ProcessDraftDTO} from '../../../api/processDrafts'
import {useAuth} from '../../../auth/AuthContext'
import ProcessDraftEditorPage from '../../../pages/ProcessDraftEditorPage'
import {authorization} from '../../../test/fixtures'

vi.mock('../../../auth/AuthContext', () => ({useAuth: vi.fn()}))
vi.mock('../../../api/processDrafts', async original => {
  const actual = await original<typeof import('../../../api/processDrafts')>()
  return {
    ...actual,
    processDraftsApi: {
      ...actual.processDraftsApi,
      get: vi.fn(),
      save: vi.fn(),
      validate: vi.fn(),
      publish: vi.fn(),
      discard: vi.fn(),
    },
  }
})

const NOW = '2026-12-15T05:00:00.000000Z'
const EMPTY_DRAFT: ProcessDraftDTO = {
  draftId: 'pd-visual-1',
  definitionKey: 'leave_approval',
  title: '请假审批流程',
  baseReleaseVersion: null,
  state: 'EDITING',
  revision: 1,
  contentSha256: 'a'.repeat(64),
  publishedReleaseVersion: null,
  createdAt: NOW,
  updatedAt: NOW,
  availableActions: ['SAVE', 'VALIDATE', 'PUBLISH', 'DISCARD'],
  baseSourceManifestSha256: null,
  content: {
    models: null,
    inputSchemaSource: null,
    outputSchemaSource: null,
    nodeBindingsSource: null,
    eventRoutesSource: null,
  },
  lastCommandId: 'create-1',
  publication: null,
  commandReceipt: null,
}

describe('ProcessVisualDesigner in ProcessDraftEditorPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    sessionStorage.clear()
    const frame = authorization('20', ['TIANJI_PROCESS_RELEASE_PUBLISH'])
    vi.mocked(useAuth).mockReturnValue({
      status: 'ready',
      authorization: frame,
      allows: () => true,
      login: () => {},
      logout: async () => {},
      retry: async () => {},
    })
    vi.mocked(processDraftsApi.get).mockResolvedValue(EMPTY_DRAFT)
    vi.mocked(processDraftsApi.save).mockResolvedValue({
      draftId: EMPTY_DRAFT.draftId,
      state: 'EDITING',
      revision: 2,
      contentSha256: 'b'.repeat(64),
      updatedAt: NOW,
      commandId: 'save-2',
    })
  })

  it('defaults empty drafts to React Flow visual canvas, adds controlled nodes & DMN tables visually, and saves standard BPMN 2.0 + JSON', async () => {
    const router = createMemoryRouter([
      {path: '/process-definitions/drafts/:draftId', element: <ProcessDraftEditorPage />},
    ], {initialEntries: ['/process-definitions/drafts/pd-visual-1']})

    render(<RouterProvider router={router} />)

    expect(await screen.findByLabelText('图形化流程编排画布')).toBeInTheDocument()
    expect(screen.getByLabelText('流程节点组件库')).toBeInTheDocument()
    expect(screen.getByLabelText('流程全局属性面板')).toBeInTheDocument()

    // Add a HUMAN approval task from the left palette
    fireEvent.click(screen.getByRole('button', {name: /人工审批任务/}))
    expect(await screen.findByLabelText('节点属性面板')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('选中节点名称'), {target: {value: '部门经理审批'}})
    fireEvent.change(screen.getByLabelText('候选处理人绑定引用'), {target: {value: 'dept_manager_group'}})

    // Switch to DMN decision table tab and add a visual DMN table
    fireEvent.click(screen.getByText(/DMN 决策表/))
    fireEvent.click(await screen.findByRole('button', {name: /新建 DMN 决策表/}))
    expect(await screen.findByLabelText('DMN 决策表名称')).toHaveValue('业务决策表 1')

    // Save the draft and verify generated BPMN 2.0 + BPMNDI + DMN 1.1 + nodeBindings JSON
    fireEvent.click(screen.getByRole('button', {name: /暂存修订 1/}))
    await waitFor(() => expect(processDraftsApi.save).toHaveBeenCalledOnce())

    const savedPayload = vi.mocked(processDraftsApi.save).mock.calls[0]?.[2]
    expect(savedPayload?.content.models).toHaveLength(2)
    expect(savedPayload?.content.models?.[0]?.type).toBe('BPMN')
    expect(savedPayload?.content.models?.[0]?.xml).toContain('<userTask id="human_task_1" name="部门经理审批"/>')
    expect(savedPayload?.content.models?.[0]?.xml).toContain('bpmndi:BPMNDiagram')
    expect(savedPayload?.content.models?.[1]?.type).toBe('DMN')
    expect(savedPayload?.content.models?.[1]?.xml).toContain('http://www.omg.org/spec/DMN/20151101')

    const bindings = JSON.parse(savedPayload?.content.nodeBindingsSource ?? '[]')
    expect(bindings).toHaveLength(1)
    expect(bindings[0]).toMatchObject({
      nodeId: 'human_task_1',
      kind: 'HUMAN',
      human: {candidateBindingRef: 'dept_manager_group'},
    })
  })
})
