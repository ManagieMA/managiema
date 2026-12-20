/**
 * Public pay page (no login, no cookies, no analytics).
 * Reads the opaque ticket token from /p/<token>, loads ticket-scoped data from the API,
 * and shows either the manual-transfer flow (declare + proof upload) or the hosted card checkout.
 */
import { COPY, detectLang, type Lang } from './i18n'

interface Ticket {
  business_name: string
  ice?: string | null
  phone?: string | null
  rib?: string | null
  ticket_ref: string
  ticket_at: string
  total: number
  paid: number
  amount_due: number
  status: 'active' | 'partial' | 'paid' | 'cancelled'
  pending_declaration: boolean
  provider: 'manual' | 'mock' | string
  payment_reference: string
  deadline_days?: number | null
  link_id: string
}

const API = (document.documentElement.dataset.apiBase ?? '').replace(/\/$/, '')
let lang: Lang = detectLang()
let token = ''
let ticket: Ticket | null = null
let logoUrl: string | null = null
let view: 'loading' | 'ticket' | 'error' | 'offline' | 'notfound' = 'loading'
let errorText = ''
let mode: 'all' | 'partial' = 'all'
let busy = false
let declaredLocally = false
let formError = ''
let formNotice = ''

const $main = document.getElementById('main') as HTMLElement
const $langs = document.getElementById('langs') as HTMLElement
const $loading = document.getElementById('loading') as HTMLElement
const $privacy = document.getElementById('privacy') as HTMLElement
const $powered = document.getElementById('powered') as HTMLElement
const $skip = document.querySelector('.skip') as HTMLAnchorElement

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch)
}

/** Shared money format: `12 363,00 DH` (FR/EN) or `12 363,00 د.م.` (AR), Western digits. */
function money(centimes: number): string {
  const negative = centimes < 0
  const abs = Math.abs(Math.trunc(centimes))
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')
  const frac = String(abs % 100).padStart(2, '0')
  const unit = lang === 'ar' ? 'د.م.' : 'DH'
  return `${negative ? '-' : ''}${whole},${frac}\u00A0${unit}`
}

function parseAmount(input: string): number | null {
  const clean = input.trim().replace(/\s|\u00A0/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  const parts = clean.split('.')
  const whole = Number(parts[0] ?? '0')
  const frac = (parts[1] ?? '').padEnd(2, '0')
  const value = whole * 100 + Number(frac)
  return Number.isSafeInteger(value) ? value : null
}

function fmtDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const locale = lang === 'ar' ? 'ar-MA-u-nu-latn-ca-gregory' : lang === 'en' ? 'en-GB' : 'fr-MA'
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ')
  }
}

function applyLocale(): void {
  const c = COPY[lang]
  document.documentElement.lang = lang
  document.documentElement.dir = c.dir
  document.title = c.title
  $skip.textContent = c.skipToContent
  $loading.textContent = c.loading
  $privacy.textContent = c.privacy
  $powered.textContent = c.poweredBy
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--pay-primary').trim())
  for (const btn of Array.from($langs.querySelectorAll('button'))) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang))
  }
}

function archSvg(): string {
  return '<svg class="arch" viewBox="0 0 56 40" fill="none" aria-hidden="true"><path d="M6 36V20a22 22 0 0 1 44 0v16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M16 36V22a12 12 0 0 1 24 0v14" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity="0.45"/></svg>'
}

function storeCard(t: Ticket): string {
  const logo = logoUrl ? `<img class="logo" src="${esc(logoUrl)}" alt="">` : ''
  const meta: string[] = []
  if (t.ice) meta.push(`${esc(COPY[lang].ice)} ${esc(t.ice)}`)
  if (t.phone) meta.push(esc(t.phone))
  return `<div class="store">${logo}<div><h1>${esc(t.business_name)}</h1>${meta.length ? `<p class="meta">${meta.join(' · ')}</p>` : ''}</div></div>`
}

function ticketFacts(t: Ticket): string {
  const c = COPY[lang]
  return `
    <div class="kv"><span>${esc(c.ticket)}</span><strong>${esc(t.ticket_ref)}</strong></div>
    <div class="kv"><span>${esc(c.date)}</span><strong><bdi>${esc(fmtDate(t.ticket_at))}</bdi></strong></div>
    <div class="kv"><span>${esc(c.total)}</span><strong>${esc(money(t.total))}</strong></div>
    ${t.paid > 0 ? `<div class="kv"><span>${esc(c.alreadyPaid)}</span><strong>${esc(money(t.paid))}</strong></div>` : ''}`
}

function errorCard(title: string, text: string, retry: boolean): string {
  const c = COPY[lang]
  return `<div class="card"><div class="center">${archSvg()}<h2>${esc(title)}</h2><p>${esc(text)}</p>${retry ? `<button type="button" class="btn btn-primary" data-action="retry">${esc(c.retry)}</button>` : ''}</div></div>`
}

function receiptCard(t: Ticket): string {
  const c = COPY[lang]
  const paidAt = new Date().toISOString()
  return `
    <section class="card" aria-labelledby="receipt-title">
      ${storeCard(t)}
      <hr class="divider">
      <div class="receipt">
        <h2 id="receipt-title">${esc(c.receiptTitle)}</h2>
        <span class="badge badge-ok">${esc(c.paidTitle)}</span>
        <div class="kv"><span>${esc(c.ticket)}</span><strong>${esc(t.ticket_ref)}</strong></div>
        <div class="kv"><span>${esc(c.date)}</span><strong><bdi>${esc(fmtDate(t.ticket_at))}</bdi></strong></div>
        <div class="kv"><span>${esc(c.total)}</span><strong>${esc(money(t.total))}</strong></div>
        <div class="kv"><span>${esc(c.alreadyPaid)}</span><strong>${esc(money(t.paid))}</strong></div>
        <div class="due"><div class="label">${esc(c.due)}</div><div class="amount">${esc(money(t.amount_due))}</div></div>
        ${t.ice ? `<div class="kv"><span>${esc(c.ice)}</span><strong>${esc(t.ice)}</strong></div>` : ''}
        <div class="kv"><span>${esc(c.paymentRef)}</span><strong><bdi>${esc(t.payment_reference)}</bdi></strong></div>
        <div class="kv"><span>${esc(c.paidOn)}</span><strong><bdi>${esc(fmtDate(paidAt))}</bdi></strong></div>
      </div>
      <p class="muted" style="margin:12px 0 0;text-align:center">${esc(c.paidText)}</p>
      <div class="no-print" style="margin-top:14px">
        <button type="button" class="btn btn-secondary" data-action="share-receipt">${esc(c.share)}</button>
        <button type="button" class="btn btn-primary" data-action="print">${esc(c.print)}</button>
        <p id="share-msg" role="status"></p>
      </div>
    </section>`
}

function manualSection(t: Ticket): string {
  const c = COPY[lang]
  const pending = declaredLocally || t.pending_declaration
  const ribBlock = t.rib
    ? `<div class="field"><span>${esc(c.rib)}</span><div class="copy-row"><code class="code-value rib" id="rib">${esc(t.rib)}</code><button type="button" data-copy="rib" aria-label="${esc(c.copy)} ${esc(c.rib)}">${esc(c.copy)}</button></div></div>`
    : `<div class="notice notice-warn">${esc(c.noRib)}</div>`
  const formAmount = t.amount_due
  return `
    <section class="card" aria-labelledby="transfer-title">
      <h2 class="section-title" id="transfer-title">${esc(c.transferTitle)}</h2>
      ${t.status === 'active' || t.status === 'partial' ? `<div class="due"><div class="label">${esc(c.due)}</div><div class="amount">${esc(money(t.amount_due))}</div>${t.paid > 0 ? `<div class="total">${esc(c.total)} ${esc(money(t.total))} · ${esc(c.alreadyPaid)} ${esc(money(t.paid))}</div>` : ''}</div>` : ''}
      <div class="kv"><span>${esc(c.reference)}</span><strong><bdi>${esc(t.payment_reference)}</bdi></strong></div>
      <div class="copy-row"><code class="code-value" id="payref">${esc(t.payment_reference)}</code><button type="button" data-copy="payref" aria-label="${esc(c.copy)} ${esc(c.reference)}">${esc(c.copy)}</button></div>
      ${ribBlock}
      <p class="muted" style="margin-top:10px">${esc(c.transferHint)}</p>
      ${pending
        ? `<div class="notice notice-warn" role="status"><strong>${esc(c.pendingTitle)}</strong>${esc(c.pendingText)}</div>`
        : `<form id="declare-form" novalidate>
            <hr class="divider">
            <h3 class="section-title">${esc(c.declareFormTitle)}</h3>
            <label class="field" for="amt"><span>${esc(c.amountPaid)}</span></label>
            <input class="input" id="amt" name="amount" inputmode="decimal" autocomplete="off" value="${esc(formatInput(formAmount))}" aria-describedby="amt-err">
            <label class="field" for="ref"><span>${esc(c.bankRef)}</span></label>
            <input class="input" id="ref" name="reference" autocomplete="off" maxlength="64" placeholder="${esc(c.bankRefPlaceholder)}">
            <label class="field" for="proof"><span>${esc(c.proof)}</span></label>
            <input class="input" id="proof" name="proof" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="proof-hint">
            <p class="muted small" id="proof-hint" style="margin:4px 0 0">${esc(c.proofHint)}</p>
            <div id="form-error" class="error" role="alert">${esc(formError)}</div>
            ${formNotice ? `<div class="notice notice-ok" role="status">${esc(formNotice)}</div>` : ''}
            <button type="submit" class="btn btn-primary" style="margin-top:12px" ${busy ? 'disabled' : ''}>${esc(busy ? c.declaring : c.declareButton)}</button>
          </form>`}
    </section>`
}

function cardSection(t: Ticket): string {
  const c = COPY[lang]
  const canPay = t.status === 'active' || t.status === 'partial'
  if (!canPay) return ''
  return `
    <section class="card" aria-labelledby="card-title">
      <h2 class="section-title" id="card-title">${esc(c.payByCard)}</h2>
      <div class="due"><div class="label">${esc(c.due)}</div><div class="amount">${esc(money(t.amount_due))}</div></div>
      <div class="choice" role="group" aria-label="${esc(c.payAmount)}">
        <button type="button" data-mode="all" aria-pressed="${mode === 'all'}">${esc(c.payAll)}</button>
        <button type="button" data-mode="partial" aria-pressed="${mode === 'partial'}">${esc(c.payPartial)}</button>
      </div>
      ${mode === 'partial' ? `<label class="field" for="card-amt"><span>${esc(c.payAmount)}</span></label><input class="input" id="card-amt" inputmode="decimal" autocomplete="off" value="${esc(formatInput(t.amount_due))}">` : ''}
      <div id="form-error" class="error" role="alert">${esc(formError)}</div>
      <button type="button" class="btn btn-primary" id="pay-card" style="margin-top:12px" ${busy ? 'disabled' : ''}>${esc(busy ? c.processing : c.payButton)}</button>
      ${t.pending_declaration ? `<div class="notice notice-warn" role="status"><strong>${esc(c.pendingTitle)}</strong>${esc(c.pendingText)}</div>` : ''}
    </section>`
}

function formatInput(centimes: number): string {
  return `${Math.floor(centimes / 100)},${String(centimes % 100).padStart(2, '0')}`
}

function render(): void {
  applyLocale()
  const c = COPY[lang]
  if (view === 'loading') {
    $main.innerHTML = `<div class="card"><div class="center"><div class="spinner" aria-hidden="true"></div><p class="muted">${esc(c.loading)}</p></div></div>`
    return
  }
  if (view === 'offline') {
    $main.innerHTML = errorCard(c.offline, '', true)
    return
  }
  if (view === 'notfound') {
    $main.innerHTML = errorCard(c.notFoundTitle, c.notFoundText, false)
    return
  }
  if (view === 'error') {
    $main.innerHTML = errorCard(c.title, errorText || c.errGeneric, true)
    return
  }
  const t = ticket
  if (!t) return
  if (t.status === 'cancelled') {
    $main.innerHTML = `<div class="card">${storeCard(t)}<hr class="divider">${errorCardInner(c.cancelledTitle, c.cancelledText)}</div>`
    return
  }
  const warning = `<div class="notice notice-info" role="note">${esc(c.scanWarning)}</div>`
  if (t.status === 'paid') {
    $main.innerHTML = receiptCard(t)
    return
  }
  const head = `<section class="card">${storeCard(t)}${warning}<hr class="divider">${ticketFacts(t)}
      ${t.status === 'partial' ? `<div class="progress" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, Math.round((t.paid / Math.max(1, t.total)) * 100)))}%"></span></div><p class="muted small" style="margin:6px 0 0">${esc(c.partialNote)}</p>` : ''}
    </section>`
  const body = t.provider === 'mock' ? cardSection(t) : manualSection(t)
  $main.innerHTML = head + body
  if (formError) {
    const el = document.getElementById('form-error')
    if (el) el.textContent = formError
  }
}

function errorCardInner(title: string, text: string): string {
  return `<div class="center">${archSvg()}<h2>${esc(title)}</h2><p>${esc(text)}</p></div>`
}

async function loadLogo(): Promise<void> {
  try {
    const res = await fetch(`${API}/v1/pay/${encodeURIComponent(token)}/logo`, { credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!res.ok) return
    const blob = await res.blob()
    if (!blob.type.startsWith('image/')) return
    if (logoUrl) URL.revokeObjectURL(logoUrl)
    logoUrl = URL.createObjectURL(blob)
  } catch {
    // logo is optional
  }
}

async function apiError(res: Response, fallback: string): Promise<string> {
  if (res.status === 429) return COPY[lang].errRate
  try {
    const body = (await res.json()) as { detail?: string; title?: string }
    if (res.status === 400 && body.detail) return body.detail
    if (body.title) return body.title
  } catch {
    // ignore
  }
  return fallback
}

async function load(): Promise<void> {
  view = 'loading'
  errorText = ''
  formError = ''
  render()
  try {
    const res = await fetch(`${API}/v1/pay/${encodeURIComponent(token)}`, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { accept: 'application/json' } })
    if (res.status === 404) {
      view = 'notfound'
      render()
      return
    }
    if (!res.ok) {
      errorText = await apiError(res, COPY[lang].errGeneric)
      view = 'error'
      render()
      return
    }
    ticket = (await res.json()) as Ticket
    view = 'ticket'
    await loadLogo()
    render()
  } catch {
    view = 'offline'
    render()
  }
}

async function copyText(value: string, button: HTMLButtonElement | null): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    if (button) {
      const original = button.textContent
      button.textContent = COPY[lang].copied
      window.setTimeout(() => {
        button.textContent = original
      }, 1400)
    }
  } catch {
    // clipboard unavailable: select the visible value so the customer can copy it manually
    const el = document.getElementById(value === ticket?.payment_reference ? 'payref' : 'rib')
    if (el) {
      const range = document.createRange()
      range.selectNodeContents(el)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
    }
  }
}

/** Re-encode a proof image client-side (strips metadata, bounds size), → base64 + mime. */
async function prepareProof(file: File): Promise<{ base64: string; mime: string }> {
  const c = COPY[lang]
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw Object.assign(new Error('type'), { code: 'type' })
  if (file.size > 5 * 1024 * 1024) throw Object.assign(new Error('size'), { code: 'size' })
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('read'))
    reader.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('decode'))
    image.src = dataUrl
  })
  const maxDim = 1280
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Object.assign(new Error(c.errGeneric), { code: 'canvas' })
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--pay-surface').trim() || 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  for (const quality of [0.82, 0.65, 0.45]) {
    const out = canvas.toDataURL('image/jpeg', quality)
    const b64 = out.split(',')[1] ?? ''
    if ((b64.length * 3) / 4 <= 512 * 1024) return { base64: b64, mime: 'image/jpeg' }
  }
  throw Object.assign(new Error(c.errProofSize), { code: 'size' })
}

async function submitDeclare(form: HTMLFormElement): Promise<void> {
  const t = ticket
  if (!t || busy) return
  const c = COPY[lang]
  const amountInput = form.querySelector<HTMLInputElement>('#amt')
  const refInput = form.querySelector<HTMLInputElement>('#ref')
  const proofInput = form.querySelector<HTMLInputElement>('#proof')
  formError = ''
  formNotice = ''
  const amount = parseAmount(amountInput?.value ?? '')
  if (amount === null || amount <= 0) {
    formError = c.errAmount
    render()
    return
  }
  if (amount > t.amount_due) {
    formError = c.errAmount
    render()
    return
  }
  const reference = (refInput?.value ?? '').trim()
  if (reference.length < 2 || reference.length > 80) {
    formError = c.errReference
    render()
    return
  }
  busy = true
  render()
  try {
    const body: Record<string, unknown> = { amount, reference }
    const file = proofInput?.files?.[0]
    if (file) {
      try {
        const proof = await prepareProof(file)
        body.proof_base64 = proof.base64
        body.proof_mime = proof.mime
      } catch (err) {
        const code = (err as { code?: string }).code
        formError = code === 'type' ? c.errProofType : code === 'size' ? c.errProofSize : c.errGeneric
        busy = false
        render()
        return
      }
    }
    const idem = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const res = await fetch(`${API}/v1/pay/${encodeURIComponent(token)}/declare`, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'content-type': 'application/json', 'idempotency-key': idem },
      body: JSON.stringify(body),
    })
    if (res.status === 201 || res.status === 200) {
      declaredLocally = true
      busy = false
      await load()
      return
    }
    formError = await apiError(res, c.errGeneric)
  } catch {
    formError = c.offline
  }
  busy = false
  render()
}

async function startCheckout(): Promise<void> {
  const t = ticket
  if (!t || busy) return
  const c = COPY[lang]
  formError = ''
  let amount = t.amount_due
  if (mode === 'partial') {
    const input = document.getElementById('card-amt') as HTMLInputElement | null
    const parsed = parseAmount(input?.value ?? '')
    if (parsed === null || parsed <= 0 || parsed > t.amount_due) {
      formError = c.errAmount
      render()
      return
    }
    amount = parsed
  }
  busy = true
  render()
  try {
    const idem = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const res = await fetch(`${API}/v1/pay/${encodeURIComponent(token)}/checkout`, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'content-type': 'application/json', 'idempotency-key': idem },
      body: JSON.stringify({ amount }),
    })
    if (res.status === 201) {
      const data = (await res.json()) as { redirect_url?: string }
      if (data.redirect_url && /^https?:\/\//.test(data.redirect_url)) {
        window.location.assign(data.redirect_url)
        return
      }
    }
    if (res.status === 400) {
      formError = c.cardDisabled
    } else {
      formError = await apiError(res, c.errGeneric)
    }
  } catch {
    formError = c.offline
  }
  busy = false
  render()
}

async function shareReceipt(): Promise<void> {
  const t = ticket
  if (!t) return
  const c = COPY[lang]
  const text = [
    `${c.receiptTitle} — ${t.business_name}`,
    `${c.ticket}: ${t.ticket_ref}`,
    `${c.total}: ${money(t.total)}`,
    `${c.paymentRef}: ${t.payment_reference}`,
    t.ice ? `${c.ice}: ${t.ice}` : '',
    `${c.paidTitle}`,
    c.poweredBy,
  ].filter(Boolean).join('\n')
  const msg = document.getElementById('share-msg')
  try {
    if (navigator.share) {
      await navigator.share({ title: c.receiptTitle, text })
      return
    }
    await navigator.clipboard.writeText(text)
    if (msg) msg.textContent = c.copiedReceipt
  } catch {
    try {
      await navigator.clipboard.writeText(text)
      if (msg) msg.textContent = c.copiedReceipt
    } catch {
      // ignore
    }
  }
}

$langs.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement).closest('button[data-lang]') as HTMLButtonElement | null
  if (!btn?.dataset.lang) return
  lang = btn.dataset.lang as Lang
  formError = ''
  render()
})

$main.addEventListener('click', (event) => {
  const target = event.target as HTMLElement
  const actionEl = target.closest('[data-action]') as HTMLElement | null
  if (actionEl) {
    const action = actionEl.dataset.action
    if (action === 'retry') void load()
    if (action === 'print') window.print()
    if (action === 'share-receipt') void shareReceipt()
    return
  }
  const copyEl = target.closest('[data-copy]') as HTMLButtonElement | null
  if (copyEl?.dataset.copy) {
    const el = document.getElementById(copyEl.dataset.copy)
    if (el) void copyText(el.textContent ?? '', copyEl)
    return
  }
  const modeEl = target.closest('[data-mode]') as HTMLButtonElement | null
  if (modeEl?.dataset.mode) {
    mode = modeEl.dataset.mode === 'partial' ? 'partial' : 'all'
    formError = ''
    render()
    return
  }
  if (target.closest('#pay-card')) void startCheckout()
})

$main.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement
  if (form.id === 'declare-form') {
    event.preventDefault()
    void submitDeclare(form)
  }
})

$main.addEventListener('input', (event) => {
  const el = event.target as HTMLElement
  if (el.id === 'amt' || el.id === 'ref' || el.id === 'card-amt') {
    formError = ''
    const err = document.getElementById('form-error')
    if (err) err.textContent = ''
  }
})

function readToken(): string {
  const match = /^\/p\/([0-9A-Za-z]{22})\/?$/.exec(window.location.pathname)
  return match?.[1] ?? ''
}

window.addEventListener('online', () => {
  if (view === 'offline') void load()
})
window.addEventListener('offline', () => {
  if (view === 'ticket') {
    formNotice = COPY[lang].offline
  }
})

token = readToken()
if (!token) {
  view = 'notfound'
  render()
} else {
  void load()
}
// Lightweight polling while the page is open: shows the paid receipt as soon as the
// owner confirms (manual) or the gateway webhook lands.
window.setInterval(() => {
  if (document.hidden || !token) return
  if (view !== 'ticket' || !ticket) return
  if (ticket.status === 'paid' || ticket.status === 'cancelled') return
  if (busy) return
  void fetch(`${API}/v1/pay/${encodeURIComponent(token)}`, { credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then(async (res) => {
      if (!res.ok) return
      const next = (await res.json()) as Ticket
      if (next.status !== ticket?.status || next.amount_due !== ticket?.amount_due || next.pending_declaration !== ticket?.pending_declaration) {
        ticket = next
        render()
      }
    })
    .catch(() => undefined)
}, 20_000)
