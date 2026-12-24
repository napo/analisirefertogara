// Phones and small tablets: the cells of the set grid keep the shape of the scoresheet and are too small for
// a finger. A tap opens one large field at the bottom, with the name of the cell and the buttons to move to
// the previous and to the next one. It writes in the cell itself, so the checks are those of the grid.
// Mouse and keyboard keep using the grid directly. A cell takes part with data-pad (kind) and data-order.
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { EXTRA_KEYS, neighbour } from './cell-pad.js'

const SMALL_TOUCH = '(pointer: coarse) and (max-width: 900px)'
const cellAt = event => (globalThis.matchMedia?.(SMALL_TOUCH).matches ? event.target.closest?.('[data-pad]') : null)
const orderOf = cell => Number(cell.dataset.order)
const cellsOf = cell => cell.closest('.vs-sheet-team')?.querySelectorAll('[data-pad]') || []

// As if the text had been typed in the cell: React's onChange runs, and refuses what the cell refuses
function typeInCell(cell, text) {
  const prototype = cell instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(cell, text)
  cell.dispatchEvent(new Event('input', { bubbles: true }))
}
// Leaving the cell: its onBlur completes the value (12.16 -> 12:16, numbers added to the list)
const leaveCell = cell => cell?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))

export default function CellPad({ children }) {
  const [cell, setCell] = useState(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const inputRef = useRef(null)
  const padRef = useRef(null)

  const read = useCallback(target => {
    setText(target.value)
    setNote(target.getAttribute('aria-invalid') === 'true' || target.classList.contains('vs-import-flag') ? target.title : '')
  }, [])

  const open = target => {
    if (cell && cell !== target) leaveCell(cell)
    // rendered at once: a phone shows the keyboard only if the focus moves during the tap
    flushSync(() => { setCell(target); read(target) })
    inputRef.current?.focus({ preventScroll: true })
    inputRef.current?.select()
  }
  const close = useCallback(() => {
    leaveCell(cell)
    setCell(null)
  }, [cell])

  const type = value => {
    setText(value)
    typeInCell(cell, value)
    requestAnimationFrame(() => read(cell))
  }

  // Outline of the cell; panel above the on-screen keyboard; cell visible above the panel
  useEffect(() => {
    if (!cell) return undefined
    cell.classList.add('vs-cell-active')
    const view = globalThis.visualViewport
    const place = () => {
      const pad = padRef.current
      if (!pad) return
      if (!cell.isConnected) { setCell(null); return }
      pad.style.bottom = view ? `${Math.max(0, window.innerHeight - view.height - view.offsetTop)}px` : '0px'
    }
    const reveal = () => {
      place()
      const pad = padRef.current
      if (!pad || !cell.isConnected) return
      const box = cell.getBoundingClientRect(), top = (view?.offsetTop || 0) + 90, bottom = pad.getBoundingClientRect().top - 16
      if (box.top < top || box.bottom > bottom) window.scrollBy({ top: box.top - (top + bottom) / 2 })
      const frame = cell.closest('.vs-table-wrap')
      if (frame) {
        const edge = frame.getBoundingClientRect()
        if (box.left < edge.left || box.right > edge.right) frame.scrollLeft += box.left - (edge.left + edge.width / 2)
      }
    }
    reveal()
    view?.addEventListener('resize', reveal)
    view?.addEventListener('scroll', place)
    return () => {
      cell.classList.remove('vs-cell-active')
      view?.removeEventListener('resize', reveal)
      view?.removeEventListener('scroll', place)
    }
  }, [cell])
  // At every change of the page: the class is also written by React (value to check, not valid), and the set
  // of the cell may have been closed or removed
  useEffect(() => {
    if (!cell) return
    if (cell.isConnected && !cell.closest('details:not([open])')) cell.classList.add('vs-cell-active')
    else setCell(null)
  })

  const previous = cell && neighbour(cellsOf(cell), cell, -1, orderOf)
  const next = cell && neighbour(cellsOf(cell), cell, 1, orderOf)
  const extra = cell && EXTRA_KEYS[cell.dataset.pad]
  // the buttons do not take the focus from the field: the keyboard stays open
  const keepFocus = event => event.preventDefault()

  return (
    <div
      onMouseDown={event => { if (cellAt(event)) event.preventDefault() }}
      onClick={event => { const target = cellAt(event); if (target) open(target) }}
    >
      {children}
      {cell && (
        <div ref={padRef} className="vs-cell-pad" role="group" aria-label="Casella del referto"
          onKeyDown={event => { if (event.key === 'Escape') close() }}>
          <div className="vs-cell-pad-head">
            <span id="vs-cell-pad-label">{cell.getAttribute('aria-label')}</span>
            <button type="button" className="vs-btn vs-btn-sm vs-btn-primary" onClick={close}>Fatto</button>
          </div>
          <div className="vs-cell-pad-row">
            <button type="button" className="vs-btn vs-btn-secondary" aria-label="Casella precedente" disabled={!previous}
              onMouseDown={keepFocus} onClick={() => open(previous)}>‹</button>
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              autoComplete="off"
              aria-labelledby="vs-cell-pad-label"
              aria-describedby={note ? 'vs-cell-pad-note' : undefined}
              maxLength={cell.maxLength > 0 ? cell.maxLength : undefined}
              value={text}
              onChange={event => type(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (next) open(next); else close() } }}
            />
            {extra && (
              <button type="button" className="vs-btn vs-btn-secondary" aria-label={extra.label}
                onMouseDown={keepFocus} onClick={() => type(extra.replace ? extra.text : text + extra.text)}>{extra.text}</button>
            )}
            <button type="button" className="vs-btn vs-btn-secondary" aria-label="Casella successiva" disabled={!next}
              onMouseDown={keepFocus} onClick={() => open(next)}>›</button>
          </div>
          {note && <p id="vs-cell-pad-note" className="vs-cell-pad-note">{note}</p>}
        </div>
      )}
    </div>
  )
}
