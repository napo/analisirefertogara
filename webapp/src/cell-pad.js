// Order of the cells of a team in the large field (CellPad.jsx), following the scoresheet and not the
// position on the page: a box of the service grid holds two rounds side by side (1st and 5th). Pure, tested.
const ROWS = { lineup: 0, sub: 10, scoreIn: 20, scoreOut: 30, turn: 100, timeout: 200, libero: 300 }

export const cellOrder = (row, index) => ROWS[row] + index

// Cell before (-1) or after (+1) the current one; null at the ends
export function neighbour(cells, current, step, orderOf) {
  const sorted = [...cells].sort((a, b) => orderOf(a) - orderOf(b))
  const at = sorted.indexOf(current)
  return at < 0 ? null : sorted[at + step] ?? null
}

// Key missing from the numeric keyboard of a phone, for each kind of cell. replace: it is the whole value
export const EXTRA_KEYS = {
  turn: { text: 'X', label: 'X, turno senza servizio', replace: true },
  score: { text: ':', label: 'Due punti' },
  libero: { text: '-', label: 'Trattino' },
}
