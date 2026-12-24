import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tipPosition } from '../src/tip-position.js'

const phone = { width: 390, height: 844 }, tip = { width: 240, height: 100 }
const button = (left, top) => ({ left, right: left + 20, top, bottom: top + 20 })

test('the help box stays inside the window at both edges', () => {
  assert.equal(tipPosition(button(30, 100), tip, phone).left, 8)
  assert.equal(tipPosition(button(365, 100), tip, phone).left, 390 - 240 - 8)
})

test('under the button, or above when there is no room below', () => {
  assert.equal(tipPosition(button(200, 100), tip, phone).top, 126)
  assert.equal(tipPosition(button(200, 800), tip, phone).top, 694)
})
