// Rotation data of one team in the "matchup-rotations" exchange format, version 1 (draft), defined by
// MatchUp: https://github.com/napo/volleymatchup (docs/data-exchange.md, docs/schemas/matchup-rotations-1.schema.json).
// Pure logic (no DOM, no React, no saved settings), like archive.js.
//
// Only counts of rallies are exported: for each setter position P1-P6, rallies played and won serving (BP)
// and receiving (CP), optionally by pairing with the opponent's P. A rate is always won / rallies, computed
// by the reader. Points per turn and the share of BP points are NOT part of the contract (they are not
// probabilities). Nothing about individual players.
//
// Which rallies count: those of the analyzed team with a known P (setter on court and court state
// reliable for that team). The others are counted in sample.excludedRallies. A pairing needs the P of both
// teams (the same rule of the rotation comparison). The rallies come from the scoresheet service-turn
// grids, so sample.reconstructed is always true.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { analyze } from './analysis.js'
import { matrixEligible } from './court-stats.js'
import { commonTeam, viewAs } from './match-teams.js'
import { matchStates } from './rally-state.js'

export const MATCHUP_FORMAT = 'matchup-rotations'
export const MATCHUP_VERSION = 1
export const SHARE_PREFIX = 'mu1.'
export const SOURCE_APP = 'Referto Volley'
export const SOURCE_URL = 'https://refertogara.volleyserve.it'
// Limits of the reader (MatchUp): 64 KB of JSON once inflated, 40 KB of share string
export const MAX_JSON_BYTES = 64 * 1024
export const MAX_SHARE_CHARS = 40 * 1024

const knownP = P => Number.isInteger(P) && P >= 1 && P <= 6
const counts = () => ({ rallies: 0, won: 0 })
const add = (cell, won) => { cell.rallies += 1; if (won) cell.won += 1 }
const isoDate = value => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : null)

// The matches read from the point of view of `team` (default: the team that plays them all); the ones
// where it did not play are left out. Throws when no team can be read.
export function matchesFor(matches, team = commonTeam(matches)) {
  if (!team) throw new Error('Nelle gare scelte non c’è una squadra presente in tutte: indica la squadra da condividere.')
  const views = matches.map(match => viewAs(match, team)).filter(Boolean)
  if (!views.length) throw new Error(`La squadra “${team}” non ha giocato nessuna delle gare scelte.`)
  return { team, views }
}

// The document of the contract. matches: saved matches (own = analyzed team or opponent); team: name of the
// team to share (default: the one in common). pairings: include the counts by own and opponent P.
export function buildMatchupRotations(matches, { team, appVersion = '', exportedAt = new Date().toISOString(), pairings = true, notes } = {}) {
  const { team: name, views } = matchesFor(matches, team)
  const rotations = Array.from({ length: 6 }, (_, i) => ({ setterPosition: i + 1, bp: { ...counts(), turns: 0 }, cp: counts() }))
  const pairs = new Map()
  let total = 0, used = 0
  for (const match of views) {
    for (const { states } of matchStates(match)) {
      for (const state of states) {
        total += 1
        const P = state.teams.own.P
        if (!knownP(P)) continue
        used += 1
        const won = state.winner === 'own', phase = state.phase.toLowerCase()
        add(rotations[P - 1][phase], won)
        if (matrixEligible(state)) {
          const key = `${P}:${state.teams.other.P}`
          if (!pairs.has(key)) pairs.set(key, { own: P, opponent: state.teams.other.P, bp: counts(), cp: counts() })
          add(pairs.get(key)[phase], won)
        }
      }
    }
  }
  // serving turns observed: the same segmentation of the rotation performance table
  analyze(views).rows.forEach((row, i) => { rotations[i].bp.turns = row.turns })

  const dates = views.map(m => isoDate(m.date)).filter(Boolean).sort()
  const doc = {
    format: MATCHUP_FORMAT,
    version: MATCHUP_VERSION,
    source: { app: SOURCE_APP, version: String(appVersion).slice(0, 40), exportedAt, url: SOURCE_URL },
    team: { name: name.slice(0, 120), system: 'unknown' }, // the scoresheet does not say the system
    ...(dates.length ? { period: { from: dates[0], to: dates.at(-1) } } : {}),
    sample: {
      matches: views.length,
      sets: views.reduce((t, m) => t + (m.sets || []).length, 0),
      rallies: used,
      excludedRallies: total - used,
      reconstructed: true,
    },
    rotations,
  }
  if (pairings) doc.pairings = [...pairs.values()].sort((a, b) => a.own - b.own || a.opponent - b.opponent)
  if (notes) doc.notes = String(notes).slice(0, 1000)
  return doc
}

// ---- share string: "mu1." + base64url(deflate-raw(JSON)) ----
const toBase64Url = bytes => {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

export function encodeShareString(doc) {
  const json = strToU8(JSON.stringify(doc))
  if (json.length > MAX_JSON_BYTES) throw new Error('I dati sono troppo grandi per una stringa di condivisione: usa il file .json.')
  const text = SHARE_PREFIX + toBase64Url(deflateSync(json, { level: 9 }))
  if (text.length > MAX_SHARE_CHARS) throw new Error('La stringa di condivisione è troppo lunga: usa il file .json.')
  return text
}

// Share URL: any http(s) URL whose fragment is #matchup=<share string> (the fragment is never sent to a server)
export function shareUrl(doc, base) {
  const url = new URL(base)
  if (!/^https?:$/.test(url.protocol)) throw new Error('L’indirizzo deve iniziare con http:// o https://.')
  url.hash = `matchup=${encodeShareString(doc)}`
  return url.toString()
}

// Inverse of encodeShareString, for the tests: the real reader is MatchUp's (which must also cap the inflated size while reading).
export function decodeShareString(text) {
  const value = String(text).trim()
  if (!value.startsWith(SHARE_PREFIX) || value.length > MAX_SHARE_CHARS) throw new Error('Stringa di condivisione non valida.')
  const bytes = inflateSync(fromBase64Url(value.slice(SHARE_PREFIX.length)))
  if (bytes.length > MAX_JSON_BYTES) throw new Error('Dati troppo grandi.')
  return JSON.parse(strFromU8(bytes))
}

export const matchupFileName = (doc, date = new Date()) =>
  `matchup-rotazioni-${doc.team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'squadra'}-${date.toISOString().slice(0, 10)}.json`
