import React from 'react'

const GROUP_STYLE = {
  to_do: { backgroundColor: 'var(--stage-todo-bg)', color: 'var(--stage-todo-text)', borderColor: 'var(--stage-todo-border)' },
  in_progress: { backgroundColor: 'var(--stage-wip-bg)', color: 'var(--stage-wip-text)', borderColor: 'var(--stage-wip-border)' },
  complete: { backgroundColor: 'var(--stage-done-bg)', color: 'var(--stage-done-text)', borderColor: 'var(--stage-done-border)' },
}

const GROUP_LABEL = { to_do: 'A fazer', in_progress: 'Em andamento', complete: 'Concluído' }

export function StageBadge({ stage, compact = false }) {
  if (!stage) {
    return (
      <span
        className="brds-badge"
        style={{ backgroundColor: 'var(--color-surface-2)', color: 'var(--color-muted)', borderColor: 'var(--color-border)' }}
        aria-label="Sem estágio definido"
      >
        Sem estágio
      </span>
    )
  }
  const label = compact ? GROUP_LABEL[stage.grupo] : stage.rotulo
  return (
    <span className="brds-badge" style={GROUP_STYLE[stage.grupo]} title={stage.rotulo} aria-label={`Estágio: ${stage.rotulo}`}>
      {label}
    </span>
  )
}
