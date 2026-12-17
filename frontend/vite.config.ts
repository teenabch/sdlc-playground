import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const frontendDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(frontendDir, '..')
const apiPort = Number(process.env.ACCOUNTABLE_API_PORT ?? 8765)

// Security settings (spec D12) are all set here, so nothing is ever served unprotected.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  cacheDir: process.env.ACCOUNTABLE_VITE_CACHE ?? path.join(repoRoot, 'node_modules', '.vite'),
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // Vite's own CORS support trusts pages on other local ports by default.
    cors: false,
    // By default Vite serves the whole repo, database included.
    fs: {
      strict: true,
      allow: [frontendDir, path.join(repoRoot, 'node_modules')],
    },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${apiPort}`,
        configure(proxy) {
          // Runs before Vite's own handler, so the reply says the backend is unreachable,
          // which the app tells apart from a server error.
          proxy.on('error', (_err, _req, res) => {
            if ('writeHead' in res && !res.headersSent && !res.writableEnded) {
              res.writeHead(502, {
                'Content-Type': 'application/json',
                'X-Accountable-Unreachable': '1',
              })
              res.end(JSON.stringify({ detail: "Can't reach Accountable." }))
            }
          })
        },
      },
    },
  },
  // Listed so Vite bundles them before the first visit. Otherwise it finds them on the first
  // page load and reloads the page, which can fail a first test.
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react-router',
      '@tanstack/react-query',
      '@tanstack/react-table',
      'recharts',
      '@dnd-kit/core',
      'radix-ui',
      'cmdk',
      'react-hook-form',
      'date-fns',
      'sonner',
      'lucide-react',
    ],
  },
})
