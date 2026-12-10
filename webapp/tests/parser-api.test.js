import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src')
const entry = join(src, 'parser-api.js')
const manifestPath = join(src, 'parser-files.json')

// Local files reachable from the entry through relative imports/exports (bare package imports are ignored).
function closure(start) {
  const seen = new Set()
  const walk = file => {
    if (seen.has(file)) return
    seen.add(file)
    if (file.endsWith('.json')) return
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\s*\(?\s*['"](\.[^'"]+)['"]|new URL\(\s*['"](\.[^'"]+)['"]\s*,\s*import\.meta\.url/g)) {
      const spec = (match[1] || match[2] || match[3]).replace(/\?.*$/, '')
      const target = resolve(dirname(file), spec)
      const found = [target, `${target}.js`, `${target}.jsx`].find(candidate => existsSync(candidate) && /\.(jsx?|json)$/.test(candidate))
      assert.ok(found, `${relative(src, file)} imports ${spec}, which does not exist`)
      walk(found)
    }
  }
  walk(start)
  return [...seen].map(file => relative(src, file).split(sep).join('/')).sort()
}

test('the parser does not reach any UI module', () => {
  const files = closure(entry)
  assert.deepEqual(files.filter(file => /\.jsx$|store|App|Tabs|Panel|Nav|Notice|Card/.test(file) && file !== 'parser-api.js'), [])
  for (const file of files) {
    const code = readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    assert.doesNotMatch(code, /from\s*['"]react|localStorage/, `${file} uses React or saved app settings`)
  }
})

test('parser-files.json lists exactly the files of the parser', () => {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  assert.ok(manifest.assets.every(asset => existsSync(join(src, '..', asset))), 'a listed asset folder does not exist')
  const listed = manifest.files
  assert.deepEqual([...listed].sort(), closure(entry), 'regenerate it with: node scripts/parser-manifest.mjs')
})
