import React from 'react'

// A click on one of these inside a row belongs to that control, not to the row.
const INTERACTIVE = 'a, button, input, select, textarea, label, [role="menuitem"], [role="button"]'

const ALIGN = { left: '', center: ' brds-dt__cell--center', right: ' brds-dt__cell--right' }

function cellClass(col, extra = '') {
  return 'brds-dt__cell' + (ALIGN[col.align] ?? '') + extra
}

// Cycle of a header click: none -> ascending -> descending -> none.
function nextSort(sort, key) {
  if (!sort || sort.key !== key) return { key, direction: 'asc' }
  if (sort.direction === 'asc') return { key, direction: 'desc' }
  return null
}

function SortIcon({ direction }) {
  // Up/down chevrons; the active one is solid, the other one stays faint.
  return (
    <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true" focusable="false" className="brds-dt__sort-icon">
      <path d="M6 1 2 5.5h8z" fill="currentColor" opacity={direction === 'asc' ? 1 : 0.28} />
      <path d="M6 13 10 8.5H2z" fill="currentColor" opacity={direction === 'desc' ? 1 : 0.28} />
    </svg>
  )
}

export function DataTable({
  columns,
  rows = [],
  rowKey,
  caption,
  loading = false,
  loadingLabel = 'Carregando…',
  emptyState,
  rowTone,
  rowClassName,
  renderDetail,
  onRowClick,
  stickyFirstColumn = true,
  sort = null,
  onSortChange,
  className = '',
}) {
  const getKey = (row, i) => (typeof rowKey === 'function' ? rowKey(row, i) : row[rowKey] ?? i)
  const isEmpty = rows.length === 0
  const colSpan = columns.length || 1

  let placeholder = null
  if (isEmpty && loading) {
    placeholder = (
      <div role="status" className="brds-dt__state">
        <span aria-hidden="true" className="brds-dt__spinner" />
        <span>{loadingLabel}</span>
      </div>
    )
  } else if (isEmpty) {
    placeholder = emptyState ?? null
  }

  return (
    <div className={['brds-dt', stickyFirstColumn ? 'brds-dt--sticky' : '', className].filter(Boolean).join(' ')}>
      <table className="brds-dt__table" aria-busy={loading ? 'true' : undefined}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map(col => {
              const sortable = !!col.sortable && typeof onSortChange === 'function'
              const dir = sortable && sort && sort.key === col.key ? sort.direction : null
              return (
                <th
                  key={col.key}
                  scope="col"
                  className={cellClass(col, ' brds-dt__head')}
                  style={col.width !== undefined ? { width: col.width } : undefined}
                  aria-sort={sortable ? (dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none') : undefined}
                >
                  {sortable ? (
                    <button
                      type="button"
                      className={'brds-dt__sort' + (dir ? ' brds-dt__sort--on' : '')}
                      onClick={() => onSortChange(nextSort(sort, col.key))}
                    >
                      <span>{col.header}</span>
                      <SortIcon direction={dir} />
                    </button>
                  ) : col.hideHeader ? (
                    <span className="sr-only">{col.header}</span>
                  ) : (
                    col.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {isEmpty ? (
            placeholder && (
              <tr>
                <td colSpan={colSpan} className="brds-dt__placeholder">{placeholder}</td>
              </tr>
            )
          ) : (
            rows.map((row, i) => {
              const tone = rowTone ? rowTone(row, i) : undefined
              const extra = rowClassName ? rowClassName(row, i) : ''
              const clickable = typeof onRowClick === 'function'
              const detail = renderDetail ? renderDetail(row, i) : null
              return (
                <React.Fragment key={getKey(row, i)}>
                <tr
                  className={['brds-dt__row', clickable ? 'brds-dt__row--clickable' : '', tone === 'warning' ? 'brds-dt__row--warning' : '', extra].filter(Boolean).join(' ')}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={clickable ? event => {
                    if (event.target.closest(INTERACTIVE)) return
                    onRowClick(row, event)
                  } : undefined}
                  onKeyDown={clickable ? event => {
                    if ((event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) {
                      event.preventDefault()
                      onRowClick(row, event)
                    }
                  } : undefined}
                >
                  {columns.map(col => (
                    <td key={col.key} className={cellClass(col)}>
                      {col.render ? col.render(row, i) : row[col.key]}
                    </td>
                  ))}
                </tr>
                {detail != null && detail !== false && (
                  <tr className="brds-dt__detail">
                    <td colSpan={colSpan} className="brds-dt__cell brds-dt__detail-cell">{detail}</td>
                  </tr>
                )}
                </React.Fragment>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
