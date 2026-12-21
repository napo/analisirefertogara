import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseItems } from '../src/pdf-parser.js'
import { describeSuggestion, inferSetters, markSetters } from '../src/setter-inference.js'
import { setterNumbers } from '../src/rally-state.js'

const fixture = name => {
  const fx = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)))
  return parseItems(fx.items, fx.width, fx.height)
}

test('real scoresheet: the diagonal and the bench setter are found, the choice between the two is left to the user', () => {
  const m = fixture('fipav-tiebreak-items.json')
  // setters known for this scoresheet: #17 and #15 (own), #12 and #44 (opponent)
  const own = inferSetters(m, 'own'), other = inferSetters(m, 'other')
  assert.equal(own.status, 'ambiguous')
  assert.deepEqual([...own.diagonal].sort(), ['17', '5'])
  assert.equal(own.second, '15')
  assert.ok(own.order.includes('17'))
  assert.deepEqual([...other.diagonal].sort(), ['12', '17'])
  assert.equal(other.second, '44')
  assert.ok(other.order.includes('12'))
})

test('the libero and the central blockers are never proposed', () => {
  for (const name of ['fipav-tiebreak-items.json', 'referto11605-items.json', 'snug-items.json']) {
    const m = fixture(name)
    for (const team of ['own', 'other']) {
      const result = inferSetters(m, team)
      if (result.status === 'unknown') continue
      const proposed = [...result.diagonal, result.second].filter(Boolean)
      const centrals = new Set(m.sets.flatMap(set => (team === 'own' ? set.liberoReplacements : set.opponentLiberoReplacements) || []).flatMap(r => [String(r.libero), String(r.player)]))
      for (const number of proposed) assert.ok(!centrals.has(number), `${name} ${team} #${number}`)
    }
  }
})

// A team on the usual rotation: lineup I..VI = setter 7, outside 8, central 3, opposite 9, outside 10, central 4
const synthetic = substitutions => ({
  sets: [{ lineup: ['7', '8', '3', '9', '10', '4'], substitutions: ['', '', '', '', '', ''].map((_, column) => substitutions[column] || null),
    liberoReplacements: [{ step: 1, player: '3', libero: '1' }, { step: 1, player: '4', libero: '1' }] }],
  roster: [{ number: 7, name: 'ROSSI ANNA' }, { number: 12, name: 'VERDI LAURA' }, { number: 1, name: 'LIBERO - L1' }],
})

test('a single substitution by a bench player who enters only on the diagonal resolves the setter', () => {
  const result = inferSetters(synthetic({ 0: { in: '12', scoreIn: '10:8' } }), 'own')
  assert.equal(result.status, 'resolved')
  assert.equal(result.setter, '7')
  assert.equal(result.second, '12')
  const text = describeSuggestion(result, synthetic({}).roster)
  assert.equal(text.text, 'Penso che al palleggio siano ROSSI ANNA #7 e VERDI LAURA #12.')
  assert.deepEqual(text.options[0].numbers, ['7', '12'])
})

test('a double change on the diagonal, or no bench player, leaves the choice to the user', () => {
  const double = inferSetters(synthetic({ 0: { in: '11', scoreIn: '10:8' }, 3: { in: '12', scoreIn: '10:8' } }), 'own')
  assert.equal(double.status, 'ambiguous')
  assert.equal(double.second, null) // 11 and 12 enter together: no way to tell which one is the setter
  const none = inferSetters(synthetic({}), 'own')
  assert.equal(none.status, 'ambiguous')
  assert.deepEqual([...none.diagonal].sort(), ['7', '9'])
  assert.equal(none.second, null)
  assert.equal(none.order[0], '7') // starts in position I
  const sentence = describeSuggestion(none, synthetic({}).roster)
  assert.match(sentence.text, /ROSSI ANNA #7 oppure #9/)
  assert.equal(sentence.options.length, 2)
})

test('a bench hitter who enters on a hitter column is not a second setter', () => {
  const result = inferSetters(synthetic({ 0: { in: '12', scoreIn: '10:8' }, 1: { in: '12', scoreIn: '20:15' } }), 'own')
  assert.equal(result.second, null)
  assert.notEqual(result.status, 'resolved')
})

test('without a libero exchange, or with the libero on a non-central, nothing is proposed', () => {
  const m = synthetic({})
  assert.equal(inferSetters({ ...m, sets: [{ ...m.sets[0], liberoReplacements: [] }] }, 'own').status, 'unknown')
  const outside = { ...m, sets: [{ ...m.sets[0], liberoReplacements: [{ step: 1, player: '3', libero: '1' }, { step: 1, player: '8', libero: '1' }] }] }
  assert.equal(inferSetters(outside, 'own').status, 'unknown')
})

test('markSetters marks exactly the chosen numbers and works with the setter analysis', () => {
  const m = synthetic({})
  const marked = markSetters(m.roster, ['7', '12'])
  assert.deepEqual(marked.filter(p => p.isSetter).map(p => p.number), [7, 12])
  assert.deepEqual(setterNumbers(marked), ['7', '12'])
})
