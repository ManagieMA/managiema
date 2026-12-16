import fs from 'node:fs'
import { execFileSync } from 'node:child_process'

/**
 * Lightweight secret check for staged files. Reports file paths only, never values.
 * CI should also run gitleaks and semgrep when those tools are available.
 */
const patterns = [
  { name: 'private-key', regex: /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/ },
  { name: 'aws-access-key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'github-token', regex: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { name: 'openai-key', regex: /\bsk-[A-Za-z0-9_-]{24,}\b/ },
  { name: 'stripe-live-key', regex: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
  {
    name: 'assigned-secret',
    regex:
      /(?:^|[^A-Z_])(?:API_KEY|API_SECRET|SECRET_KEY|SERVICE_ROLE_KEY|ACCESS_TOKEN|AUTH_SECRET|PASSWORD)\s*[:=]\s*['"]?[A-Za-z0-9_./+=-]{12,}/,
  },
]

const args = process.argv.slice(2)
let files = args
if (files.length === 0) {
  try {
    files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean)
  } catch {
    files = []
  }
}
const skip = /\.(png|jpg|jpeg|gif|webp|ico|lock|bundle)$|pnpm-lock\.yaml$|^\.pnpm-store\//i
const findings = []
for (const file of files) {
  if (skip.test(file) || !fs.existsSync(file)) continue
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size > 1_000_000) continue
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    continue
  }
  for (const pattern of patterns) {
    if (pattern.regex.test(text)) findings.push({ file, pattern: pattern.name })
  }
}
if (findings.length > 0) {
  console.error('Potential secret detected (values are not printed):')
  for (const finding of findings) console.error(`  ${finding.file} (${finding.pattern})`)
  process.exit(1)
}
console.log('No staged secrets detected by the lightweight scanner.')
