import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { LocaisPanel } from './LocaisPanel';

const api = vi.hoisted(() => ({
  localizacoesApi: { localizacoesControllerArvore: vi.fn() },
  localTiposApi: { localTiposControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const no = (
  id: number,
  nome: string,
  extra: Record<string, unknown> = {},
  filhos: unknown[] = [],
) => ({
  id,
  nome,
  ativo: true,
  usos: { itens: 0, movimentacoes: 0 },
  codigo: `END-${id}`,
  descricao: null,
  sistema: false,
  paiId: null,
  tipoId: null,
  tipoNome: null,
  caminho: nome,
  temFilhosAtivos: filhos.length > 0,
  filhos,
  ...extra,
});

const renderPainel = (perfil: Perfil) =>
  renderWithProviders(<LocaisPanel />, { usuario: makeLogado({ perfil }) });

const qr = (codigo: string) => ({ name: `QR END:${codigo}` });

describe('Locais: etiquetas QR', () => {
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
    api.localTiposApi.localTiposControllerFindAll.mockResolvedValue({
      itens: [],
    });
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({
      itens: [
        no(1, 'Armário A', {}, [
          no(2, 'Gaveta 3', { paiId: 1, caminho: 'Armário A > Gaveta 3' }),
          no(4, 'Gaveta 4', { paiId: 1 }),
        ]),
        no(3, 'Recebimento', { sistema: true }),
      ],
    });
  });

  it('o botão Etiqueta abre a janela só com a etiqueta daquele local', async () => {
    const user = userEvent.setup();
    renderPainel(Perfil.Admin);
    await user.click(
      await screen.findByRole('button', { name: 'Expandir Armário A' }),
    );

    await user.click(
      await screen.findByRole('button', { name: 'Etiqueta de Gaveta 3' }),
    );

    expect(await screen.findByRole('img', qr('END-2'))).toBeInTheDocument();
    expect(screen.queryByRole('img', qr('END-1'))).not.toBeInTheDocument();
  });

  it('o local com outros dentro oferece as etiquetas do grupo (ele e tudo o que há dentro)', async () => {
    const user = userEvent.setup();
    renderPainel(Perfil.Admin);

    await user.click(
      await screen.findByRole('button', {
        name: 'Etiquetas de Armário A e do que há dentro',
      }),
    );

    for (const codigo of ['END-1', 'END-2', 'END-4'])
      expect(await screen.findByRole('img', qr(codigo))).toBeInTheDocument();
    expect(screen.queryByRole('img', qr('END-3'))).not.toBeInTheDocument();
    // Local sem nada dentro não tem o botão do grupo.
    expect(
      screen.queryByRole('button', {
        name: 'Etiquetas de Gaveta 3 e do que há dentro',
      }),
    ).not.toBeInTheDocument();
  });

  it('fechar a janela volta para a árvore', async () => {
    const user = userEvent.setup();
    renderPainel(Perfil.Admin);
    await user.click(
      await screen.findByRole('button', { name: 'Expandir Armário A' }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Etiqueta de Gaveta 3' }),
    );
    await screen.findByRole('img', qr('END-2'));

    await user.click(screen.getByRole('button', { name: 'Fechar' }));

    expect(screen.queryByRole('img', qr('END-2'))).not.toBeInTheDocument();
  });

  it('o Visualizador também imprime etiqueta, inclusive de local de sistema (sem as ações de edição)', async () => {
    renderPainel(Perfil.Visualizador);

    expect(
      await screen.findByRole('button', { name: 'Etiqueta de Recebimento' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Editar Armário A' }),
    ).not.toBeInTheDocument();
  });
});
