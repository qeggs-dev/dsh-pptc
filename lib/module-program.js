/** Pure helpers for the run_module program prefix and module alias. */

const RESERVED_WORDS = new Set([
  'await', 'arguments', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
  'delete', 'do', 'else', 'enum', 'eval', 'export', 'extends', 'false', 'finally', 'for', 'function',
  'if', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package',
  'private', 'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true',
  'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'undefined',
])

const RESERVED_GLOBALS = new Set([
  'tools', 'inspect', 'Image', 'console', 'globalThis', 'process', 'require', 'module', 'exports',
  '__dirname', '__filename',
])

/**
 * Whether `value` can be used as the import binding's global identifier.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidModuleAlias(value) {
  return typeof value === 'string'
    && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value)
    && !RESERVED_WORDS.has(value)
    && !RESERVED_GLOBALS.has(value)
}

/**
 * Derive a valid identifier from a module specifier.
 * @param {string} specifier
 * @returns {string}
 */
export function deriveModuleAlias(specifier) {
  let value = String(specifier).trim()
  value = value.replace(/^npm:/, '')
  if (value.startsWith('node:')) value = value.slice(5)
  value = value.split('#', 1)[0].split('?', 1)[0]
  value = value.replace(/[\\/]+$/, '')
  let base = value.slice(Math.max(value.lastIndexOf('/'), value.lastIndexOf('\\')) + 1)
  if (value.startsWith('@')) {
    const at = base.indexOf('@')
    if (at > 0) base = base.slice(0, at)
  } else {
    const at = base.indexOf('@')
    if (at >= 0) base = base.slice(0, at)
  }
  base = base.replace(/\.[^.]*$/, '') || base
  let alias = base.replace(/[^A-Za-z0-9_$]/g, '_')
  if (alias === '') alias = 'module'
  if (/^[0-9]/.test(alias)) alias = '_' + alias
  if (!isValidModuleAlias(alias)) alias += '_module'
  if (!isValidModuleAlias(alias)) alias = 'pptc_module'
  return alias
}

/**
 * Build the program run through the existing PTC transport. The import stays
 * in the same retained runtime as run_code via globalThis.
 * @param {{ alias: string, moduleUrl: string, code?: string }} options
 * @returns {string}
 */
export function buildModuleProgram({ alias, moduleUrl, code }) {
  const key = JSON.stringify(alias)
  const prefix = `globalThis[${key}] = await import(${JSON.stringify(moduleUrl)});`
  if (typeof code === 'string' && code.trim() !== '') return prefix + '\n' + code
  const label = `Loaded module into the persistent runtime as ${alias}. Export keys: `
  return prefix + '\n' + `inspect(${JSON.stringify(label)} + (Object.keys(globalThis[${key}]).join(', ') || '(none)'));`
}
