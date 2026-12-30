import React from 'react'

function IconDots() {
  return (
    <svg width="16" height="16" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="4" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="10" cy="16" r="1.5" />
    </svg>
  )
}

export function ActionMenu({ items, ariaLabel, trigger }) {
  const uid = React.useId()
  const [open, setOpen] = React.useState(false)
  const triggerRef = React.useRef(null)
  const menuRef = React.useRef(null)

  React.useEffect(() => {
    if (!open) return
    function onDown(e) {
      if (triggerRef.current && !triggerRef.current.contains(e.target) && menuRef.current && !menuRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  React.useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => {
      menuRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])')?.[0]?.focus()
    })
  }, [open])

  function handleMenuKeyDown(e) {
    const list = Array.from(menuRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])') ?? [])
    const cur = list.findIndex(el => el === document.activeElement)
    if (e.key === 'ArrowDown') { e.preventDefault(); list[(cur + 1) % list.length]?.focus() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(cur - 1 + list.length) % list.length]?.focus() }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus() }
    else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus() }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); triggerRef.current?.focus() }
    else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={triggerRef}
        id={uid + '-trigger'}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={uid + '-menu'}
        onClick={e => { e.stopPropagation(); setOpen(o => !o) }}
        className="brds-kebab"
      >
        {trigger ?? <IconDots />}
      </button>
      {open && (
        <div ref={menuRef} id={uid + '-menu'} role="menu" aria-labelledby={uid + '-trigger'} onKeyDown={handleMenuKeyDown} className="brds-menu">
          {items.map((item, idx) => (
            <button
              key={idx}
              role="menuitem"
              type="button"
              disabled={item.disabled}
              aria-disabled={item.disabled}
              onClick={e => { e.stopPropagation(); if (!item.disabled) { item.onSelect(); setOpen(false); triggerRef.current?.focus() } }}
              className={['brds-menu__item', item.variant === 'danger' ? 'brds-menu__item--danger' : ''].filter(Boolean).join(' ')}
            >
              {item.node ?? item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
