import React, { useEffect, useRef, useState } from 'react'

import {
  ArrowRight,
  Building2,
  MapPin,
  Search,
  Navigation,
} from 'lucide-react'

import { importLibrary } from '@googlemaps/js-api-loader'

import { api } from '../utils/api'

const defaultCenter = {
  lat: 13.0827,
  lng: 80.2707,
}

export default function CityPage({ selectedCity, onSelect }) {
  const mapRef = useRef(null)
  const searchInputRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const autocompleteRef = useRef(null)
  const searchMarkerRef = useRef(null)
  const parkingMarkersRef = useRef([])
  const lastPannedLocationRef = useRef(null)
  const isSearchResultRef = useRef(false)
  const shouldPanToSelectedRef = useRef(false)

  const [searchTerm, setSearchTerm] = useState('')
  const [searchLocation, setSearchLocation] = useState(null)
  const [parkingResults, setParkingResults] = useState([])
  const [locations, setLocations] = useState([])
  const [selectedLocation, setSelectedLocation] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  // --------------------------------------------------
  // LOAD PARKING DATA + GOOGLE MAP
  // --------------------------------------------------

  useEffect(() => {
    let isMounted = true

    async function loadParkingLocations() {
      try {
        const [listResponse, liveResponse] = await Promise.all([
          api.parking.list(),
          api.parking.live(),
        ])

        if (!isMounted) return

        const parkingList = listResponse.locations || []

        const liveMap = new window.Map(
          (liveResponse.locations || []).map((entry) => [
            entry.name,
            entry,
          ])
        )

        const combined = parkingList.map((location) => ({
          ...location,
          availableSlots:
            liveMap.get(location.name)?.availableSlots ??
            location.availableSlots,

          totalSlots:
            liveMap.get(location.name)?.totalSlots ??
            location.totalSlots,

          status:
            liveMap.get(location.name)?.status ??
            location.status,
        }))

        setLocations(combined)

        if (combined.length > 0) {
          setSelectedLocation(combined[0])
        }
      } catch (error) {
        console.error('Parking API error:', error)

        if (isMounted) {
          setErrorMessage(
            error.message || 'Unable to load parking locations'
          )
        }
      }
    }

    async function loadGoogleMaps() {
      try {
        // Load the required libraries
        // This makes them available on window.google
        await Promise.all([
          importLibrary('maps'),
          importLibrary('places'),
          importLibrary('marker'),
        ])

        // Check that window.google is available and has the required classes
        if (!window.google?.maps?.Map) {
          throw new Error('Google Maps failed to load properly')
        }

        if (!isMounted || !mapRef.current) return

        // Get the Map constructor from window.google
        const Map = window.google.maps.Map
        const Autocomplete = window.google.maps.places.Autocomplete

        const map = new Map(mapRef.current, {
          center: defaultCenter,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        })

        mapInstanceRef.current = map

        if (searchInputRef.current) {
          // Create autocomplete only if not already created
          if (!autocompleteRef.current) {
            const autocomplete = new Autocomplete(searchInputRef.current, {
              types: ['geocode', 'establishment'],
            })

            autocompleteRef.current = autocomplete

            autocomplete.addListener('place_changed', async () => {
              const place = autocomplete.getPlace()

              if (!place || !place.geometry) {
                return
              }

              // Extract location details
              const placeCoords = {
                lat: place.geometry.location.lat(),
                lng: place.geometry.location.lng(),
              }

              // Extract place name and address components
              let placeName = place.formatted_address || place.name || ''
              let cityName = ''
              let stateName = ''

              // Try to extract city and state from address components
              if (place.address_components && Array.isArray(place.address_components)) {
                place.address_components.forEach((component) => {
                  if (component.types.includes('locality')) {
                    cityName = component.long_name
                  }
                  if (component.types.includes('administrative_area_level_1')) {
                    stateName = component.long_name
                  }
                })
              }

              // Set search term to display
              setSearchTerm(placeName)

              // Store search location details
              const newSearchLocation = {
                name: placeName,
                city: cityName,
                state: stateName,
                coordinates: placeCoords,
              }
              setSearchLocation(newSearchLocation)

              // Mark this as a search result
              isSearchResultRef.current = true

              // Remove old search marker
              if (searchMarkerRef.current) {
                searchMarkerRef.current.setMap(null)
              }

              // Create a marker for the searched location
              searchMarkerRef.current = new window.google.maps.Marker({
                position: placeCoords,
                map,
                title: placeName,
                icon: {
                  path: window.google.maps.SymbolPath.CIRCLE,
                  scale: 8,
                  fillColor: '#4a90e2',
                  fillOpacity: 0.7,
                  strokeColor: '#ffffff',
                  strokeWeight: 2,
                },
              })

              try {
                // Search for ALL ParkGuardian parking locations matching this location/city
                // First, use the city name if available
                const searchQuery = cityName || placeName
                const searchResponse = await api.parking.search(searchQuery)
                const allParkingLocations = searchResponse.locations || []

                if (allParkingLocations.length > 0) {
                  // Store all results
                  setParkingResults(allParkingLocations)
                  setLocations(allParkingLocations)

                  // Don't auto-select the first location - let user click
                  setSelectedLocation(null)

                  // Center map on searched location first
                  map.setCenter(placeCoords)
                  map.setZoom(13)
                } else {
                  // No parking locations found for this location
                  setParkingResults([])
                  setLocations([])
                  setSelectedLocation(null)
                  setErrorMessage(`No ParkGuardian parking locations found in ${searchQuery}`)
                }
              } catch (error) {
                console.error('Parking search error:', error)
                setParkingResults([])
                setLocations([])
                setSelectedLocation(null)
                setErrorMessage(error.message || 'Unable to search parking locations')
              }
            })
          }
        }
      } catch (error) {
        console.error('Google Maps loading error:', error)
        console.error('Error details:', {
          name: error?.name,
          message: error?.message,
          stack: error?.stack,
        })

        if (isMounted) {
          const message = error && error.message ? error.message : 'Google Maps could not load. Check that your API key is valid and has the required APIs enabled (Maps JavaScript API, Places API).'
          setErrorMessage(message)
        }
      }
    }

    loadParkingLocations()
    loadGoogleMaps()

    return () => {
      isMounted = false

      parkingMarkersRef.current.forEach((marker) => {
        if (marker && marker.setMap) {
          marker.setMap(null)
        } else if (marker) {
          marker.map = null
        }
      })

      parkingMarkersRef.current = []

      if (searchMarkerRef.current) {
        if (searchMarkerRef.current.setMap) {
          searchMarkerRef.current.setMap(null)
        } else {
          searchMarkerRef.current.map = null
        }
      }
    }
  }, [])

  // --------------------------------------------------
  // PARKING MARKERS
  // --------------------------------------------------

  useEffect(() => {
    if (
      !mapInstanceRef.current ||
      !window.google ||
      locations.length === 0
    ) {
      return
    }

    // Remove old markers
    parkingMarkersRef.current.forEach((marker) => {
      if (marker && marker.setMap) {
        marker.setMap(null)
      } else if (marker) {
        marker.map = null
      }
    })

    parkingMarkersRef.current = []

    const bounds = new window.google.maps.LatLngBounds()

    locations.forEach((location) => {
      const latitude = Number(location.latitude)
      const longitude = Number(location.longitude)

      if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
        return
      }

      const markerOptions = {
        position: { lat: latitude, lng: longitude },
        map: mapInstanceRef.current,
        title: location.name,
      }

      const hasAdvancedMarker = !!window.google?.maps?.marker?.AdvancedMarkerElement
      const marker = hasAdvancedMarker
        ? new window.google.maps.marker.AdvancedMarkerElement({
            ...markerOptions,
            content: (() => {
              const pin = document.createElement('div')
              pin.style.width = '14px'
              pin.style.height = '14px'
              pin.style.borderRadius = '50%'
              pin.style.background = location.availableSlots > 0 ? '#1abf8a' : '#d65f4b'
              pin.style.border = '2px solid #ffffff'
              pin.style.boxShadow = '0 2px 8px rgba(0,0,0,.22)'
              return pin
            })(),
          })
        : new window.google.maps.Marker({
            ...markerOptions,
            icon: {
              path: window.google.maps.SymbolPath.CIRCLE,
              scale: 12,
              fillColor: location.availableSlots > 0 ? '#1abf8a' : '#d65f4b',
              fillOpacity: 1,
              strokeColor: '#ffffff',
              strokeWeight: 2,
            },
          })

      if (marker.addListener) {
        marker.addListener('click', () => {
          // User clicked a marker - enable panning to this location
          shouldPanToSelectedRef.current = true
          setSelectedLocation(location)
        })
      }

      parkingMarkersRef.current.push(marker)

      bounds.extend({
        lat: latitude,
        lng: longitude,
      })
    })

    // When there are search results, fit bounds to show all parking locations
    if (isSearchResultRef.current && locations.length > 0) {
      // Fit bounds to show all parking markers
      if (locations.length > 1) {
        mapInstanceRef.current.fitBounds(bounds)
        // Set a reasonable max zoom for city-level searches
        mapInstanceRef.current.setZoom(Math.min(mapInstanceRef.current.getZoom(), 15))
      } else if (locations.length === 1) {
        // Single result - zoom in more
        const latitude = Number(locations[0].latitude)
        const longitude = Number(locations[0].longitude)
        mapInstanceRef.current.setCenter({
          lat: latitude,
          lng: longitude,
        })
        mapInstanceRef.current.setZoom(15)
      }
      // Reset flag after handling
      isSearchResultRef.current = false
      shouldPanToSelectedRef.current = false
    } else if (!searchLocation && locations.length > 0) {
      // No active search - use default behavior for initial parking data
      if (locations.length > 1) {
        mapInstanceRef.current.fitBounds(bounds)
      } else if (locations.length === 1) {
        const latitude = Number(locations[0].latitude)
        const longitude = Number(locations[0].longitude)
        mapInstanceRef.current.setCenter({
          lat: latitude,
          lng: longitude,
        })
        mapInstanceRef.current.setZoom(14)
      }
    }
  }, [locations])

  // --------------------------------------------------
  // PAN MAP TO SELECTED LOCATION (when user clicks parking marker/card)
  // --------------------------------------------------

  useEffect(() => {
    if (
      !mapInstanceRef.current ||
      !selectedLocation ||
      !window.google ||
      !shouldPanToSelectedRef.current
    ) {
      return
    }

    // Reset the flag after this pan
    shouldPanToSelectedRef.current = false

    // Only pan if the selected location has changed
    const currentLocationId = selectedLocation._id || selectedLocation.name
    const lastLocationId = lastPannedLocationRef.current

    if (currentLocationId === lastLocationId) {
      return
    }

    lastPannedLocationRef.current = currentLocationId

    const latitude = Number(selectedLocation.latitude)
    const longitude = Number(selectedLocation.longitude)

    if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
      return
    }

    // Smoothly pan to the selected location
    const targetCenter = { lat: latitude, lng: longitude }

    mapInstanceRef.current.panTo(targetCenter)
    mapInstanceRef.current.setZoom(16)
  }, [selectedLocation])

  // --------------------------------------------------
  // HANDLE SEARCH CLEAR
  // --------------------------------------------------

  useEffect(() => {
    if (!searchTerm.trim() && searchLocation) {
      // Search box was cleared - restore default parking
      setSearchLocation(null)
      setParkingResults([])
      setSelectedLocation(null)

      // Remove search marker
      if (searchMarkerRef.current) {
        searchMarkerRef.current.setMap(null)
        searchMarkerRef.current = null
      }

      // Reload default parking locations
      if (mapInstanceRef.current) {
        mapInstanceRef.current.setCenter(defaultCenter)
        mapInstanceRef.current.setZoom(12)
      }

      // Load default parking data
      ;(async () => {
        try {
          const [listResponse, liveResponse] = await Promise.all([
            api.parking.list(),
            api.parking.live(),
          ])

          const parkingList = listResponse.locations || []
          const liveMap = new window.Map(
            (liveResponse.locations || []).map((entry) => [
              entry.name,
              entry,
            ])
          )

          const combined = parkingList.map((location) => ({
            ...location,
            availableSlots:
              liveMap.get(location.name)?.availableSlots ??
              location.availableSlots,
            totalSlots:
              liveMap.get(location.name)?.totalSlots ??
              location.totalSlots,
            status:
              liveMap.get(location.name)?.status ??
              location.status,
          }))

          setLocations(combined)
          if (combined.length > 0) {
            setSelectedLocation(combined[0])
          }
        } catch (error) {
          console.error('Failed to reload default parking:', error)
        }
      })()
    }
  }, [searchTerm, searchLocation])

  // --------------------------------------------------
  // SELECT PARKING
  // --------------------------------------------------

  function handleSelectLocation(location) {
    if (!location) return

    shouldPanToSelectedRef.current = true
    setSelectedLocation(location)

    onSelect({
      id: location._id || location.name,
      _id: location._id || location.name,
      name: location.name || 'Selected parking',
      city: location.city || 'Chennai',
      address: location.address || 'Nearby parking',
      district: location.district || location.city || 'Chennai',
      state: location.state || 'Tamil Nadu',
      latitude: location.latitude,
      longitude: location.longitude,
      totalSlots: location.totalSlots || 0,
      availableSlots: location.availableSlots || 0,
      status: location.status || 'Live',
      places: [
        location.name,
        ...locations
          .slice(0, 3)
          .map((item) => item.name),
      ],
    })
  }

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <section className="choice-page city-search-page page-enter">

      {/* LIVE PARKING */}
      <span className="eyebrow">
        <MapPin size={16} />
        Live Parking
      </span>

      <h1>
        Find your <em>parking</em> spot
      </h1>

      <p className="lead">
        Search a city, address or destination
        and see nearby parking availability
        from the backend.
      </p>

      {/* SEARCH BAR */}
      <div className="search-bar">
        <Search size={16} />

        <input
          ref={searchInputRef}
          value={searchTerm}
          onChange={(event) =>
            setSearchTerm(event.target.value)
          }
          placeholder="Search for a city, address or location"
          aria-label="Search location"
        />
      </div>

      {/* ERROR */}
      {errorMessage && (
        <div className="search-error">
          {errorMessage}
        </div>
      )}

      {/* GOOGLE MAP */}
      <div className="map-panel">
        <div
          ref={mapRef}
          className="google-map"
          aria-label="Parking map"
        />
      </div>

      {/* SELECTED PARKING */}
      <div className="map-details">

        {selectedLocation ? (
          <>
            <div className="detail-header">

              <div>
                <span className="tiny-label">
                  Selected parking
                </span>

                <strong>
                  {selectedLocation.name}
                </strong>
              </div>

              <span
                className={`live-status ${
                  selectedLocation.status ||
                  'Live'
                }`}
              >
                {selectedLocation.status ||
                  'Live'}
              </span>

            </div>

            <p>
              {selectedLocation.address ||
                'Nearby parking area'}
            </p>

            <div className="detail-metrics">

              <div>
                <span>Available</span>

                <strong>
                  {selectedLocation.availableSlots ??
                    0}
                </strong>
              </div>

              <div>
                <span>Total</span>

                <strong>
                  {selectedLocation.totalSlots ??
                    0}
                </strong>
              </div>

              <div>
                <span>Status</span>

                <strong>
                  {selectedLocation.status ||
                    'Live'}
                </strong>
              </div>

            </div>

            <button
              className="primary-btn wide"
              onClick={() =>
                handleSelectLocation(
                  selectedLocation
                )
              }
            >
              Select Parking
              <ArrowRight size={18} />
            </button>
          </>
        ) : (

          <div className="empty-state">
            <Building2 size={22} />

            <span>
              Select a parking location
              to continue
            </span>
          </div>

        )}

      </div>

      {/* NEARBY PARKING LIST */}
      <div className="nearby-list">

        {locations.map((location) => (

          <button
            key={
              location._id ||
              location.name
            }
            className="location-item"
            onClick={() => {
              shouldPanToSelectedRef.current = true
              setSelectedLocation(location)
            }}
          >

            <span className="location-icon">
              <Navigation size={20} />
            </span>

            <span>
              <strong>
                {location.name}
              </strong>

              <small>
                {location.address ||
                  location.city}
              </small>
            </span>

            <span className="slot-balance">
              {location.availableSlots ?? 0}/
              {location.totalSlots ?? 0}
            </span>

          </button>

        ))}

      </div>

    </section>
  )
}