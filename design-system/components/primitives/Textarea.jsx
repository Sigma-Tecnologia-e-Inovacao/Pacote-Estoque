import React from 'react'

export function Textarea({ label, error, hint, mono = false, id, rows = 6, className = '', ...rest }) {
  const gen = React.useId()
  const fid = id ?? gen
  const errorId = fid + '-error'
  const hintId = fid + '-hint'
  const describedBy = [error ? errorId : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className="brds-field">
      <label htmlFor={fid} className="brds-label">
        {label}
        {rest.required && <span aria-hidden="true" className="brds-req">*</span>}
      </label>
      <textarea
        id={fid}
        rows={rows}
        aria-describedby={describedBy}
        aria-invalid={!!error}
        className={['brds-control', 'brds-control--sm', 'brds-control--area', mono ? 'brds-control--mono' : '', error ? 'brds-control--error' : '', className].filter(Boolean).join(' ')}
        {...rest}
      />
      {error && <p id={errorId} role="alert" className="brds-error">{error}</p>}
      {hint && !error && <p id={hintId} className="brds-hint">{hint}</p>}
    </div>
  )
}
