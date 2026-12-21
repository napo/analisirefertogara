// "Penso che al palleggio siano ...": suggestion of the setters of one team, deduced by setter-inference.js.
// Shown only while no setter is marked for that team; nothing is marked until the user presses a button.
import { useMemo } from 'react'
import { describeSuggestion, inferSetters } from './setter-inference.js'
import { isSetter, rosterPlayer } from './roster.js'

export default function SetterSuggestion({ match, team, onApply, disabled = false }) {
  const suggestion = useMemo(() => {
    const roster = (team === 'own' ? match.roster : match.opponentRoster) || []
    return roster.map(rosterPlayer).some(isSetter) ? null : describeSuggestion(inferSetters(match, team), roster)
  }, [match, team])
  if (!suggestion) return null
  return (
    <div className="vs-court-verify-note" role="note">
      <p style={{ margin: '0 0 .5rem' }}>{suggestion.text}</p>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        {suggestion.options.map(option => (
          <button type="button" key={option.numbers.join('-')} className="vs-btn vs-btn-sm vs-btn-secondary" disabled={disabled} onClick={() => onApply(option.numbers)}>
            {option.label}
          </button>
        ))}
      </div>
      <small>È una deduzione dal referto (libero sui centrali, cambi in panchina): controlla prima di confermare.</small>
    </div>
  )
}
