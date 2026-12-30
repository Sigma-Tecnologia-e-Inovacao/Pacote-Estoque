import React from 'react'

const TONE = { primary: 'var(--color-primary-600)', success: 'var(--color-success)', warning: 'var(--color-warning)', danger: 'var(--color-danger)' }

export function ProgressBar({ value, max = 100, label, tone = 'primary', size = 'md', showValueText = false }) {
  const indeterminate = value === null || value === undefined
  const safeMax = max > 0 ? max : 100
  const pct = indeterminate ? 0 : Math.min(100, Math.round((value / safeMax) * 100))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', width: '100%' }}>
      <div
        role="progressbar"
        aria-valuenow={indeterminate ? undefined : pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={indeterminate ? `${label} — processando, total ainda desconhecido` : `${label}: ${pct}%`}
        className="brds-prog"
        style={{ height: size === 'sm' ? 6 : 8 }}
      >
        <span
          aria-hidden="true"
          className={['brds-prog__fill', indeterminate ? 'brds-prog__fill--indet' : ''].filter(Boolean).join(' ')}
          style={{ backgroundColor: TONE[tone], width: indeterminate ? undefined : pct + '%' }}
        />
      </div>
      {showValueText && !indeterminate && (
        <span style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', fontWeight: 'var(--font-weight-bold)', fontVariantNumeric: 'tabular-nums', color: 'var(--color-ink)', width: 40, textAlign: 'right', flexShrink: 0 }}>
          {pct}%
        </span>
      )}
    </div>
  )
}
