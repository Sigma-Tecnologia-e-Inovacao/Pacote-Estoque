import React from 'react'

export function Toggle({ checked, onChange, label, description, id, disabled = false, className = '' }) {
  const gen = React.useId()
  const tid = id ?? gen
  const descId = tid + '-desc'
  return (
    <div className={['', className].filter(Boolean).join(' ')} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <label htmlFor={tid} className="brds-toggle__label" style={disabled ? { opacity: .5, cursor: 'not-allowed' } : undefined}>
        <button
          type="button"
          role="switch"
          id={tid}
          aria-checked={checked}
          aria-describedby={description ? descId : undefined}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={['brds-toggle__track', checked ? 'brds-toggle__track--on' : ''].filter(Boolean).join(' ')}
        >
          <span aria-hidden="true" className={['brds-toggle__thumb', checked ? 'brds-toggle__thumb--on' : ''].filter(Boolean).join(' ')} />
        </button>
        <span style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink)' }}>{label}</span>
      </label>
      <div style={{ minHeight: '1.25rem', paddingLeft: 48 }}>
        {description && <p id={descId} className="brds-hint" style={{ lineHeight: 'var(--leading-tight)' }}>{description}</p>}
      </div>
    </div>
  )
}
