import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { queryClient } from './lib/queryClient'
import { setupQueryCachePersistence } from './lib/queryCachePersistence'
import { useAuthStore } from './stores/useAuthStore'
import { applyThemeToDocument, useThemeStore } from './stores/useThemeStore'

// Apply persisted theme synchronously before first paint to avoid flash
applyThemeToDocument(useThemeStore.getState().theme)

// Warm TLS connection to Supabase origin early on mobile launches
const supabaseUrlEnv = import.meta.env.VITE_SUPABASE_URL?.trim()
if (supabaseUrlEnv && /^https?:\/\//i.test(supabaseUrlEnv)) {
  const preconnect = document.createElement('link')
  preconnect.rel = 'preconnect'
  preconnect.href = new URL(supabaseUrlEnv).origin
  preconnect.crossOrigin = 'anonymous'
  document.head.appendChild(preconnect)
}

// Enable persistent user-scoped system query cache and start auth + cache hydration immediately
setupQueryCachePersistence(queryClient, () => useAuthStore.getState().user?.id ?? null)
void useAuthStore.getState().initialize()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
