import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import '@/index.css'
import App from '@/app/App.tsx'
import { queryClient } from '@/shared/lib/queryClient'
import { ThemeProvider } from '@/shared/context/ThemeContext'
import { migrateLegacyHashUrl } from '@/app/paths'
import { preloadFirstPage } from '@/app/pages'

migrateLegacyHashUrl()

// A tab left open across a deploy asks for files that are gone: load the new
// version once. A second failure in a row is a real problem and shows as one.
window.addEventListener('vite:preloadError', event => {
  if (!navigator.onLine) return
  const last = Number(sessionStorage.getItem('pace-reloaded-at'))
  if (Date.now() - last < 60_000) return
  event.preventDefault()
  sessionStorage.setItem('pace-reloaded-at', String(Date.now()))
  window.location.reload()
})
preloadFirstPage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
)
