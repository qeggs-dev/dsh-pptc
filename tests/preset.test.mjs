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
  for (const id of ['persona', 'agent-instructions', 'time-context', 'tool-fs', 'tool-jobs', 'skill-filesystem', 'tool-skill', 'planning', 'compaction', 'delegation', 'tool-web', 'present', 'tool-document']) {
    assert.ok(patchText.includes(`          - id: ${id}\n`) || patchText.includes(`            - id: ${id}\n`), `missing ${id}`)
  }
})
