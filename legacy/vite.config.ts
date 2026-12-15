import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Dev middleware: /app serves the dashboard, the other routes serve the marketing site.
function pageRoutes(): Plugin {
  return {
    name: 'managie-page-routes',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        const method = req.method ?? 'GET'
        if (method !== 'GET' && method !== 'HEAD') return next()
        const [pathname, query] = url.split('?')
        const search = query ? `?${query}` : ''
        if (pathname === '/app' || pathname.startsWith('/app/')) {
          req.url = '/app.html' + search
          return next()
        }
        if (pathname === '/') {
          res.writeHead(302, { Location: '/fr' })
          res.end()
          return
        }
        const last = pathname.split('/').pop() ?? ''
        const isAsset =
          last.includes('.') ||
          pathname.startsWith('/@') ||
          pathname.startsWith('/src/') ||
          pathname.startsWith('/node_modules/') ||
          pathname === '/api' ||
          pathname.startsWith('/api/')
        if (!isAsset) req.url = '/index.html' + search
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [pageRoutes(), react(), cloudflare()],
  environments: {
    client: {
      build: {
        rollupOptions: {
          input: {
            landing: 'index.html',
            app: 'app.html',
          },
        },
      },
    },
  },
})
