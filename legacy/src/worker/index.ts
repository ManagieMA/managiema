import { createApp } from './app'
import { getAuth, type Env } from './auth'

const app = createApp()

const ASSET_EXTENSION = /\.[a-zA-Z0-9]+$/

// /app serves the dashboard (app.html). All other page routes serve the marketing
// site (index.html); the client router picks the locale and the page.
function routeRequest(request: Request): Request | Response {
  const url = new URL(request.url)
  const { pathname } = url
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    url.pathname = '/app.html'
    return new Request(url, request)
  }
  if (pathname === '/api' || pathname.startsWith('/api/')) return request
  if (ASSET_EXTENSION.test(pathname)) return request
  // Vite internals during development.
  if (
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/') ||
    pathname.startsWith('/__')
  ) {
    return request
  }
  if (pathname === '/') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return request
    return Response.redirect(new URL('/fr', url).toString(), 302)
  }
  url.pathname = '/index.html'
  return new Request(url, request)
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const routed = routeRequest(request)
    if (routed instanceof Response) return routed
    try {
      const handler = (r: Request) => Promise.resolve(app.fetch(r, env, ctx))
      const auth = getAuth(env)
      // SDK auth routes and refreshed cookies run before static assets.
      return await (auth ? auth.wrap(handler)(routed) : handler(routed))
    } catch {
      return Response.json(
        { error: 'Sign-in setup is unavailable. Please try again later.' },
        {
          status: 503,
          headers: { 'Cache-Control': 'private, no-store' },
        },
      )
    }
  },
}
