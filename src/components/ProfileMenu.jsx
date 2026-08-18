import React from 'react'
import { Clock3, LogOut, MapPin, UserRound } from 'lucide-react'

function getInitials(name) {
  const parts = (name || '').split(/\s+/).filter(Boolean)
  if (!parts.length) return 'PG'
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export default function ProfileMenu({ activeSlot, expectedExit, onClose, user, onLogout }) {
  const displayName = user?.name || 'ParkGuardian User'
  const displayEmail = user?.email || 'guest@parkguardian.local'
  const initials = getInitials(displayName)

  return <div className="profile-menu" role="dialog" aria-label="Driver profile">
    <button onClick={onClose} aria-label="Close profile">×</button>
    <div className="profile-user">
      {user?.picture ? (
        <>
          <img
            src={user.picture}
            alt={displayName}
            className="profile-dropdown-avatar"
            onError={(event) => {
              event.currentTarget.style.display = 'none'
              const fallback = event.currentTarget.nextElementSibling
              if (fallback) fallback.style.display = 'flex'
            }}
          />
          <span className="profile-dropdown-avatar-fallback" style={{ display: 'none' }}>{initials}</span>
        </>
      ) : (
        <span className="profile-user-badge"><UserRound size={20}/></span>
      )}
      <div>
        <strong>{displayName}</strong>
        <small>{displayEmail}</small>
      </div>
    </div>
    <div className="profile-details">
      <div><MapPin size={16}/><span><small>Parked slot</small><strong>{activeSlot ? `${activeSlot.id} · Zone ${activeSlot.zone}` : 'No active session'}</strong></span></div>
      <div><Clock3 size={16}/><span><small>Expected ending time</small><strong>{expectedExit || '—'}</strong></span></div>
    </div>
    {onLogout && <button className="logout-btn" onClick={onLogout}><LogOut size={14} /> Logout</button>}
  </div>
}
