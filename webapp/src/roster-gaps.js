// Jersey numbers used in the sets of a team but missing from its athlete list. Everybody who plays is on
// the list of the scoresheet, so it usually means that a number was read or typed wrongly.
import { swapTeams } from './match-teams.js'
import { rosterPlayer } from './roster.js'

const numbersIn = value => (String(value ?? '').match(/\d+/g) || []).map(Number)

// team: 'own' | 'other'. [{ number, sets: [1, 3] }] in number order; [] when the list is empty (nothing to compare)
export function missingFromRoster(match, team = 'own') {
  const view = team === 'own' ? match : swapTeams(match)
  if (!view.roster?.length) return []
  const listed = new Set(view.roster.map(player => Number(rosterPlayer(player).number)))
  const missing = new Map()
  for (const [index, set] of (view.sets || []).entries()) {
    const used = [
      ...(set.lineup || []),
      ...(set.substituteNumbers || []),
      ...(set.liberoReplacements || []).flatMap(entry => [entry.player, entry.libero]),
      ...['onCourt', 'entered', 'otherEntered'].flatMap(key => set.libero?.[key] ?? []),
    ].flatMap(numbersIn)
    for (const number of new Set(used)) {
      if (!number || listed.has(number)) continue
      missing.set(number, [...(missing.get(number) || []), index + 1])
    }
  }
  return [...missing].map(([number, sets]) => ({ number, sets })).sort((a, b) => a.number - b.number)
}

// The list with a new row, in number order when the list already is
export function addToRoster(roster, number) {
  const players = (roster || []).map(rosterPlayer)
  const at = players.findIndex(player => Number(player.number) > number)
  const row = { number, name: '', setterRole: '' }
  return at < 0 ? [...players, row] : [...players.slice(0, at), row, ...players.slice(at)]
}
