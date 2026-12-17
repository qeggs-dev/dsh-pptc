import test from 'node:test'
import assert from 'node:assert/strict'

import { createServerTools } from '../lib/server-tools.js'

test('server tool definitions carry schemas, renders, purpose finalizers and UI metadata', () => {
  const calls = []
  const manager = {
    async start(args, exec) { calls.push(['start', args, exec]); return { server_id: 'server-1', job_id: 'pptc-server-1', status: 'running', log_path: '/synthetic/server-1.log', script_path: '/synthetic/server-1.mjs' } },
    async stop(args, exec) { calls.push(['stop', args, exec]); return { server_id: 'server-1', job_id: 'pptc-server-1', status: 'stopped', log_path: '/synthetic/server-1.log', script_path: '/synthetic/server-1.mjs' } },
  }
  const { runServer, stopServer } = createServerTools({ manager })
  assert.equal(runServer.name, 'run_server')
  assert.deepEqual(runServer.parameters.required, ['code', 'description'])
  assert.ok(runServer.parameters.properties.code)
  assert.equal(stopServer.name, 'stop_server')
  assert.deepEqual(stopServer.parameters.required, ['server_id', 'description'])

  const value = { server_id: 'server-1', job_id: 'pptc-server-1', status: 'running', log_path: '/synthetic/server-1.log', script_path: '/synthetic/server-1.mjs' }
  assert.equal(runServer.output.presentationMeta({}, value), value)
  const stopped = { ...value, status: 'stopped' }
  assert.equal(stopServer.output.presentationMeta({}, stopped), stopped)

  const rendered = runServer.output.render({ description: 'Serve synthetic test traffic' }, value).map(block => block.text).join('\n')
  assert.match(rendered, /server-1/)
  assert.match(rendered, /pptc-server-1/)
  assert.match(rendered, /server-1\.log/)
  assert.equal(rendered.includes('pptc tick'), false)
  assert.match(rendered, /stop_server/)
  const stoppedRendered = stopServer.output.render({ description: 'Stop the synthetic server' }, stopped).map(block => block.text).join('\n')
  assert.match(stoppedRendered, /pptc-server-1/)
  assert.match(stoppedRendered, /reclaimed/)

  const finalized = runServer.finalizeContent({ arguments: { description: 'Serve synthetic test traffic' } }, { content: [{ type: 'text', text: 'body' }] })
  assert.deepEqual(finalized[0], { type: 'text', text: 'Purpose: Serve synthetic test traffic' })
})

test('server tool definitions delegate to the manager and keep schema/render contracts aligned', async () => {
  const calls = []
  const manager = {
    async start(args, exec) { calls.push({ kind: 'start', args, exec }); return { server_id: 's', job_id: 'j', status: 'running', log_path: 'l', script_path: 'p' } },
    async stop(args, exec) { calls.push({ kind: 'stop', args, exec }); return { server_id: 's', job_id: 'j', status: 'stopped', log_path: 'l', script_path: 'p' } },
  }
  const tools = createServerTools({ manager })
  const exec = { agent: { id: 'synthetic' } }
  assert.equal((await tools.runServer.execute({ code: 'x', description: 'd' }, exec)).server_id, 's')
  assert.equal((await tools.stopServer.execute({ server_id: 's', description: 'd' }, exec)).status, 'stopped')
  assert.deepEqual(calls.map(c => c.kind), ['start', 'stop'])
  assert.equal(calls[0].exec, exec)
  for (const tool of [tools.runServer, tools.stopServer]) {
    assert.equal(typeof tool.finalizeContent, 'function')
    assert.equal(typeof tool.presentCall, 'function')
    assert.equal(tool.output.schema.type, 'object')
  }
})
