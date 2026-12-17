import test from 'node:test'
import assert from 'node:assert/strict'

import { withPurpose } from '../lib/purpose.js'

test('withPurpose prepends a Purpose text block once and never throws', () => {
  const exec = { arguments: { description: 'Check a thing' } }
  const result = { content: [{ type: 'text', text: 'body' }], isError: false }
  assert.deepEqual(withPurpose(exec, result), [
    { type: 'text', text: 'Purpose: Check a thing' },
    { type: 'text', text: 'body' },
  ])
  const already = { content: [{ type: 'text', text: 'Purpose: Check a thing' }, { type: 'text', text: 'body' }] }
  assert.equal(withPurpose(exec, already), undefined)
  assert.equal(withPurpose({ arguments: {} }, result), undefined)
  assert.equal(withPurpose(null, result), undefined)
  assert.equal(withPurpose(exec, null), undefined)
})

test('withPurpose keeps image and other non-first text blocks in order', () => {
  const image = { type: 'image', attachment: { id: 'synthetic' } }
  const content = [{ type: 'text', text: 'first' }, image]
  const out = withPurpose({ arguments: { description: 'Render an image' } }, { content })
  assert.equal(out.length, 3)
  assert.equal(out[1], content[0])
  assert.equal(out[2], image)
})
