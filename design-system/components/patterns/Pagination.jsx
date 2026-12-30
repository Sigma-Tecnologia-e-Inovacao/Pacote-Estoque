import React from 'react'
import { Button } from '../primitives/Button'

export function Pagination({ meta, onPageChange, disabled = false }) {
  const { page, totalPages, totalItems, pageSize } = meta
  if (totalPages <= 1) return null
  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, totalItems)
  const strong = { fontWeight: 'var(--font-weight-medium)', color: 'var(--color-ink)' }
  return (
    <nav role="navigation" aria-label="Paginação" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--space-4)', marginTop: 'var(--space-4)' }}>
      <p style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', color: 'var(--color-muted)', margin: 0 }} aria-live="polite" aria-atomic="true">
        Mostrando <span style={strong}>{start}–{end}</span> de <span style={strong}>{totalItems}</span>
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        <Button variant="secondary" size="sm" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)} aria-label="Página anterior">
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Anterior
        </Button>
        <span style={{ fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', color: 'var(--color-muted)', padding: '0 var(--space-2)' }} aria-current="page">{page} / {totalPages}</span>
        <Button variant="secondary" size="sm" disabled={disabled || page >= totalPages} onClick={() => onPageChange(page + 1)} aria-label="Próxima página">
          Próxima
          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
        </Button>
      </div>
    </nav>
  )
}
