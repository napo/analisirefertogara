// "Penso che al palleggio siano ...": a suggestion of who the setters of a team are, deduced from the
// scoresheet alone. It is only a suggestion: the user confirms it (nothing is marked by itself).
// Pure logic, no React; reads the same match record as rally-state.js.
//
// What the scoresheet really allows:
//   1. Centrals. The libero replaces the two middle blockers. The players the libero is written against
//      (liberoChains, substitutes included) stand in opposite columns of the lineup (columns c and c+3).
//   2. Diagonal. In the usual rotation, in the order of the lineup columns I..VI,
//         setter, outside 1, central 2, opposite, outside 2, central 1
//      the setter and the opposite are the two columns next to the centrals: c+1 and c+4. The scoresheet
//      says which two players are on that diagonal, NOT which one is the setter and which the opposite
//      (not even "setter in position I": real scoresheets start with either).
//   3. Second setter. A bench player who never starts and who enters only on the diagonal columns (a
//      bench hitter or central enters elsewhere too). Usually he replaces the setter; in a double change he
//      may enter on the opposite while a hitter replaces the setter.
//   4. Who of the two is the setter is settled only by a single substitution (no other change on the
//      diagonal at that score): the bench setter replaces the setter. Otherwise the answer is "one of the
//      two" and the user chooses. The order offered follows how often each starts in position I.
import { liberoChains, normNumber } from './rally-state.js'

const SIDES = {
  own: { lineup: 'lineup', substitutions: 'substitutions', roster: 'roster' },
  other: { lineup: 'opponentLineup', substitutions: 'opponentSubstitutions', roster: 'opponentRoster' },
}
const COLUMNS = 6
const diagonalOf = column => [(column + 1) % COLUMNS, (column + 4) % COLUMNS]
const count = (map, key) => map.set(key, (map.get(key) || 0) + 1)
const best = map => [...map].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

// Column (0-based) where a player stands in a set: starter's column, or the column he entered in
function columnOf(number, lineup, substitutions) {
  const starter = lineup.indexOf(number)
  if (starter >= 0) return starter
  return (substitutions || []).findIndex(cell => normNumber(cell?.in) === number)
}

// Per set: the diagonal columns, from the players the libero replaces; null when the scoresheet does not
// say or says something that does not fit (not opposite columns: a libero not on the centrals)
function setDiagonal(set, team) {
  const side = SIDES[team]
  const lineup = (set[side.lineup] || []).map(normNumber)
  if (lineup.length !== COLUMNS || lineup.some(number => !number)) return null
  const columns = new Set(liberoChains(set, team)
    .map(chain => columnOf(chain.player, lineup, set[side.substitutions])).filter(column => column >= 0))
  if (!columns.size) return null
  const [first] = columns
  if ([...columns].some(column => column !== first && column !== (first + 3) % COLUMNS)) return null
  return { lineup, columns: diagonalOf(first).sort((a, b) => a - b) }
}

// { status, diagonal, setter, second, order, reasons } for the team 'own' or 'other' of the match.
//   status: 'resolved' (setter known), 'ambiguous' (one of the two of `diagonal`), 'unknown' (no deduction)
//   order: the setter candidates, most likely first (one number when resolved)
export function inferSetters(match, team = 'own') {
  const side = SIDES[team]
  const sets = (match.sets || []).map(set => ({ set, ...setDiagonal(set, team) ?? {} }))
  const known = sets.filter(entry => entry.columns)
  const unknown = { status: 'unknown', diagonal: null, setter: null, second: null, order: [], reasons: [] }
  if (!known.length) return unknown

  const pairs = new Map()
  for (const { lineup, columns } of known) count(pairs, columns.map(column => lineup[column]).sort((a, b) => Number(a) - Number(b)).join(','))
  const diagonal = best(pairs).split(',')
  if (diagonal.length !== 2 || diagonal[0] === diagonal[1]) return unknown

  const liberos = new Set([
    ...sets.flatMap(({ set }) => liberoChains(set, team).flatMap(chain => chain.liberos)),
    ...(match[side.roster] || []).filter(player => /\bL[12]?\s*$/.test(String(player?.name || ''))).map(player => normNumber(player.number)),
  ])
  if (diagonal.some(number => liberos.has(number))) return unknown

  // Entrants on and off the diagonal, over all the sets; single entries on the diagonal vote for the setter
  const starters = new Set(sets.flatMap(({ set }) => (set[side.lineup] || []).map(normNumber)))
  const onDiagonal = new Map(), elsewhere = new Set(), single = [], reasons = []
  for (const { set, lineup, columns } of sets) {
    if (!columns) continue
    const entries = (set[side.substitutions] || []).map((cell, column) => ({ column, number: normNumber(cell?.in), score: String(cell?.scoreIn ?? '').replace(/\s/g, '') }))
      .filter(entry => entry.number)
    for (const entry of entries) {
      if (!columns.includes(entry.column)) { elsewhere.add(entry.number); continue }
      count(onDiagonal, entry.number)
      const double = entries.some(other => other !== entry && columns.includes(other.column) && other.score === entry.score)
      if (!double) single.push({ number: entry.number, replaced: lineup[entry.column] })
    }
  }
  const candidates = [...onDiagonal].filter(([number]) => !starters.has(number) && !elsewhere.has(number) && !liberos.has(number) && !diagonal.includes(number))
    .sort((a, b) => b[1] - a[1])
  const second = candidates.length && (candidates.length === 1 || candidates[0][1] > candidates[1][1]) ? candidates[0][0] : null
  if (second) reasons.push('subentra solo sulla diagonale del palleggio')

  // Setter: a single substitution of the bench setter on one of the two; otherwise the order of "starts in position I"
  const voted = new Set(single.filter(entry => entry.number === second && diagonal.includes(entry.replaced)).map(entry => entry.replaced))
  const setter = voted.size === 1 ? [...voted][0] : null
  const first = member => known.filter(({ lineup }) => lineup[0] === member).length
  const order = setter ? [setter] : [...diagonal].sort((a, b) => first(b) - first(a))
  if (setter) reasons.push('il secondo palleggiatore l’ha sostituito con un cambio singolo')
  return { status: setter ? 'resolved' : 'ambiguous', diagonal, setter, second, order, reasons }
}

const cleanName = name => String(name || '').replace(/\s*-\s*L[12]?\s*$/, '').trim()
export const playerLabel = (roster, number) => {
  const player = (roster || []).find(entry => normNumber(typeof entry === 'object' ? entry.number : entry) === number)
  const name = cleanName(typeof player === 'object' ? player?.name : '')
  return name ? `${name} #${number}` : `#${number}`
}

// The sentence for the user and the choices that mark players: { text, options: [{ label, numbers }] } or null
export function describeSuggestion(inference, roster) {
  if (!inference || inference.status === 'unknown') return null
  const label = number => playerLabel(roster, number)
  const { second, order } = inference
  if (inference.status === 'resolved') {
    const numbers = [inference.setter, second].filter(Boolean)
    return { text: `Penso che al palleggio ${numbers.length > 1 ? 'siano' : 'sia'} ${numbers.map(label).join(' e ')}.`, options: [{ label: 'Segna questi', numbers }] }
  }
  const options = order.map(number => ({ label: `Segna ${[number, second].filter(Boolean).map(label).join(' e ')}`, numbers: [number, second].filter(Boolean) }))
  return {
    text: `Penso che al palleggio sia ${order.map(label).join(' oppure ')} (sono in diagonale: palleggio e opposto, il referto non dice chi è chi)${second ? `, con ${label(second)} come secondo palleggio` : ''}.`,
    options,
  }
}

// Roster with exactly these numbers marked as possible setters, the others cleared
export function markSetters(roster, numbers) {
  return (roster || []).map(entry => {
    const player = typeof entry === 'object' ? entry : { number: entry, name: '', setterRole: '' }
    return { ...player, isSetter: numbers.includes(normNumber(player.number)), setterRole: '' }
  })
}
