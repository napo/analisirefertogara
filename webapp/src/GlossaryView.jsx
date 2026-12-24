import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { glossaryEntries, glossaryEntry, glossaryFull, glossaryTerm, glossaryTooltip } from './glossary'
import { tipPosition } from './tip-position.js'

// Contextual help "ⓘ": opens on hover, keyboard focus and tap (a tap keeps it open); Escape or a tap
// elsewhere closes it. The box is placed inside the window, so it is never cut by the edge of the screen or
// of a scrolling table. The same definition is always available in the glossary too.
export function InfoTip({ id }) {
  const [near, setNear] = useState(false) // mouse over it or keyboard focus
  const [pinned, setPinned] = useState(false)
  const tipId = useId()
  const ref = useRef(null)
  const tipRef = useRef(null)
  const text = glossaryTooltip(id)
  const open = near || pinned
  const close = () => { setNear(false); setPinned(false) }
  useLayoutEffect(() => {
    if (!open) return undefined
    const place = () => {
      const tip = tipRef.current
      const { left, top } = tipPosition(ref.current.getBoundingClientRect(), tip.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: window.innerHeight })
      tip.style.left = `${left}px`
      tip.style.top = `${top}px`
    }
    const onEvent = event => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !ref.current?.contains(event.target)) close()
    }
    place()
    document.addEventListener('keydown', onEvent)
    document.addEventListener('pointerdown', onEvent)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('keydown', onEvent)
      document.removeEventListener('pointerdown', onEvent)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [open])
  return (
    <span className={`vs-infotip${open ? ' open' : ''}`} ref={ref}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setNear(true) }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setNear(false) }}
    >
      <button
        type="button"
        className="vs-infotip-button"
        aria-label={`Che cosa significa: ${glossaryEntry(id).term}`}
        aria-expanded={open}
        aria-describedby={tipId}
        onFocus={() => setNear(true)}
        onBlur={close}
        onClick={event => {
          event.stopPropagation()
          if (pinned) close()
          else setPinned(true)
        }}
      >
        i
      </button>
      <span role="tooltip" id={tipId} ref={tipRef} className="vs-infotip-text">{text}</span>
    </span>
  )
}

// Full glossary (Informazioni page)
export function GlossaryList() {
  return (
    <dl className="vs-glossary-list">
      {glossaryEntries('info').map(entry => (
        <div key={entry.id} className="vs-glossary-item">
          <dt>{glossaryTerm(entry)}</dt>
          <dd>{glossaryFull(entry)}</dd>
        </div>
      ))}
    </dl>
  )
}

// Compact, collapsible glossary (Analisi page), closed by default
export function GlossaryDetails() {
  return (
    <details className="vs-glossary-details">
      <summary>Glossario</summary>
      <dl className="vs-glossary-compact">
        {glossaryEntries('analysis').map(entry => (
          <div key={entry.id}>
            <dt>{glossaryTerm(entry)}</dt>
            <dd>{entry.short}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

// Compact two-column table, last block of the PDF / print report (hidden on screen)
export function GlossaryPrintTable() {
  return (
    <section className="vs-glossary-print" aria-label="Glossario del report">
      <h2>Glossario</h2>
      <table>
        <thead>
          <tr>
            <th>Termine</th>
            <th>Significato</th>
          </tr>
        </thead>
        <tbody>
          {glossaryEntries('pdf').map(entry => (
            <tr key={entry.id}>
              <th scope="row">{glossaryTerm(entry)}</th>
              <td>{entry.short}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
