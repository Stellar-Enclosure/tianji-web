import {ApiError} from '@stellar-enclosure/stellar-enclosure-web-shared'
import {fireEvent, render, screen} from '@testing-library/react'
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {useAuth} from '../auth/AuthContext'
import {authorization} from '../test/fixtures'
import {processAutomationApi} from '../api/processAutomation'
import ExecutionTimelinePage from './ExecutionTimelinePage'

vi.mock('../auth/AuthContext', () => ({useAuth: vi.fn()}))
const PROCESS_LIST = 'tianji.page.processInstances'
let current: ReturnType<typeof useAuth>

function RouteAddress() {
  const location = useLocation()
  return <output aria-label="当前地址">{location.pathname}</output>
}

function Harness() {
  return <MemoryRouter initialEntries={['/process-instances']}>
    <Routes>
      <Route path="/process-instances" element={<ExecutionTimelinePage instances />} />
      <Route path="/process-instances/:instanceId" element={<RouteAddress />} />
    </Routes>
  </MemoryRouter>
}

const auth = (allowed = true): ReturnType<typeof useAuth> => {
  const frame = authorization('20', ['TIANJI_PROCESS_READ'])
  return {
    status: 'ready', authorization: frame,
    allows: resource => [PROCESS_LIST, 'tianji.page.processInstance'].includes(resource) && allowed,
    login: () => {}, logout: async () => {}, retry: async () => {},
  }
}

describe('Process instance lookup', () => {
  beforeEach(() => {
    current = auth()
    vi.mocked(useAuth).mockImplementation(() => current)
  })

  it('shows an exact authorized result before navigating by one encoded path segment', async () => {
    const get = vi.spyOn(processAutomationApi, 'get').mockResolvedValue({
      instanceId: 'pi/ expense + 1', definitionKey: 'expense', releaseVersion: 'v7', activationRevision: 4,
      profile: 'AUTOMATION_V2', businessKey: 'order-8', correlationId: 'order-event-8', state: 'ACTIVE',
      version: '1'.repeat(64), configurationSha256: '2'.repeat(64), submittedAt: '2026-11-14T10:30:00Z', finishedAt: null,
      output: null, availableActions: [], graph: {definitionKey: 'expense', nodes: [], edges: []},
    })
    render(<Harness />)
    expect(screen.getByRole('heading', {name: '流程实例'})).toBeInTheDocument()
    expect(document.querySelector('[data-region="table"]')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', {name: '流程实例标识'})).toBeNull()
    expect(screen.queryByRole('button', {name: '按关联查询'})).toBeNull()
    fireEvent.click(screen.getByRole('button', {name: '按实例查询'}))
    expect(screen.getByRole('textbox', {name: '流程实例标识'})).toHaveValue('')
    fireEvent.change(screen.getByRole('textbox', {name: '流程实例标识'}), {target: {value: 'pi/ expense + 1'}})
    fireEvent.click(screen.getByRole('button', {name: '查询实例'}))
    fireEvent.click(await screen.findByRole('link', {name: '查看流程实例'}))
    expect(get).toHaveBeenCalledExactlyOnceWith('20', 'pi/ expense + 1', expect.any(AbortSignal))
    expect(await screen.findByLabelText('当前地址')).toHaveTextContent('/process-instances/pi%2F%20expense%20%2B%201')
  })

  it('shows a scoped empty table only for a confirmed missing instance and keeps the query editable', async () => {
    vi.spyOn(processAutomationApi, 'get')
      .mockRejectedValueOnce(new ApiError('hidden', 404, 'TIANJI_RESOURCE_NOT_FOUND'))
      .mockRejectedValueOnce(new ApiError('unknown route', 404, 'REQUEST_FAILED'))
    render(<Harness />)
    fireEvent.click(screen.getByText('按实例查询'))
    fireEvent.change(screen.getByRole('textbox', {name: '流程实例标识'}), {target: {value: 'pi-404'}})
    fireEvent.click(screen.getByText('查询实例'))
    const empty = await screen.findByText('未找到可见的流程实例，请核对实例标识。')
    expect(empty.closest('[data-region="table"]')).not.toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByText('按实例查询'))
    expect(screen.getByRole('textbox', {name: '流程实例标识'})).toHaveValue('pi-404')
    fireEvent.click(screen.getByText('查询实例'))
    expect(await screen.findByText(/^重\s*试$/)).toBeInTheDocument()
    expect(screen.queryByText(/未找到可见的流程实例/)).toBeNull()
  })

  it('distinguishes a temporary dependency error from a permission denial on retry', async () => {
    const get = vi.spyOn(processAutomationApi, 'get')
      .mockRejectedValueOnce(new ApiError('private details', 503, 'TIANJI_DEPENDENCY_UNAVAILABLE'))
      .mockRejectedValueOnce(new ApiError('private details', 403, 'TIANJI_PERMISSION_DENIED'))
    render(<Harness />)
    fireEvent.click(screen.getByText('按实例查询'))
    fireEvent.change(screen.getByRole('textbox', {name: '流程实例标识'}), {target: {value: 'pi-22'}})
    fireEvent.click(screen.getByText('查询实例'))
    expect(await screen.findByText(/流程实例服务暂不可用/)).toBeInTheDocument()
    fireEvent.click(screen.getByText(/^重\s*试$/))
    expect(await screen.findByText(/当前身份无权查询该流程实例/)).toBeInTheDocument()
    expect(screen.queryByText('private details')).toBeNull()
    expect(get).toHaveBeenNthCalledWith(2, '20', 'pi-22', expect.any(AbortSignal))
  })

  it('rejects invalid identifiers locally and shows a field error without issuing a read', async () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', {name: '按实例查询'}))
    fireEvent.change(screen.getByRole('textbox', {name: '流程实例标识'}), {target: {value: '..'}})
    fireEvent.click(screen.getByRole('button', {name: '查询实例'}))
    expect(await screen.findByText('请输入有效的流程实例标识。')).toBeInTheDocument()
    expect(screen.getByRole('button', {name: '查询实例'})).toBeInTheDocument()
    expect(screen.queryByLabelText('当前地址')).not.toBeInTheDocument()
  })

  it('does not expose the lookup or navigate without instance read permission', () => {
    current = auth(false)
    render(<Harness />)
    expect(screen.getByText('当前身份不能查找流程实例。')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', {name: '流程实例标识'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '查询实例'})).not.toBeInTheDocument()
  })
})
