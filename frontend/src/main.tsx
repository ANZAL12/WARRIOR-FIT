import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyThemeToDocument, useThemeStore } from './stores/useThemeStore'

// Apply persisted theme synchronously before first paint to avoid flash
applyThemeToDocument(useThemeStore.getState().theme)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
