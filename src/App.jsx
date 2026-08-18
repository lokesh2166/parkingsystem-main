import React, { useEffect, useMemo, useState } from 'react'
import AppHeader from './components/AppHeader'
import ActiveSessionPage from './pages/ActiveSessionPage'
import CityPage from './pages/CityPage'
import DurationPage from './pages/DurationPage'
import ExitPassPage from './pages/ExitPassPage'
import PaymentPage from './pages/PaymentPage'
import PlacePage from './pages/PlacePage'
import ReservationPage from './pages/ReservationPage'
import SlotMapPage from './pages/SlotMapPage'
import WelcomePage from './pages/WelcomePage'
import { api } from './utils/api'

const USER_STORAGE_KEY = 'parkguardian-user'

function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export default function App() {
  const [screen, setScreen] = useState('welcome')
  const [city, setCity] = useState(null)
  const [place, setPlace] = useState(null)
  const [slots, setSlots] = useState([])
  const [statistics, setStatistics] = useState(null)
  const [backendRecommendedSlot, setBackendRecommendedSlot] = useState(null)
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [selectedParkingLocationId, setSelectedParkingLocationId] = useState(null)
  const [selectedParkingLocation, setSelectedParkingLocation] = useState(null)
  const [mapLoading, setMapLoading] = useState(false)
  const [mapError, setMapError] = useState('')
  const [duration, setDuration] = useState(60)
  const [durationMode, setDurationMode] = useState('start')
  const [parkingLimit, setParkingLimit] = useState(0)
  const [reservationSeconds, setReservationSeconds] = useState(300)
  const [elapsed, setElapsed] = useState(0)
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [showCheckIn, setShowCheckIn] = useState(false)
  const [safetyRaised, setSafetyRaised] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [user, setUser] = useState(getStoredUser)

  useEffect(() => {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
      return
    }

    localStorage.removeItem(USER_STORAGE_KEY)
  }, [user])

  const fallbackRecommendedSlot = useMemo(() => {
    if (!slots.length) return null
    return [...slots]
      .filter((slot) => slot.status === 'available')
      .sort((a, b) => (a.walk || a.estimatedTimeMinutes || 0) - (b.walk || b.estimatedTimeMinutes || 0))[0] || null
  }, [slots])
  const recommendedSlot = backendRecommendedSlot || fallbackRecommendedSlot

  function normalizeSlot(slot) {
    if (!slot) return null
    return {
      ...slot,
      id: slot.slotNumber || slot.id || slot._id,
      _id: slot._id || slot.id,
      status: slot.status || 'available',
      walk: slot.walkDistance || slot.estimatedTimeMinutes || 2,
      release: slot.estimatedFreeAt ? `${Math.max(1, Math.round((new Date(slot.estimatedFreeAt) - Date.now()) / 60000))} min` : null,
    }
  }

  async function loadParkingLocationData(locationId, silent = false) {
    if (!locationId) return

    try {
      if (!silent) setMapLoading(true)
      const [response, bestMatchResponse] = await Promise.all([
        api.parking.getById(locationId),
        api.parking.getBestMatch(locationId).catch(() => null),
      ])
      const normalizedSlots = (response.slots || []).map(normalizeSlot)

      setSlots(normalizedSlots)
      setStatistics(response.statistics || null)
      setBackendRecommendedSlot(normalizeSlot(bestMatchResponse?.slot))
      setSelectedParkingLocation(response.location || null)
      setMapError('')
    } catch (error) {
      console.error('Parking location load error:', error)
      if (!silent) {
        setMapError(error.message || 'Unable to load parking data.')
      }
      setSlots([])
    } finally {
      if (!silent) setMapLoading(false)
    }
  }

  useEffect(() => {
    if (screen !== 'map' || !selectedParkingLocationId) return undefined

    let cancelled = false

    async function fetchLiveData() {
      try {
        if (!cancelled) setMapLoading(true)
        const [response, bestMatchResponse] = await Promise.all([
          api.parking.getById(selectedParkingLocationId),
          api.parking.getBestMatch(selectedParkingLocationId).catch(() => null),
        ])
        if (cancelled) return
        const normalizedSlots = (response.slots || []).map(normalizeSlot)
        setSlots(normalizedSlots)
        setStatistics(response.statistics || null)
        setBackendRecommendedSlot(normalizeSlot(bestMatchResponse?.slot))
        setSelectedParkingLocation(response.location || null)
        setMapError('')
      } catch (error) {
        console.error('Live parking refresh error:', error)
        if (!cancelled) {
          setMapError(error.message || 'Unable to refresh parking data.')
        }
      } finally {
        if (!cancelled) setMapLoading(false)
      }
    }

    fetchLiveData()
    const timer = window.setInterval(fetchLiveData, 10000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [screen, selectedParkingLocationId])

  useEffect(() => {
    if (screen !== 'reservation') return undefined
    const timer = window.setInterval(() => setReservationSeconds((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [screen])

  useEffect(() => {
    if (screen === 'active' && parkingLimit > 0 && elapsed >= parkingLimit && !safetyRaised) {
      setSafetyRaised(true)
      setShowCheckIn(true)
    }
  }, [elapsed, parkingLimit, safetyRaised, screen])

  useEffect(() => {
    if (screen !== 'active') return undefined
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [screen])

  async function chooseSlot(slot) {
    if (slot.status !== 'available') return

    try {
      const userId = user?.id || user?._id
      if (!userId) {
        window.alert('Please sign in with Google to reserve a parking slot.')
        return
      }

      const response = await api.parking.reserve(slot._id || slot.id, { userId })
      const reservedSlot = response.slot || slot
      setSelectedSlot({
        ...reservedSlot,
        id: reservedSlot.slotNumber || reservedSlot.id || slot.id,
        _id: reservedSlot._id || reservedSlot.id || slot._id,
      })
      setReservationSeconds(300)
      setScreen('reservation')
      if (selectedParkingLocationId) {
        await loadParkingLocationData(selectedParkingLocationId, true)
      }
    } catch (error) {
      window.alert(error.message || 'Reservation failed. Please try again.')
    }
  }

  async function confirmArrival() {
    try {
      const userId = user?.id || user?._id
      if (!userId || !selectedSlot) return
      const response = await api.sessions.start({ userId, locationId: selectedParkingLocationId, slotId: selectedSlot._id || selectedSlot.id })
      setActiveSessionId(response.session?._id || response.session?.id || null)
      await loadParkingLocationData(selectedParkingLocationId, true)
      setScreen('duration')
    } catch (error) {
      window.alert(error.message || 'Unable to start your parking session.')
    }
  }

  function startParking() {
    if (durationMode === 'extend') {
      setParkingLimit((limit) => limit + (duration * 60))
    } else {
      setElapsed(0)
      setParkingLimit(duration * 60)
      setSafetyRaised(false)
    }
    setDurationMode('start')
    setScreen('active')
  }

  function openExtension() {
    setDurationMode('extend')
    setDuration(60)
    setScreen('duration')
  }
  async function leaveSlot() {
    try {
      const response = await api.sessions.end({ sessionId: activeSessionId, userId: user?.id || user?._id, slotId: selectedSlot?._id || selectedSlot?.id })
      await loadParkingLocationData(selectedParkingLocationId, true)
      setActiveSessionId(null)
      setScreen('payment')
    } catch (error) {
      window.alert(error.message || 'Unable to end your parking session.')
    }
  }
  async function cancelReservation() {
    try {
      if (selectedSlot) await api.parking.cancel(selectedSlot._id || selectedSlot.id, { userId: user?.id || user?._id })
      await loadParkingLocationData(selectedParkingLocationId, true)
    } catch (error) {
      window.alert(error.message || 'Unable to cancel the reservation.')
    } finally {
      setScreen('map')
    }
  }
  function finishDemo() { setSelectedSlot(null); setShowCheckIn(false); setProfileOpen(false); setScreen('map') }
  async function requestSlot(slot) {
    try {
      const userId = user?.id || user?._id
      if (!userId) {
        window.alert('Please sign in before requesting a waiting slot.')
        return
      }

      const response = await api.parking.waiting(slot._id || slot.id, { userId })
      window.alert(response.message || `Waiting request created for Slot ${slot.id}.`)
      if (selectedParkingLocationId) {
        await loadParkingLocationData(selectedParkingLocationId, true)
      }
    } catch (error) {
      window.alert(error.message || 'Unable to create waiting request.')
    }
  }
  function handleGoogleAuth(authUser) {
    setUser(authUser)
    setScreen('city')
  }

  function logout() {
    setUser(null)
    setProfileOpen(false)
    setScreen('welcome')
  }

  async function handleLocationSelect(selectedPlace) {
    let location = selectedPlace

    if (!location || typeof location === 'string') {
      const response = await api.parking.list()
      const list = response.locations || []
      location = list.find((item) => item.name === selectedPlace) || list[0] || null
    }

    if (!location) {
      setMapError('Unable to load parking data.')
      return
    }

    const nextLocationId = location._id || location.id || null
    setSelectedParkingLocationId(nextLocationId)
    setSelectedParkingLocation(location)
    setPlace(location.name || 'Selected parking')
    setScreen('map')
    if (nextLocationId) {
      loadParkingLocationData(nextLocationId)
    }
  }

  const fee = Math.max(20, Math.ceil(Math.max(elapsed, 60) / 60) * 20)
  const pageProps = { slot: selectedSlot }
  const remainingSeconds = Math.max(0, parkingLimit - elapsed)
  const expectedExit = selectedSlot && parkingLimit > 0 ? new Date(Date.now() + remainingSeconds * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null

  return <main className="app-shell">
    <AppHeader
      live={screen !== 'welcome'}
      onHome={() => setScreen('welcome')}
      activeSlot={selectedSlot}
      expectedExit={expectedExit}
      profileOpen={profileOpen}
      setProfileOpen={setProfileOpen}
      user={user}
      onLogout={logout}
    />
    {screen === 'welcome' && <WelcomePage onContinue={() => setScreen('city')} onAuthenticated={handleGoogleAuth} />}
    {screen === 'city' && <CityPage selectedCity={city} onSelect={(selectedCity) => { setCity(selectedCity); setScreen('place') }} />}
    {screen === 'place' && <PlacePage city={city} onBack={() => setScreen('city')} onSelect={(selectedPlace) => handleLocationSelect(selectedPlace)} />}
    {screen === 'map' && <SlotMapPage city={city} place={place || selectedParkingLocation?.name || 'Selected parking'} slots={slots} statistics={statistics} recommendedSlot={recommendedSlot} onChoose={chooseSlot} onRequest={requestSlot} loading={mapLoading} error={mapError} />}
    {screen === 'reservation' && <ReservationPage {...pageProps} remaining={reservationSeconds} onArrival={confirmArrival} onBack={cancelReservation} />}
    {screen === 'duration' && <DurationPage {...pageProps} mode={durationMode} duration={duration} setDuration={setDuration} onStart={startParking} />}
    {screen === 'active' && <ActiveSessionPage {...pageProps} limitSeconds={parkingLimit} elapsed={elapsed} showCheckIn={showCheckIn} setShowCheckIn={setShowCheckIn} onExtend={openExtension} onLeave={leaveSlot} />}
    {screen === 'payment' && <PaymentPage {...pageProps} amount={fee} onPay={() => setScreen('exit')} />}
    {screen === 'exit' && <ExitPassPage {...pageProps} onFinish={finishDemo} />}
  </main>
}
