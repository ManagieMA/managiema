import { createApp } from './app'
import { getAuth, type Env } from './auth'

const app = createApp()

// The dashboard lives at /app and is served by app.html; / is the landing page.
function routeRequest(request: Request): Request {
  const url = new URL(request.url)
  if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
    url.pathname = '/app.html'
    return new Request(url, request)
  }
  return request
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const req = routeRequest(request)
    try {
      const handler = (r: Request) => Promise.resolve(app.fetch(r, env, ctx))
      const auth = getAuth(env)
      // SDK auth routes and refreshed cookies run before static assets.
      return await (auth ? auth.wrap(handler)(req) : handler(req))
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
