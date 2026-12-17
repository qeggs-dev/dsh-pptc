import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'

import { buildServerCommand, quoteBash, quotePwsh, serverEnvironment, serverPaths } from '../lib/server-program.js'

test('serverPaths places scripts and logs inside the session workspace', () => {
  const cwd = path.join('/synthetic', 'workspace')
  const paths = serverPaths(cwd, 'server-abc')
  assert.equal(paths.root, path.join(cwd, '.dsh-pptc'))
  assert.equal(paths.scriptPath, path.join(cwd, '.dsh-pptc', 'servers', 'server-abc.mjs'))
  assert.equal(paths.logPath, path.join(cwd, '.dsh-pptc', 'logs', 'server-abc.log'))
})

test('shell quoting protects spaces and apostrophes in both dialects', () => {
  assert.equal(quoteBash("a b'c"), "'a b'\\''c'")
  assert.equal(quotePwsh("a b'c"), "'a b''c'")
})

test('buildServerCommand appends stdout and stderr to the workspace log', () => {
  const bash = buildServerCommand({ dialect: 'bash', executable: '/usr/bin/node', scriptPath: '/w/.dsh-pptc/servers/s.mjs', logPath: '/w/.dsh-pptc/logs/s.log' })
  assert.equal(bash, "'/usr/bin/node' '/w/.dsh-pptc/servers/s.mjs' >> '/w/.dsh-pptc/logs/s.log' 2>&1")
  const pwsh = buildServerCommand({ dialect: 'pwsh', executable: '/synthetic/Program Files/node.exe', scriptPath: "/synthetic/w/a'b.mjs", logPath: '/synthetic/w/log.txt' })
  assert.equal(pwsh, "& '/synthetic/Program Files/node.exe' '/synthetic/w/a''b.mjs' 2>&1 | Out-File -LiteralPath '/synthetic/w/log.txt' -Append -Encoding utf8; exit $LASTEXITCODE")
  assert.throws(() => buildServerCommand({ dialect: 'cmd', executable: 'x', scriptPath: 'y', logPath: 'z' }), /unsupported shell dialect/)
})

test('serverEnvironment only sets ELECTRON_RUN_AS_NODE for an Electron host', () => {
  assert.deepEqual(serverEnvironment({ versions: {} }), {})
  assert.deepEqual(serverEnvironment({ versions: { electron: '44.0.0' } }), { ELECTRON_RUN_AS_NODE: '1' })
})
