import React from 'react'

const SIZE = { sm: [16, 2], md: [48, 2], lg: [48, 4] }

export function Spinner({ size = 'md', label = 'Carregando…' }) {
  const [px, bw] = SIZE[size]
  return (
    <span role="status" aria-label={label} style={{ display: 'inline-flex' }}>
      <span
        aria-hidden="true"
        style={{
          width: px, height: px, borderRadius: 'var(--radius-full)',
          border: bw + 'px solid var(--color-border)', borderTopColor: 'var(--color-primary-600)',
          animation: 'spin .7s linear infinite', display: 'inline-block',
        }}
      />
      <span className="sr-only">{label}</span>
    </span>
  )
}
