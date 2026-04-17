import React, { useEffect, useState } from 'react';

const COLORS = [
  '#f87171', '#fb923c', '#fbbf24', '#facc15', '#a3e635', 
  '#4ade80', '#34d399', '#2dd4bf', '#22d3ee', '#38bdf8', 
  '#60a5fa', '#818cf8', '#a78bfa', '#c084fc', '#e879f9', '#f472b6', '#fb7185'
];

function getHashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

function getInitials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().charAt(0).toUpperCase();
}

// Avoid repeated failed avatar requests during the same app session.
const failedAvatarIds = new Set();

export default function Avatar({ id, name, size = 46, fontSize = '1rem' }) {
  const [error, setError] = useState(() => failedAvatarIds.has(id));
  const [retryCount, setRetryCount] = useState(0);
  const safeId = String(id || 'unknown');
  const initials = getInitials(name || safeId.split('@')[0]);
  const color = COLORS[getHashCode(safeId) % COLORS.length];

  useEffect(() => {
    const hasKnownFailure = failedAvatarIds.has(safeId);
    setError(hasKnownFailure);
    setRetryCount(0);
  }, [safeId]);

  const containerStyle = {
    width: size,
    height: size,
    borderRadius: '50%',
    flexShrink: 0,
    background: error ? color : '#1a3a4a',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    transition: 'all 0.3s ease'
  };

  const avatarUrl = `/api/avatars/${encodeURIComponent(safeId)}?v=${retryCount}`;

  return (
    <div style={containerStyle} title={name || safeId}>
      {!error && (
        <img
          src={avatarUrl}
          onError={() => {
            if (retryCount < 1) {
              setTimeout(() => setRetryCount(prev => prev + 1), 3000);
            } else {
              failedAvatarIds.add(safeId);
              setError(true);
            }
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          loading="lazy"
        />
      )}
      {error && (
        <span style={{ 
          color: '#fff', 
          fontWeight: 700, 
          fontSize: fontSize,
          textShadow: '0 1px 2px rgba(0,0,0,0.2)' 
        }}>
          {initials}
        </span>
      )}
    </div>
  );
}
