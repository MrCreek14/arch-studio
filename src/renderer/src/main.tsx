import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { useUiStore } from './store/uiStore'

const initialFontPreset = useUiStore.getState().fontPreset
useUiStore.getState().setFontPreset(initialFontPreset)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
