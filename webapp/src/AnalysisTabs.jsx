// Tabs of the "Analisi referto" page: one section at a time on screen (the PDF report has all of them).
// Arrow keys move between tabs. The tabs stay in view under the bar (sticky); choosing one while reading
// further down goes back to the start of the new section.
import { useEffect, useRef } from 'react'

export default function AnalysisTabs({ tabs, active, onChange }) {
  const anchorRef = useRef(null)
  const rowRef = useRef(null)
  // Narrow screens: the tabs are on one row that scrolls sideways, the chosen one is always in view
  useEffect(() => {
    const row = rowRef.current, tab = row?.querySelector('[aria-selected="true"]')
    if (tab) row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2 })
  }, [active])
  const choose = id => {
    onChange(id)
    const anchor = anchorRef.current
    const navbar = document.querySelector('.vs-navbar')?.getBoundingClientRect().bottom || 0
    if (anchor && anchor.getBoundingClientRect().top < navbar) {
      globalThis.scrollTo({ top: globalThis.scrollY + anchor.getBoundingClientRect().top - navbar })
    }
  }
  const onKeyDown = event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const index = tabs.findIndex(([id]) => id === active)
    const next = tabs[(index + step + tabs.length) % tabs.length][0]
    choose(next)
    document.getElementById(`vs-analysis-tab-${next}`)?.focus()
  }
  return (
    <>
    <div ref={anchorRef} aria-hidden="true" />
    <div ref={rowRef} className="vs-flow-tabs vs-analysis-tabs" role="tablist" aria-label="Sezioni dell’analisi" onKeyDown={onKeyDown}>
      {tabs.map(([id, label]) => (
        <button key={id} type="button" role="tab" id={`vs-analysis-tab-${id}`} aria-selected={id === active}
          tabIndex={id === active ? 0 : -1} className={`vs-flow-tab${id === active ? ' active' : ''}`} onClick={() => choose(id)}>
          {label}
        </button>
      ))}
    </div>
    </>
  )
}
