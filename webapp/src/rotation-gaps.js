// What is missing from the figures by rotation: rallies left out because P is not known, and the matches
// left out altogether because nobody is marked as setter.
import { analyze } from './analysis.js'

// No rotation has a turn: the figures by rotation are unknown, not zero
export const withoutRotations = analysis => analysis.rows.every(row => !row.turns && !row.concededTurns)

// null when every rally has its rotation
export function rotationGaps(matches, analysis) {
  if (!analysis?.rows || !analysis.excludedRallies) return null
  return {
    excluded: analysis.excludedRallies,
    empty: withoutRotations(analysis),
    matches: matches.length === 1
      ? (withoutRotations(analysis) ? matches : [])
      : matches.filter(match => withoutRotations(analyze([match]))),
  }
}
