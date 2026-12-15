import {afterEach, describe, expect, it, vi} from 'vitest'
import {gatewayAuth} from '../auth/gatewayAuth'
import {
  DEFAULT_GROUP_CODE,
  DEFAULT_TYPE_CODE,
  processTaxonomyApi,
  resolveDefinitionClassification,
} from './processTaxonomy'

const TENANT = '1001'
const NOW = '2026-12-15T01:00:00.000000Z'

describe('processTaxonomyApi', () => {
  afterEach(() => {
    gatewayAuth.context.invalidate()
    vi.restoreAllMocks()
  })

  it('loads and validates the two-level taxonomy tree and resolves legacy definitions to built-in default', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
      observedAt: NOW,
      groups: [
        {
          groupCode: DEFAULT_GROUP_CODE,
          name: '默认分组',
          description: '内置默认分组',
          builtIn: true,
          enabled: true,
          definitionCount: 1,
          createdAt: NOW,
          updatedAt: NOW,
          types: [
            {
              typeCode: DEFAULT_TYPE_CODE,
              groupCode: DEFAULT_GROUP_CODE,
              name: '未分类',
              description: null,
              builtIn: true,
              enabled: true,
              definitionCount: 1,
              createdAt: NOW,
              updatedAt: NOW,
            },
          ],
        },
        {
          groupCode: 'pg-finance-001',
          name: '财务审批',
          description: '报销与预算流程',
          builtIn: false,
          enabled: true,
          definitionCount: 1,
          createdAt: NOW,
          updatedAt: NOW,
          types: [
            {
              typeCode: 'pt-expense-001',
              groupCode: 'pg-finance-001',
              name: '费用报销',
              description: null,
              builtIn: false,
              enabled: true,
              definitionCount: 1,
              createdAt: NOW,
              updatedAt: NOW,
            },
          ],
        },
      ],
      definitions: [
        {
          definitionKey: 'expense_approval',
          groupCode: 'pg-finance-001',
          groupName: '财务审批',
          typeCode: 'pt-expense-001',
          typeName: '费用报销',
          builtInFallback: false,
          updatedAt: NOW,
        },
      ],
    }), {status: 200, headers: {'content-type': 'application/json'}}))

    const tree = await processTaxonomyApi.tree(TENANT)
    expect(tree.groups).toHaveLength(2)
    expect(resolveDefinitionClassification('expense_approval', tree)).toEqual({
      groupCode: 'pg-finance-001',
      groupName: '财务审批',
      typeCode: 'pt-expense-001',
      typeName: '费用报销',
      builtInFallback: false,
    })
    expect(resolveDefinitionClassification('legacy_order_flow', tree)).toEqual({
      groupCode: DEFAULT_GROUP_CODE,
      groupName: '默认分组',
      typeCode: DEFAULT_TYPE_CODE,
      typeName: '未分类',
      builtInFallback: true,
    })
  })

  it('creates groups, creates types, and binds definition classifications with trimmed payloads', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        groupCode: 'pg-hr-01',
        name: '人事协同',
        description: null,
        builtIn: false,
        enabled: true,
        definitionCount: 0,
        createdAt: NOW,
        updatedAt: NOW,
        types: [],
      }), {status: 200, headers: {'content-type': 'application/json'}}))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        typeCode: 'pt-onboard-01',
        groupCode: 'pg-hr-01',
        name: '入职办理',
        description: '员工入职流转',
        builtIn: false,
        enabled: true,
        definitionCount: 0,
        createdAt: NOW,
        updatedAt: NOW,
      }), {status: 200, headers: {'content-type': 'application/json'}}))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        definitionKey: 'hr_onboarding',
        groupCode: 'pg-hr-01',
        groupName: '人事协同',
        typeCode: 'pt-onboard-01',
        typeName: '入职办理',
        builtInFallback: false,
        updatedAt: NOW,
      }), {status: 200, headers: {'content-type': 'application/json'}}))

    const group = await processTaxonomyApi.createGroup(TENANT, {
      name: '  人事协同  ',
      description: '   ',
      commandId: 'cmd-group-1',
    })
    expect(group.groupCode).toBe('pg-hr-01')

    const createdType = await processTaxonomyApi.createType(TENANT, group.groupCode, {
      name: '入职办理',
      description: '员工入职流转',
      commandId: 'cmd-type-1',
    })
    expect(createdType.typeCode).toBe('pt-onboard-01')

    const bound = await processTaxonomyApi.bindClassification(TENANT, 'hr_onboarding', {
      groupCode: group.groupCode,
      typeCode: createdType.typeCode,
      commandId: 'cmd-bind-1',
    })
    expect(bound.typeName).toBe('入职办理')
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })
})
