import React from 'react'
import { ShieldCheck } from 'lucide-react'
import ProfileMenu from './ProfileMenu'

function getInitials(name) {
  const parts = (name || '').split(/\s+/).filter(Boolean)
  if (!parts.length) return 'PG'
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export default function AppHeader({ live, onHome, activeSlot, expectedExit, profileOpen, setProfileOpen, user, onLogout }) {
  const initials = getInitials(user?.name)

  return <header className="topbar">
    <button className="brand" onClick={onHome} aria-label="Go to ParkGuardian home">
      <span className="brand-icon"><ShieldCheck size={24} /></span><span>Park<span>Guardian</span></span>
    </button>
    {live && <div className="live-pill"><span className="pulse" /> Live parking</div>}
    <div className="profile-area">
      <button className="profile" aria-label="Open profile" onClick={() => setProfileOpen((open) => !open)}>
        {user?.picture ? (
          <>
            <img
              src={user.picture}
              alt={user.name || 'Profile'}
              className="profile-avatar"
              onError={(event) => {
                event.currentTarget.style.display = 'none'
                const fallback = event.currentTarget.nextElementSibling
                if (fallback) fallback.style.display = 'flex'
              }}
            />
            <span className="profile-avatar-fallback" style={{ display: 'none' }}>{initials}</span>
          </>
        ) : (
          <span className="profile-avatar-fallback" style={{ display: 'flex' }}>{initials}</span>
        )}
      </button>
      {profileOpen && <ProfileMenu activeSlot={activeSlot} expectedExit={expectedExit} onClose={() => setProfileOpen(false)} user={user} onLogout={onLogout} />}
    </div>
  </header>
}
