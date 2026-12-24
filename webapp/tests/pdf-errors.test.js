import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pdfErrorMessage } from '../src/pdf-errors.js'

const named = (name, message) => Object.assign(new Error(message), { name })

test('errors of pdf.js are explained in Italian, the ones of the app are kept', () => {
  assert.match(pdfErrorMessage(named('InvalidPDFException', 'Invalid PDF structure.')), /non è un PDF leggibile/)
  assert.match(pdfErrorMessage(named('PasswordException', 'No password given')), /password/)
  assert.match(pdfErrorMessage(named('UnknownErrorException', 'Bad XRef')), /Non è stato possibile leggere/)
  assert.equal(pdfErrorMessage(new Error('Formato non riconosciuto.')), 'Formato non riconosciuto.')
  assert.equal(pdfErrorMessage(null), 'Errore durante la lettura del PDF.')
})
