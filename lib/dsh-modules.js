/**
 * Resolve modules that belong to the running DSH installation.
 *
 * A profile-installed plugin does not get `@deepseek-ai/*` on its own Node
 * resolution path. Resolve those packages through the running installation
 * anchor (DSH_INSTALL_DIR, then the packaged Desktop location).
 */

import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Candidate package-manifest anchors, most specific first.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {string | undefined} [resources]
 * @returns {string[]}
 */
export function installAnchors(env = process.env, resources = process.resourcesPath) {
  const anchors = []
  const add = value => {
    if (typeof value === 'string' && value !== '' && !anchors.includes(value)) anchors.push(value)
  }
  add(env.DSH_INSTALL_DIR)
  if (typeof resources === 'string' && resources !== '') {
    add(path.join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  }
  return anchors
}

/**
 * Import one DSH package, resolved from an installation anchor.
 * @param {string} specifier
 * @param {{ anchors?: string[], load?: (url: string) => Promise<any> }} [options]
 * @returns {Promise<any>}
 */
export async function loadDshModule(specifier, options = {}) {
  const anchors = options.anchors ?? installAnchors()
  const load = options.load ?? (url => import(url))
  const errors = []
  for (const anchor of anchors) {
    try {
      const require = createRequire(path.join(anchor, 'package.json'))
      const resolved = require.resolve(specifier)
      return await load(pathToFileURL(resolved).href)
    } catch (error) {
      errors.push(`${anchor}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`dsh-pptc: cannot resolve ${specifier} from the running DSH installation${errors.length > 0 ? ` (${errors.join('; ')})` : ''}`)
}
