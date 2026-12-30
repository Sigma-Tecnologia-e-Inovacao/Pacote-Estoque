import React from 'react'
import { createPortal } from 'react-dom'
import { computePopoverPosition } from '../utils/popoverPosition.js'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export { computePopoverPosition }

const toRect = el => el.getBoundingClientRect()

export function AnchoredPopover({ open, anchor, anchorX, onClose, ariaLabel, children, className = '' }) {
  const ref = React.useRef(null)
  const [pos, setPos] = React.useState(null)

  const place = React.useCallback(() => {
    const el = ref.current
    if (!el || !anchor) return
    const { offsetWidth: width, offsetHeight: height } = el
    setPos(computePopoverPosition({
      anchorRect: toRect(anchor),
      anchorX,
      width,
      height,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    }))
  }, [anchor, anchorX])

  // Measure after render, before paint, so the first frame is already in place.
  React.useLayoutEffect(() => {
    if (open) place()
    else setPos(null)
  }, [open, place, children])

  // Keep it attached to the anchor while the page scrolls or resizes.
  React.useEffect(() => {
    if (!open) return undefined
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  // Close on Esc and on a press outside (the anchor is "inside": its own click toggles).
  React.useEffect(() => {
    if (!open) return undefined
    const onKey = event => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose?.()
      }
    }
    const onPress = event => {
      const target = event.target
      if (ref.current?.contains(target) || anchor?.contains(target)) return
      onClose?.()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPress)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPress)
    }
  }, [open, anchor, onClose])

  // Focus goes in when it opens and back to the anchor when it closes.
  React.useEffect(() => {
    if (!open) return undefined
    const el = ref.current
    const first = el?.querySelector(FOCUSABLE)
    ;(first ?? el)?.focus({ preventScroll: true })
    return () => {
      if (anchor && document.contains(anchor)) anchor.focus({ preventScroll: true })
    }
  }, [open, anchor])

  if (!open || !anchor) return null

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={ariaLabel}
      tabIndex={-1}
      className={['brds-apop', className].filter(Boolean).join(' ')}
      data-placement={pos?.placement}
      style={{
        top: pos ? pos.top : 0,
        left: pos ? pos.left : 0,
        maxHeight: pos ? pos.maxHeight : undefined,
        // Invisible until measured, so it never flashes at the wrong spot.
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body,
  )
}
