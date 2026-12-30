import { useLayoutEffect, useRef } from 'react';
import { DataTable as DataTableBase } from 'br-inova-design-system';
import type { DataTableColumn, DataTableProps } from 'br-inova-design-system';

export type { DataTableColumn, DataTableProps };

/**
 * `DataTable` do design system, com a mesma API, mais o necessário para virar cartões no celular
 * (CSS `.app-cartoes` em `styles/index.css`): cada `<td>` ganha `data-rotulo` com o título da sua coluna,
 * que o CSS mostra como "rótulo: valor". Células de largura total (estado vazio, detalhe da linha) ficam
 * sem rótulo; a coluna de ações (cabeçalho oculto) fica com rótulo vazio; célula só com traço ("—") recebe
 * `data-vazio` e o CSS a esconde no cartão. Só as linhas desta tabela contam: uma tabela dentro do
 * detalhe de uma linha tem os seus próprios rótulos.
 */
export function DataTable<T = unknown>({ className = '', ...props }: DataTableProps<T>) {
  const raiz = useRef<HTMLDivElement>(null);

  // Sem dependências: roda a cada renderização, que é quando linhas e colunas mudam.
  useLayoutEffect(() => {
    const tabela = raiz.current?.querySelector(':scope > .brds-dt > table');
    if (!tabela) return;
    const cabecalhos = Array.from(tabela.querySelectorAll(':scope > thead > tr > th'));
    const titulos = cabecalhos.map(th => {
      const botao = th.querySelector('button');
      return (botao ?? th).textContent?.trim() ?? '';
    });
    const ocultos = new Set(
      cabecalhos.map((th, i) => (th.querySelector('.sr-only') ? i : -1)).filter(i => i >= 0),
    );
    tabela.querySelectorAll(':scope > tbody > tr').forEach(linha => {
      const celulas = Array.from(linha.children);
      if (celulas.length !== titulos.length) return; // espaço reservado ou detalhe (colSpan)
      celulas.forEach((celula, i) => {
        celula.setAttribute('data-rotulo', ocultos.has(i) ? '' : titulos[i]);
        // Sem valor (so um traço): some do cartão, que fica mais curto.
        const texto = celula.textContent?.trim() ?? '';
        if (!ocultos.has(i) && (texto === '—' || texto === '-')) celula.setAttribute('data-vazio', 'true');
        else celula.removeAttribute('data-vazio');
      });
    });
  });

  return (
    <div ref={raiz} className="app-tabela-raiz">
      <DataTableBase<T> {...props} className={['app-cartoes', className].filter(Boolean).join(' ')} />
    </div>
  );
}
