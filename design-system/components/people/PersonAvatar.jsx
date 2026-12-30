import React from 'react'

const AVATAR_SLOTS = 6

function initials(name) {
  return name.split(' ').slice(0, 2).map(n => (n[0] ?? '').toUpperCase()).join('')
}

export function PersonAvatar({ person, size = 32, showTooltip = true }) {
  const slot = person.id % AVATAR_SLOTS
  const label = person.name + (person.email ? ` (${person.email})` : '')
  return (
    <span
      role="img"
      aria-label={label}
      title={showTooltip ? person.name : undefined}
      style={{
        width: size, height: size, minWidth: size,
        backgroundColor: `var(--avatar-${slot}-bg)`, color: `var(--avatar-${slot}-text)`,
        borderRadius: '50%', border: '2px solid var(--color-surface)',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size === 24 ? 9 : 11, fontWeight: 700, lineHeight: 1,
        userSelect: 'none', letterSpacing: '0.02em',
      }}
    >
      {initials(person.name)}
    </span>
  )
}
