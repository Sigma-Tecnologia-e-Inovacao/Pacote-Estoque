import type { ReactNode } from 'react';
import { Button } from 'br-inova-design-system';
import { AppIcon } from './AppIcon';
import type { AppIconName } from './AppIcon';

/**
 * Cabeçalho de página: o `PageHeader` do design system, mas com classes em vez de estilos inline,
 * para o CSS do celular (`.app-ph` em `styles/index.css`) poder pôr o título na largura toda e as
 * ações numa linha logo abaixo. Mesma API (`title`, `description`, `actions`) e mesmo visual no desktop.
 */
export function CabecalhoPagina({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="app-ph">
      <div className="app-ph__texto">
        <h1 className="app-ph__titulo">{title}</h1>
        {description && <p className="app-ph__descricao">{description}</p>}
      </div>
      {actions ? <div className="app-ph__acoes">{actions}</div> : null}
    </div>
  );
}

/**
 * Ação do cabeçalho: ícone + texto. No celular a ação secundária mostra só o ícone (o texto vira
 * `aria-label` e dica ao tocar); a primária mantém o texto.
 */
export function AcaoCabecalho({
  icone,
  rotulo,
  variante,
  onClick,
}: {
  icone: AppIconName;
  rotulo: string;
  variante: 'primary' | 'secondary';
  onClick: () => void;
}) {
  return (
    <Button
      variant={variante}
      onClick={onClick}
      aria-label={rotulo}
      title={rotulo}
      className={`app-acao ${variante === 'secondary' ? 'app-acao--secundaria' : 'app-acao--primaria'}`}
    >
      <span className="app-acao__icone" aria-hidden="true">
        <AppIcon name={icone} size={18} />
      </span>
      <span className="app-acao__texto">{rotulo}</span>
    </Button>
  );
}
