export type SessionUser = { sub: string; name?: string; email?: string }

export type Env = {
  DB?: D1Database
  APP_ORIGIN?: string
  /**
   * Optional static bearer token for non-browser/API clients.
   * When set, requests with `Authorization: Bearer <token>` are authenticated
   * as AUTH_USER_SUB (defaults to "owner").
   */
  API_BEARER_TOKEN?: string
  AUTH_USER_SUB?: string
}

export type ApiEnv = {
  Bindings: Env
  Variables: { user: SessionUser; db: D1Database }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export function isLocalPreview(request: Request, env: Env): boolean {
  return (
    env.API_BEARER_TOKEN === undefined &&
    env.APP_ORIGIN === undefined &&
    LOOPBACK.has(new URL(request.url).hostname)
  )
}

export function isSameOriginRequest(request: Request, origin: string): boolean {
  const requestOrigin = request.headers.get('Origin')
  if (requestOrigin !== null) return requestOrigin === origin
  const secFetchSite = request.headers.get('Sec-Fetch-Site')
  return secFetchSite === 'same-origin'
}

function readBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization')
  if (header === null) return null
  const [scheme, token, ...rest] = header.split(' ')
  if (rest.length > 0) return null
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null
  return token
}

export function currentUser(request: Request, env: Env): Promise<SessionUser | null> {
  const configured = env.API_BEARER_TOKEN
  if (configured !== undefined) {
    const token = readBearerToken(request)
    if (token !== null && token === configured) {
      return Promise.resolve({ sub: env.AUTH_USER_SUB ?? 'owner', name: 'API user' })
    }
  }
  return Promise.resolve(
    isLocalPreview(request, env) ? { sub: 'local-preview', name: 'Local preview' } : null,
  )
}

export function appOrigin(request: Request, env: Env): string | null {
  return env.APP_ORIGIN ?? (isLocalPreview(request, env) ? new URL(request.url).origin : null)
}
