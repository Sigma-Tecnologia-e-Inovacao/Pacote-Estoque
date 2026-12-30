import React from 'react'

export function Tabs({ tabs, defaultTab, onTabChange, renderPanel, ariaLabel = 'Abas de navegação' }) {
  const uid = React.useId()
  const [activeTab, setActiveTab] = React.useState(defaultTab ?? tabs[0]?.id)
  const mounted = React.useRef(new Set([defaultTab ?? tabs[0]?.id]))

  const activate = id => { setActiveTab(id); mounted.current.add(id); onTabChange?.(id) }
  const ids = tabs.map(t => t.id)

  function handleKeyDown(e, current) {
    const cur = ids.indexOf(current)
    if (e.key === 'ArrowRight') { e.preventDefault(); activate(ids[(cur + 1) % ids.length]) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); activate(ids[(cur - 1 + ids.length) % ids.length]) }
    else if (e.key === 'Home') { e.preventDefault(); activate(ids[0]) }
    else if (e.key === 'End') { e.preventDefault(); activate(ids[ids.length - 1]) }
  }

  return (
    <>
      <div role="tablist" aria-label={ariaLabel} className="brds-tablist">
        {tabs.map(tab => {
          const on = activeTab === tab.id
          return (
            <button key={tab.id} type="button" role="tab" id={`${uid}-tab-${tab.id}`} aria-selected={on} aria-controls={`${uid}-panel-${tab.id}`} tabIndex={on ? 0 : -1}
              onClick={() => activate(tab.id)} onKeyDown={e => handleKeyDown(e, tab.id)}
              className={['brds-tab', on ? 'brds-tab--on' : ''].filter(Boolean).join(' ')}>
              {tab.label}
            </button>
          )
        })}
      </div>
      {tabs.map(tab => (
        <div key={tab.id} role="tabpanel" id={`${uid}-panel-${tab.id}`} aria-labelledby={`${uid}-tab-${tab.id}`} hidden={activeTab !== tab.id}>
          {mounted.current.has(tab.id) && renderPanel(tab.id, activeTab === tab.id)}
        </div>
      ))}
    </>
  )
}
