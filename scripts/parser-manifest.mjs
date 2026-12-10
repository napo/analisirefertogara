// Writes webapp/src/parser-files.json: the files OpenVolleyScout copies at a given tag.
// Run it after adding or removing an import in the parser; tests/parser-api.test.js checks it.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../webapp/src')
const seen = new Set()
const walk = file => {
  if (seen.has(file)) return
  seen.add(file)
  if (file.endsWith('.json')) return
  for (const match of readFileSync(file, 'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\s*\(?\s*['"](\.[^'"]+)['"]|new URL\(\s*['"](\.[^'"]+)['"]\s*,\s*import\.meta\.url/g)) {
    const target = resolve(dirname(file), (match[1] || match[2] || match[3]).replace(/\?.*$/, ''))
    walk([target, `${target}.js`, `${target}.jsx`].find(candidate => existsSync(candidate) && /\.(jsx?|json)$/.test(candidate)))
  }
}
walk(join(src, 'parser-api.js'))
const files = [...seen].map(file => relative(src, file).split(sep).join('/')).sort()
writeFileSync(join(src, 'parser-files.json'), `${JSON.stringify({ entry: 'parser-api.js', files, assets: ['public/standard_fonts'] }, null, 2)}\n`)
console.log(files.join('\n'))
