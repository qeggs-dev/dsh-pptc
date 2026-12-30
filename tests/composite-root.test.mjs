import test from 'node:test'
import assert from 'node:assert/strict'

import { createCompositeRoot, mountPptcRoot } from '../lib/composite-root.js'

const entry = name => ({ name })

test('composite root exposes all four entries and forwards include to the PTC registry', () => {
  let includes = 0
  let forwarded
  let dispose = false
  const registry = {
    include(source) { includes += 1; forwarded = source; return () => { dispose = true } },
  }
  const entries = [entry('run_code'), entry('run_module'), entry('run_server'), entry('stop_server')]
  const root = createCompositeRoot({ registry, entries })
  assert.equal(root.get('run_code'), entries[0])
  assert.equal(root.get('run_module'), entries[1])
  assert.equal(root.get('run_server'), entries[2])
  assert.equal(root.get('stop_server'), entries[3])
  assert.equal(root.get('missing'), undefined)
  assert.equal(root.getAll().length, 4)
  assert.throws(() => root.getAll().push(entry('x')), TypeError)
  const source = { get() {}, getAll() {} }
  const undo = root.include(source)
  assert.equal(includes, 1)
  assert.equal(forwarded, source)
  undo()
  assert.equal(dispose, true)
  assert.throws(() => root.register(entry('x')), /composite PTC root/)
})

test('composite root refuses duplicate entry names', () => {
  assert.throws(() => createCompositeRoot({ registry: { include() {} }, entries: [entry('x'), entry('x')] }), /duplicate root entry/)
})

test('0.4.1 tool-cua and tool-cordis registrations stay SDK bindings under the composite root', () => {
  const rawTools = [
    { name: 'cua', description: 'Inspect and operate desktop applications' },
    { name: 'cordis_inspect', description: 'Inspect runtime APIs' },
  ]
  let included = null
  let disposed = false
  const registry = { include(source) { included = source; return () => { disposed = true } } }
  const entries = ['run_code', 'run_module', 'run_server', 'stop_server'].map(entry)
  const root = createCompositeRoot({ registry, entries })
  // ToolsService.setRoot() calls root.include() with the scope's ctx.tools registrations.
  const scopeRegistrations = { get(name) { return rawTools.find(tool => tool.name === name) }, getAll() { return rawTools } }
  const undo = root.include(scopeRegistrations)
  assert.equal(included, scopeRegistrations)
  assert.deepEqual(included.getAll().map(tool => tool.name), ['cua', 'cordis_inspect'])
  assert.equal(included.get('cua').description, 'Inspect and operate desktop applications')
  assert.equal(root.get('cua'), undefined)
  assert.equal(root.get('cordis_inspect'), undefined)
  assert.deepEqual(root.getAll().map(tool => tool.name), ['run_code', 'run_module', 'run_server', 'stop_server'])
  undo()
  assert.equal(disposed, true)
})

test('mountPptcRoot installs the root and both PTC prompt sections', () => {
  const events = []
  const sections = []
  const fake = {}
  const registry = { declaredBy: step => step !== undefined, renderSdk: () => 'SDK-TEXT' }
  const ctx = {
    tools: { setRoot(root) { events.push(['setRoot', root]); return () => events.push(['setRoot:dispose']) } },
    systemPrompt: {
      section(spec) { sections.push(spec); return () => events.push(['section:dispose', spec.name]) },
      getSectionOrder(name) { return name === 'PTC_ONLY' ? 11 : 22 },
    },
    effect(generator, label) {
      events.push(['effect', label])
      const iterator = generator()
      let next = iterator.next()
      while (next.done !== true) next = iterator.next()
      return next.value
    },
  }
  mountPptcRoot(ctx, registry, fake, 'INSTRUCTION')
  assert.equal(events[0][0], 'effect')
  assert.equal(events[0][1], 'pptc-tool-registry.root')
  assert.deepEqual(events[1], ['setRoot', fake])
  assert.equal(sections.length, 2)
  assert.equal(sections[0].name, 'tools:ptc-only')
  assert.equal(sections[0].order, 11)
  assert.equal(sections[0].text({ toolStep: {} }), 'INSTRUCTION')
  assert.equal(sections[0].text({ toolStep: undefined }), '')
  assert.equal(sections[1].name, 'tools:sdk')
  assert.equal(sections[1].order, 22)
  assert.equal(sections[1].text({ toolStep: {} }), 'SDK-TEXT')
  const noDecl = { declaredBy: () => false, renderSdk: () => 'NO' }
  const sections2 = []
  ctx.systemPrompt.section = spec => { sections2.push(spec); return () => {} }
  mountPptcRoot(ctx, noDecl, fake, 'INST')
  assert.equal(sections2[0].text({ toolStep: {} }), '')
  assert.equal(sections2[1].text({ toolStep: {} }), '')
})
