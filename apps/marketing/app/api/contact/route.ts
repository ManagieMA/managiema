import { NextResponse, type NextRequest } from 'next/server'
import { ContactSchema } from '../../../lib/contact-schema'
import { getMessages } from '../../../lib/messages'

const WINDOW_MS = 60_000
const MAX_REQUESTS = 5
const hits = new Map<string, { count: number; resetAt: number }>()

function rateLimited(key: string): boolean {
  const now = Date.now()
  const current = hits.get(key)
  if (!current || current.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return false
  }
  current.count += 1
  return current.count > MAX_REQUESTS
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (origin !== null) {
    let originHost: string | undefined
    try {
      originHost = new URL(origin).host
    } catch {
      originHost = undefined
    }
    if (originHost === undefined || host === null || originHost !== host) {
      return noStore(
        NextResponse.json({ ok: false, error: 'Cross-origin request refused.' }, { status: 403 }),
      )
    }
  }

  const forwarded = request.headers.get('x-forwarded-for')
  const clientKey = forwarded?.split(',')[0]?.trim() ?? 'local'
  if (rateLimited(clientKey)) {
    return noStore(NextResponse.json({ ok: false, error: 'Too many requests.' }, { status: 429 }))
  }

  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return noStore(
      NextResponse.json({ ok: false, error: 'Unsupported content type.' }, { status: 415 }),
    )
  }
  const contentLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(contentLength) && contentLength > 20_000) {
    return noStore(NextResponse.json({ ok: false, error: 'Request too large.' }, { status: 413 }))
  }

  let payload: unknown
  try {
    const raw = await request.text()
    if (raw.length > 20_000) {
      return noStore(NextResponse.json({ ok: false, error: 'Request too large.' }, { status: 413 }))
    }
    payload = JSON.parse(raw) as unknown
  } catch {
    return noStore(NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 }))
  }

  const parsed = ContactSchema.safeParse(payload)
  if (!parsed.success) {
    return noStore(NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 }))
  }

  const copy = getMessages(parsed.data.locale).contact
  const subject = encodeURIComponent(copy.mailSubject)
  const body = encodeURIComponent(
    `${copy.mailIntro}: ${parsed.data.name}\n${parsed.data.email}\n\n${parsed.data.message}`,
  )

  return noStore(
    NextResponse.json({
      ok: true,
      mailto: `mailto:contact@managie.ma?subject=${subject}&body=${body}`,
    }),
  )
}
