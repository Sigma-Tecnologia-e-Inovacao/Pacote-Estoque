import { useSearchParams } from 'react-router-dom';
import { Tabs } from 'br-inova-design-system';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { PageLayout } from '../../components/PageLayout';
import { CadastroPanel } from './CadastroPanel';
import { LocaisPanel } from './LocaisPanel';
import { CADASTROS } from './cadastros';

/**
 * Management screen: the cadastros that feed the selection lists of the
 * whole system (localizações, projetos, categorias, unidades, fabricantes; the
 * usuários have their own screen). The tab lives in
 * the URL (`?aba=projetos`) so it can be linked and survives a reload.
 */
export function Gerenciamento() {
  const [searchParams, setSearchParams] = useSearchParams();
  const abaInicial = searchParams.get('aba');
  const defaultTab = CADASTROS.some(c => c.id === abaInicial)
    ? (abaInicial as string)
    : CADASTROS[0].id;

  return (
    <PageLayout>
      <CabecalhoPagina
        title="Gerenciamento"
        description="Cadastros usados nos itens, nos lançamentos e nas listas de seleção do sistema."
      />
      <Tabs
        ariaLabel="Cadastros"
        tabs={CADASTROS.map(c => ({ id: c.id, label: c.titulo }))}
        defaultTab={defaultTab}
        onTabChange={aba => setSearchParams({ aba }, { replace: true })}
        renderPanel={aba => {
          const def = CADASTROS.find(c => c.id === aba);
          if (!def) return null;
          // Localizações são uma árvore (com tipos), não uma lista plana.
          return def.id === 'localizacoes' ? (
            <LocaisPanel />
          ) : (
            <CadastroPanel def={def} />
          );
        }}
      />
    </PageLayout>
  );
}
