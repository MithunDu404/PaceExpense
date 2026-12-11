import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import '@/index.css'
import App from '@/app/App.tsx'
import { queryClient } from '@/shared/lib/queryClient'
import { ThemeProvider } from '@/shared/context/ThemeContext'
import { migrateLegacyHashUrl } from '@/app/paths'

migrateLegacyHashUrl()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
