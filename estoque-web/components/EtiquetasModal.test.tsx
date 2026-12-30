import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeItem } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { EtiquetasModal } from './EtiquetasModal';

const api = vi.hoisted(() => ({
  itensApi: { itensControllerFindById: vi.fn() },
  localizacoesApi: { localizacoesControllerArvore: vi.fn() },
}));
vi.mock('../api/client', () => api);

const no = (
  id: number,
  nome: string,
  caminho: string,
  filhos: unknown[] = [],
) => ({
  id,
  nome,
  caminho,
  codigo: `END-${id}`,
  ativo: true,
  sistema: false,
  paiId: null,
  tipoId: null,
  tipoNome: null,
  descricao: null,
  usos: { itens: 0, movimentacoes: 0 },
  filhos,
});

const renderModal = (
  tipo: 'local' | 'item',
  ids: number[],
  onFechar = vi.fn(),
) => {
  renderWithProviders(
    <EtiquetasModal tipo={tipo} ids={ids} onFechar={onFechar} />,
  );
  return onFechar;
};

describe('Janela de etiquetas QR', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  });

  beforeEach(() => {
    vi.resetAllMocks();
    window.print = vi.fn();
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({
      itens: [
        no(1, 'Armário A', 'Armário A', [
          no(2, 'Gaveta 3', 'Armário A > Gaveta 3'),
        ]),
      ],
    });
    api.itensApi.itensControllerFindById.mockImplementation(
      ({ id }: { id: number }) =>
        Promise.resolve(
          makeItem({ id, codigo: `COD-${id}`, descricao: `Item número ${id}` }),
        ),
    );
  });

  it('local: uma etiqueta por local, com o QR END:<código>, o caminho e o código', async () => {
    renderModal('local', [1, 2]);

    const folha = await screen.findByRole('region', { name: 'Folha 1' });
    expect(within(folha).getByText('Armário A > Gaveta 3')).toBeInTheDocument();
    expect(within(folha).getByText('END-2')).toBeInTheDocument();
    expect(
      within(folha).getByRole('img', { name: 'QR END:END-2' }),
    ).toBeInTheDocument();
    expect(
      within(folha).getByRole('img', { name: 'QR END:END-1' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/2 etiquetas em 1 folha/),
    ).toBeInTheDocument();
  });

  it('item: o QR é ITM:<id>, com a descrição e o código do item', async () => {
    renderModal('item', [7]);

    expect(
      await screen.findByRole('img', { name: 'QR ITM:7' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Item número 7')).toBeInTheDocument();
    expect(screen.getByText('COD-7')).toBeInTheDocument();
  });

  it('o QR é desenhado com módulos (um caminho no SVG), sem HTML injetado', async () => {
    renderModal('item', [7]);

    const qr = await screen.findByRole('img', { name: 'QR ITM:7' });
    expect(qr.tagName.toLowerCase()).toBe('svg');
    expect(qr.querySelector('path')?.getAttribute('d')?.length).toBeGreaterThan(
      50,
    );
  });

  it('abre como janela sobre a tela (no <body>), com Imprimir e Fechar', async () => {
    const user = userEvent.setup();
    const onFechar = renderModal('item', [7]);
    await screen.findByRole('img', { name: 'QR ITM:7' });

    expect(
      screen.getByRole('dialog', { name: 'Etiquetas de itens' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(window.print).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  it('mais de 21 etiquetas viram mais de uma folha', async () => {
    renderModal(
      'item',
      Array.from({ length: 25 }, (_, i) => i + 1),
    );

    expect(
      await screen.findByRole('region', { name: 'Folha 2' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/25 etiquetas em 2 folhas/),
    ).toBeInTheDocument();
  });

  it('avisa quando um local pedido não existe mais', async () => {
    renderModal('local', [1, 99]);

    expect(
      await screen.findByText(/1 etiqueta não foi gerada/),
    ).toBeInTheDocument();
  });
});
