// Review of an imported scoresheet: numbers of the sets that are not in the list of the team. It should not
// happen on a scoresheet, so the first suspect is a number read wrongly
export default function RosterGapsNotice({ missing, onAdd }) {
  if (!missing.length) return null
  return (
    <div className="vs-gaps-notice vs-roster-gaps" role="note">
      {missing.map(({ number, sets }) => (
        <div key={number}>
          <p>
            <strong>La maglia #{number} compare nei set ma non in questo elenco</strong>{' '}
            (set {sets.join(', ')}). Forse un numero è stato letto male: confrontalo con il PDF. Se è giusto, aggiungi la maglia all’elenco.
          </p>
          <button type="button" className="vs-btn vs-btn-sm vs-btn-secondary" onClick={() => onAdd(number)}>
            Aggiungi #{number} all’elenco
          </button>
        </div>
      ))}
    </div>
  )
}
