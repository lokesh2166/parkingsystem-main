import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initializeGoogleMaps } from './utils/googleMapsInit'
import 'bootstrap/dist/css/bootstrap.min.css'
import './styles/app.css'

// Initialize Google Maps API before rendering
initializeGoogleMaps()
  .catch((error) => {
    console.error('Failed to initialize Google Maps:', error)
    // Still render the app, but Google Maps features may not work
  })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
