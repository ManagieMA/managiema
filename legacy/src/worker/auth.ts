export type User = {
  sub: string
  name?: string
  email?: string
  picture?: string
  email_verified?: boolean
}

export type Env = {
  ASSETS: Fetcher
  DB?: D1Database
  APP_ORIGIN?: string
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export function isLocalPreview(request: Request, env: Env): boolean {
  return (
    !env.APP_ORIGIN && LOOPBACK.has(new URL(request.url).hostname)
  )
}

export async function currentUser(
  request: Request,
  env: Env,
): Promise<User | null> {
  // Without an auth SDK, the app only supports a single local preview identity.
  // This fallback never applies on a hosted origin or to a configured origin.
  return isLocalPreview(request, env)
    ? { sub: 'local-preview', name: 'Local preview' }
    : null
}

export function appOrigin(request: Request, env: Env): string | null {
  return (
    env.APP_ORIGIN ||
    (isLocalPreview(request, env) ? new URL(request.url).origin : null)
  )
}

export function isSameOriginRequest(request: Request, origin: string): boolean {
  const header = request.headers.get('origin')
  if (header && header !== 'null') return header === origin
  return request.headers.get('sec-fetch-site') === 'same-origin'
}