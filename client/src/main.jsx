import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './radio.css'
import './music.css'
import App from './App.jsx'

import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/libre-caslon-display/400.css";

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
