import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Шрифты подключены локально (пакеты @fontsource): без внешних CDN, работает офлайн и проходит CSP.
// Берём только кириллицу и латиницу (остальные наборы букв не нужны, бандл меньше).
import '@fontsource/oswald/cyrillic-600.css'
import '@fontsource/oswald/latin-600.css'
import '@fontsource/source-sans-3/cyrillic-400.css'
import '@fontsource/source-sans-3/latin-400.css'
import '@fontsource/source-sans-3/cyrillic-600.css'
import '@fontsource/source-sans-3/latin-600.css'
import '@fontsource/overpass-mono/cyrillic-500.css'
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
