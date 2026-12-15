import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Serve the dashboard at /app from app.html during development.
function appRoute(): Plugin {
  return {
    name: 'managie-app-route',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url ?? ''
        if (url === '/app' || url.startsWith('/app?') || url.startsWith('/app/')) {
          const query = url.split('?')[1]
          req.url = '/app.html' + (query ? `?${query}` : '')
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [appRoute(), react(), cloudflare()],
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
