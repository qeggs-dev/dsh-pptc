/** Resolve a run_module module argument to something the PTC runtime can import. */

import { createHash } from 'node:crypto'
import { createRequire, isBuiltin } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Stable, valid dsh-lib-cache library id for one module specifier.
 * @param {string} specifier
 * @returns {string}
 */
export function moduleCacheId(specifier) {
  const plain = String(specifier).replace(/^npm:/, '').replace(/^https?:\/\//, '')
  const slug = plain.replace(/[^A-Za-z0-9._+-]+/g, '_').replace(/^[_.+-]+|[_.+-]+$/g, '').slice(0, 64) || 'module'
  const digest = createHash('sha256').update(String(specifier)).digest('hex').slice(0, 12)
  return `pptc-${slug}-${digest}`
}

async function viaLibCache(request, libCache) {
  if (libCache === undefined || typeof libCache.fetch !== 'function') {
    throw new Error('dsh-lib-cache is not loaded; it is required to fetch this module specifier')
  }
  const record = await libCache.fetch(request, moduleCacheId(request))
  if (record === undefined || typeof record.path !== 'string' || record.path === '') {
    throw new Error(`dsh-lib-cache fetch returned no file path for ${request}`)
  }
  return pathToFileURL(record.path).href
}

/**
 * @param {string} rawSpecifier
 * @param {{ cwd: string, libCache?: object }} options
 * @returns {Promise<string>} a dynamic-import specifier (file URL or node: name)
 */
export async function resolveModuleImport(rawSpecifier, { cwd, libCache } = {}) {
  if (typeof rawSpecifier !== 'string') throw new Error('module must be a string')
  const specifier = rawSpecifier.trim()
  if (specifier === '') throw new Error('module must be a non-empty string')
  if (typeof cwd !== 'string' || cwd === '') throw new Error('run_module needs a session working directory')

  if (isBuiltin(specifier)) return specifier

  let url
  try { url = new URL(specifier) } catch { url = undefined }
  if (url !== undefined && (url.protocol === 'file:' || url.protocol === 'data:')) return specifier
  if (url !== undefined && (url.protocol === 'http:' || url.protocol === 'https:')) {
    try {
      return await viaLibCache(specifier, libCache)
    } catch (error) {
      throw new Error(`Cannot fetch module ${JSON.stringify(specifier)} via dsh-lib-cache: ${messageOf(error)}`)
    }
  }

  if (path.isAbsolute(specifier)) return pathToFileURL(specifier).href
  if (specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('.\\') || specifier.startsWith('..\\')) {
    return pathToFileURL(path.resolve(cwd, specifier)).href
  }

  if (specifier.startsWith('npm:')) {
    try {
      return await viaLibCache(specifier, libCache)
    } catch (error) {
      throw new Error(`Cannot load npm module ${JSON.stringify(specifier)} via dsh-lib-cache: ${messageOf(error)}`)
    }
  }

  // A bare specifier first tries the ordinary Node resolution from the
  // session directory (workspace node_modules), then dsh-lib-cache's npm path.
  try {
    const require = createRequire(path.join(cwd, 'package.json'))
    const resolved = require.resolve(specifier)
    return pathToFileURL(resolved).href
  } catch (resolutionError) {
    if (libCache !== undefined && typeof libCache.fetch === 'function') {
      try {
        return await viaLibCache('npm:' + specifier, libCache)
      } catch (cacheError) {
        throw new Error(`Cannot resolve module ${JSON.stringify(specifier)} from ${cwd} (${messageOf(resolutionError)}) or via dsh-lib-cache (${messageOf(cacheError)}). Use an absolute or relative path, a node: builtin, or an npm:<package>@<range> specifier.`)
      }
    }
    throw new Error(`Cannot resolve module ${JSON.stringify(specifier)} from ${cwd}: ${messageOf(resolutionError)}. Use an absolute or relative path, a node: builtin, or an npm:<package>@<range> specifier when dsh-lib-cache is available.`)
  }
}
