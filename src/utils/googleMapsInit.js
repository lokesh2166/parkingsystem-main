import { setOptions, importLibrary } from '@googlemaps/js-api-loader'

let isInitialized = false
let initPromise = null

/**
 * Initialize Google Maps API with the API key.
 * This should be called once at application startup.
 * Returns a promise that resolves when initialization is complete.
 */
export function initializeGoogleMaps() {
  if (initPromise) {
    return initPromise
  }

  initPromise = (async () => {
    if (isInitialized) {
      return
    }

    const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY

    if (!apiKey) {
      const error = 'Google Maps API key is missing. Add VITE_GOOGLE_MAPS_API_KEY to the root .env file.'
      console.error(error)
      throw new Error(error)
    }

    console.log('Initializing Google Maps API...')

    try {
      // Set the API key and version for the @googlemaps/js-api-loader
      setOptions({
        key: apiKey,
        v: 'weekly',
      })

      // Preload common libraries to ensure they're available
      await Promise.all([
        importLibrary('maps'),
        importLibrary('places'),
      ]).catch((err) => {
        console.warn('Some Maps libraries failed to preload:', err)
      })

      isInitialized = true
      console.log('Google Maps API initialized successfully')
    } catch (error) {
      console.error('Failed to initialize Google Maps API:', error)
      throw error
    }
  })()

  return initPromise
}

/**
 * Check if Google Maps has been initialized
 */
export function isGoogleMapsInitialized() {
  return isInitialized
}
