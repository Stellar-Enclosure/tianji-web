import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { agentApi } from '../api/agent'
import { processDraftsApi } from '../api/processDrafts'
import { processTaxonomyApi } from '../api/processTaxonomy'
import { useAuth } from '../auth/AuthContext'
import DashboardPage from './DashboardPage'

vi.mock('../auth/AuthContext', () => ({
  useAuth: vi.fn(),
}))

function mockAuth(allowed = new Set(['tianji.app.console', 'tianji.page.processDefinitions', 'tianji.page.runs'])) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'ready',
    authorization: {
      identity: { tenantId: '1', subject: 'admin', issuer: 'https://issuer' },
    } as never,
    allows: (key: string) => allowed.has(key),
    login: vi.fn(),
    logout: vi.fn(),
    retry: vi.fn(),
  } as never)
}

describe('Tianji DashboardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    )
    mockAuth()
  })

  it('renders process/agent KPIs, taxonomy distribution bars, switchable donut, and recent tables', async () => {
    vi.spyOn(processDraftsApi, 'list').mockResolvedValue({
      observedAt: '2026-12-18T03:00:00Z',
      items: [
        {
          draftId: 'draft-1',
          definitionKey: 'expense-approval',
          title: '费用报销审批流',
          baseReleaseVersion: null,
          state: 'PUBLISHED',
          revision: 3,
          contentSha256: 'a'.repeat(64),
          publishedReleaseVersion: '1.0.0',
          createdAt: '2026-12-10T00:00:00Z',
          updatedAt: '2026-12-18T01:00:00Z',
          availableActions: ['SAVE'],
        },
        {
          draftId: 'draft-2',
          definitionKey: 'onboarding-flow',
          title: '员工入职编排',
          baseReleaseVersion: null,
          state: 'EDITING',
          revision: 1,
          contentSha256: 'b'.repeat(64),
          publishedReleaseVersion: null,
          createdAt: '2026-12-15T00:00:00Z',
          updatedAt: '2026-12-18T02:00:00Z',
          availableActions: ['SAVE', 'PUBLISH'],
        },
      ],
      nextCursor: null,
    })
    vi.spyOn(processTaxonomyApi, 'tree').mockResolvedValue({
      observedAt: '2026-12-18T03:00:00Z',
      definitions: [],
      groups: [
        {
          groupCode: 'pg-finance',
          name: '财务审批域',
          description: null,
          builtIn: false,
          enabled: true,
          definitionCount: 5,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-18T00:00:00Z',
          types: [
            {
              typeCode: 'pt-expense',
              groupCode: 'pg-finance',
              name: '费用报销',
              description: null,
              builtIn: false,
              enabled: true,
              definitionCount: 5,
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-18T00:00:00Z',
            },
          ],
        },
      ],
    })
    vi.spyOn(agentApi, 'list').mockResolvedValue({
      items: [
        {
          runId: 'run-101',
          definitionKey: 'expense-approval',
          definitionVersion: 1,
          sessionId: null,
          status: 'COMPLETED',
          waitReason: null,
          cancelRequested: false,
          attempt: 1,
          revision: 2,
          lastEventSequence: 5,
          deadlineAt: null,
          createdAt: '2026-12-18T01:00:00Z',
          finishedAt: '2026-12-18T01:00:10Z',
        },
      ],
      nextCursor: null,
    })
    vi.spyOn(agentApi, 'listSiAgents').mockResolvedValue([])
    vi.spyOn(agentApi, 'listKnowledgeBases').mockResolvedValue([])

    render(
      <MemoryRouter initialEntries={['/workbench']}>
        <DashboardPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('tianji-dashboard-page')).toBeInTheDocument()
      expect(screen.getByText('财务审批域')).toBeInTheDocument()
    })
    expect(screen.getByText('费用报销审批流')).toBeInTheDocument()
    expect(screen.getByText('run-101')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /编排与运行状态分布/ })).toBeInTheDocument()

    // Switch donut dimension to runs
    fireEvent.click(screen.getByText('运行状态'))
    await waitFor(() => {
      expect(screen.getAllByText('已完成').length).toBeGreaterThan(0)
    })
  })

  it('renders error alert when all primary data sources fail', async () => {
    vi.spyOn(processDraftsApi, 'list').mockRejectedValue(new Error('Process API down'))
    vi.spyOn(processTaxonomyApi, 'tree').mockRejectedValue(new Error('Taxonomy down'))
    vi.spyOn(agentApi, 'list').mockRejectedValue(new Error('Agent API down'))
    vi.spyOn(agentApi, 'listSiAgents').mockResolvedValue([])
    vi.spyOn(agentApi, 'listKnowledgeBases').mockResolvedValue([])

    render(
      <MemoryRouter initialEntries={['/workbench']}>
        <DashboardPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText(/天机总览报表加载失败/)).toBeInTheDocument()
    })
  })
})
