import React from 'react'
import { PersonAvatar } from './PersonAvatar.jsx'

// Espelha frontend/src/modules/projects/components/PersonAvatarList.tsx do br-inova.
export function PersonAvatarList({ responsaveis = [], maxVisible = 4, showNames = false, size = 32 }) {
  if (responsaveis.length === 0) {
    return (
      <span aria-label="Sem responsável atribuído" style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', color: 'var(--color-muted)', fontStyle: 'italic' }}>
        Sem responsável
      </span>
    )
  }
  const visible = responsaveis.slice(0, maxVisible)
  const overflow = responsaveis.length - maxVisible

  if (showNames) {
    return (
      <ul aria-label="Responsáveis" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        {responsaveis.map(p => (
          <li key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
            <PersonAvatar person={p} size={size} showTooltip={false} />
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 'var(--leading-tight)' }}>
              <span style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink)' }}>{p.name}</span>
              {p.email && <span style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', color: 'var(--color-muted)' }}>{p.email}</span>}
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div aria-label={`Responsáveis: ${responsaveis.map(p => p.name).join(', ')}`} style={{ display: 'flex', alignItems: 'center' }}>
      {visible.map((p, i) => (
        <span key={p.id} style={{ marginLeft: i === 0 ? 0 : -8, zIndex: maxVisible - i }}>
          <PersonAvatar person={p} size={size} />
        </span>
      ))}
      {overflow > 0 && (
        <span
          aria-label={`e mais ${overflow} responsável${overflow > 1 ? 'is' : ''}`}
          title={responsaveis.slice(maxVisible).map(p => p.name).join(', ')}
          style={{
            width: size, height: size, minWidth: size, borderRadius: '50%',
            border: '2px solid var(--color-surface)', backgroundColor: 'var(--color-surface-2)',
            color: 'var(--color-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            fontSize: size === 24 ? 9 : 10, fontWeight: 700, marginLeft: -8,
          }}
        >
          +{overflow}
        </span>
      )}
    </div>
  )
}
