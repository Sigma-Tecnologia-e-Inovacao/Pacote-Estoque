import React from 'react'

export function Card({ padding = 'md', className = '', children, ...rest }) {
  return (
    <div className={['brds-card', padding === 'none' ? '' : 'brds-card--' + padding, className].filter(Boolean).join(' ')} {...rest}>
      {children}
    </div>
  )
}
