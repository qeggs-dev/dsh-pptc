/** Pure helpers: server file locations, shell command quoting, child environment. */

import path from 'node:path'

/**
 * @param {string} cwd
 * @param {string} serverId
 * @returns {{ root: string, scriptPath: string, logPath: string }}
 */
export function serverPaths(cwd, serverId) {
  const root = path.join(cwd, '.dsh-pptc')
  return {
    root,
    scriptPath: path.join(root, 'servers', serverId + '.mjs'),
    logPath: path.join(root, 'logs', serverId + '.log'),
  }
}

/** @param {string} value @returns {string} */
export function quoteBash(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'"
}

/** @param {string} value @returns {string} */
export function quotePwsh(value) {
  return "'" + String(value).replace(/'/g, "''") + "'"
}

/**
 * Build the shell line that runs a server script and appends both streams to
 * its workspace log. The caller passes the extra environment separately.
 * @param {{ dialect: string, executable: string, scriptPath: string, logPath: string }} options
 * @returns {string}
 */
export function buildServerCommand({ dialect, executable, scriptPath, logPath }) {
  if (dialect === 'pwsh') {
    // PowerShell does not wait for a GUI-subsystem executable (Electron as
    // Node) unless its output is consumed. Piping through Out-File makes the
    // shell wait for the process, appends stdout and stderr, and lets the
    // final `exit $LASTEXITCODE` carry the server's real exit code.
    return `& ${quotePwsh(executable)} ${quotePwsh(scriptPath)} 2>&1 | Out-File -LiteralPath ${quotePwsh(logPath)} -Append -Encoding utf8; exit $LASTEXITCODE`
  }
  if (dialect === 'bash') {
    return `${quoteBash(executable)} ${quoteBash(scriptPath)} >> ${quoteBash(logPath)} 2>&1`
  }
  throw new Error(`run_server: unsupported shell dialect ${JSON.stringify(dialect)}`)
}

/**
 * Electron's executable runs as Node only with this explicit opt-in.
 * @param {{ versions?: { electron?: string }, env?: Record<string, string | undefined> }} [proc]
 * @returns {Record<string, string>}
 */
export function serverEnvironment(proc = process) {
  return proc.versions?.electron === undefined ? {} : { ELECTRON_RUN_AS_NODE: '1' }
}
