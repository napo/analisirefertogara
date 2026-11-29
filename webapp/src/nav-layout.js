// Layout of the top bar (MainNav.jsx): which pages fit in the bar and with which name. Pure logic, tested.

// id, full name, short name
export const NAV_TABS = [
  ['reports', 'Referti di gara', 'Referti'],
  ['analysis', 'Analisi referto', 'Analisi'],
  ['history', 'Storico gare', 'Storico'],
  ['info', 'Informazioni', 'Info'],
  ['faq', 'FAQ', 'FAQ'],
]
// below this width of the bar the name next to the logo gives its place to the pages
const BRAND_TEXT_MIN = 640

// margin: rounding, and the current page is written in bold (a little wider than measured)
const SAFETY = 12
const sum = list => list.reduce((total, value) => total + value, 0)

// How the bar is laid out, from the measured widths (pure, so it can be tested)
export function navLayout({ inner, logo, brandText, gap, actions, toggle, full, fullGap, short, shortGap }) {
  const all = full.length
  if (logo + gap + brandText + gap + sum(full) + fullGap * (all - 1) + gap + actions <= inner - SAFETY) {
    return { mode: 'full', visible: all, brandText: true }
  }
  const showBrandText = inner >= BRAND_TEXT_MIN
  const start = logo + (showBrandText ? gap + brandText : 0) + gap
  let visible = 0
  for (let n = all; n >= 0; n--) {
    const items = sum(short.slice(0, n)) + shortGap * Math.max(0, n - 1)
    const end = (n < all ? toggle + gap : 0) + actions
    if (start + items + gap + end <= inner - SAFETY) { visible = n; break }
  }
  return { mode: 'compact', visible, brandText: showBrandText }
}
