import { appOrigin, type ApiEnv } from './auth'

interface Bucket {
  readonly count: number
  readonly resetAt: number
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>()

  allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    const current = this.buckets.get(key)
    if (current === undefined || current.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + windowMs })
      return true
    }
    if (current.count >= limit) return false
    this.buckets.set(key, { count: current.count + 1, resetAt: current.resetAt })
    return true
  }

  clear(): void {
    this.buckets.clear()
  }
}

export const rateLimiter = new RateLimiter()

export function clientKey(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? 'unknown'
}

export function applySecurityHeaders(c: {
  readonly req: { readonly url: string }
  readonly header: (name: string, value: string) => void
}): void {
  const secure = new URL(c.req.url).protocol === 'https:'
  c.header('Content-Security-Policy', "default-src 'none'; base-uri 'none'; frame-ancestors 'none'")
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  c.header('Cross-Origin-Resource-Policy', 'same-site')
  c.header('Cache-Control', 'private, no-store')
  c.header('Vary', 'Origin')
  if (secure) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
}

export function allowedOrigin(c: {
  readonly req: {
    readonly header: (name: string) => string | undefined
    readonly raw: Request
  }
  readonly env: ApiEnv['Bindings']
}): string | null {
  const origin = c.req.header('Origin')
  if (origin === undefined) return null
  return origin === appOrigin(c.req.raw, c.env) ? origin : null
}
