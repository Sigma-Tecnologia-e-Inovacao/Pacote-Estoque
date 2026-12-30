import React from 'react'
import { computePopoverPosition } from '../utils/popoverPosition.js'

// Altura maxima da lista (mesmo valor do CSS `.brds-combo__list`).
const LIST_MAX = 320

export function Combobox({
  label,
  value = null,
  onChange,
  onQueryChange,
  options = [],
  loading = false,
  loadingText = 'Carregando…',
  emptyText = 'Nenhum resultado',
  error,
  hint,
  placeholder,
  disabled,
  required,
  id,
  className = '',
}) {
  const gen = React.useId()
  const fid = id ?? gen
  const listId = fid + '-listbox'
  const errorId = fid + '-error'
  const hintId = fid + '-hint'
  const optId = i => fid + '-opt-' + i

  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState(null) // null = usuario nao esta editando
  const [active, setActive] = React.useState(-1)
  const selectedRef = React.useRef(null)
  const listRef = React.useRef(null)
  const inputRef = React.useRef(null)
  const statusRef = React.useRef(null)
  const [place, setPlace] = React.useState(null)

  // As opcoes mudam a cada busca: guarda a opcao escolhida para manter o rotulo.
  if (value == null) selectedRef.current = null
  else {
    const found = options.find(o => o.value === value)
    if (found) selectedRef.current = found
  }
  const selectedLabel = selectedRef.current ? selectedRef.current.label : ''
  const text = query !== null ? query : selectedLabel

  const enabledIdx = options.map((o, i) => (o.disabled ? -1 : i)).filter(i => i >= 0)
  const showList = open && !disabled
  const dirtyText = query !== null && query !== ''
  const showEmptyMsg = showList && !loading && options.length === 0 && dirtyText

  // A lista fica sempre visivel: posicao fixa calculada pela mesma regra do
  // AnchoredPopover (abre embaixo, vira para cima se nao couber, limita a altura
  // e acompanha a rolagem e o redimensionamento da janela).
  React.useLayoutEffect(() => {
    if (!showList) {
      setPlace(null)
      return undefined
    }
    const compute = () => {
      const input = inputRef.current
      const target = options.length > 0 ? listRef.current : statusRef.current
      if (!input || !target) return
      const rect = input.getBoundingClientRect()
      const height = Math.min(target.scrollHeight, LIST_MAX)
      const pos = computePopoverPosition({
        anchorRect: rect,
        anchorX: rect.left,
        width: rect.width,
        height,
        viewport: { width: window.innerWidth, height: window.innerHeight },
        gap: 4,
      })
      const next = { top: pos.top, left: pos.left, width: rect.width, maxHeight: Math.min(pos.maxHeight, LIST_MAX) }
      // Evita re-render quando nada mudou.
      setPlace(prev => (prev && prev.top === next.top && prev.left === next.left && prev.width === next.width && prev.maxHeight === next.maxHeight ? prev : next))
    }
    compute()
    window.addEventListener('resize', compute)
    window.addEventListener('scroll', compute, true)
    return () => {
      window.removeEventListener('resize', compute)
      window.removeEventListener('scroll', compute, true)
    }
  }, [showList, options, loading, showEmptyMsg])

  const layerStyle = place
    ? { position: 'fixed', top: place.top, left: place.left, right: 'auto', bottom: 'auto', width: place.width, maxHeight: place.maxHeight, margin: 0 }
    : undefined

  React.useEffect(() => {
    if (!showList || active < 0 || !listRef.current) return
    const el = listRef.current.querySelector('[id="' + optId(active) + '"]')
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' })
  }, [active, showList])

  // Ao mudar as opcoes, destaca a primeira habilitada, mas so quando ha texto digitado:
  // com o campo vazio nada vem destacado (o Enter nao escolhe sozinho a primeira opcao);
  // so as setas, Home/End ou o ponteiro destacam uma opcao nesse caso.
  React.useEffect(() => {
    setActive(enabledIdx.length && dirtyText ? enabledIdx[0] : -1)
  }, [options])

  // Ao fechar, avisa que o texto digitado foi descartado (query vazia): quem filtra as opcoes
  // pode voltar a mostrar a lista completa.
  const close = () => { setOpen(false); setQuery(null); setActive(-1); onQueryChange?.('', 'close') }

  const select = i => {
    const opt = options[i]
    if (!opt || opt.disabled) return
    selectedRef.current = opt
    onChange?.(opt.value, opt)
    close()
  }

  const move = dir => {
    if (!enabledIdx.length) return
    const pos = enabledIdx.indexOf(active)
    const next = pos === -1
      ? (dir > 0 ? 0 : enabledIdx.length - 1)
      : (pos + dir + enabledIdx.length) % enabledIdx.length
    setActive(enabledIdx[next])
  }

  const onKeyDown = e => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) setOpen(true); else move(1)
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) setOpen(true); else move(-1)
        break
      case 'Home':
        if (showList && enabledIdx.length) { e.preventDefault(); setActive(enabledIdx[0]) }
        break
      case 'End':
        if (showList && enabledIdx.length) { e.preventDefault(); setActive(enabledIdx[enabledIdx.length - 1]) }
        break
      case 'Enter':
        if (showList && active >= 0) { e.preventDefault(); select(active) }
        break
      case 'Escape':
        if (open) { e.preventDefault(); close() }
        break
      case 'Tab':
        close()
        break
      default:
    }
  }

  const onInput = e => {
    const v = e.target.value
    setQuery(v)
    setOpen(true)
    onQueryChange?.(v, 'input')
    if (v === '') setActive(-1)
    else if (active < 0 && enabledIdx.length) setActive(enabledIdx[0])
    if (v === '' && value != null) { selectedRef.current = null; onChange?.(null, null) }
  }

  const describedBy = [error ? errorId : '', hint && !error ? hintId : ''].filter(Boolean).join(' ') || undefined
  const showEmpty = showEmptyMsg

  return (
    <div className="brds-field brds-combo">
      <label htmlFor={fid} className="brds-label">
        {label}
        {required && <span aria-hidden="true" className="brds-req">*</span>}
      </label>
      <input
        ref={inputRef}
        id={fid}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? optId(active) : undefined}
        aria-describedby={describedBy}
        aria-invalid={!!error}
        aria-busy={loading ? 'true' : undefined}
        aria-required={required || undefined}
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        onChange={onInput}
        onFocus={e => { setOpen(true); e.target.select?.() }}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={onKeyDown}
        className={['brds-control', 'brds-control--input', error ? 'brds-control--error' : '', className].filter(Boolean).join(' ')}
      />
      <ul
        id={listId}
        ref={listRef}
        role="listbox"
        aria-label={label}
        hidden={!showList || options.length === 0}
        className="brds-combo__list"
        style={layerStyle}
        onMouseDown={e => e.preventDefault()}
      >
        {options.map((opt, i) => (
          <li
            key={opt.value}
            id={optId(i)}
            role="option"
            aria-selected={opt.value === value}
            aria-disabled={opt.disabled ? 'true' : undefined}
            className={[
              'brds-combo__opt',
              i === active ? 'brds-combo__opt--active' : '',
              opt.value === value ? 'brds-combo__opt--selected' : '',
              opt.disabled ? 'brds-combo__opt--disabled' : '',
            ].filter(Boolean).join(' ')}
            onMouseEnter={() => { if (!opt.disabled) setActive(i) }}
            onClick={() => select(i)}
          >
            <span className="brds-combo__label">{opt.label}</span>
            {opt.description && <span className="brds-combo__desc">{opt.description}</span>}
          </li>
        ))}
      </ul>
      {showList && options.length === 0 && (loading || showEmpty) && (
        <div ref={statusRef} role="status" className="brds-combo__status" style={layerStyle}>{loading ? loadingText : emptyText}</div>
      )}
      {error && <p id={errorId} role="alert" className="brds-error">{error}</p>}
      {hint && !error && <p id={hintId} className="brds-hint">{hint}</p>}
    </div>
  )
}
