import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { createRunModuleTool } from '../lib/run-module-tool.js'
import { makeAgent, makeExec, makeTemp, removeTemp } from './helpers.mjs'

function stubRunCode() {
  const calls = []
  const entry = {
    name: 'run_code',
    host: 'bound',
    description: 'Execute a TypeScript program against the available tools. Takes two required arguments: code and description. Call tools as `await tools.name(args)` per the declarations in the system prompt. Show selected text and images with inspect(...values).',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The program.' },
        description: { type: 'string', description: 'What the program does.' },
        timeoutMs: { type: 'number', description: 'Deadline.' },
        sandbox_permissions: { type: 'string' },
        justification: { type: 'string' },
      },
      required: ['code', 'description'],
    },
    output: { schema: { type: 'object' }, render: () => [{ type: 'text', text: 'rendered' }] },
    async execute(args, exec) { calls.push({ args, exec }); return { logs: ['ok'] } },
  }
  return { entry, calls }
}

function makeCtx({ cwd, libCache } = {}) {
  const seen = { ensured: [] }
  const ctx = {
    get(name) {
      if (name === 'workingDirectory') return { ensure: async (agent, signal) => { seen.ensured.push({ agent, signal }); return cwd } }
      if (name === 'libCache') return libCache
      return undefined
    },
  }
  return { ctx, seen }
}

test('run_module has the run_code parameter surface plus module/as, with code optional', () => {
  const { entry } = stubRunCode()
  const { ctx } = makeCtx({ cwd: '/synthetic' })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })

  assert.equal(tool.name, 'run_module')
  assert.equal(tool.host, 'bound')
  assert.match(tool.description, /Call tools as/)
  assert.match(tool.description, /persistent PTC runtime/)
  const parameters = tool.parameters
  assert.ok(parameters.required.includes('module'))
  assert.ok(parameters.required.includes('description'))
  assert.equal(parameters.required.includes('code'), false)
  assert.equal(parameters.properties.module.type, 'string')
  assert.equal(parameters.properties.as.type, 'string')
  assert.equal(parameters.properties.timeoutMs.type, 'number')
  assert.equal(parameters.properties.sandbox_permissions.type, 'string')
})

test('run_module loads a node builtin and delegates the generated program to run_code', async t => {
  const cwd = makeTemp()
  t.after(() => removeTemp(cwd))
  const { entry, calls } = stubRunCode()
  const { ctx, seen } = makeCtx({ cwd })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })
  const agent = makeAgent()
  const exec = makeExec(agent, { callId: 'outer-call', rootCallId: 'outer-root' })

  const value = await tool.execute({
    module: 'node:path',
    code: 'inspect(__pptc_path.basename("/a/b"))',
    description: 'Load path and inspect one basename',
    timeoutMs: 4321,
    sandbox_permissions: 'workspace-write',
    justification: 'synthetic',
  }, exec)
  assert.deepEqual(value, { logs: ['ok'] })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].exec, exec)
  assert.equal(calls[0].args.description, 'Load path and inspect one basename')
  assert.equal(calls[0].args.timeoutMs, 4321)
  assert.equal(calls[0].args.sandbox_permissions, 'workspace-write')
  assert.equal(calls[0].args.justification, 'synthetic')
  assert.equal(calls[0].args.code, 'globalThis["path"] = await import("node:path");\ninspect(__pptc_path.basename("/a/b"))')
  assert.equal(seen.ensured.length, 1)
  assert.equal(seen.ensured[0].agent, agent)
  assert.equal(seen.ensured[0].signal, exec.signal)
  assert.equal(Object.hasOwn(calls[0].args, 'module'), false)
  assert.equal(Object.hasOwn(calls[0].args, 'as'), false)
})

test('run_module supports an explicit as name, a file path, and absent code', async t => {
  const cwd = makeTemp()
  t.after(() => removeTemp(cwd))
  const modules = path.join(cwd, 'libs')
  fs.mkdirSync(modules, { recursive: true })
  const file = path.join(modules, 'math-tools.mjs')
  fs.writeFileSync(file, 'export const add = (a, b) => a + b\n')
  const { entry, calls } = stubRunCode()
  const { ctx } = makeCtx({ cwd })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })

  await tool.execute({ module: './libs/math-tools.mjs', as: 'mathTools', description: 'Load math tools' }, makeExec(makeAgent()))
  const generated = calls.at(-1).args.code
  assert.equal(generated.split('\n')[0], `globalThis["mathTools"] = await import(${JSON.stringify(pathToFileURL(file).href)});`)
  assert.match(generated, /inspect\(/)
  assert.match(generated, /Export keys/)
})

test('run_module carries dsh-lib-cache module paths into the program as file URLs', async t => {
  const cwd = makeTemp()
  t.after(() => removeTemp(cwd))
  const cacheFile = path.join(cwd, 'cached.mjs')
  const fetches = []
  const libCache = { async fetch(request, id) { fetches.push({ request, id }); return { path: cacheFile } } }
  const { entry, calls } = stubRunCode()
  const { ctx } = makeCtx({ cwd, libCache })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })
  await tool.execute({ module: 'npm:demo@1', description: 'Load demo library' }, makeExec(makeAgent()))
  assert.deepEqual(fetches.map(f => f.request), ['npm:demo@1'])
  assert.match(calls[0].args.code, new RegExp(JSON.stringify(pathToFileURL(cacheFile).href).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
})

test('run_module rejects empty inputs and reserved or invalid aliases before calling run_code', async () => {
  const { entry, calls } = stubRunCode()
  const { ctx } = makeCtx({ cwd: '/synthetic' })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })
  const exec = makeExec(makeAgent())

  await assert.rejects(() => tool.execute({ module: '', description: 'x' }, exec), /module must be a non-empty string/)
  await assert.rejects(() => tool.execute({ module: 'node:path', description: '   ' }, exec), /description must be a non-empty string/)
  await assert.rejects(() => tool.execute({ module: 'node:path', as: 'tools', description: 'x' }, exec), /invalid module alias/)
  await assert.rejects(() => tool.execute({ module: 'node:path', as: 'not-valid', description: 'x' }, exec), /invalid module alias/)
  assert.equal(calls.length, 0)
})

test('run_module forwards projectContent and adds a Purpose line in finalizeContent', async () => {
  const { entry } = stubRunCode()
  const project = (exec, result) => [{ type: 'text', text: 'projected' }]
  entry.projectContent = project
  const { ctx } = makeCtx({ cwd: '/synthetic' })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })

  const exec = { arguments: { description: 'Load path for the purpose line' } }
  assert.deepEqual(tool.projectContent(exec, { value: {} }), [{ type: 'text', text: 'projected' }])
  assert.deepEqual(tool.finalizeContent(exec, { content: [{ type: 'text', text: 'body' }] }), [
    { type: 'text', text: 'Purpose: Load path for the purpose line' },
    { type: 'text', text: 'body' },
  ])
  assert.equal(tool.finalizeContent({ arguments: {} }, { content: [] }), undefined)
})

test('run_module output metadata tells the UI the loaded module and resolved alias', () => {
  const { entry } = stubRunCode()
  const { ctx } = makeCtx({ cwd: '/synthetic' })
  const tool = createRunModuleTool({ ctx, runCodeEntry: entry })
  assert.equal(tool.output.schema, entry.output.schema)
  assert.equal(typeof tool.output.render, 'function')
  assert.deepEqual(tool.output.presentationMeta({ module: 'node:path', as: 'myPath' }, {}), { module: 'node:path', alias: 'myPath' })
  assert.deepEqual(tool.output.presentationMeta({ module: 'lodash@4' }, {}), { module: 'lodash@4', alias: 'lodash' })
  assert.deepEqual(tool.output.presentationMeta({ module: 'npm:left-pad@1' }, {}), { module: 'npm:left-pad@1', alias: 'left_pad' })
})
