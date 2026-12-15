import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const tokensPath = path.resolve(here, '../tokens.json')
const outputPath = path.resolve(here, '../src/css-variables.css')
const tokens = JSON.parse(fs.readFileSync(tokensPath, 'utf8'))

function kebab(value) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

function flatten(value, prefix, entries) {
  for (const [key, child] of Object.entries(value)) {
    const name = prefix ? `${prefix}-${kebab(key)}` : kebab(key)
    if (typeof child === 'object' && child !== null) {
      flatten(child, name, entries)
    } else {
      entries.push([name, String(child)])
    }
  }
}

const entries = []
flatten(tokens, 'brand', entries)
const css = `:root {\n${entries.map(([name, value]) => `  --${name}: ${value};`).join('\n')}\n}\n`

if (process.argv.includes('--check')) {
  const current = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : ''
  if (current !== css) {
    console.error(
      'packages/brand/src/css-variables.css is stale. Run pnpm --filter @managie/brand tokens:generate.',
    )
    process.exit(1)
  }
  console.log('CSS variables are in sync with tokens.json')
} else {
  fs.writeFileSync(outputPath, css)
  console.log(`Wrote ${entries.length} CSS variables`)
}
