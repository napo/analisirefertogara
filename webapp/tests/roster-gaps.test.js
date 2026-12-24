import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseItems } from '../src/pdf-parser.js'
import { addToRoster, missingFromRoster } from '../src/roster-gaps.js'

const match = {
  team: 'A', opponent: 'B',
  roster: [{ number: 5, name: 'X' }, { number: 9, name: 'Y' }, { number: 20, name: 'L' }],
  opponentRoster: [{ number: 1, name: 'Z' }],
  sets: [
    { lineup: ['5', '9', '18'], substituteNumbers: ['7'], liberoReplacements: [{ player: 9, libero: 20 }], opponentLineup: [1, 2] },
    { lineup: [5, 18], libero: { onCourt: ['20', ''], entered: '', otherEntered: '' }, opponentLineup: [1] },
  ],
}

test('numbers that play without being in the list, with their sets, for both teams', () => {
  assert.deepEqual(missingFromRoster(match), [{ number: 7, sets: [1] }, { number: 18, sets: [1, 2] }])
  assert.deepEqual(missingFromRoster(match, 'other'), [{ number: 2, sets: [1] }])
  assert.deepEqual(missingFromRoster({ ...match, roster: [] }), [])
})

test('adding a number keeps the order of the list and removes the notice', () => {
  const roster = addToRoster(match.roster, 18)
  assert.deepEqual(roster.map(player => player.number), [5, 9, 18, 20])
  assert.deepEqual(missingFromRoster({ ...match, roster }).map(gap => gap.number), [7])
})

test('scoresheet row with the number but no name: the athlete stays in the list', () => {
  const { items, width, height } = JSON.parse(readFileSync(new URL('./fixtures/fipav-tiebreak-items.json', import.meta.url)))
  const complete = parseItems(items, width, height)
  const name = complete.roster.find(player => player.number === 18).name
  const withoutName = parseItems(items.filter(item => item.str !== name), width, height)
  assert.deepEqual(withoutName.roster.map(player => player.number), complete.roster.map(player => player.number))
  assert.equal(withoutName.roster.find(player => player.number === 18).name, '')
  assert.deepEqual(missingFromRoster(withoutName), [])
})
