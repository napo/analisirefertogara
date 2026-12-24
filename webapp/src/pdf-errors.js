// Message for a file that pdf.js cannot open (its own messages are in English). Errors raised by the app
// are already written for the user and are kept as they are.
const PDF_JS_ERRORS = {
  InvalidPDFException: 'Il file non è un PDF leggibile: forse è rovinato o incompleto. Scaricalo di nuovo e riprova.',
  PasswordException: 'Il PDF è protetto da una password: salvane una copia senza password e riprova.',
}

export const EMPTY_FILE_MESSAGE = 'Il file è vuoto: scaricalo di nuovo e riprova.'

export const pdfErrorMessage = error => {
  if (PDF_JS_ERRORS[error?.name]) return PDF_JS_ERRORS[error.name]
  // other pdf.js errors ("FormatError", "UnknownErrorException", ...) all have a name of their own
  if (error?.name && error.name !== 'Error') return 'Non è stato possibile leggere il PDF. Scaricalo di nuovo e riprova.'
  return error?.message || 'Errore durante la lettura del PDF.'
}
