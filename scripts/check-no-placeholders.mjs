import fs from 'node:fs'
import path from 'node:path'

const targets = ['apps/marketing/.next', 'apps/app/dist']
const forbiddenText = ['Données d’exemple factices']
const placeholderPattern = /PLACEHOLDER(?!_SYMBOL)/
const skippedDirectories = new Set(['dev', 'cache', 'diagnostics'])
const hits = []

function walk(entryPath) {
  if (!fs.existsSync(entryPath)) return
  const stat = fs.statSync(entryPath)
  if (stat.isDirectory()) {
    if (skippedDirectories.has(path.basename(entryPath))) return
    for (const entry of fs.readdirSync(entryPath)) walk(path.join(entryPath, entry))
    return
  }
  if (!/\.(js|mjs|cjs|html|json|txt|xml|css)$/.test(entryPath)) return
  const text = fs.readFileSync(entryPath, 'utf8')
  if (placeholderPattern.test(text)) hits.push(`${entryPath}: PLACEHOLDER`)
  for (const needle of forbiddenText) {
    if (text.includes(needle)) hits.push(`${entryPath}: ${needle}`)
  }
}

for (const target of targets) walk(target)
if (hits.length > 0) {
  console.error('Forbidden placeholder text found in build output:')
  for (const hit of hits) console.error(`  ${hit}`)
  process.exit(1)
}
console.log('Build output contains no placeholder text.')
