import React from 'react'
import { Card } from './Card'

const TONE = {
  default: 'var(--color-muted)',
  success: 'var(--color-success)',
  warning: 'var(--color-warning)',
  danger: 'var(--color-danger)',
}

export function StatCard({ icon, label, value, subLabel, tone = 'default', ariaLabel, href, badge, emphasis = 'default' }) {
  const color = TONE[tone]
  const alertBorder = emphasis === 'alert' && tone === 'danger'
  const inner = (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--space-3)', justifyContent: icon ? 'space-between' : 'flex-start' }}>
        {icon && (
          <div aria-hidden="true" style={{ flexShrink: 0, width: 40, height: 40, borderRadius: 'var(--radius-lg)', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--color-surface-2)', color }}>
            {icon}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, alignItems: icon ? 'flex-end' : 'flex-start' }}>
          <p style={{ fontSize: 'var(--font-size-xl)', fontWeight: 'var(--font-weight-bold)', lineHeight: 'var(--leading-tight)', fontVariantNumeric: 'tabular-nums', color, margin: 0 }}>{value}</p>
          {subLabel && <p style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', color: 'var(--color-muted)', margin: 0 }}>{subLabel}</p>}
        </div>
      </div>
      <div style={{ marginTop: 'var(--space-3)', display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <p style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink)', margin: 0 }}>{label}</p>
        {badge}
      </div>
    </>
  )

  if (href) {
    return (
      <a href={href} aria-label={ariaLabel} style={{ display: 'block', borderRadius: 'var(--radius-lg)', textDecoration: 'none' }}>
        <Card padding="md" className={alertBorder ? 'brds-card--alert' : ''} style={{ height: '100%' }}>{inner}</Card>
      </a>
    )
  }
  return <Card padding="md" aria-label={ariaLabel} className={alertBorder ? 'brds-card--alert' : ''}>{inner}</Card>
}
