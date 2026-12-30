import React from 'react'

export function CollapsibleSection({ title, children, defaultOpen = true, subtitle, actions }) {
  const innerId = React.useId()
  const contentId = 'collapsible-body-' + innerId
  const headingId = 'collapsible-heading-' + innerId
  const [open, setOpen] = React.useState(defaultOpen)
  return (
    <div className="brds-collapse">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen(o => !o)}
        className={['brds-collapse__head', open ? 'brds-collapse__head--open' : ''].filter(Boolean).join(' ')}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', minWidth: 0 }}>
          <svg aria-hidden="true" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} style={{ flexShrink: 0, color: 'var(--color-muted)', transform: open ? 'rotate(90deg)' : undefined, transition: 'transform 150ms' }}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          <div style={{ minWidth: 0 }}>
            <span id={headingId} style={{ fontSize: 'var(--font-size-base)', lineHeight: 'var(--line-height-base)', fontWeight: 'var(--font-weight-semibold)', color: 'var(--color-ink)' }}>{title}</span>
            {subtitle && <p style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', color: 'var(--color-muted)', margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subtitle}</p>}
          </div>
        </div>
        {actions && <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', marginLeft: 'var(--space-4)', flexShrink: 0 }} onClick={e => e.stopPropagation()}>{actions}</div>}
      </button>
      {open && <div id={contentId} role="region" aria-labelledby={headingId} style={{ padding: 'var(--space-6)' }}>{children}</div>}
    </div>
  )
}
