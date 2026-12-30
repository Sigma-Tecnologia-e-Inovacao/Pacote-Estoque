import React from 'react'

export function Select({ label, options = [], placeholder, error, id, className = '', ...rest }) {
  const gen = React.useId()
  const fid = id ?? gen
  const errorId = fid + '-error'
  return (
    <div className="brds-field">
      <label htmlFor={fid} className="brds-label">
        {label}
        {rest.required && <span aria-hidden="true" className="brds-req">*</span>}
      </label>
      <select
        id={fid}
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        className={['brds-control', 'brds-control--sm', 'brds-control--select', error ? 'brds-control--error' : '', className].filter(Boolean).join(' ')}
        {...rest}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
      </select>
      {error && <p id={errorId} role="alert" className="brds-error">{error}</p>}
    </div>
  )
}
