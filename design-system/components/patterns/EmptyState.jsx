import React from 'react'

export function EmptyState({ icon, title, description, action }) {
  return (
    <div role="status" className="brds-state">
      {icon && <div aria-hidden="true" style={{ color: 'var(--color-muted)', fontSize: '3rem', lineHeight: 1 }}>{icon}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
        <p style={{ fontSize: 'var(--font-size-lg)', lineHeight: 'var(--line-height-lg)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink)', margin: 0 }}>{title}</p>
        {description && <p style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', color: 'var(--color-muted)', maxWidth: 320, margin: '0 auto' }}>{description}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  )
}
