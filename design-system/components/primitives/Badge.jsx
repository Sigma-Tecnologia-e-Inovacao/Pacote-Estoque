import React from 'react'

export function Badge({ variant = 'default', className = '', children, ...rest }) {
  return (
    <span className={['brds-badge', 'brds-badge--' + variant, className].filter(Boolean).join(' ')} {...rest}>
      {children}
    </span>
  )
}
