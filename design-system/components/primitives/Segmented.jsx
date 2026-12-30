import React from 'react'

export function Segmented({ options, value, onChange, ariaLabel, className = '' }) {
  const groupRef = React.useRef(null)
  function move(next) {
    onChange(options[next].value)
    const buttons = groupRef.current?.querySelectorAll('[role="radio"]')
    buttons?.[next]?.focus()
  }
  function handleKeyDown(e, idx) {
    if (e.key === 'ArrowRight') { e.preventDefault(); move((idx + 1) % options.length) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move((idx - 1 + options.length) % options.length) }
    else if (e.key === 'Home') { e.preventDefault(); move(0) }
    else if (e.key === 'End') { e.preventDefault(); move(options.length - 1) }
  }
  return (
    <div ref={groupRef} role="radiogroup" aria-label={ariaLabel} className={['brds-seg', className].filter(Boolean).join(' ')}>
      {options.map((opt, idx) => {
        const on = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={e => handleKeyDown(e, idx)}
            className={['brds-seg__opt', on ? 'brds-seg__opt--on' : ''].filter(Boolean).join(' ')}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
