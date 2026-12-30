import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable } from './DataTable';

interface Linha {
  id: number;
  codigo: string;
  descricao: string;
}

const colunas = [
  { key: 'codigo', header: 'Código' },
  { key: 'descricao', header: 'Descrição' },
  {
    key: 'acoes',
    header: 'Ações',
    hideHeader: true,
    render: (linha: Linha) => <button type="button">Abrir {linha.codigo}</button>,
  },
];

const linhas: Linha[] = [
  { id: 1, codigo: 'A-1', descricao: 'Parafuso' },
  { id: 2, codigo: 'A-2', descricao: 'Porca' },
];

describe('DataTable (estoque, cartões no celular)', () => {
  it('grava o título da coluna em cada célula (data-rotulo)', () => {
    render(<DataTable columns={colunas} rows={linhas} rowKey="id" caption="Itens" />);
    const [, primeira] = screen.getAllByRole('row');
    const celulas = within(primeira).getAllByRole('cell');
    expect(celulas[0]).toHaveAttribute('data-rotulo', 'Código');
    expect(celulas[1]).toHaveAttribute('data-rotulo', 'Descrição');
  });

  it('a coluna de ações (cabeçalho oculto) fica com rótulo vazio', () => {
    render(<DataTable columns={colunas} rows={linhas} rowKey="id" caption="Itens" />);
    const [, primeira] = screen.getAllByRole('row');
    expect(within(primeira).getAllByRole('cell')[2]).toHaveAttribute('data-rotulo', '');
  });

  it('uma linha nova depois de re-renderizar também recebe os rótulos', () => {
    const { rerender } = render(<DataTable columns={colunas} rows={linhas} rowKey="id" caption="Itens" />);
    rerender(
      <DataTable
        columns={colunas}
        rows={[...linhas, { id: 3, codigo: 'A-3', descricao: 'Arruela' }]}
        rowKey="id"
        caption="Itens"
      />,
    );
    const ultima = screen.getAllByRole('row')[3];
    expect(within(ultima).getAllByRole('cell')[1]).toHaveAttribute('data-rotulo', 'Descrição');
  });

  it('tabela vazia com estado vazio não gera rótulo no espaço reservado', () => {
    render(
      <DataTable columns={colunas} rows={[]} rowKey="id" caption="Itens" emptyState={<p>Nada aqui</p>} />,
    );
    const celula = screen.getByText('Nada aqui').closest('td');
    expect(celula).not.toHaveAttribute('data-rotulo');
  });

  it('clicar na célula abre a linha, mas clicar no botão dentro dela não', async () => {
    const aoClicar = vi.fn();
    render(<DataTable columns={colunas} rows={linhas} rowKey="id" caption="Itens" onRowClick={aoClicar} />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir A-1' }));
    expect(aoClicar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('Porca'));
    expect(aoClicar).toHaveBeenCalledTimes(1);
  });

  it('célula sem valor (traço) é marcada como vazia para sumir do cartão', () => {
    render(
      <DataTable
        columns={colunas}
        rows={[{ id: 1, codigo: 'A-1', descricao: '—' }]}
        rowKey="id"
        caption="Itens"
      />,
    );
    const [, linha] = screen.getAllByRole('row');
    const celulas = within(linha).getAllByRole('cell');
    expect(celulas[1]).toHaveAttribute('data-vazio', 'true');
    expect(celulas[0]).not.toHaveAttribute('data-vazio');
  });

  it('marca a tabela para o CSS dos cartões (app-cartoes)', () => {
    const { container } = render(<DataTable columns={colunas} rows={linhas} rowKey="id" caption="Itens" />);
    expect(container.querySelector('.brds-dt.app-cartoes')).not.toBeNull();
  });
});

describe('DataTable com tabela aninhada no detalhe da linha', () => {
  it('as linhas da tabela de fora seguem rotuladas com o detalhe aberto', () => {
    const interna = (
      <DataTable
        columns={[{ key: 'x', header: 'Interna' }]}
        rows={[{ id: 9, x: 'dentro' }]}
        rowKey="id"
        caption="Interna"
      />
    );
    const { rerender } = render(
      <DataTable
        columns={colunas}
        rows={[linhas[0]]}
        rowKey="id"
        caption="Fora"
        renderDetail={() => interna}
      />,
    );
    // Uma linha nova depois do detalhe aberto: antes do conserto, a soma dos cabeçalhos das duas tabelas travava o rótulo.
    rerender(
      <DataTable
        columns={colunas}
        rows={linhas}
        rowKey="id"
        caption="Fora"
        renderDetail={(linha: Linha) => (linha.id === 1 ? interna : null)}
      />,
    );
    const porta = screen.getByText('Porca').closest('tr') as HTMLElement;
    expect(within(porta).getAllByRole('cell')[1]).toHaveAttribute('data-rotulo', 'Descrição');
    const parafuso = screen.getByText('Parafuso').closest('tr') as HTMLElement;
    expect(within(parafuso).getAllByRole('cell')[0]).toHaveAttribute('data-rotulo', 'Código');
  });
});
