/** Synthetic test doubles: no real session, profile, or workspace data is used. */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function makeTemp(prefix = 'dsh-pptc-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

export function removeTemp(directory) {
  try { fs.rmSync(directory, { recursive: true, force: true }) } catch { /* best effort */ }
}

export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

export class FakeHandle {
  constructor() {
    this.status = 'running'
    this.exitCode = null
    this.signal = null
    this.killCalls = 0
    this.done = new Promise(resolve => { this._finish = resolve })
  }

  kill() {
    this.killCalls += 1
    if (this.status === 'running') {
      this.status = 'killed'
      this._finish()
    }
    return true
  }

  complete(exitCode = 0) {
    this.status = 'completed'
    this.exitCode = exitCode
    this._finish()
  }
}

export class FakeShell {
  constructor({ dialect = 'bash' } = {}) {
    this.program = { dialect, executable: 'synthetic-shell' }
    this.resolved = []
    this.executed = []
    this.handles = []
    this.executeError = null
  }

  resolve(request) {
    this.resolved.push(request)
    return {
      ...request,
      workdir: request.workdir ?? process.cwd(),
      timeoutMs: 60000,
      stdoutMaxBytes: 1024,
      onExpiry: request.onExpiry ?? 'kill',
    }
  }

  async execute(spec) {
    if (this.executeError !== null) throw this.executeError
    this.executed.push(spec)
    const handle = new FakeHandle()
    this.handles.push(handle)
    return handle
  }
}

export class FakeJobs {
  constructor() {
    this.records = new Map()
    this.counter = 0
    this.failStart = null
    this.killed = []
    this.removed = []
  }

  start(spec) {
    if (this.failStart !== null) {
      const error = this.failStart
      this.failStart = null
      throw error
    }
    if (typeof spec.run !== 'function') throw new Error('spec.run is required')
    const id = 'pptc-server-' + String(++this.counter).padStart(16, '0')
    const hooks = spec.run({ id, append() {}, updateProgress() {} })
    const record = { id, spec, hooks, status: 'running', detail: undefined, exitCode: undefined }
    this.records.set(id, record)
    Promise.resolve(hooks.done).then(outcome => {
      if (this.records.get(id) !== record) return
      record.status = outcome.status
      record.detail = outcome.detail
      record.exitCode = outcome.exitCode
    })
    return id
  }

  _record(id, caller) {
    const record = this.records.get(id)
    if (record === undefined) throw new Error(`synthetic job not found: ${id}`)
    if (record.spec.owner !== undefined && record.spec.owner !== caller) throw new Error('synthetic foreign session')
    return record
  }

  _view(record) {
    return {
      id: record.id,
      kind: record.spec.kind,
      label: record.spec.label,
      ...(record.spec.owner === undefined ? {} : { owner: record.spec.owner }),
      status: record.status,
      ...(record.detail === undefined ? {} : { detail: record.detail }),
      ...(record.exitCode === undefined ? {} : { exitCode: record.exitCode }),
    }
  }

  get(id, caller) { return this._view(this._record(id, caller)) }

  kill(id, caller, reason) {
    const record = this._record(id, caller)
    if (record.status !== 'running' && record.status !== 'stopping') return 'already-finished'
    record.status = 'stopping'
    this.killed.push({ id, caller, reason })
    record.hooks.cancel(reason)
    return 'requested'
  }

  async wait(id, _timeoutMs, caller) {
    const record = this._record(id, caller)
    const outcome = await record.hooks.done
    if (this.records.get(id) === record) {
      record.status = outcome.status
      record.detail = outcome.detail
      record.exitCode = outcome.exitCode
    }
    return this._view(record)
  }

  remove(id, caller) {
    const record = this._record(id, caller)
    if (record.status === 'running' || record.status === 'stopping') throw new Error(`job ${id} is still ${record.status}`)
    this.records.delete(id)
    this.removed.push(id)
  }
}

export function makeAgent(sessionId = 'session-synthetic') {
  const session = { id: sessionId }
  return { id: sessionId, session }
}

export function makeExec(agent, overrides = {}) {
  return {
    agent,
    callId: 'call-synthetic-1',
    rootCallId: 'call-synthetic-1',
    signal: new AbortController().signal,
    ...overrides,
  }
}

export async function flushMicrotasks() {
  await new Promise(resolve => setImmediate(resolve))
}
