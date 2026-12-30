import { useEffect, useState } from 'react';
import { Button, Input } from 'br-inova-design-system';
import { useDebounced } from '../../hooks/useDebounced';
import { contarFiltrosAvancados } from '../../lib/relatorioFiltros';
import type { FiltrosRelatorio } from '../../lib/relatorioFiltros';
import { LocalSelect } from '../LocalSelect';
import { ProjetoSelect } from '../selects';

interface Props {
  valor: FiltrosRelatorio;
  onChange: (parcial: Partial<FiltrosRelatorio>) => void;
}

/**
 * The panel opened by the "Filtros" button of Movimentações. Projeto is the usual typing list
 * (without "create on the spot"); the localização is the cascade of the tree where any level
 * counts (choosing "Estante" brings everything inside it) and "Só histórico sem endereço" brings
 * what moved with no address; the nota fiscal is a partial match, applied a moment after typing stops.
 */
export function FiltrosDasMovimentacoes({ valor, onChange }: Props) {
  const [notaFiscal, setNotaFiscal] = useState(valor.notaFiscal);
  const notaFiscalAtraso = useDebounced(notaFiscal.trim(), 300);

  useEffect(() => {
    if (notaFiscalAtraso !== valor.notaFiscal) {
      onChange({ notaFiscal: notaFiscalAtraso });
    }
    // Only react to the debounced text; `valor` and `onChange` change on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notaFiscalAtraso]);

  // "Limpar filtros" (or any other change from outside) empties the text too.
  useEffect(() => {
    setNotaFiscal(valor.notaFiscal);
  }, [valor.notaFiscal]);

  const ativos = contarFiltrosAvancados(valor);

  return (
    <div
      className="rel-filtros"
      role="group"
      aria-label="Filtros das movimentações"
    >
      <ProjetoSelect
        criar={false}
        placeholder="Todos os projetos"
        value={valor.projetoId}
        onChange={escolhido => onChange({ projetoId: escolhido })}
      />
      <LocalSelect
        paraFiltro
        placeholder="Todas as localizações"
        valueId={valor.localizacaoId}
        onChangeId={escolhido => onChange({ localizacaoId: escolhido })}
        disabled={valor.semEndereco}
      />
      <label className="app-checkbox">
        <input
          type="checkbox"
          checked={valor.semEndereco}
          onChange={event =>
            onChange({ semEndereco: event.target.checked, localizacaoId: null })
          }
        />
        <span>Só histórico sem endereço</span>
      </label>
      <Input
        label="Nota fiscal"
        placeholder="Parte do número"
        value={notaFiscal}
        maxLength={60}
        onChange={event => setNotaFiscal(event.target.value)}
      />
      <Button
        variant="secondary"
        disabled={ativos === 0}
        onClick={() =>
          onChange({
            projetoId: null,
            localizacaoId: null,
            semEndereco: false,
            notaFiscal: '',
          })
        }
      >
        Limpar filtros
      </Button>
    </div>
  );
}
