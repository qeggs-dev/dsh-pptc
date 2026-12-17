import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { moduleCacheId, resolveModuleImport } from '../lib/module-resolver.js'
import { makeTemp, removeTemp } from './helpers.mjs'

test('node builtins, file paths, relative paths, and file/data URLs resolve predictably', async t => {
  const cwd = makeTemp()
  t.after(() => removeTemp(cwd))

  assert.equal(await resolveModuleImport('node:path', { cwd }), 'node:path')
  assert.equal(await resolveModuleImport('path', { cwd }), 'path')
  const absolute = path.join(cwd, 'lib.js')
  assert.equal(await resolveModuleImport(absolute, { cwd }), pathToFileURL(absolute).href)
  assert.equal(await resolveModuleImport('./sub/lib.js', { cwd }), pathToFileURL(path.join(cwd, 'sub', 'lib.js')).href)
  assert.equal(await resolveModuleImport('file:///synthetic/x.mjs', { cwd }), 'file:///synthetic/x.mjs')
  assert.equal(await resolveModuleImport('data:text/javascript,export default 1', { cwd }), 'data:text/javascript,export default 1')
  await assert.rejects(() => resolveModuleImport('   ', { cwd }), /non-empty/)
})

test('npm and HTTP modules are fetched through dsh-lib-cache and returned as file URLs', async () => {
  const cwd = '/synthetic/workspace'
  const calls = []
  const libCache = {
    async fetch(request, id) {
      calls.push({ request, id })
      return { path: '/synthetic/cache/lib.mjs' }
    },
  }
  assert.equal(await resolveModuleImport('npm:demo@1', { cwd, libCache }), pathToFileURL('/synthetic/cache/lib.mjs').href)
  assert.equal(await resolveModuleImport('https://cdn.example.invalid/demo.js', { cwd, libCache }), pathToFileURL('/synthetic/cache/lib.mjs').href)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].request, 'npm:demo@1')
  assert.match(calls[0].id, /^pptc-[A-Za-z0-9._+-]+$/)
  assert.ok(calls[0].id.length <= 128)
})

test('bare packages fall back to dsh-lib-cache npm resolution', async () => {
  const cwd = makeTemp()
  try {
    const requests = []
    const libCache = { async fetch(request, id) { requests.push({ request, id }); return { path: path.join(cwd, 'cached.mjs') } } }
    const url = await resolveModuleImport('demo-package@2', { cwd, libCache })
    assert.equal(url, pathToFileURL(path.join(cwd, 'cached.mjs')).href)
    assert.deepEqual(requests.map(r => r.request), ['npm:demo-package@2'])
  } finally { removeTemp(cwd) }
})

test('a bare package resolvable from the session node_modules is used directly', async t => {
  const cwd = makeTemp()
  t.after(() => removeTemp(cwd))
  const pkgDir = path.join(cwd, 'node_modules', 'synthetic-local-pkg')
  fs.mkdirSync(pkgDir, { recursive: true })
  fs.writeFileSync(path.join(pkgDir, 'package.json'), JSON.stringify({ name: 'synthetic-local-pkg', main: 'index.cjs' }))
  fs.writeFileSync(path.join(pkgDir, 'index.cjs'), 'module.exports = { value: 1 }\n')

  const url = await resolveModuleImport('synthetic-local-pkg', { cwd })
  assert.equal(url, pathToFileURL(path.join(pkgDir, 'index.cjs')).href)
})

test('missing npm specifier without dsh-lib-cache has a readable error', async () => {
  await assert.rejects(() => resolveModuleImport('npm:demo@1', { cwd: '/synthetic' }), /dsh-lib-cache is not loaded/)
})

test('moduleCacheId is valid-looking, deterministic, and distinguishes specifiers', () => {
  const a = moduleCacheId('npm:demo@1')
  const b = moduleCacheId('npm:demo@1')
  const c = moduleCacheId('npm:demo@2')
  assert.equal(a, b)
  assert.notEqual(a, c)
  assert.match(a, /^pptc-demo_1-[0-9a-f]{12}$/)
  assert.ok(a.length <= 128)
})
