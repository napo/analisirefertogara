import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jsPDF } from 'jspdf'
import { drawTextLayer, joinLines, pdfText } from '../src/pdf-text.js'

test('characters missing from the PDF fonts are replaced or left out', () => {
  assert.equal(pdfText('−3 → P1–P6 · l’atleta è già'), '-3 -> P1–P6 · l’atleta è già')
  assert.equal(pdfText('📅 20/02/2027'), '20/02/2027')
  assert.equal(pdfText('📍'), '')
})

test('words of a line are one run, a new line starts another', () => {
  const word = (text, left, top) => ({ text, left, right: left + 20, top, bottom: top + 10 })
  assert.deepEqual(joinLines([word('Le', 0, 0), word('sei', 24, 0), word('rotazioni', 0, 14)]).map(run => run.text), ['Le sei', 'rotazioni'])
})

test('only the text of the page is written, invisible', () => {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: false })
  const run = (text, top) => ({ text, left: 10, right: 60, top, bottom: top + 12 })
  drawTextLayer(pdf, [run('prima', 10), run('dopo', 500)], { from: 0, to: 400, x: 6, y: 18, scale: 0.2 })
  const output = pdf.output()
  assert.match(output, /3 Tr/)
  assert.match(output, /\(prima\) Tj/)
  assert.doesNotMatch(output, /\(dopo\)/)
  // its width does not reach what is written after it
  assert.match(output, /q\n[^]*Tz[^]*\nQ/)
})
