const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000') + '/api';

async function request(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || 'Request failed');
  }

  return data;
}

export const api = {
  login: {
    google: (credential) => request('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    }),
    email: (email) => request('/login/email', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  },
  parking: {
    list: () => request('/parking'),
    search: (query) => request(`/parking/search?query=${encodeURIComponent(query)}`),
    nearby: (lat, lng) => request(`/parking/nearby?lat=${lat}&lng=${lng}`),
    live: () => request('/parking/live'),
    getById: (locationId) => request(`/parking/${locationId}`),
    getBestMatch: (locationId) => request(`/parking/${locationId}/best-match`),
    getSlots: (locationId) => request(`/parking/${locationId}/slots`),
    reserve: (slotId, payload) => request(`/parking/slots/${slotId}/reserve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    cancel: (slotId, payload = {}) => request(`/parking/slots/${slotId}/cancel`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    occupy: (slotId, payload = {}) => request(`/parking/slots/${slotId}/occupy`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    release: (slotId, payload = {}) => request(`/parking/slots/${slotId}/release`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    waiting: (slotId, payload) => request(`/parking/slots/${slotId}/waiting`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  },
  slots: {
    getByLocation: (locationId) => request(`/parking/${locationId}/slots`),
    getById: (slotId) => request(`/parking/slot/${slotId}`),
    create: (locationId, payload) => request(`/parking/${locationId}/slots`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    updateStatus: (slotId, status) => request(`/parking/slot/${slotId}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),
  },
  reservations: {
    create: (payload) => request('/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    getByUser: (userId) => request(`/reservations/user/${userId}`),
    cancel: (reservationId) => request(`/reservations/${reservationId}/cancel`, {
      method: 'PUT',
    }),
  },
  sessions: {
    start: (payload) => request('/sessions/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    end: (payload) => request('/sessions/end', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  },
  payments: {
    create: (payload) => request('/payment/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    verify: (payload) => request('/payment/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  },
};

export { API_BASE_URL };
