// "Riepilogo": why the figures by rotation are empty or partial, with the way to complete them
export default function RotationGapsNotice({ gaps, matchName, printing, onChoose }) {
  if (!gaps) return null
  const { excluded, empty, matches } = gaps
  return (
    <div className="vs-gaps-notice" role="note">
      <p>
        <strong>{empty ? 'Le rotazioni P1–P6 non si possono calcolare.' : 'Le rotazioni P1–P6 sono parziali.'}</strong>{' '}
        {empty
          ? 'Il referto non dice chi palleggia: indicalo e il grafico si completa.'
          : `${excluded} rally ${excluded === 1 ? 'è escluso' : 'sono esclusi'} perché la P non è determinata.`}
        {!empty && matches.length > 0 && ` ${matches.length === 1 ? 'In una gara non è indicato' : `In ${matches.length} gare non è indicato`} chi palleggia.`}
      </p>
      {!printing && matches.length > 0 && (
        <div className="vs-gaps-actions">
          {matches.map(match => (
            <button type="button" key={match.id} className="vs-btn vs-btn-sm vs-btn-primary" onClick={() => onChoose(match)}>
              Indica chi palleggia{matchName ? `: ${matchName(match)}` : ''}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
