import {requestJson} from './client'
import {isProcessCorrelationUtc} from './processCorrelations'

export const DEFAULT_GROUP_CODE = 'pg-default'
export const DEFAULT_GROUP_NAME = '默认分组'
export const DEFAULT_TYPE_CODE = 'pt-uncategorized'
export const DEFAULT_TYPE_NAME = '未分类'

export type ProcessTypeDTO = Readonly<{
  typeCode: string
  groupCode: string
  name: string
  description: string | null
  builtIn: boolean
  enabled: boolean
  definitionCount: number
  createdAt: string
  updatedAt: string
}>

export type ProcessGroupDTO = Readonly<{
  groupCode: string
  name: string
  description: string | null
  builtIn: boolean
  enabled: boolean
  definitionCount: number
  createdAt: string
  updatedAt: string
  types: readonly ProcessTypeDTO[]
}>

export type ProcessDefinitionClassificationDTO = Readonly<{
  definitionKey: string
  groupCode: string
  groupName: string
  typeCode: string
  typeName: string
  builtInFallback: boolean
  updatedAt: string
}>

export type ProcessTaxonomyTreeDTO = Readonly<{
  observedAt: string
  groups: readonly ProcessGroupDTO[]
  definitions: readonly ProcessDefinitionClassificationDTO[]
}>

export type CreateProcessGroupCommand = Readonly<{
  name: string
  description: string | null
  commandId: string
}>

export type UpdateProcessGroupCommand = Readonly<{
  name: string
  description: string | null
  enabled: boolean
  commandId: string
}>

export type CreateProcessTypeCommand = Readonly<{
  name: string
  description: string | null
  commandId: string
}>

export type UpdateProcessTypeCommand = Readonly<{
  name: string
  description: string | null
  enabled: boolean
  commandId: string
}>

export type BindProcessDefinitionClassificationCommand = Readonly<{
  groupCode: string
  typeCode: string
  commandId: string
}>

const BASE = '/api/tianji/v2'
const GROUPS_PATH = `${BASE}/process-groups`
const GROUP_CODE = /^pg-[A-Za-z0-9_.-]{1,125}(?![\s\S])/
const TYPE_CODE = /^pt-[A-Za-z0-9_.-]{1,125}(?![\s\S])/
const DEFINITION_KEY = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}(?![\s\S])/
const COMMAND_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}(?![\s\S])/
const CONTROL = /\p{Cc}/u
const SURROGATE = /\p{Surrogate}/u

const invalidRequest = (): never => { throw new Error('流程分类请求无效') }
const invalidResponse = (): never => { throw new Error('服务返回的流程分类数据无效') }

function exactObject(value: unknown, required: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === required.length
    && required.every(key => Object.hasOwn(value, key))
}

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value)
}

function isCleanName(value: unknown): value is string {
  return typeof value === 'string'
    && value.trim().length > 0
    && [...value].length <= 64
    && !value.includes('\0')
    && !CONTROL.test(value)
    && !SURROGATE.test(value)
}

function isCleanDescription(value: unknown): value is string | null {
  if (value === null) return true
  return typeof value === 'string'
    && [...value].length <= 256
    && !value.includes('\0')
    && !CONTROL.test(value)
    && !SURROGATE.test(value)
}

function nonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function parseType(value: unknown): ProcessTypeDTO {
  if (!exactObject(value, ['typeCode', 'groupCode', 'name', 'description', 'builtIn', 'enabled', 'definitionCount', 'createdAt', 'updatedAt'])) {
    return invalidResponse()
  }
  const {typeCode, groupCode, name, description, builtIn, enabled, definitionCount, createdAt, updatedAt} = value
  if (!matches(typeCode, TYPE_CODE) || !matches(groupCode, GROUP_CODE) || !isCleanName(name)
      || !isCleanDescription(description) || typeof builtIn !== 'boolean' || typeof enabled !== 'boolean'
      || !nonNegativeInt(definitionCount) || !isProcessCorrelationUtc(createdAt) || !isProcessCorrelationUtc(updatedAt)) {
    return invalidResponse()
  }
  return {typeCode, groupCode, name, description, builtIn, enabled, definitionCount, createdAt, updatedAt}
}

function parseGroup(value: unknown): ProcessGroupDTO {
  if (!exactObject(value, ['groupCode', 'name', 'description', 'builtIn', 'enabled', 'definitionCount', 'createdAt', 'updatedAt', 'types'])) {
    return invalidResponse()
  }
  const {groupCode, name, description, builtIn, enabled, definitionCount, createdAt, updatedAt, types} = value
  if (!matches(groupCode, GROUP_CODE) || !isCleanName(name) || !isCleanDescription(description)
      || typeof builtIn !== 'boolean' || typeof enabled !== 'boolean' || !nonNegativeInt(definitionCount)
      || !isProcessCorrelationUtc(createdAt) || !isProcessCorrelationUtc(updatedAt)
      || !Array.isArray(types) || types.length > 512) {
    return invalidResponse()
  }
  return {
    groupCode,
    name,
    description,
    builtIn,
    enabled,
    definitionCount,
    createdAt,
    updatedAt,
    types: types.map(parseType),
  }
}

function parseClassification(value: unknown): ProcessDefinitionClassificationDTO {
  if (!exactObject(value, ['definitionKey', 'groupCode', 'groupName', 'typeCode', 'typeName', 'builtInFallback', 'updatedAt'])) {
    return invalidResponse()
  }
  const {definitionKey, groupCode, groupName, typeCode, typeName, builtInFallback, updatedAt} = value
  if (!matches(definitionKey, DEFINITION_KEY) || !matches(groupCode, GROUP_CODE) || !isCleanName(groupName)
      || !matches(typeCode, TYPE_CODE) || !isCleanName(typeName) || typeof builtInFallback !== 'boolean'
      || !isProcessCorrelationUtc(updatedAt)) {
    return invalidResponse()
  }
  return {definitionKey, groupCode, groupName, typeCode, typeName, builtInFallback, updatedAt}
}

function parseTree(value: unknown): ProcessTaxonomyTreeDTO {
  if (!exactObject(value, ['observedAt', 'groups', 'definitions'])) return invalidResponse()
  const {observedAt, groups, definitions} = value
  if (!isProcessCorrelationUtc(observedAt) || !Array.isArray(groups) || groups.length > 256
      || !Array.isArray(definitions) || definitions.length > 5000) {
    return invalidResponse()
  }
  return {
    observedAt,
    groups: groups.map(parseGroup),
    definitions: definitions.map(parseClassification),
  }
}

export function resolveDefinitionClassification(
  definitionKey: string,
  tree: ProcessTaxonomyTreeDTO | undefined,
): Pick<ProcessDefinitionClassificationDTO, 'groupCode' | 'groupName' | 'typeCode' | 'typeName' | 'builtInFallback'> {
  const bound = tree?.definitions.find(item => item.definitionKey === definitionKey)
  if (bound) {
    return {
      groupCode: bound.groupCode,
      groupName: bound.groupName,
      typeCode: bound.typeCode,
      typeName: bound.typeName,
      builtInFallback: bound.builtInFallback,
    }
  }
  const defaultGroup = tree?.groups.find(group => group.groupCode === DEFAULT_GROUP_CODE)
  const defaultType = defaultGroup?.types.find(type => type.typeCode === DEFAULT_TYPE_CODE)
  return {
    groupCode: DEFAULT_GROUP_CODE,
    groupName: defaultGroup?.name ?? DEFAULT_GROUP_NAME,
    typeCode: DEFAULT_TYPE_CODE,
    typeName: defaultType?.name ?? DEFAULT_TYPE_NAME,
    builtInFallback: true,
  }
}

export const processTaxonomyApi = {
  async tree(tenant: string, signal?: AbortSignal): Promise<ProcessTaxonomyTreeDTO> {
    return parseTree(await requestJson<unknown>(GROUPS_PATH, tenant, {method: 'GET', cache: 'no-store', signal}, 200))
  },

  async createGroup(tenant: string, body: CreateProcessGroupCommand, signal?: AbortSignal): Promise<ProcessGroupDTO> {
    if (!exactObject(body, ['name', 'description', 'commandId'])
        || !isCleanName(body.name) || !isCleanDescription(body.description) || !matches(body.commandId, COMMAND_ID)) {
      return invalidRequest()
    }
    const payload = JSON.stringify({name: body.name.trim(), description: body.description?.trim() ? body.description.trim() : null, commandId: body.commandId})
    return parseGroup(await requestJson<unknown>(GROUPS_PATH, tenant, {method: 'POST', cache: 'no-store', body: payload, signal}, 200))
  },

  async updateGroup(tenant: string, groupCode: string, body: UpdateProcessGroupCommand, signal?: AbortSignal): Promise<ProcessGroupDTO> {
    if (!matches(groupCode, GROUP_CODE) || !exactObject(body, ['name', 'description', 'enabled', 'commandId'])
        || !isCleanName(body.name) || !isCleanDescription(body.description)
        || typeof body.enabled !== 'boolean' || !matches(body.commandId, COMMAND_ID)) {
      return invalidRequest()
    }
    const payload = JSON.stringify({
      name: body.name.trim(),
      description: body.description?.trim() ? body.description.trim() : null,
      enabled: body.enabled,
      commandId: body.commandId,
    })
    return parseGroup(await requestJson<unknown>(`${GROUPS_PATH}/${encodeURIComponent(groupCode)}`, tenant,
      {method: 'PUT', cache: 'no-store', body: payload, signal}, 200))
  },

  async createType(tenant: string, groupCode: string, body: CreateProcessTypeCommand, signal?: AbortSignal): Promise<ProcessTypeDTO> {
    if (!matches(groupCode, GROUP_CODE) || !exactObject(body, ['name', 'description', 'commandId'])
        || !isCleanName(body.name) || !isCleanDescription(body.description) || !matches(body.commandId, COMMAND_ID)) {
      return invalidRequest()
    }
    const payload = JSON.stringify({name: body.name.trim(), description: body.description?.trim() ? body.description.trim() : null, commandId: body.commandId})
    return parseType(await requestJson<unknown>(`${GROUPS_PATH}/${encodeURIComponent(groupCode)}/types`, tenant,
      {method: 'POST', cache: 'no-store', body: payload, signal}, 200))
  },

  async updateType(tenant: string, groupCode: string, typeCode: string, body: UpdateProcessTypeCommand, signal?: AbortSignal): Promise<ProcessTypeDTO> {
    if (!matches(groupCode, GROUP_CODE) || !matches(typeCode, TYPE_CODE)
        || !exactObject(body, ['name', 'description', 'enabled', 'commandId'])
        || !isCleanName(body.name) || !isCleanDescription(body.description)
        || typeof body.enabled !== 'boolean' || !matches(body.commandId, COMMAND_ID)) {
      return invalidRequest()
    }
    const payload = JSON.stringify({
      name: body.name.trim(),
      description: body.description?.trim() ? body.description.trim() : null,
      enabled: body.enabled,
      commandId: body.commandId,
    })
    return parseType(await requestJson<unknown>(
      `${GROUPS_PATH}/${encodeURIComponent(groupCode)}/types/${encodeURIComponent(typeCode)}`,
      tenant,
      {method: 'PUT', cache: 'no-store', body: payload, signal},
      200,
    ))
  },

  async getClassification(tenant: string, definitionKey: string, signal?: AbortSignal): Promise<ProcessDefinitionClassificationDTO> {
    if (!matches(definitionKey, DEFINITION_KEY)) return invalidRequest()
    return parseClassification(await requestJson<unknown>(
      `${BASE}/process-definitions/${encodeURIComponent(definitionKey)}/classification`,
      tenant,
      {method: 'GET', cache: 'no-store', signal},
      200,
    ))
  },

  async bindClassification(
    tenant: string,
    definitionKey: string,
    body: BindProcessDefinitionClassificationCommand,
    signal?: AbortSignal,
  ): Promise<ProcessDefinitionClassificationDTO> {
    if (!matches(definitionKey, DEFINITION_KEY) || !exactObject(body, ['groupCode', 'typeCode', 'commandId'])
        || !matches(body.groupCode, GROUP_CODE) || !matches(body.typeCode, TYPE_CODE)
        || !matches(body.commandId, COMMAND_ID)) {
      return invalidRequest()
    }
    const payload = JSON.stringify({groupCode: body.groupCode, typeCode: body.typeCode, commandId: body.commandId})
    return parseClassification(await requestJson<unknown>(
      `${BASE}/process-definitions/${encodeURIComponent(definitionKey)}/classification`,
      tenant,
      {method: 'PUT', cache: 'no-store', body: payload, signal},
      200,
    ))
  },
}
