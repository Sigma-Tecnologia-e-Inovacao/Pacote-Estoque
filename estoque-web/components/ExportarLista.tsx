import { useState } from 'react';
import { Button } from 'br-inova-design-system';
import { errorMessage } from '../api/apiError';
import { baixarArquivo, montarArquivo, nomeDoArquivo } from '../lib/exportar';
import type { ColunaExport, FormatoExport } from '../lib/exportar';
import { AppIcon } from './AppIcon';
import { useAvisos } from '../hooks/useAvisos';
import { MenuPopover } from './MenuPopover';

interface Props<T> {
  /** The visible columns, in the order of the table. */
  colunas: readonly ColunaExport<T>[];
  /** The rows to write: all of the list under the current filters and sort, not only the page on screen. */
  obterLinhas: () => Promise<readonly T[]> | readonly T[];
  /** Base of the file name: `itens` -> `itens-2026-10-15.csv`. */
  arquivo: string;
  planilha?: string;
  disabled?: boolean;
  /** Text of the button (default "Exportar"). */
  rotulo?: string;
  size?: 'sm' | 'md';
}

/**
 * "Exportar" button: CSV or Excel (.xlsx) of the list as it is on screen
 * (filters, sort and visible columns), UTF-8 with BOM, `;` as the separator,
 * dates as dd/mm/aaaa and numbers with the decimal comma. It only writes what
 * the signed-in user already sees (the rows come from the same queries).
 */
export function ExportarLista<T>({
  colunas,
  obterLinhas,
  arquivo,
  planilha,
  disabled,
  rotulo = 'Exportar',
  size = 'sm',
}: Props<T>) {
  // The button that opened the menu: the menu stays attached to it.
  const [ancora, setAncora] = useState<HTMLElement | null>(null);
  const [aberto, setAberto] = useState(false);
  const [exportando, setExportando] = useState(false);
  const { avisar } = useAvisos();

  const exportar = async (formato: FormatoExport) => {
    setExportando(true);
    try {
      const linhas = await obterLinhas();
      if (linhas.length === 0) {
        avisar({
          tom: 'info',
          texto: 'Não há linhas para exportar com os filtros atuais.',
        });
        return;
      }
      const nome = nomeDoArquivo(arquivo, formato);
      baixarArquivo(montarArquivo(formato, colunas, linhas, planilha), nome);
      avisar({
        tom: 'success',
        texto: `${nome} exportado (${linhas.length} ${
          linhas.length === 1 ? 'linha' : 'linhas'
        }).`,
      });
    } catch (error) {
      avisar({
        tom: 'danger',
        texto: `Não foi possível exportar: ${errorMessage(error)}`,
      });
    } finally {
      setExportando(false);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        size={size}
        loading={exportando}
        disabled={disabled || exportando || colunas.length === 0}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={event => {
          setAncora(event.currentTarget);
          setAberto(valor => !valor);
        }}
      >
        <AppIcon name="arrow-down-tray" size={16} /> {rotulo}
      </Button>
      <MenuPopover
        open={aberto}
        anchor={ancora}
        onClose={() => setAberto(false)}
        ariaLabel="Exportar a lista"
        itens={[
          {
            key: 'csv',
            label: 'CSV (.csv)',
            descricao: 'Texto separado por ponto e vírgula, abre no Excel',
            onSelect: () => void exportar('csv'),
          },
          {
            key: 'xlsx',
            label: 'Excel (.xlsx)',
            descricao: 'Planilha com números e datas de verdade',
            onSelect: () => void exportar('xlsx'),
          },
        ]}
      />
    </>
  );
}
