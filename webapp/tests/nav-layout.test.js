import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NAV_TABS, navLayout } from '../src/nav-layout.js'

const base = { logo: 34, brandText: 160, gap: 16, actions: 44, toggle: 44, full: [110, 115, 100, 100, 35], fullGap: 28, short: [60, 58, 62, 30, 35], shortGap: 14 }

test('navLayout: everything with full names when it fits', () => {
  assert.deepEqual(navLayout({ ...base, inner: 1200 }), { mode: 'full', visible: 5, brandText: true })
})

test('navLayout: narrow bar, the pages that fit with short names, the others in the menu', () => {
  const phone = navLayout({ ...base, inner: 358 })
  assert.equal(phone.mode, 'compact')
  assert.equal(phone.brandText, false)
  // 34 + 16 + (60 + 14 + 58 + 14 + 62) + 16 + 44 + 16 + 44 = 378 > 350: two pages
  assert.equal(phone.visible, 2)
  const tablet = navLayout({ ...base, inner: 700 })
  assert.deepEqual(tablet, { mode: 'compact', visible: 5, brandText: true })
  assert.equal(navLayout({ ...base, inner: 120 }).visible, 0)
})

test('every page has a short name', () => {
  assert.ok(NAV_TABS.every(([id, full, short]) => id && full && short && short.length <= full.length))
})
