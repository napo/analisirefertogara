// Text layer of the PDF report. The pages are pictures: the same words are written over them, invisible and
// in the same place, so that the report can be searched and its text selected and copied.

// Characters missing from the standard PDF fonts (cp1252): written with a similar one, or left out
const SIMILAR = { '−': '-', '→': '->', '←': '<-', '⇄': '<->', '⇒': '=>', '≈': '~', '≥': '>=', '≤': '<=', '✓': 'v', '✗': 'x', '▲': '+', '▼': '-' }
const CP1252 = /[\u0020-\u007e\u00a0-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/

export const pdfText = text => [...String(text)]
  .map(char => SIMILAR[char] ?? (CP1252.test(char) ? char : /\s/.test(char) ? ' ' : ''))
  .join('').replace(/[\s\u00a0]+/g, ' ').trim()

// Words of the same text on the same line, joined in one run; words: [{ text, left, top, right, bottom }]
export function joinLines(words) {
  const runs = []
  for (const word of words) {
    const last = runs.at(-1)
    if (last && Math.abs(last.top - word.top) < 2 && word.left >= last.right - 1) {
      last.text += ` ${word.text}`
      last.right = word.right
      last.bottom = Math.max(last.bottom, word.bottom)
    } else runs.push({ ...word })
  }
  return runs
}

// Runs of visible text of an element, in CSS pixels from its top left corner
export function textRuns(element) {
  const origin = element.getBoundingClientRect()
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  const runs = []
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.data.trim()) continue
    // older Safari has no checkVisibility: text not displayed has no size and is left out below
    if (node.parentElement.checkVisibility?.({ checkVisibilityCSS: true, visibilityProperty: true }) === false) continue
    // text for screen readers only: a box of one pixel, not drawn in the picture
    if (node.parentElement.closest('caption, span, p, div')?.offsetWidth <= 1) continue
    const upper = getComputedStyle(node.parentElement).textTransform === 'uppercase'
    const words = []
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const box = range.getBoundingClientRect()
      const text = pdfText(upper ? match[0].toUpperCase() : match[0])
      if (!text || !box.width || !box.height) continue
      words.push({ text, left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top })
    }
    runs.push(...joinLines(words))
  }
  return runs
}

// Writes the runs between from and to (CSS pixels) on the current page. scale: mm for a CSS pixel
export function drawTextLayer(pdf, runs, { from, to, x, y, scale }) {
  // the width given to these words must not reach the header and the footer
  pdf.saveGraphicsState()
  pdf.setFont('helvetica', 'normal')
  for (const run of runs) {
    const middle = (run.top + run.bottom) / 2
    if (middle < from || middle >= to) continue
    const height = (run.bottom - run.top) * scale
    pdf.setFontSize(Math.max(1, height * 0.8 * 72 / 25.4))
    const width = pdf.getTextWidth(run.text)
    if (!width) continue
    pdf.text(run.text, x + run.left * scale, y + (run.top - from) * scale + height * 0.78, {
      renderingMode: 'invisible',
      // as wide as the drawn text, so that the selection covers it
      horizontalScale: (run.right - run.left) * scale / width,
    })
  }
  pdf.restoreGraphicsState()
}
