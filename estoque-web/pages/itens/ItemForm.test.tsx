import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError, makeItem } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ItemForm } from './ItemForm';

const api = vi.hoisted(() => ({
  itensApi: {
    itensControllerFindById: vi.fn(),
    itensControllerCreate: vi.fn(),
    itensControllerUpdate: vi.fn(),
    itensArquivosControllerEnviarImagem: vi.fn(),
    itensArquivosControllerEnviarManual: vi.fn(),
    itensArquivosControllerRemoverImagem: vi.fn(),
    itensArquivosControllerRemoverManual: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  unidadesApi: {
    unidadesControllerFindAll: vi.fn(),
    unidadesControllerCreate: vi.fn(),
  },
  fabricantesApi: {
    fabricantesControllerFindAll: vi.fn(),
    fabricantesControllerCreate: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

function Where() {
  const { pathname, state } = useLocation();
  return (
    <output aria-label="local">
      {pathname}
      {/* Messages never travel in the router state (they would come back on Back). */}
      {state ? ' +state' : ''}
    </output>
  );
}

const renderForm = (route: string) =>
  renderWithProviders(
    <>
      <Routes>
        <Route path="/itens/novo" element={<ItemForm />} />
        <Route path="/itens/:id/editar" element={<ItemForm />} />
        <Route path="*" element={<span>lista</span>} />
      </Routes>
      <Where />
    </>,
    { route },
  );

const local = () => screen.getByLabelText('local').textContent;

const arquivo = (nome: string, tipo: string, bytes = 10) =>
  new File([new Uint8Array(bytes)], nome, { type: tipo });

const preencherObrigatorios = async (
  user: ReturnType<typeof userEvent.setup>,
) => {
  await user.type(screen.getByLabelText(/^Código/), 'RES-10K');
  await user.type(screen.getByLabelText(/^Descrição/), 'Resistor');
  await user.click(screen.getByRole('combobox', { name: /^Unidade/ }));
  await user.click(await screen.findByRole('option', { name: 'UN' }));
  await user.click(screen.getByRole('combobox', { name: /^Categoria/ }));
  await user.click(await screen.findByRole('option', { name: 'Eletrônica' }));
};

describe('Cadastro do item: nota fiscal, imagem e manual', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:previa');
    URL.revokeObjectURL = vi.fn();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'Eletrônica',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'UN',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
      {
        id: 2,
        nome: 'CX',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'Omron',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.itensApi.itensControllerCreate.mockResolvedValue(makeItem({ id: 101 }));
    api.itensApi.itensControllerUpdate.mockResolvedValue(makeItem());
  });

  describe('nota fiscal', () => {
    it('is optional and goes with the item on create', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await preencherObrigatorios(user);
      await user.type(screen.getByLabelText('Nota fiscal'), '000123');
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(api.itensApi.itensControllerCreate).toHaveBeenCalledWith({
          createItemDto: expect.objectContaining({ notaFiscal: '000123' }),
        }),
      );
    });

    it('is left out when empty, and the old items load with an empty field', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await preencherObrigatorios(user);
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(
          api.itensApi.itensControllerCreate.mock.calls[0][0].createItemDto
            .notaFiscal,
        ).toBeUndefined(),
      );
    });

    it('is loaded on edit, can be changed and cleared (sent as null)', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ notaFiscal: '777' }),
      );
      renderForm('/itens/1/editar');
      const campo = await screen.findByLabelText('Nota fiscal');
      expect(campo).toHaveValue('777');

      await user.clear(campo);
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(api.itensApi.itensControllerUpdate).toHaveBeenCalledWith({
          id: 1,
          updateItemDto: expect.objectContaining({ notaFiscal: null }),
        }),
      );
    });
  });

  describe('imagem', () => {
    it('previews the chosen picture, with replace and remove options', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');
      const campo = screen.getByLabelText('Arquivo: Imagem');

      await user.upload(campo, arquivo('foto.png', 'image/png'));

      expect(
        await screen.findByAltText('Pré-visualização da imagem'),
      ).toHaveAttribute('src', 'blob:previa');
      expect(screen.getByText('foto.png')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Trocar imagem' }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Remover imagem' }),
      ).toBeInTheDocument();
    });

    it.each([
      ['foto.jpg', 'image/jpeg'],
      ['foto.png', 'image/png'],
      ['foto.webp', 'image/webp'],
    ])('accepts %s', async (nome, tipo) => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.upload(
        screen.getByLabelText('Arquivo: Imagem'),
        arquivo(nome, tipo),
      );

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText(nome)).toBeInTheDocument();
    });

    it('refuses other formats, saying so, and does not select them', async () => {
      const user = userEvent.setup({ applyAccept: false });
      renderForm('/itens/novo');

      await user.upload(
        screen.getByLabelText('Arquivo: Imagem'),
        arquivo('animacao.gif', 'image/gif'),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Formato não aceito. Envie uma imagem JPG, PNG ou WebP.',
      );
      expect(screen.queryByText('animacao.gif')).not.toBeInTheDocument();
    });

    it('refuses a picture above 5 MB', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.upload(
        screen.getByLabelText('Arquivo: Imagem'),
        arquivo('grande.png', 'image/png', 5 * 1024 * 1024 + 1),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'A imagem passa do limite de 5 MB.',
      );
    });

    it('on create, sends the picture right after the item is saved', async () => {
      const user = userEvent.setup();
      const png = arquivo('foto.png', 'image/png');
      api.itensApi.itensArquivosControllerEnviarImagem.mockResolvedValue(
        makeItem(),
      );
      renderForm('/itens/novo');
      await preencherObrigatorios(user);
      await user.upload(screen.getByLabelText('Arquivo: Imagem'), png);

      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(
          api.itensApi.itensArquivosControllerEnviarImagem,
        ).toHaveBeenCalledWith({
          id: 101,
          arquivo: png,
        }),
      );
      await waitFor(() => expect(local()).toBe('/itens'));
    });

    it('on edit, shows the current picture, and "Remover" deletes it when saved (and can be undone)', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({
          temImagem: true,
          imagemNome: 'atual.png',
          imagemAtualizadaEm: new Date('2026-10-01'),
        }),
      );
      api.itensApi.itensArquivosControllerRemoverImagem.mockResolvedValue(
        makeItem(),
      );
      renderForm('/itens/1/editar');
      expect(await screen.findByText('atual.png')).toBeInTheDocument();
      expect(screen.getByAltText('Pré-visualização da imagem')).toHaveAttribute(
        'src',
        expect.stringContaining('/v1/itens/1/imagem?v='),
      );

      await user.click(screen.getByRole('button', { name: 'Remover imagem' }));
      expect(screen.getByText('Será removido ao salvar.')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Desfazer' }));
      expect(screen.getByText('atual.png')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Remover imagem' }));
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(
          api.itensApi.itensArquivosControllerRemoverImagem,
        ).toHaveBeenCalledWith({
          id: 1,
        }),
      );
    });

    it('does not touch the files when nothing was changed', async () => {
      const user = userEvent.setup();
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({
          temImagem: true,
          imagemNome: 'atual.png',
          temManual: true,
          manualNome: 'm.pdf',
        }),
      );
      renderForm('/itens/1/editar');
      await screen.findByText('atual.png');

      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(api.itensApi.itensControllerUpdate).toHaveBeenCalled(),
      );
      expect(
        api.itensApi.itensArquivosControllerEnviarImagem,
      ).not.toHaveBeenCalled();
      expect(
        api.itensApi.itensArquivosControllerRemoverImagem,
      ).not.toHaveBeenCalled();
      expect(
        api.itensApi.itensArquivosControllerEnviarManual,
      ).not.toHaveBeenCalled();
      expect(
        api.itensApi.itensArquivosControllerRemoverManual,
      ).not.toHaveBeenCalled();
    });
  });

  describe('manual (PDF)', () => {
    it('accepts only PDF and says so otherwise', async () => {
      const user = userEvent.setup({ applyAccept: false });
      renderForm('/itens/novo');
      const campo = screen.getByLabelText('Arquivo: Manual (PDF)');

      await user.upload(campo, arquivo('foto.png', 'image/png'));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Formato não aceito. Envie um arquivo PDF.',
      );

      await user.upload(campo, arquivo('manual.pdf', 'application/pdf'));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('manual.pdf')).toBeInTheDocument();
    });

    it('refuses a PDF above 20 MB', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.upload(
        screen.getByLabelText('Arquivo: Manual (PDF)'),
        arquivo('grande.pdf', 'application/pdf', 20 * 1024 * 1024 + 1),
      );

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'O manual passa do limite de 20 MB.',
      );
    });

    it('replaces the current manual on save', async () => {
      const user = userEvent.setup();
      const novo = arquivo('novo.pdf', 'application/pdf');
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ temManual: true, manualNome: 'antigo.pdf' }),
      );
      api.itensApi.itensArquivosControllerEnviarManual.mockResolvedValue(
        makeItem(),
      );
      renderForm('/itens/1/editar');
      expect(await screen.findByText('antigo.pdf')).toBeInTheDocument();

      await user.upload(screen.getByLabelText('Arquivo: Manual (PDF)'), novo);
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() =>
        expect(
          api.itensApi.itensArquivosControllerEnviarManual,
        ).toHaveBeenCalledWith({
          id: 1,
          arquivo: novo,
        }),
      );
    });
  });

  describe('quando o servidor recusa o arquivo', () => {
    it('keeps the saved item, explains the problem and leaves on the edit screen to try again', async () => {
      const user = userEvent.setup();
      api.itensApi.itensArquivosControllerEnviarImagem.mockRejectedValue(
        httpError(415, {
          statusCode: 415,
          error: 'TIPO_NAO_PERMITIDO',
          message: 'Formato não aceito. Envie uma imagem JPG, PNG ou WebP.',
        }),
      );
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ id: 101 }),
      );
      renderForm('/itens/novo');
      await preencherObrigatorios(user);
      await user.upload(
        screen.getByLabelText('Arquivo: Imagem'),
        arquivo('foto.png', 'image/png'),
      );

      await user.click(screen.getByRole('button', { name: 'Salvar item' }));

      await waitFor(() => expect(local()).toBe('/itens/101/editar'));
      expect(
        await screen.findByText(
          /O item foi salvo, mas houve um problema com o arquivo/,
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/Formato não aceito/)).toBeInTheDocument();
    });

    it('keeps the file warning on screen until it is closed (it is not a success message)', async () => {
      const user = userEvent.setup();
      api.itensApi.itensArquivosControllerEnviarImagem.mockRejectedValue(
        httpError(415, {
          statusCode: 415,
          error: 'TIPO_NAO_PERMITIDO',
          message: 'Formato não aceito. Envie uma imagem JPG, PNG ou WebP.',
        }),
      );
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ id: 101 }),
      );
      renderForm('/itens/novo');
      await preencherObrigatorios(user);
      await user.upload(
        screen.getByLabelText('Arquivo: Imagem'),
        arquivo('foto.png', 'image/png'),
      );
      await user.click(screen.getByRole('button', { name: 'Salvar item' }));
      await screen.findByText(/O item foi salvo, mas houve um problema/);

      await new Promise(resolve => setTimeout(resolve, 5500));
      expect(
        screen.getByText(/O item foi salvo, mas houve um problema/),
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Dispensar aviso' }));
      expect(
        screen.queryByText(/O item foi salvo, mas houve um problema/),
      ).not.toBeInTheDocument();
    }, 15000);
  });
});

describe('Cadastro do item: unidade, fabricante e valor unitário', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'Eletrônica',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'UN',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
      {
        id: 2,
        nome: 'CX',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
      {
        id: 3,
        nome: 'Caixa grande',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'Omron',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
      {
        id: 2,
        nome: 'Siemens',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      },
    ]);
    api.itensApi.itensControllerCreate.mockResolvedValue(makeItem({ id: 101 }));
    api.itensApi.itensControllerUpdate.mockResolvedValue(makeItem());
  });

  const salvar = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: 'Salvar item' }));

  const dtoCriado = () =>
    api.itensApi.itensControllerCreate.mock.calls[0][0].createItemDto;

  describe('unidade', () => {
    it('filters the options as you type', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.type(screen.getByRole('combobox', { name: /^Unidade/ }), 'ca');

      expect(
        await screen.findByRole('option', { name: /Caixa grande/ }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('option', { name: 'UN' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('option', { name: 'CX' }),
      ).not.toBeInTheDocument();
    });

    it('offers to register what does not exist, saves it in the cadastro and selects it', async () => {
      api.unidadesApi.unidadesControllerCreate.mockResolvedValue({
        id: 9,
        nome: 'PCT',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      });
      const user = userEvent.setup();
      renderForm('/itens/novo');
      await user.type(screen.getByLabelText(/^Código/), 'X-1');
      await user.type(screen.getByLabelText(/^Descrição/), 'Parafuso');
      await user.click(screen.getByRole('combobox', { name: /^Categoria/ }));
      await user.click(
        await screen.findByRole('option', { name: 'Eletrônica' }),
      );

      await user.type(
        screen.getByRole('combobox', { name: /^Unidade/ }),
        'PCT',
      );
      await user.click(
        await screen.findByRole('option', { name: /Criar “PCT”/ }),
      );
      // Nothing is saved before the confirmation.
      expect(api.unidadesApi.unidadesControllerCreate).not.toHaveBeenCalled();
      await user.click(await screen.findByRole('button', { name: 'Criar' }));

      await waitFor(() =>
        expect(api.unidadesApi.unidadesControllerCreate).toHaveBeenCalledWith({
          createUnidadeDto: { nome: 'PCT' },
        }),
      );
      expect(screen.getByRole('combobox', { name: /^Unidade/ })).toHaveValue(
        'PCT',
      );
      await salvar(user);
      await waitFor(() =>
        expect(dtoCriado()).toMatchObject({ unidade: 'PCT' }),
      );
    });

    it('works with the keyboard: arrows and Enter choose an option', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      const campo = screen.getByRole('combobox', { name: /^Unidade/ });
      await user.click(campo);
      await screen.findByRole('option', { name: 'UN' });
      await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');

      expect(campo).toHaveValue('CX');
    });

    it('keeps showing a legacy unit that is not in the cadastro (inactive or typed before)', async () => {
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ unidade: 'KGF', fabricante: 'Marca Antiga' }),
      );
      renderForm('/itens/1/editar');

      expect(await screen.findByDisplayValue('KGF')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Marca Antiga')).toBeInTheDocument();
    });
  });

  describe('fabricante', () => {
    it('selects an existing one, and registers a new one on the spot', async () => {
      api.fabricantesApi.fabricantesControllerCreate.mockResolvedValue({
        id: 9,
        nome: 'Festo',
        ativo: true,
        usos: { itens: 0, movimentacoes: 0 },
      });
      const user = userEvent.setup();
      renderForm('/itens/novo');

      await user.type(
        screen.getByRole('combobox', { name: 'Fornecedor' }),
        'fes',
      );
      await user.click(
        await screen.findByRole('option', { name: /Criar “fes”/ }),
      );
      await user.click(await screen.findByRole('button', { name: 'Criar' }));

      await waitFor(() =>
        expect(
          api.fabricantesApi.fabricantesControllerCreate,
        ).toHaveBeenCalledWith({
          createFabricanteDto: { nome: 'fes' },
        }),
      );
    });
  });

  describe('valor unitário', () => {
    const preencher = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.type(screen.getByLabelText(/^Código/), 'X-1');
      await user.type(screen.getByLabelText(/^Descrição/), 'Parafuso');
      await user.click(screen.getByRole('combobox', { name: /^Categoria/ }));
      await user.click(
        await screen.findByRole('option', { name: 'Eletrônica' }),
      );
      await user.click(screen.getByRole('combobox', { name: /^Unidade/ }));
      await user.click(await screen.findByRole('option', { name: 'UN' }));
    };

    it('sends the amount in reais as a number, accepting the comma', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');
      await preencher(user);

      await user.type(screen.getByLabelText(/^Valor unitário/), '12,5');
      await salvar(user);

      await waitFor(() =>
        expect(dtoCriado()).toMatchObject({ valorUnitario: 12.5 }),
      );
    });

    it('shows the typed amount with two decimal places when leaving the field', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');

      const campo = screen.getByLabelText(/^Valor unitário/);
      await user.type(campo, '12,5');
      await user.tab();

      expect(campo).toHaveValue('12,50');
    });

    it('is optional: an empty field sends no value at all', async () => {
      const user = userEvent.setup();
      renderForm('/itens/novo');
      await preencher(user);

      await salvar(user);

      await waitFor(() =>
        expect(api.itensApi.itensControllerCreate).toHaveBeenCalled(),
      );
      expect(dtoCriado().valorUnitario).toBeUndefined();
    });

    // What cannot be part of an amount is dropped as it is typed (the server still validates it).
    it.each([
      ['-5', '5'],
      ['12,345', '12,345'],
      ['abc', ''],
      ['1.234,50', '1.234,50'],
    ])(
      'keeps what was typed, without rewriting it, while typing %s: %s',
      async (texto, ficou) => {
        const user = userEvent.setup();
        renderForm('/itens/novo');

        await user.type(screen.getByLabelText(/^Valor unitário/), texto);

        expect(screen.getByLabelText(/^Valor unitário/)).toHaveValue(ficou);
      },
    );

    it('on edit loads the saved amount formatted and shows the calculated total, which cannot be typed', async () => {
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ valorUnitario: 12.5, valorTotal: 37.5, quantidade: 3 }),
      );
      renderForm('/itens/1/editar');

      expect(await screen.findByDisplayValue('12,50')).toBeInTheDocument();
      expect(screen.getByText('R$ 37,50')).toBeInTheDocument();
      expect(
        screen.queryByRole('textbox', { name: /Valor total/ }),
      ).not.toBeInTheDocument();
    });

    it('on edit, clearing the field sends null so the amount is removed', async () => {
      api.itensApi.itensControllerFindById.mockResolvedValue(
        makeItem({ valorUnitario: 12.5, valorTotal: 37.5 }),
      );
      const user = userEvent.setup();
      renderForm('/itens/1/editar');

      await user.clear(await screen.findByDisplayValue('12,50'));
      await salvar(user);

      await waitFor(() =>
        expect(api.itensApi.itensControllerUpdate).toHaveBeenCalledWith({
          id: 1,
          updateItemDto: expect.objectContaining({ valorUnitario: null }),
        }),
      );
    });

    it('shows "—" for the total of an item without a unit price', async () => {
      api.itensApi.itensControllerFindById.mockResolvedValue(makeItem());
      renderForm('/itens/1/editar');

      expect(
        await screen.findByLabelText(
          'Valor total em estoque: sem valor unitário',
        ),
      ).toBeInTheDocument();
    });
  });
});
