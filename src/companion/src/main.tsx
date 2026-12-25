import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { CompanionApp } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CompanionApp />
  </StrictMode>
)
