import React from 'react'

export function MultiSelectPopover({ label, options, selected, onChange, ariaLabel, single = false, searchable = false, searchPlaceholder = 'Buscar...', emptyText = 'Nenhuma opção', disabled = false, rotuloSelecionarTodas }) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState('')
  const rootRef = React.useRef(null)
  const triggerRef = React.useRef(null)
  const popoverId = React.useId()

  React.useEffect(() => {
    if (!open) return
    function onDocClick(e) { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  React.useEffect(() => { if (!open) setSearch('') }, [open])

  function toggle(value) {
    if (single) { onChange(selected.includes(value) ? [] : [value]); setOpen(false); triggerRef.current?.focus(); return }
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value])
  }

  const count = selected.length
  const q = search.trim().toLowerCase()
  const filtered = !searchable || !q ? options : options.filter(o => o.label.toLowerCase().includes(q) || (o.hint ?? '').toLowerCase().includes(q))
  const selectedOption = single && count > 0 ? options.find(o => o.value === selected[0]) : undefined

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className={['brds-popover__trigger', count > 0 ? 'brds-popover__trigger--on' : ''].filter(Boolean).join(' ')}
        style={disabled ? { opacity: .5, cursor: 'not-allowed' } : undefined}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selectedOption ? selectedOption.label : label}</span>
        {!single && count > 0 && (
          <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 20, height: 20, padding: '0 4px', borderRadius: 'var(--radius-full)', fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', fontWeight: 'var(--font-weight-semibold)', background: 'var(--color-primary-600)', color: 'var(--color-on-primary)' }}>{count}</span>
        )}
        <svg aria-hidden="true" width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} style={{ flexShrink: 0, color: 'var(--color-muted)', transform: open ? 'rotate(180deg)' : undefined, transition: 'transform var(--transition-base)' }}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={ariaLabel ?? label}
          onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus() } }}
          className="brds-popover"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 6px 6px', marginBottom: 4, borderBottom: '1px solid var(--color-border)' }}>
            <span style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', fontWeight: 'var(--font-weight-semibold)', color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: 'var(--tracking-wide)' }}>{label}</span>
            {!single && rotuloSelecionarTodas && count < options.length ? (
              <button type="button" onClick={() => onChange(options.map(o => o.value))} style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', color: 'var(--color-muted)', textDecoration: 'underline', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>{rotuloSelecionarTodas}</button>
            ) : count > 0 && (
              <button type="button" onClick={() => onChange([])} style={{ fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', color: 'var(--color-muted)', textDecoration: 'underline', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>Limpar</button>
            )}
          </div>

          {searchable && (
            <div style={{ padding: '0 2px 8px' }}>
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} className="brds-control brds-control--sm" style={{ padding: '6px 10px' }} />
            </div>
          )}

          {filtered.length === 0 ? (
            <p style={{ padding: '12px 6px', fontSize: 'var(--font-size-sm)', lineHeight: 'var(--line-height-sm)', color: 'var(--color-muted)', textAlign: 'center', margin: 0 }}>{emptyText}</p>
          ) : (
            <ul role="list" style={{ display: 'flex', flexDirection: 'column', listStyle: 'none', margin: 0, padding: 0 }}>
              {filtered.map(opt => {
                const checked = selected.includes(opt.value)
                const id = popoverId + '-' + opt.value
                return (
                  <li key={String(opt.value)}>
                    <label htmlFor={id} className={['brds-popover__row', checked ? 'brds-popover__row--on' : ''].filter(Boolean).join(' ')}>
                      <input type={single ? 'radio' : 'checkbox'} id={id} checked={checked} onChange={() => toggle(opt.value)} style={{ width: 16, height: 16, flexShrink: 0, cursor: 'pointer', accentColor: 'var(--color-primary-600)' }} />
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opt.label}</span>
                        {opt.hint && <span style={{ display: 'block', fontSize: 'var(--font-size-xs)', lineHeight: 'var(--line-height-xs)', color: 'var(--color-muted)', fontWeight: 400 }}>{opt.hint}</span>}
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
