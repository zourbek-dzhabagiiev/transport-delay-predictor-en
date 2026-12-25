import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are bundled from @fontsource: no external CDN, works offline and passes the CSP.
// Only the Latin subsets are imported to keep the bundle small.
import '@fontsource/oswald/latin-600.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/latin-600.css'
import '@fontsource/overpass-mono/latin-500.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/screens.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
