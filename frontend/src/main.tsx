// The fonts come from the app itself, so it works offline (spec R9.5, concern 11).
import '@fontsource-variable/instrument-sans/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import '@fontsource/instrument-serif/400.css'
import './styles.css'

import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import { App } from './App'
import { createQueryClient } from './lib/api'

const queryClient = createQueryClient()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: 'font-sans',
          style: {
            background: 'var(--color-toast-bg)',
            color: 'var(--color-toast-text)',
            border: 'none',
            borderRadius: 'var(--radius-control)',
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
)
