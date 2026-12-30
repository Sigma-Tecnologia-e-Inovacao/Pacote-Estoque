import React from 'react'
import { Button } from '../primitives/Button'

export function ErrorState({ title = 'Algo deu errado', message, onRetry }) {
  return (
    <div role="alert" aria-live="assertive" className="brds-state">
      <div aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 'var(--radius-full)', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--color-danger-subtle)' }}>
        <svg width="32" height="32" style={{ color: 'var(--color-danger)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3m0 3h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
        <p style={{ fontSize: 'var(--font-size-lg)', lineHeight: 'var(--line-height-lg)', fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink)', margin: 0 }}>{title}</p>
        <p style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', color: 'var(--color-muted)', maxWidth: 384, margin: '0 auto' }}>{message}</p>
      </div>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Tentar novamente</Button>}
    </div>
  )
}
