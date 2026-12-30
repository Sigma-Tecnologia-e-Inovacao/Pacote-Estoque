import React from 'react'

export function SectionHeading({ children, as: Tag = 'h2', id, action, className = '' }) {
  return (
    <div className={className} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-3)', marginBottom: 'var(--space-3)' }}>
      <Tag id={id} style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', fontWeight: 'var(--font-weight-semibold)', textTransform: 'uppercase', letterSpacing: 'var(--tracking-wide)', color: 'var(--color-muted)', margin: 0 }}>
        {children}
      </Tag>
      {action}
    </div>
  )
}
