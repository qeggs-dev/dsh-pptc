/** Managed run_server / stop_server lifecycle over ctx.shell + ctx.jobs. */

import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { buildServerCommand, serverEnvironment, serverPaths } from './server-program.js'

export const SERVER_KIND = 'pptc-server'
const MAX_JOB_LABEL = 120

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function oneLine(value) {
  return String(value).replace(/\s+/g, ' ').trim()
}

/**
 * @param {object} ctx
 * @param {{ services?: object, shell?: object, jobs?: object, sandboxPolicy?: object, workingDirectory?: object,
 *   fs?: typeof fs, newId?: () => string, stopTimeoutMs?: number, executable?: string, dialect?: string,
 *   env?: Record<string, string>, process?: object }} [options]
 */
export function createServerManager(ctx, options = {}) {
  const fsImpl = options.fs ?? fs
  const newId = options.newId ?? (() => 'server-' + randomUUID().replace(/-/g, '').slice(0, 8))
  const stopTimeoutMs = options.stopTimeoutMs ?? 30000
  const servers = new Map()
  let disposed = false

  function service(name) {
    if (options.services?.[name] !== undefined) return options.services[name]
    if (options[name] !== undefined) return options[name]
    return typeof ctx?.get === 'function' ? ctx.get(name) : undefined
  }

  function allocateId() {
    for (let attempt = 0; attempt < 16; attempt++) {
      const id = newId()
      if (typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) && !servers.has(id)) return id
    }
    throw new Error('run_server: could not allocate a unique server id')
  }

  async function cwdFor(exec) {
    const directories = service('workingDirectory')
    if (directories !== undefined && exec.agent !== undefined) {
      return await directories.ensure(exec.agent, exec.signal)
    }
    return process.cwd()
  }

  function outcomeFromHandle(handle, cancelReason) {
    const exitCode = typeof handle.exitCode === 'number' ? handle.exitCode : undefined
    let status
    if (handle.status === 'killed') status = 'killed'
    else if (exitCode === 0) status = 'completed'
    else status = 'failed'
    let detail
    if (status === 'killed') detail = cancelReason !== undefined ? String(cancelReason) : (handle.signal ? `signal ${handle.signal}` : 'killed')
    else if (exitCode !== undefined) detail = `exit code: ${exitCode}`
    else if (handle.signal) detail = `signal ${handle.signal}`
    return {
      status,
      ...(detail === undefined ? {} : { detail }),
      ...(exitCode === undefined ? {} : { exitCode }),
    }
  }

  async function start(args, exec) {
    if (disposed) throw new Error('run_server: the dsh-pptc server manager is disposed')
    if (exec === null || typeof exec !== 'object' || exec.agent === undefined) {
      throw new Error('run_server requires an Agent context')
    }
    const code = typeof args?.code === 'string' ? args.code : ''
    if (code.trim() === '') throw new Error('run_server: code must be a non-empty string')
    const description = typeof args?.description === 'string' ? args.description : ''
    if (description.trim() === '') throw new Error('run_server: description must be a non-empty string')

    const shell = service('shell')
    const jobs = service('jobs')
    if (shell === undefined) throw new Error('run_server requires the ctx.shell execution service')
    if (jobs === undefined) throw new Error('run_server requires the ctx.jobs background-job service and a loaded job controller such as dsh-tool-jobs')

    const cwd = await cwdFor(exec)
    const serverId = allocateId()
    const paths = serverPaths(cwd, serverId)
    fsImpl.mkdirSync(path.dirname(paths.scriptPath), { recursive: true })
    fsImpl.mkdirSync(path.dirname(paths.logPath), { recursive: true })
    fsImpl.writeFileSync(paths.scriptPath, code.endsWith('\n') ? code : code + '\n', 'utf8')
    fsImpl.writeFileSync(paths.logPath, '', { flag: 'a' })

    const sandboxPolicy = service('sandboxPolicy')
    const policy = sandboxPolicy !== undefined && typeof sandboxPolicy.resolve === 'function'
      ? sandboxPolicy.resolve({ session: exec.agent.session })
      : undefined
    const dialect = options.dialect ?? shell.program?.dialect ?? (process.platform === 'win32' ? 'pwsh' : 'bash')
    const executable = options.executable ?? process.execPath
    const command = buildServerCommand({ dialect, executable, scriptPath: paths.scriptPath, logPath: paths.logPath })
    const env = options.env ?? serverEnvironment(options.process ?? process)
    const request = { command, workdir: cwd, onExpiry: 'none' }
    if (policy !== undefined) request.sandboxPolicy = policy
    if (Object.keys(env).length > 0) request.env = env

    let handle
    try {
      handle = await shell.execute(shell.resolve(request))
    } catch (error) {
      throw new Error(`run_server: failed to start the server process: ${messageOf(error)}`)
    }

    const labelBase = oneLine(typeof args.label === 'string' && args.label.trim() !== '' ? args.label : description)
    const prefix = `[${serverId}] `
    const label = (prefix + labelBase).slice(0, MAX_JOB_LABEL)
    const record = { serverId, jobId: undefined, ownerId: exec.agent.id, logPath: paths.logPath, scriptPath: paths.scriptPath, handle }
    servers.set(serverId, record)

    let cancelReason
    let jobId
    try {
      jobId = jobs.start({
        kind: SERVER_KIND,
        label,
        owner: exec.agent.id,
        toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
        run: () => ({
          cancel(reason) {
            cancelReason = reason === undefined ? 'stopped' : String(reason)
            try { handle.kill() } catch (error) { void error }
          },
          done: handle.done.then(() => outcomeFromHandle(handle, cancelReason)),
        }),
      })
    } catch (error) {
      servers.delete(serverId)
      try { handle.kill() } catch { /* best effort after a failed registration */ }
      throw error
    }
    record.jobId = jobId

    let view
    try { view = jobs.get(jobId, exec.agent.id) } catch { view = undefined }
    return {
      server_id: serverId,
      job_id: jobId,
      status: view?.status ?? (handle.status === 'running' ? 'running' : 'failed'),
      log_path: paths.logPath,
      script_path: paths.scriptPath,
    }
  }

  async function stop(args, exec) {
    if (exec === null || typeof exec !== 'object' || exec.agent === undefined) {
      throw new Error('stop_server requires an Agent context')
    }
    const serverId = typeof args?.server_id === 'string' ? args.server_id.trim() : ''
    if (serverId === '') throw new Error('stop_server: server_id must be a non-empty string')
    const record = servers.get(serverId)
    if (record === undefined || record.ownerId !== exec.agent.id) {
      throw new Error(`stop_server: no server with id ${JSON.stringify(serverId)} belongs to this session`)
    }
    const jobs = service('jobs')
    if (jobs === undefined) throw new Error('stop_server requires the ctx.jobs background-job service')

    let view = jobs.get(record.jobId, exec.agent.id)
    if (view.status === 'running' || view.status === 'stopping') {
      jobs.kill(record.jobId, exec.agent.id, 'stop_server')
      view = await jobs.wait(record.jobId, stopTimeoutMs, exec.agent.id)
    }
    if (view.status === 'running' || view.status === 'stopping') {
      throw new Error(`stop_server: server ${serverId} is still ${view.status} after ${stopTimeoutMs} ms`)
    }
    jobs.remove(record.jobId, exec.agent.id)
    servers.delete(serverId)
    return {
      server_id: serverId,
      job_id: record.jobId,
      status: 'stopped',
      log_path: record.logPath,
      script_path: record.scriptPath,
    }
  }

  async function dispose() {
    if (disposed) return
    disposed = true
    const records = [...servers.values()]
    servers.clear()
    const jobs = service('jobs')
    for (const record of records) {
      try {
        if (jobs !== undefined) jobs.kill(record.jobId, record.ownerId, 'dsh-pptc unloading')
        else record.handle.kill()
      } catch {
        try { record.handle.kill() } catch { /* best effort */ }
      }
    }
    await Promise.all(records.map(async record => {
      try { await record.handle.done } catch { /* the job outcome settles independently */ }
      if (jobs === undefined) return
      try {
        const view = await jobs.wait(record.jobId, stopTimeoutMs, record.ownerId)
        if (view.status !== 'running' && view.status !== 'stopping') jobs.remove(record.jobId, record.ownerId)
      } catch { /* already gone or the owner was disposed */ }
    }))
  }

  return {
    start,
    stop,
    dispose,
    get size() { return servers.size },
  }
}
