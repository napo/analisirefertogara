import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { analyze } from '../src/analysis.js'
import { parseItems } from '../src/pdf-parser.js'
import { rotationGaps } from '../src/rotation-gaps.js'

const { items, width, height } = JSON.parse(readFileSync(new URL('./fixtures/snug-items.json', import.meta.url)))
const base = { ...parseItems(items, width, height), id: 'a' }
const marked = { ...base, id: 'b', roster: base.roster.map(p => ({ ...p, isSetter: p.number === 12 })) }
const gapsOf = matches => rotationGaps(matches, analyze(matches))

test('a match with nobody marked as setter: rotations are unknown, not zero', () => {
  const gaps = gapsOf([base])
  assert.equal(gaps.empty, true)
  assert.ok(gaps.excluded > 0)
  assert.deepEqual(gaps.matches.map(m => m.id), ['a'])
})

test('more matches: the ones without setters are named, the figures are partial', () => {
  const gaps = gapsOf([base, marked])
  assert.equal(gaps.empty, false)
  assert.deepEqual(gaps.matches.map(m => m.id), ['a'])
})

test('no matches or no analysis: nothing to report', () => {
  assert.equal(rotationGaps([], null), null)
})
