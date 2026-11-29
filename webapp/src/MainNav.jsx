// Top bar: logo, pages, menu button (hamburger) and the Accessibilità button, always on the right.
// When every page fits with its full name the bar is the usual one. Otherwise (narrow screens, large text)
// the pages that fit are shown on the left with a short name, the others go in the menu button, just left
// of Accessibilità, and open as a list under the bar. What fits is measured on the real text (font and
// size of the Accessibilità settings included), not guessed from the window width.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { VolleyScoresheetLogo } from './Logo'
import A11yPanel from './A11yPanel.jsx'
import { NAV_TABS, navLayout } from './nav-layout.js'

export default function MainNav({ activeTab, setActiveTab }) {
  const innerRef = useRef(null)
  const measureRef = useRef(null)
  const actionsRef = useRef(null)
  const [layout, setLayout] = useState({ mode: 'full', visible: NAV_TABS.length, brandText: true })
  const [open, setOpen] = useState(false)

  const measure = useCallback(() => {
    const inner = innerRef.current, box = measureRef.current, actions = actionsRef.current
    if (!inner || !box || !actions) return
    const style = getComputedStyle(inner)
    const width = inner.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    const widths = selector => [...box.querySelectorAll(selector)].map(node => node.getBoundingClientRect().width)
    const gapOf = selector => parseFloat(getComputedStyle(box.querySelector(selector)).columnGap) || 0
    const a11y = actions.querySelector('.vs-a11y-button')?.getBoundingClientRect().width || 44
    const next = navLayout({
      inner: width,
      logo: box.querySelector('.m-logo').getBoundingClientRect().width,
      brandText: box.querySelector('.m-brand').getBoundingClientRect().width,
      gap: parseFloat(style.columnGap) || 16,
      actions: a11y,
      toggle: a11y,
      full: widths('.m-full .vs-nav-item'),
      fullGap: gapOf('.m-full'),
      short: widths('.m-short .vs-nav-item'),
      shortGap: gapOf('.m-short'),
    })
    setLayout(current => (current.mode === next.mode && current.visible === next.visible && current.brandText === next.brandText ? current : next))
  }, [])

  useLayoutEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    // the bar (window width) and the measured texts (font, text size) both change what fits
    // (the copies themselves, not their zero-height box) and the web fonts once they are loaded
    const observer = new ResizeObserver(measure)
    observer.observe(innerRef.current)
    for (const node of measureRef.current.children) observer.observe(node)
    document.fonts?.ready?.then(measure)
    return () => observer.disconnect()
  }, [measure])

  const hidden = NAV_TABS.slice(layout.visible)
  const hasMenu = hidden.length > 0
  // the menu closes by itself when every page fits again
  const menuOpen = open && hasMenu
  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = event => { if (event.key === 'Escape') setOpen(false) }
    const onClick = event => { if (!event.target.closest?.('.vs-navbar')) setOpen(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onClick)
    }
  }, [menuOpen])

  const go = id => { setActiveTab(id); setOpen(false) }
  const compact = layout.mode === 'compact'
  const item = (id, label, extra = '') => (
    <button type="button" className={`vs-nav-item${activeTab === id ? ' active' : ''}${extra}`}
      aria-current={activeTab === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
  )

  return (
    <header className={`vs-navbar${compact ? ' compact' : ''}`}>
      <div className="vs-navbar-inner" ref={innerRef}>
        <a href="/" className="vs-brand" aria-label="Referto Volley" onClick={event => { event.preventDefault(); go('reports') }}>
          <VolleyScoresheetLogo size={34} />
          {layout.brandText && <span>Referto Volley</span>}
        </a>

        <nav aria-label="Navigazione principale" className="vs-nav">
          <ul className="vs-nav-tabs">
            {NAV_TABS.slice(0, layout.visible).map(([id, label, short]) => (
              <li key={id}>{item(id, compact ? short : label)}</li>
            ))}
          </ul>
        </nav>

        <div className="vs-nav-actions vs-nav-a11y" ref={actionsRef}>
          {hasMenu && (
            <button
              type="button"
              className={`vs-nav-toggle${hidden.some(([id]) => id === activeTab) ? ' has-active' : ''}`}
              aria-expanded={menuOpen}
              aria-controls="vs-nav-menu"
              aria-label={menuOpen ? 'Chiudi il menu' : 'Apri il menu con le altre pagine'}
              title={menuOpen ? 'Chiudi il menu' : 'Altre pagine'}
              onClick={() => setOpen(!menuOpen)}
            >
              <svg width="1.5em" height="1.5em" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                {menuOpen
                  ? <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  : <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
              </svg>
            </button>
          )}
          <A11yPanel />
        </div>
      </div>

      {menuOpen && (
        <nav aria-label="Altre pagine" className="vs-nav-dropdown">
          <ul id="vs-nav-menu">
            {hidden.map(([id, label]) => <li key={id}>{item(id, label)}</li>)}
          </ul>
        </nav>
      )}

      {/* invisible copies of the texts, to measure what fits */}
      <div className="vs-nav-measure" ref={measureRef} aria-hidden="true">
        <span className="m-logo"><VolleyScoresheetLogo size={34} /></span>
        <span className="vs-brand m-brand">Referto Volley</span>
        <ul className="vs-nav-tabs m-full">{NAV_TABS.map(([id, label]) => <li key={id}><span className="vs-nav-item">{label}</span></li>)}</ul>
        <ul className="vs-nav-tabs m-short">{NAV_TABS.map(([id, , short]) => <li key={id}><span className="vs-nav-item">{short}</span></li>)}</ul>
      </div>
    </header>
  )
}
