import {readFileSync} from 'node:fs'
import {afterEach, describe, expect, it} from 'vitest'
import {runtimePermissionScope} from './runtimeConfig'

afterEach(() => {
  delete window.__STELLAR_CONFIG__
})

describe('deployment runtime script', () => {
  it('loads the external runtime config script before the application module without inline scripts', () => {
    const html = readFileSync('index.html', 'utf8')
    const runtime = html.indexOf('<script src="%BASE_URL%config.js"></script>')
    expect(runtime).toBeGreaterThan(-1)
    expect(runtime).toBeLessThan(html.indexOf('<script type="module"'))
    const scriptTags = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) ?? []
    expect(scriptTags.length).toBeGreaterThan(0)
    for (const tag of scriptTags) {
      expect(tag).toMatch(/\bsrc=/)
    }
  })
})

describe('deployment permission scope', () => {
  it('uses the runtime namespace and environment before build-time values', () => {
    window.__STELLAR_CONFIG__ = {permissionNamespace: 'default', permissionEnvironment: 'test'}
    expect(runtimePermissionScope('build-namespace', 'build-env')).toEqual({namespace: 'default', environment: 'test'})
  })

  it('falls back independently for scope values omitted by the deployment', () => {
    window.__STELLAR_CONFIG__ = {permissionNamespace: 'default'}
    expect(runtimePermissionScope('build-namespace', 'build-env')).toEqual({namespace: 'default', environment: 'build-env'})
  })

  it('preserves build-time values and the unconfigured empty scope', () => {
    expect(runtimePermissionScope('build-namespace', 'build-env')).toEqual({namespace: 'build-namespace', environment: 'build-env'})
    expect(runtimePermissionScope(undefined, undefined)).toEqual({namespace: '', environment: ''})
  })
})
