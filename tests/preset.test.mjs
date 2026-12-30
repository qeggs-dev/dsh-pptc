import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const patchText = fs.readFileSync(path.join(here, '..', 'cordis.patch.yml'), 'utf8')

test('cordis.patch.yml inserts an independent PPTC preset and never overrides the shipped PTC preset', () => {
  assert.match(patchText, /^- insert:\n    - id: preset-pptc\n      name: '@deepseek-ai\/dsh-agent-preset'\n      config:\n        id: pptc\n        name: PPTC\n/m)
  assert.equal(/^\s*- id: preset-ptc\s*$/m.test(patchText), false)
  assert.equal(/^\s*id: ptc\s*$/m.test(patchText), false)
  assert.ok(!patchText.includes("- id: preset-ptc"))
  assert.equal((patchText.match(/^- insert:/gm) ?? []).length, 2)
})

test('PPTC preset carries the composite root and a complete PTC plugin list', () => {
  assert.ok(patchText.includes("          - id: dsh-pptc\n            name: '@qeggs-dev/dsh-pptc'"))
  assert.ok(!patchText.includes("@deepseek-ai/dsh-tool-registry-ptc"))
})

test('PPTC preset snapshots the 0.4.1-alpha.1 PTC order with CUA/Cordis and removes workflow/ralph remnants', () => {
  const expectedTopLevel = [
    'persona', 'progress-updates', 'agent-instructions', 'time-context', 'tool-bash', 'tool-pwsh',
    'tool-fs', 'tool-fs-search', 'tool-jobs', 'tool-cua', 'tool-schedule', 'skill-filesystem', 'tool-skill',
    'command-goal', 'tool-goal', 'planning', 'compaction', 'tool-subagent-control', 'tool-subagent',
    'tool-subagent-fork', 'tool-ask-user', 'tool-todo', 'tool-web', 'dsh-pptc', 'tool-cordis', 'present', 'tool-document',
    'tool-plugin-manager', 'tool-plugin-market',
  ]
  const pluginBlock = patchText.slice(patchText.indexOf('        plugins:\n'))
  const topLevel = [...pluginBlock.matchAll(/^          - id: ([a-z0-9-]+)\s*$/gm)].map(match => match[1])
  assert.deepEqual(topLevel, expectedTopLevel)
  assert.ok(patchText.includes("          - id: progress-updates\n            name: '@deepseek-ai/dsh-progress-updates'"))
  assert.ok(patchText.includes("          - id: tool-jobs\n            name: '@deepseek-ai/dsh-tool-jobs'\n          - id: tool-cua\n            name: '@deepseek-ai/dsh-tool-cua'\n            config:\n              exposedTool: cua\n          - id: tool-schedule"))
  assert.ok(patchText.includes("          - id: dsh-pptc\n            name: '@qeggs-dev/dsh-pptc'\n          - id: tool-cordis\n            name: '@deepseek-ai/dsh-tool-cordis'\n          - id: present"))
  assert.ok(patchText.includes("          - id: tool-plugin-market\n            name: '@deepseek-ai/dsh-plugin-market/tools'\n            disabled: !!js \"!ctx.get('profileContext')\""))
  assert.equal(patchText.includes("disabled: true"), false)
  for (const retired of [
    '@deepseek-ai/dsh-workflow-ptc', '@deepseek-ai/dsh-workflow', '@deepseek-ai/dsh-tool-workflow',
    '@deepseek-ai/dsh-tool-ralph', '@deepseek-ai/dsh-client-ui-workflow-run',
  ]) assert.equal(patchText.includes(retired), false, `still references ${retired}`)
  assert.equal(/workflowEngine|workflow|ralph/i.test(patchText), false)
  assert.equal(/^\s*- id: delegation\s*$/m.test(patchText), false)
})
