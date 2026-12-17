import test from 'node:test'
import assert from 'node:assert/strict'

import { buildModuleProgram, deriveModuleAlias, isValidModuleAlias } from '../lib/module-program.js'

test('derives valid default aliases from common module specifiers', () => {
  assert.equal(deriveModuleAlias('node:path'), 'path')
  assert.equal(deriveModuleAlias('lodash'), 'lodash')
  assert.equal(deriveModuleAlias('lodash@4.17.21'), 'lodash')
  assert.equal(deriveModuleAlias('@scope/pkg@1.2.3'), 'pkg')
  assert.equal(deriveModuleAlias('./my-lib.js'), 'my_lib')
  assert.equal(deriveModuleAlias('npm:left-pad@1'), 'left_pad')
  assert.equal(deriveModuleAlias('https://cdn.example.invalid/x.min.js'), 'x_min')
  assert.equal(deriveModuleAlias('123-lib'), '_123_lib')
  assert.equal(deriveModuleAlias('node:fs/promises'), 'promises')
})

test('alias validation rejects invalid identifiers, JS keywords, and runtime globals', () => {
  for (const good of ['path', '$mod', '_private', 'x1']) assert.equal(isValidModuleAlias(good), true, good)
  for (const bad of ['', '1x', 'foo-bar', 'class', 'await', 'undefined', 'tools', 'inspect', 'Image', 'console', 'globalThis', 'process', null, 3]) {
    assert.equal(isValidModuleAlias(bad), false, String(bad))
  }
})

test('buildModuleProgram imports under globalThis and returns the user program unchanged', () => {
  const code = 'inspect(1 + 1)'
  const program = buildModuleProgram({ alias: 'demo', moduleUrl: 'file:///synthetic/demo.mjs', code })
  assert.equal(program, 'globalThis["demo"] = await import("file:///synthetic/demo.mjs");\n' + code)
})

test('buildModuleProgram without code reports export keys', () => {
  const program = buildModuleProgram({ alias: 'demo', moduleUrl: 'node:path', code: '   ' })
  assert.match(program, /^globalThis\["demo"\] = await import\("node:path"\);/)
  assert.match(program, /inspect\(/)
  assert.match(program, /Object\.keys\(globalThis\["demo"\]\)/)
  assert.match(program, /Export keys/)
})
