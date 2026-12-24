import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellOrder, neighbour } from '../src/cell-pad.js'

test('the next cell follows the scoresheet: rounds in sequence, not side by side on the page', () => {
  // on the page: round 1 and round 5 of column I, then of column II
  const page = [cellOrder('turn', 0), cellOrder('turn', 24), cellOrder('turn', 1), cellOrder('turn', 25)]
  assert.equal(neighbour(page, cellOrder('turn', 0), 1, order => order), cellOrder('turn', 1))
  assert.equal(neighbour(page, cellOrder('turn', 24), -1, order => order), cellOrder('turn', 1))
  assert.equal(neighbour(page, cellOrder('turn', 0), -1, order => order), null)
  assert.equal(neighbour(page, cellOrder('turn', 25), 1, order => order), null)
})

test('rows of a team in the order of the sheet, without overlaps', () => {
  const last = [cellOrder('lineup', 5), cellOrder('sub', 5), cellOrder('scoreIn', 5), cellOrder('scoreOut', 5), cellOrder('turn', 47), cellOrder('timeout', 1)]
  const first = [cellOrder('sub', 0), cellOrder('scoreIn', 0), cellOrder('scoreOut', 0), cellOrder('turn', 0), cellOrder('timeout', 0), cellOrder('libero', 0)]
  last.forEach((order, i) => assert.ok(order < first[i]))
})
