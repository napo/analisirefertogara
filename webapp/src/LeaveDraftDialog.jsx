// Asks before a match being verified, or typed by hand, is thrown away with changes not saved.
// request: { action } while the question is open, null otherwise (see useLeaveDraft in leave-draft.js)
import { useEffect, useId, useRef } from 'react'

export default function LeaveDraftDialog({ request, draft, onStay, onLeave }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = dialogRef.current
    if (request && !dialog.open) dialog.showModal()
    if (!request && dialog.open) dialog.close()
  }, [request])
  const teams = [draft?.team, draft?.opponent].filter(Boolean).join(' vs ')
  return (
    <dialog ref={dialogRef} className="vs-a11y-dialog" aria-labelledby={titleId} onClose={() => { if (request) onStay() }}>
      <div className="vs-a11y-panel">
        <div className="vs-a11y-head"><h2 id={titleId}>Abbandonare le modifiche?</h2></div>
        <p style={{ margin: 0 }}>
          I dati {teams ? `di ${teams}` : 'della gara'} che hai inserito o corretto non sono ancora salvati: se continui li perdi.
        </p>
        <div className="vs-a11y-actions">
          <button type="button" className="vs-btn vs-btn-primary" autoFocus onClick={onStay}>Continua la verifica</button>
          <button type="button" className="vs-btn vs-btn-danger" onClick={onLeave}>Abbandona le modifiche</button>
        </div>
      </div>
    </dialog>
  )
}
