import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { createServerManager, SERVER_KIND } from '../lib/server-manager.js'
import { FakeJobs, FakeShell, flushMicrotasks, makeAgent, makeExec, makeTemp, removeTemp } from './helpers.mjs'

function setup(t, overrides = {}) {
  const dir = makeTemp()
  t.after(() => removeTemp(dir))
  const cwd = path.join(dir, 'workspace')
  fs.mkdirSync(cwd, { recursive: true })
  const shell = overrides.shell ?? new FakeShell({ dialect: 'pwsh' })
  const jobs = overrides.jobs ?? new FakeJobs()
  const agent = overrides.agent ?? makeAgent()
  const policy = { mode: 'workspace-write', root: cwd }
  const sandboxPolicy = overrides.sandboxPolicy ?? { resolve(input) { assert.equal(input.session, agent.session); return policy } }
  const workingDirectory = overrides.workingDirectory ?? { ensure: async target => { assert.equal(target, agent); return cwd } }
  let nextId = 0
  const manager = createServerManager({ get() { return undefined } }, {
    shell, jobs, sandboxPolicy, workingDirectory,
    newId: overrides.newId ?? (() => `server-test-${++nextId}`),
    dialect: 'pwsh',
    executable: '/synthetic node/node.exe',
    env: { ELECTRON_RUN_AS_NODE: '1' },
    stopTimeoutMs: 1000,
  })
  const exec = makeExec(agent, { callId: 'call-synthetic-7', rootCallId: 'call-synthetic-root' })
  return { dir, cwd, shell, jobs, agent, policy, manager, exec }
}

const CODE = "import http from 'node:http'\nhttp.createServer((_q, s) => s.end('ok')).listen(0, '127.0.0.1')\n"
const DESC = 'Serve synthetic HTTP responses for tests'

test('run_server writes workspace script/log files, spawns through shell with the standing policy, and registers a job', async t => {
  const { cwd, shell, jobs, agent, policy, manager, exec } = setup(t)
  const out = await manager.start({ code: CODE, description: DESC, label: '  HTTP\nfixture  ' }, exec)

  assert.equal(out.server_id, 'server-test-1')
  assert.match(out.job_id, /^pptc-server-/)
  assert.equal(out.status, 'running')
  assert.equal(out.log_path, path.join(cwd, '.dsh-pptc', 'logs', 'server-test-1.log'))
  assert.equal(out.script_path, path.join(cwd, '.dsh-pptc', 'servers', 'server-test-1.mjs'))
  assert.equal(fs.readFileSync(out.script_path, 'utf8'), CODE)
  assert.equal(fs.existsSync(out.log_path), true)

  assert.equal(shell.resolved.length, 1)
  assert.equal(shell.resolved[0].workdir, cwd)
  assert.equal(shell.resolved[0].onExpiry, 'none')
  assert.equal(shell.resolved[0].sandboxPolicy, policy)
  assert.deepEqual(shell.resolved[0].env, { ELECTRON_RUN_AS_NODE: '1' })
  assert.match(shell.resolved[0].command, / \| Out-File -LiteralPath '.*server-test-1\.log' -Append -Encoding utf8; exit \$LASTEXITCODE$/)
  assert.equal(shell.executed.length, 1)

  const record = jobs.records.get(out.job_id)
  assert.equal(record.spec.kind, SERVER_KIND)
  assert.equal(record.spec.owner, agent.id)
  assert.deepEqual(record.spec.toolCall, { callId: 'call-synthetic-7', rootCallId: 'call-synthetic-root' })
  assert.equal(record.spec.label, '[server-test-1] HTTP fixture')
  assert.equal(manager.size, 1)
})

test('stop_server kills a running server, waits for settlement, removes its job, and forgets the server', async t => {
  const { shell, jobs, manager, exec } = setup(t)
  const started = await manager.start({ code: CODE, description: DESC }, exec)
  const stopped = await manager.stop({ server_id: started.server_id, description: 'Stop the fixture server' }, exec)

  assert.deepEqual(stopped, {
    server_id: started.server_id,
    job_id: started.job_id,
    status: 'stopped',
    log_path: started.log_path,
    script_path: started.script_path,
  })
  assert.equal(shell.handles[0].killCalls, 1)
  assert.deepEqual(jobs.killed, [{ id: started.job_id, caller: exec.agent.id, reason: 'stop_server' }])
  assert.equal(jobs.records.has(started.job_id), false)
  assert.equal(manager.size, 0)
  await assert.rejects(() => manager.stop({ server_id: started.server_id }, exec), /no server with id/)
})

test('stop_server accepts a naturally exited server and still reclaims its completed job', async t => {
  const { shell, jobs, manager, exec } = setup(t)
  const started = await manager.start({ code: CODE, description: DESC }, exec)
  shell.handles[0].complete(0)
  await flushMicrotasks()
  assert.equal(jobs.records.get(started.job_id).status, 'completed')

  const stopped = await manager.stop({ server_id: started.server_id }, exec)
  assert.equal(stopped.status, 'stopped')
  assert.equal(jobs.records.has(started.job_id), false)
  assert.equal(jobs.killed.length, 0)
  assert.equal(manager.size, 0)
})

test('a non-zero server exit settles the background job as failed', async t => {
  const { shell, jobs, manager, exec } = setup(t)
  const started = await manager.start({ code: CODE, description: DESC }, exec)
  shell.handles[0].complete(3)
  await flushMicrotasks()
  const record = jobs.records.get(started.job_id)
  assert.equal(record.status, 'failed')
  assert.equal(record.exitCode, 3)
  assert.match(record.detail, /exit code: 3/)
  await manager.stop({ server_id: started.server_id }, exec)
})

test('stop_server does not let another session stop a server it does not own', async t => {
  const { shell, jobs, manager, exec } = setup(t)
  const started = await manager.start({ code: CODE, description: DESC }, exec)
  const foreign = makeExec(makeAgent('session-foreign'))
  await assert.rejects(() => manager.stop({ server_id: started.server_id }, foreign), /belongs to this session/)
  assert.equal(shell.handles[0].killCalls, 0)
  assert.equal(jobs.records.has(started.job_id), true)
  assert.equal(manager.size, 1)
})

test('run_server kills the spawned process when job registration is rejected', async t => {
  const { shell, jobs, manager, exec } = setup(t)
  jobs.failStart = new Error('no controller serves this owner')
  await assert.rejects(() => manager.start({ code: CODE, description: DESC }, exec), /no controller serves this owner/)
  assert.equal(shell.handles.length, 1)
  assert.equal(shell.handles[0].killCalls, 1)
  assert.equal(manager.size, 0)
})

test('run_server requires ctx.jobs before spawning and reports shell failures', async t => {
  const shell = new FakeShell({ dialect: 'pwsh' })
  const exec = makeExec(makeAgent())
  const noJobs = createServerManager({ get() { return undefined } }, { shell, workingDirectory: { ensure: async () => '/synthetic' }, sandboxPolicy: { resolve: () => ({}) } })
  await assert.rejects(() => noJobs.start({ code: CODE, description: DESC }, exec), /ctx\.jobs/)
  assert.equal(shell.executed.length, 0)

  const second = setup(t)
  second.shell.executeError = new Error('synthetic spawn denied')
  await assert.rejects(() => second.manager.start({ code: CODE, description: DESC }, second.exec), /failed to start the server process: synthetic spawn denied/)
  assert.equal(second.manager.size, 0)
})

test('run_server validates code and description before touching the shell', async t => {
  const { shell, manager, exec } = setup(t)
  await assert.rejects(() => manager.start({ code: '  ', description: DESC }, exec), /code must be a non-empty string/)
  await assert.rejects(() => manager.start({ code: CODE, description: ' ' }, exec), /description must be a non-empty string/)
  assert.equal(shell.resolved.length, 0)
  assert.equal(manager.size, 0)
})

test('manager disposal kills every server and reclaims its job', async t => {
  const { shell, jobs, manager, exec } = setup(t)
  const first = await manager.start({ code: CODE, description: DESC }, exec)
  const second = await manager.start({ code: 'setInterval(() => {}, 1000)', description: 'Keep a timer alive' }, exec)
  assert.equal(manager.size, 2)

  await manager.dispose()
  assert.equal(shell.handles.every(handle => handle.killCalls >= 1), true)
  assert.equal(jobs.records.size, 0)
  assert.equal(manager.size, 0)
  assert.ok(jobs.removed.includes(first.job_id))
  assert.ok(jobs.removed.includes(second.job_id))
  await manager.dispose()
})
