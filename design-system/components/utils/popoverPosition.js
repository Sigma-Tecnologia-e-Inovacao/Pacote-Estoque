/**
 * Where to put a floating panel next to an anchor so it is ALWAYS inside the
 * viewport. Pure function (no DOM), shared by AnchoredPopover and the Combobox
 * list, and exported so the rule can be tested alone.
 *
 * - Vertical: below the anchor; flips above when it does not fit below and
 *   there is more room above. If neither side fits, it is clamped inside the
 *   viewport (the panel then scrolls internally, see `maxHeight`).
 * - Horizontal: left edge at `anchorX` (or the anchor's left); pushed left when
 *   it would cross the right edge, and never past the left edge.
 *
 * All values are in viewport (client) coordinates, in px.
 */
export function computePopoverPosition({ anchorRect, anchorX, width, height, viewport, gap = 6, margin = 8 }) {
  const maxHeight = Math.max(0, viewport.height - 2 * margin)
  const h = Math.min(height, maxHeight)
  const below = viewport.height - anchorRect.bottom - gap - margin
  const above = anchorRect.top - gap - margin

  let placement = 'bottom'
  if (h > below && above > below) placement = 'top'

  let top = placement === 'bottom' ? anchorRect.bottom + gap : anchorRect.top - gap - h
  top = Math.min(Math.max(top, margin), viewport.height - h - margin)

  const w = Math.min(width, viewport.width - 2 * margin)
  let left = anchorX ?? anchorRect.left
  left = Math.min(left, viewport.width - w - margin)
  left = Math.max(left, margin)

  return { top, left, placement, maxHeight }
}
