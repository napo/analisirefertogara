import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseItems } from '../src/pdf-parser.js'
import { matchRallyStates } from '../src/rally-state.js'
import { swapTeams } from '../src/match-teams.js'
import { analyze } from '../src/analysis.js'
import {
  MAX_JSON_BYTES, buildMatchupRotations, decodeShareString, encodeShareString, matchupFileName, shareUrl,
} from '../src/matchup-exchange.js'

const match = () => {
  const fx = JSON.parse(readFileSync(new URL('./fixtures/fipav-tiebreak-items.json', import.meta.url)))
  const m = parseItems(fx.items, fx.width, fx.height)
  return {
    ...m, id: 'a'.repeat(64),
    roster: m.roster.map(p => ({ ...p, isSetter: [17, 15].includes(p.number) })),
    opponentRoster: m.opponentRoster.map(p => ({ ...p, isSetter: [12, 44].includes(p.number) })),
  }
}
const EXPORTED_AT = '2026-12-10T10:00:00.000Z'
const build = (matches, options) => buildMatchupRotations(matches, { appVersion: '0.44.0', exportedAt: EXPORTED_AT, ...options })

// Strict check written from matchup-rotations-1.schema.json (no unknown keys, whole numbers, won <= rallies)
const exact = (object, required, optional = []) => {
  assert.deepEqual(Object.keys(object).filter(k => ![...required, ...optional].includes(k)), [], 'unknown keys')
  for (const key of required) assert.ok(key in object, `missing ${key}`)
}
const count = (c, extra = []) => {
  exact(c, ['rallies', 'won'], extra)
  for (const v of Object.values(c)) assert.ok(Number.isInteger(v) && v >= 0)
  assert.ok(c.won <= c.rallies)
}
function checkContract(doc) {
  exact(doc, ['format', 'version', 'source', 'team', 'sample', 'rotations'], ['period', 'pairings', 'notes'])
  assert.equal(doc.format, 'matchup-rotations')
  assert.equal(doc.version, 1)
  exact(doc.source, ['app', 'version', 'exportedAt'], ['url'])
  assert.ok(!Number.isNaN(Date.parse(doc.source.exportedAt)))
  exact(doc.team, ['name'], ['system'])
  assert.ok(doc.team.name.length <= 120)
  assert.ok(['5-1', 'unknown'].includes(doc.team.system))
  exact(doc.sample, ['matches', 'sets', 'rallies'], ['excludedRallies', 'reconstructed'])
  assert.equal(doc.rotations.length, 6)
  doc.rotations.forEach((r, i) => {
    exact(r, ['setterPosition', 'bp', 'cp'])
    assert.equal(r.setterPosition, i + 1)
    count(r.bp, ['turns']); count(r.cp)
  })
  for (const p of doc.pairings || []) {
    exact(p, ['own', 'opponent', 'bp', 'cp'])
    count(p.bp); count(p.cp)
  }
}

test('contract: valid document, counts equal the rallies of the rotation comparison source', () => {
  const m = match()
  const doc = build([m])
  checkContract(doc)
  const states = matchRallyStates(m)
  const known = states.filter(s => s.teams.own.P)
  assert.equal(doc.sample.rallies, known.length)
  assert.equal(doc.sample.excludedRallies, states.length - known.length)
  assert.equal(doc.sample.matches, 1)
  assert.equal(doc.sample.sets, m.sets.length)
  assert.equal(doc.sample.reconstructed, true)
  for (const r of doc.rotations) {
    for (const phase of ['BP', 'CP']) {
      const list = known.filter(s => s.teams.own.P === r.setterPosition && s.phase === phase)
      const cell = r[phase.toLowerCase()]
      assert.equal(cell.rallies, list.length)
      assert.equal(cell.won, list.filter(s => s.winner === 'own').length)
    }
  }
  assert.ok(doc.rotations.some(r => r.bp.rallies > 0) && doc.rotations.some(r => r.cp.rallies > 0))
})

test('contract: turns come from the rotation performance table; points per turn and share never appear', () => {
  const m = match()
  const doc = build([m])
  analyze([m]).rows.forEach((row, i) => assert.equal(doc.rotations[i].bp.turns, row.turns))
  assert.doesNotMatch(JSON.stringify(doc), /mean|share|perTurn|"roster"|"players"/)
})

test('pairings: only rallies with the P of both teams, they never exceed the rotation counts', () => {
  const m = match()
  const doc = build([m])
  const states = matchRallyStates(m).filter(s => s.teams.own.P && s.teams.other.P && s.reliable !== false)
  const total = doc.pairings.reduce((t, p) => t + p.bp.rallies + p.cp.rallies, 0)
  assert.equal(total, states.length)
  for (const r of doc.rotations) {
    const bp = doc.pairings.filter(p => p.own === r.setterPosition).reduce((t, p) => t + p.bp.rallies, 0)
    assert.ok(bp <= r.bp.rallies)
  }
  assert.equal(build([m], { pairings: false }).pairings, undefined)
})

test('the opponent is read swapped: its BP is the CP of the other side', () => {
  const m = match()
  const other = build([m], { team: m.opponent })
  assert.equal(other.team.name, m.opponent)
  checkContract(other)
  // same match given already swapped gives the same counts
  assert.deepEqual(build([swapTeams(m)], { team: m.opponent }).rotations, other.rotations)
})

test('team: default is the team in common; no common team or a stranger is refused', () => {
  const m = match()
  const stranger = { ...m, id: 'b'.repeat(64), team: 'Altri', opponent: 'Ancora altri' }
  assert.throws(() => build([m, stranger]), /squadra presente in tutte/)
  assert.throws(() => build([m], { team: 'Altri' }), /non ha giocato/)
  const second = { ...m, id: 'c'.repeat(64), date: '2026-03-01' }
  const doc = build([m, second], { team: m.team })
  assert.equal(doc.sample.matches, 2)
  assert.equal(doc.sample.rallies, 2 * build([m]).sample.rallies)
  assert.equal(doc.period.to >= doc.period.from, true)
})

test('without a marked setter every rally is left out, and the document is still valid', () => {
  const m = match()
  const doc = build([{ ...m, roster: m.roster.map(p => ({ ...p, isSetter: false })) }])
  checkContract(doc)
  assert.equal(doc.sample.rallies, 0)
  assert.ok(doc.sample.excludedRallies > 0)
})

test('share string: mu1. + base64url of deflate-raw JSON, round trip, size limits', () => {
  const doc = build([match()])
  const text = encodeShareString(doc)
  assert.match(text, /^mu1\.[A-Za-z0-9_-]+$/)
  assert.deepEqual(decodeShareString(text), doc)
  assert.ok(text.length < doc.rotations.length * 1000)
  assert.throws(() => decodeShareString('mu2.abc'), /non valida/)
  assert.throws(() => encodeShareString({ notes: 'x'.repeat(MAX_JSON_BYTES) }), /troppo grandi/)
  const url = shareUrl(doc, 'https://example.org/matchup/?x=1')
  assert.equal(new URL(url).hash, `#matchup=${text}`)
  assert.throws(() => shareUrl(doc, 'ftp://example.org'), /http/)
})

test('file name', () => {
  assert.match(matchupFileName({ team: { name: 'Pallavolo Città è Bella!' } }, new Date('2026-12-10')), /^matchup-rotazioni-pallavolo-citt-bella-2026-12-10\.json$/)
})
