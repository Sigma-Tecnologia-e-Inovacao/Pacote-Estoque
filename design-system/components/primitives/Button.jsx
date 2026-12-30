import React from 'react'

/**
 * Botao primario usa --btn-primary-bg (primary-600 = #B5141B) para garantir
 * contraste AA com texto branco. Evitar --color-primary (#D71920) como fundo
 * de texto — passa so em AA large/UI.
 */
export function Button({ variant = 'primary', size = 'md', loading = false, disabled, children, className = '', ...rest }) {
  const isDisabled = disabled || loading
  return (
    <button
      disabled={isDisabled}
      aria-disabled={isDisabled}
      aria-busy={loading}
      className={['brds-btn', 'brds-btn--' + variant, 'brds-btn--' + size, className].filter(Boolean).join(' ')}
      {...rest}
    >
      {loading && <span aria-hidden="true" className="brds-spin" />}
      {children}
    </button>
  )
}
