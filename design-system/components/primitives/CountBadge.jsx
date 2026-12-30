import React from 'react'

export function CountBadge({ count, className = '', style }) {
  if (count <= 0) return null
  return (
    <span aria-hidden="true" className={['brds-count', className].filter(Boolean).join(' ')} style={style}>
      {count > 99 ? '99+' : String(count)}
    </span>
  )
}
