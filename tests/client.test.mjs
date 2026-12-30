import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientSource = fs.readFileSync(path.join(here, '..', 'client.js'), 'utf8')

function createReactStub() {
  const hooks = []
  let cursor = 0
  const createElement = (type, props, ...children) => ({
    type,
    props: { ...(props ?? {}), children: children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false) },
  })
  const React = {
    createElement,
    useState(initial) {
      const index = cursor++
      if (hooks[index] === undefined) hooks[index] = { value: typeof initial === 'function' ? initial() : initial }
      return [hooks[index].value, next => { hooks[index].value = typeof next === 'function' ? next(hooks[index].value) : next }]
    },
    useRef(initial) {
      const index = cursor++
      if (hooks[index] === undefined) hooks[index] = { current: initial }
      return hooks[index]
    },
    useCallback(fn) { cursor++; return fn },
    useMemo(fn) { cursor++; return fn() },
    useEffect() { cursor++ },
  }
  return { React, begin() { cursor = 0 }, hooks }
}

function loadClient() {
  let definition
  const sandbox = {
    window: { __ModuleLoader__: { load(def) { definition = def } } },
    console,
    setTimeout,
    clearTimeout,
  }
  vm.createContext(sandbox)
  vm.runInContext(clientSource, sandbox, { filename: 'client.js' })
  const react = createReactStub()
  const mod = definition.factory(id => {
    if (id === 'react') return react.React
    throw new Error('unexpected require: ' + id)
  })
  return { definition, mod, react, sandbox }
}

function render(react, component, props) {
  react.begin()
  return component(props)
}

function textOf(node) {
  if (node === null || node === undefined || node === false || node === true) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') return textOf(node.props?.children)
  return ''
}

function findAll(node, predicate, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const child of node) findAll(child, predicate, out); return out }
  if (predicate(node)) out.push(node)
  if (node.props?.children !== undefined) findAll(node.props.children, predicate, out)
  return out
}

function block(overrides = {}) {
  return {
    kind: 'tool-result', seq: 1, time: 1, callId: 'call-1', name: 'run_module',
    args: {}, call: { name: 'run_module', argsRaw: '{}' }, callTime: 1,
    content: [{ type: 'text', text: 'Purpose: test\nbody' }], isError: false, subCalls: [],
    ...overrides,
  }
}

function commonProps(overrides = {}) {
  return {
    phase: 'result', toolName: 'run_module', callId: 'call-1',
    useDisclosure: () => ({ expanded: false, toggle() {} }),
    t: key => key,
    openFile: () => {},
    ...overrides,
  }
}

test('client module loads through __ModuleLoader__ and registers exactly the three toolview keys', () => {
  const { definition, mod } = loadClient()
  assert.equal(definition.id, '@qeggs-dev/dsh-pptc')
  assert.ok(mod.inject.includes('slots'))
  assert.ok(mod.inject.includes('locale'))
  assert.ok(mod.inject.includes('modules'))

  const events = { locales: [], registrations: [], injections: [] }
  const ctx = {
    effect(fn) { events.effects = (events.effects ?? 0) + 1; const undo = fn(); return typeof undo === 'function' ? undo : () => {} },
    locale: { register(ns, messages) { events.locales.push({ ns, messages }); return () => {} } },
    slots: {
      inject(slot, callback) { events.injections.push(slot); const undo = callback(); return typeof undo === 'function' ? undo : () => {} },
      register(options, component) { events.registrations.push({ options, component }); return () => {} },
    },
  }
  mod.apply(ctx)
  assert.equal(events.locales.length, 1)
  assert.equal(events.locales[0].ns, 'dsh-pptc')
  assert.match(events.locales[0].messages.zh.titleRunModule, /运行/)
  assert.equal(events.injections.length, 1)
  assert.equal(events.injections[0], 'tool.call.toolview')
  assert.deepEqual(events.registrations.map(r => r.options.key), ['run_module', 'run_server', 'stop_server'])
  for (const r of events.registrations) {
    assert.equal(r.options.name, 'tool.call.toolview')
    assert.equal(r.options.locale, 'dsh-pptc')
    assert.equal(r.component, mod.__test.PptcToolView)
  }
  assert.ok(mod.__test.CSS.includes('--dsw-alias-label-secondary'))
  assert.ok(mod.__test.CSS.includes('data-pptc-open'))
  assert.ok(mod.__test.CSS.includes('data-subcalls'))
  assert.ok(mod.__test.CSS.includes(':has('))
})

test('run_module starts collapsed: title, description, subcall count and alias chip; no code body', () => {
  const { mod, react } = loadClient()
  const args = { module: 'node:path', as: 'path', description: 'Load path for UI test', code: 'inspect(path.basename("/a/b"))' }
  const b = block({
    call: { name: 'run_module', argsRaw: JSON.stringify(args) },
    content: [{ type: 'text', text: 'Purpose: Load path for UI test\nb' }],
    meta: { module: 'node:path', alias: 'path' },
    subCalls: [{ callId: 'c2', name: 'glob' }, { callId: 'c3', name: 'glob' }],
  })
  let toggles = 0
  const props = commonProps({ block: b, useDisclosure: () => ({ expanded: false, toggle() { toggles++ } }) })
  const tree = render(react, mod.__test.PptcToolView, props)
  const text = textOf(tree)
  assert.match(text, /activity.search/)
  assert.equal(text.includes('titleRunModule'), false)
  assert.equal(tree.props['data-activity'], 'search')
  assert.match(text, /Load path for UI test/)
  assert.match(text, /×2/)
  assert.match(text, /path/)
  assert.equal(text.includes('inspect(path.basename'), false)
  assert.equal(tree.props['data-pptc-open'], 'false')
  const heads = findAll(tree, n => n.props?.role === 'button')
  assert.equal(heads.length, 1)
  heads[0].props.onClick()
  assert.equal(toggles, 1)
  heads[0].props.onKeyDown({ key: 'Enter', preventDefault() { toggles += 10 } })
  assert.equal(toggles, 12)
})

test('run_module header names the sub-tool activity once a tool is called (official program-call wording)', () => {
  const { mod, react } = loadClient()
  const make = (subCalls) => block({
    call: { name: 'run_module', argsRaw: JSON.stringify({ module: 'node:path', description: 'Load path and call a tool', code: 'await tools.glob({pattern:"*.js"})' }) },
    subCalls,
  })
  const one = render(react, mod.__test.PptcToolView, commonProps({ block: make([{ callId: 'c2', name: 'glob' }]) }))
  assert.equal(one.props['data-activity'], 'search')
  assert.match(textOf(one), /activity.search/)
  assert.equal(textOf(one).includes('×1'), false)

  const two = render(react, mod.__test.PptcToolView, commonProps({ block: make([{ callId: 'c2', name: 'glob' }, { callId: 'c3', name: 'grep' }]) }))
  assert.match(textOf(two), /activity.search/)
  assert.match(textOf(two), /×2/)

  const mixed = render(react, mod.__test.PptcToolView, commonProps({ block: make([{ callId: 'c2', name: 'glob' }, { callId: 'c3', name: 'read' }]) }))
  assert.equal(mixed.props['data-activity'], undefined)
  assert.match(textOf(mixed), /titleToolCall/)
  assert.match(textOf(mixed), /×2/)

  assert.equal(mod.__test.sharedSubCallActivity([{ name: 'glob' }, { name: 'grep' }]), 'search')
  assert.equal(mod.__test.sharedSubCallActivity([{ name: 'glob' }, { name: 'read' }]), undefined)
  assert.equal(mod.__test.sharedSubCallActivity([{ name: 'custom_tool' }]), undefined)
  assert.equal(mod.__test.toolActivity('subagent_research'), 'agents')
})

test('0.4 activity map copies the shipped map and drops the retired workflow/ralph rows', () => {
  const { mod } = loadClient()
  const activities = mod.__test.TOOL_ACTIVITIES
  assert.equal(activities.workflow, undefined)
  assert.equal(activities.ralph, undefined)
  assert.equal(Object.values(activities).includes('workflows'), false)
  assert.equal(activities.interrupt_agent, 'agents')
  assert.equal(activities.office_render, 'edit')
  assert.equal(activities.session_trace, 'sessions')
  assert.equal(activities.im_send, 'messages')
  assert.equal(activities.stagehand_act, 'browser')
  assert.equal(mod.__test.sharedSubCallActivity([{ name: 'interrupt_agent' }, { name: 'send_message' }]), 'agents')
  assert.equal(mod.__test.MESSAGES.zh['activity.workflows'], undefined)
  assert.equal(mod.__test.MESSAGES.en['activity.workflows'], undefined)
})

test('0.4.1 CUA naming: raw cua maps to computer activity while legacy cua_run_code stays commands', () => {
  const { mod, react } = loadClient()
  const activities = mod.__test.TOOL_ACTIVITIES
  assert.equal(activities.cua, 'computer')
  assert.equal(activities.cua_run_code, 'commands')
  assert.equal(mod.__test.MESSAGES.zh['activity.computer'], '操作电脑')
  assert.equal(mod.__test.MESSAGES.en['activity.computer'], 'Computer use')
  assert.equal(mod.__test.sharedSubCallActivity([{ name: 'cua' }, { name: 'cua' }]), 'computer')
  assert.equal(mod.__test.sharedSubCallActivity([{ name: 'cua' }, { name: 'cua_run_code' }]), undefined)
  const args = { module: 'node:path', description: 'Use CUA inside a persistent module', code: 'await tools.cua({method:"getCapabilities"}); await tools.cua({method:"getCapabilities"})' }
  const b = block({ call: { name: 'run_module', argsRaw: JSON.stringify(args) }, subCalls: [{ callId: 'cua-1', name: 'cua' }, { callId: 'cua-2', name: 'cua' }] })
  const zh = render(react, mod.__test.PptcToolView, commonProps({ block: b, t: key => mod.__test.MESSAGES.zh[key] ?? key }))
  assert.equal(zh.props['data-activity'], 'computer')
  assert.match(textOf(zh), /操作电脑/)
  assert.match(textOf(zh), /×2/)
  assert.equal(textOf(zh).includes('cua_run_code'), false)
})

test('run_module expanded view shows module metadata, code block and output', () => {
  const { mod, react } = loadClient()
  const args = { module: 'node:path', description: 'Load path for expanded UI test', code: 'inspect(1 + 1)' }
  const b = block({
    call: { name: 'run_module', argsRaw: JSON.stringify(args) },
    content: [{ type: 'text', text: 'Purpose: Load path for expanded UI test\n2' }],
    meta: { module: 'node:path', alias: 'path' },
  })
  const tree = render(react, mod.__test.PptcToolView, commonProps({ block: b, useDisclosure: () => ({ expanded: true, toggle() {} }) }))
  const text = textOf(tree)
  assert.equal(tree.props['data-pptc-open'], 'true')
  assert.match(text, /moduleLabel/)
  assert.match(text, /node:path/)
  assert.match(text, /aliasLabel/)
  assert.match(text, /inspect\(1 \+ 1\)/)
  assert.match(text, /outputLabel/)
  assert.match(text, /2/)
  assert.ok(findAll(tree, n => n.props?.className === 'pptc-code-card').length === 1)
  assert.ok(findAll(tree, n => n.props?.className === 'pptc-copy').length === 1)
})

test('expanded code block renders syntax-highlighted spans (keywords, strings, comments, numbers, functions)', () => {
  const { mod, react } = loadClient()
  const code = "// heading\nconst answer = 42\nconst text = 'hi'\ninspect(text)\n/* done */"
  const b = block({
    call: { name: 'run_module', argsRaw: JSON.stringify({ module: 'node:path', description: 'Highlighted code', code }) },
    meta: { module: 'node:path', alias: 'path' },
  })
  const tree = render(react, mod.__test.PptcToolView, commonProps({ block: b, useDisclosure: () => ({ expanded: true, toggle() {} }) }))
  const tokens = findAll(tree, n => typeof n.props?.className === 'string' && n.props.className.startsWith('pptc-tok-'))
  const token = kind => tokens.filter(n => n.props.className === 'pptc-tok-' + kind).map(n => textOf(n))
  assert.ok(token('keyword').includes('const'))
  assert.ok(token('number').includes('42'))
  assert.ok(token('string').includes("'hi'"))
  assert.ok(token('comment').some(t => t.includes('// heading')))
  assert.ok(token('comment').some(t => t.includes('/* done */')))
  assert.ok(token('function').includes('inspect'))
  assert.ok(token('punctuation').includes('='))
  assert.ok(mod.__test.CSS.includes('.pptc-tok-keyword{color:var(--shiki-token-keyword)}'))
  assert.ok(mod.__test.CSS.includes('.pptc-tok-string{color:var(--shiki-token-string)}'))
  assert.ok(mod.__test.CSS.includes('.pptc-tok-comment{color:var(--shiki-token-comment)'))
})

test('tokenizeCode preserves source text exactly across multiline comments and template literals', () => {
  const { mod } = loadClient()
  const code = "const tpl = `line one\nline two ${x}`\n/* block\nend */ const after = true"
  const lines = mod.__test.tokenizeCode(code)
  assert.equal(lines.length, 4)
  assert.equal(lines.map(line => line.map(t => t.text).join('')).join('\n'), code)
  assert.ok(lines[0].some(t => t.kind === 'keyword' && t.text === 'const'))
  assert.ok(lines[1].some(t => t.kind === 'string' && t.text.includes('line two')))
  assert.ok(lines[2].every(t => t.kind === 'comment'))
  assert.ok(lines[3].some(t => t.kind === 'comment' && t.text.includes('end */')))
  assert.ok(lines[3].some(t => t.kind === 'keyword' && t.text === 'const'))
  assert.ok(lines[3].some(t => t.kind === 'constant' && t.text === 'true'))
})

test('run_server expanded view exposes server metadata and open-log action', () => {
  const { mod, react } = loadClient()
  const args = { code: 'setInterval(() => {}, 1000)', description: 'Start a synthetic UI server' }
  const b = block({
    call: { name: 'run_server', argsRaw: JSON.stringify(args) },
    content: [{ type: 'text', text: 'Purpose: Start a synthetic UI server\nStarted server server-1' }],
    meta: { server_id: 'server-1', job_id: 'pptc-server-1', status: 'running', log_path: '/synthetic/logs/server-1.log', script_path: '/synthetic/servers/server-1.mjs' },
  })
  const opened = []
  const tree = render(react, mod.__test.PptcToolView, commonProps({ block: b, toolName: 'run_server', phase: 'result', openFile: p => opened.push(p), useDisclosure: () => ({ expanded: true, toggle() {} }) }))
  const text = textOf(tree)
  assert.match(text, /server-1/)
  assert.match(text, /pptc-server-1/)
  assert.match(text, /\/synthetic\/logs\/server-1\.log/)
  const links = findAll(tree, n => typeof n.props?.className === 'string' && n.props.className.includes('pptc-link'))
  assert.ok(links.length >= 2)
  const logLink = links.find(n => textOf(n).includes('server-1.log'))
  logLink.props.onClick({ stopPropagation() {} })
  assert.deepEqual(opened, ['/synthetic/logs/server-1.log'])
})

test('stop_server shows the stopped server id; error state keeps the description, error styling and raw output only when expanded', () => {
  const { mod, react } = loadClient()
  const b = block({
    call: { name: 'stop_server', argsRaw: JSON.stringify({ server_id: 'server-9', description: 'Stop the synthetic server' }) },
    content: [{ type: 'text', text: 'Stopped server server-9' }],
    meta: { server_id: 'server-9', job_id: 'pptc-server-9', status: 'stopped', log_path: '/synthetic/server-9.log', script_path: '/synthetic/server-9.mjs' },
  })
  const closed = render(react, mod.__test.PptcToolView, commonProps({ block: b, toolName: 'stop_server', useDisclosure: () => ({ expanded: false, toggle() {} }) }))
  assert.match(textOf(closed), /server-9/)
  assert.match(textOf(closed), /titleStopServer/)

  const err = block({
    call: { name: 'run_server', argsRaw: JSON.stringify({ code: 'process.exit(1)', description: 'Start a broken server' }) },
    content: [{ type: 'text', text: 'Error: synthetic boom\nsecond line' }],
    isError: true,
    error: { name: 'Error', code: 'BOOM' },
  })
  const tree = render(react, mod.__test.PptcToolView, commonProps({ block: err, toolName: 'run_server' }))
  assert.equal(tree.props['data-state'], 'error')
  assert.match(textOf(tree), /Start a broken server/)
  assert.equal(textOf(tree).includes('Error: synthetic boom'), false)
  const summary = findAll(tree, n => n.props?.className === 'pptc-summary')
  assert.equal(summary.length, 1)
  assert.equal(textOf(summary[0]), 'Start a broken server')
  assert.equal(summary[0].props['data-state'], 'error')
  const expanded = render(react, mod.__test.PptcToolView, commonProps({ block: err, toolName: 'run_server', useDisclosure: () => ({ expanded: true, toggle() {} }) }))
  const output = findAll(expanded, n => n.props?.className === 'pptc-io-text')
  assert.equal(output.length, 1)
  assert.equal(output[0].props['data-error'], 'true')
  assert.match(textOf(output[0]), /Error: synthetic boom/)
  assert.match(textOf(expanded), /Start a broken server/)
})

test('summaries normalize description whitespace, truncate to 500 characters and fall back locally when missing', () => {
  const { mod, react } = loadClient()
  const fixtures = {
    run_module: { module: 'node:path', code: 'inspect(1)' },
    run_server: { code: 'process.exit(0)' },
    stop_server: { server_id: 'server-1' },
  }
  for (const toolName of mod.__test.TOOL_NAMES) {
    const args = { description: '  Inspect \t the\n\n  layout  ', ...fixtures[toolName] }
    const b = block({ name: toolName, call: { name: toolName, argsRaw: JSON.stringify(args) }, content: [{ type: 'text', text: 'Purpose: different\nRAW_RESULT_SENTINEL' }], meta: { server_id: 'server-1', job_id: 'j', log_path: '/x', script_path: '/y' } })
    const tree = render(react, mod.__test.PptcToolView, commonProps({ block: b, toolName }))
    const summary = findAll(tree, n => n.props?.className === 'pptc-summary')
    assert.equal(summary.length, 1, toolName)
    assert.equal(textOf(summary[0]), 'Inspect the layout', toolName)
    assert.equal(textOf(tree).includes('RAW_RESULT_SENTINEL'), false, toolName)
  }
  const long = '  ' + 'alpha beta gamma delta '.repeat(40) + '  '
  assert.ok(long.replace(/\s+/g, ' ').trim().length > 500)
  const longBlock = block({ call: { name: 'run_module', argsRaw: JSON.stringify({ module: 'node:path', description: long, code: 'inspect(1)' }) } })
  const longTree = render(react, mod.__test.PptcToolView, commonProps({ block: longBlock }))
  const longSummary = textOf(findAll(longTree, n => n.props?.className === 'pptc-summary')[0])
  assert.equal(longSummary.length, mod.__test.DESCRIPTION_MAX)
  assert.ok(longSummary.endsWith('…'))
  assert.ok(longSummary.startsWith('alpha beta gamma delta alpha'))
  assert.equal(/\s{2,}/.test(longSummary), false)
  const missing = block({ call: { name: 'run_server', argsRaw: JSON.stringify({ code: 'process.exit(1)', description: ' \n\t ' }) }, content: [{ type: 'text', text: 'Error: RAW_ERROR_SENTINEL' }], isError: true })
  const zhTree = render(react, mod.__test.PptcToolView, commonProps({ block: missing, toolName: 'run_server', t: key => mod.__test.MESSAGES.zh[key] ?? key }))
  assert.equal(zhTree.props['data-state'], 'error')
  assert.match(textOf(zhTree), /未提供操作描述/)
  assert.equal(textOf(zhTree).includes('RAW_ERROR_SENTINEL'), false)
  const enTree = render(react, mod.__test.PptcToolView, commonProps({ block: missing, toolName: 'run_server', t: key => mod.__test.MESSAGES.en[key] ?? key }))
  assert.match(textOf(enTree), /no description provided/)
  assert.equal(textOf(enTree).includes('RAW_ERROR_SENTINEL'), false)
})

test('preparing and started phases render without hooks errors', () => {
  const { mod, react } = loadClient()
  const prep = render(react, mod.__test.PptcToolView, { phase: 'preparing', toolName: 'run_module', t: key => key })
  assert.match(textOf(prep), /preparing/)
  assert.equal(prep.props['data-pptc-open'], 'false')

  const start = render(react, mod.__test.PptcToolView, commonProps({
    phase: 'start',
    block: { phase: 'start', callId: 'call-1', name: 'run_server', argsRaw: JSON.stringify({ code: 'console.log(1)', description: 'Start the echoed fixture' }), args: {}, turn: 1, step: 1, time: 1, subCalls: [] },
    toolName: 'run_server',
    useDisclosure: () => ({ expanded: false, toggle() {} }),
  }))
  assert.match(textOf(start), /Start the echoed fixture/)
})

test('installStyles creates one style element and its cleanup removes it', () => {
  const { mod } = loadClient()
  const appended = []
  const created = { id: '', textContent: '', removed: false, remove() { this.removed = true } }
  let existing = null
  const doc = {
    head: { appendChild(node) { appended.push(node); existing = node } },
    createElement(tag) { assert.equal(tag, 'style'); return created },
    getElementById(id) { return id === 'dsh-pptc-toolview-style' ? existing : null },
  }
  const dispose = mod.__test.installStyles(doc)
  assert.equal(appended.length, 1)
  assert.equal(created.id, 'dsh-pptc-toolview-style')
  assert.equal(created.textContent, mod.__test.CSS)
  dispose()
  assert.equal(created.removed, true)
})

test('trajectory program patch extends the shipped isProgramTool/codeProgram source precisely', () => {
  const { mod } = loadClient()
  const q = String.fromCharCode(96)
  const source = [
    'function isProgramTool(name){return name===' + q + 'run_code' + q + '||name===' + q + 'cua_run_code' + q + '}',
    'function codeProgram(cell){const args=parseRecord(cell.inputDetail);if(typeof args?.code!==' + q + 'string' + q + ')return void 0;return {rawInput:cell.inputDetail,source:args.code,description:typeof args.description===' + q + 'string' + q + '?args.description:' + q + q + ',language:recordedLanguage(cell.schemaDetail)}}',
  ].join('')
  const patched = mod.__test.patchTrajectoryProgramFactory(source)
  assert.ok(patched !== null)
  assert.ok(patched.includes(q + 'run_module' + q))
  assert.ok(patched.includes(q + 'run_server' + q))
  assert.ok(patched.includes('args.code=' + q + q))
  assert.ok(patched.includes('cell.toolName===' + q + 'run_server' + q + '?' + q + 'typescript' + q))
  assert.ok(!patched.includes('function isProgramTool(name){return name===' + q + 'run_code' + q + '||name===' + q + 'cua_run_code' + q + '}'))
  const api = new Function('recordedLanguage', 'parseRecord', patched + '\nreturn { isProgramTool, codeProgram }')(() => 'typescript', value => JSON.parse(value))
  for (const name of ['run_code', 'cua_run_code', 'run_module', 'run_server']) assert.equal(api.isProgramTool(name), true, name)
  for (const name of ['cua', 'stop_server', 'cordis_inspect', 'read']) assert.equal(api.isProgramTool(name), false, name)
  assert.equal(api.codeProgram({ kind: 'tool', toolName: 'cua', inputDetail: JSON.stringify({ method: 'getCapabilities' }), schemaDetail: undefined }), undefined)
  const legacy = api.codeProgram({ kind: 'tool', toolName: 'cua_run_code', inputDetail: JSON.stringify({ code: 'inspect(1)', description: 'Legacy CUA program' }), schemaDetail: undefined })
  assert.ok(legacy !== undefined)
  assert.equal(legacy.source, 'inspect(1)')
  assert.equal(legacy.description, 'Legacy CUA program')
  assert.equal(legacy.language, 'typescript')
  assert.equal(mod.__test.patchTrajectoryProgramFactory('not the supported build'), null)
  assert.equal(mod.__test.patchTrajectoryProgramFactory(patched), null)
})

test('trajectory enhancement waits for late module delivery/sync instead of expiring after a fixed attempt budget', async () => {
  const { mod, sandbox } = loadClient()
  const id = mod.__test.TRAJECTORY_MODULE_ID
  const q = String.fromCharCode(96)
  const source = 'function lateTrajectoryFactory(){'
    + 'function isProgramTool(name){return name===' + q + 'run_code' + q + '||name===' + q + 'cua_run_code' + q + '}'
    + 'function codeProgram(cell){const args=parseRecord(cell.inputDetail);if(typeof args?.code!==' + q + 'string' + q + ')return void 0;return {language:recordedLanguage(cell.schemaDetail)}}'
    + '}'
  const factory = new Function('return (' + source + ')')()
  const registered = { manifest: { id }, factory, rev: 'original' }
  const loaded = []
  const invalidated = []
  const reloaded = []
  let polls = 0
  const readyAfter = 125
  const modules = {
    loadCache: new Map([[id, {}]]),
    factories: new Map([[id, registered]]),
    entries: {
      state: { getSnapshot: () => { polls += 1; return { syncing: polls < readyAfter } } },
      managed: new Map([[id, {}]]),
      index: { invalidateForReplacement() {} },
      async reload(moduleId, rev) { reloaded.push([moduleId, rev]) },
    },
    invalidate(moduleId, rev) { invalidated.push([moduleId, rev]); modules.factories.delete(moduleId) },
  }
  sandbox.window.__ModuleLoader__.load = registration => {
    loaded.push(registration)
    modules.factories.set(id, { manifest: registration.manifest, factory: registration.factory })
  }
  const applied = await mod.__test.installTrajectoryProgramPatch({ modules }, () => false, 1)
  assert.equal(applied, true)
  assert.equal(polls, readyAfter)
  assert.equal(loaded.length, 1)
  const patched = Function.prototype.toString.call(loaded[0].factory)
  assert.ok(patched.includes(q + 'run_module' + q))
  assert.ok(patched.includes(q + 'run_server' + q))
  assert.deepEqual(invalidated, [[id, 'dsh-pptc-trajectory-programs-v1']])
  assert.deepEqual(reloaded, [[id, 'dsh-pptc-trajectory-programs-v1']])
  assert.equal(typeof modules.entries.index.invalidateForReplacement, 'function')

  let cancelPolls = 0
  const stalled = {
    loadCache: new Map(), factories: new Map(),
    entries: { state: { getSnapshot: () => { cancelPolls += 1; return { syncing: false } } }, managed: new Map(), index: { invalidateForReplacement() {} }, async reload() {} },
  }
  assert.equal(await mod.__test.installTrajectoryProgramPatch({ modules: stalled }, () => cancelPolls >= 3, 1), false)
  assert.equal(cancelPolls, 3)
  assert.deepEqual(loaded.length, 1)
})
