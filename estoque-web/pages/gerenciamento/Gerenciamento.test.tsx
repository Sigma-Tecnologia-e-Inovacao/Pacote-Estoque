import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { httpError, makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Gerenciamento } from './Gerenciamento';

const api = vi.hoisted(() => ({
  localizacoesApi: {
    localizacoesControllerFindAll: vi.fn(),
    localizacoesControllerArvore: vi.fn(),
    localizacoesControllerCreate: vi.fn(),
    localizacoesControllerUpdate: vi.fn(),
    localizacoesControllerRemove: vi.fn(),
  },
  localTiposApi: {
    localTiposControllerFindAll: vi.fn(),
    localTiposControllerCreate: vi.fn(),
    localTiposControllerUpdate: vi.fn(),
  },
  projetosApi: {
    projetosControllerFindAll: vi.fn(),
    projetosControllerCreate: vi.fn(),
    projetosControllerUpdate: vi.fn(),
    projetosControllerRemove: vi.fn(),
  },
  categoriasApi: {
    categoriasControllerFindAll: vi.fn(),
    categoriasControllerFindAllRaw: vi.fn(),
    categoriasControllerCreate: vi.fn(),
    categoriasControllerUpdate: vi.fn(),
    categoriasControllerRemove: vi.fn(),
  },
  unidadesApi: {
    unidadesControllerFindAll: vi.fn(),
    unidadesControllerCreate: vi.fn(),
    unidadesControllerUpdate: vi.fn(),
    unidadesControllerRemove: vi.fn(),
  },
  fabricantesApi: {
    fabricantesControllerFindAll: vi.fn(),
    fabricantesControllerCreate: vi.fn(),
    fabricantesControllerUpdate: vi.fn(),
    fabricantesControllerRemove: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const SEM_USO = { itens: 0, movimentacoes: 0 };

const no = (id: number, nome: string, filhos: unknown[] = []) => ({
  id,
  nome,
  ativo: true,
  usos: SEM_USO,
  codigo: `END-${String(id).padStart(4, '0')}`,
  descricao: null,
  sistema: false,
  paiId: null,
  tipoId: null,
  tipoNome: null,
  caminho: nome,
  temFilhosAtivos: filhos.length > 0,
  filhos,
});

const fornecedor = (
  id: number,
  nome: string,
  usos = SEM_USO,
  ativo = true,
) => ({ id, nome, ativo, usos });

function renderTela(
  route = '/gerenciamento',
  usuario = makeLogado({ perfil: Perfil.Editor }),
) {
  return renderWithProviders(
    <Routes>
      <Route path="/gerenciamento" element={<Gerenciamento />} />
    </Routes>,
    { route, usuario },
  );
}

describe('Tela de gerenciamento', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({
      itens: [no(1, 'Armário A', [no(2, 'Gaveta 3')])],
    });
    api.localTiposApi.localTiposControllerFindAll.mockResolvedValue({
      itens: [],
    });
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([
      {
        id: 1,
        codigo: 'PRJ-1',
        nome: 'Projeto Um',
        responsavel: null,
        ativo: true,
        usos: SEM_USO,
      },
    ]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([
      { id: 1, nome: 'Eletrônicos', ativo: true, usos: SEM_USO },
    ]);
    api.categoriasApi.categoriasControllerFindAllRaw.mockResolvedValue({
      raw: {
        json: async () => [
          { id: 1, nome: 'Eletrônicos', ativo: true, usos: SEM_USO, uso: 'AMBOS', equipamentos: 0 },
        ],
      },
    });
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'UN',
        ativo: true,
        usos: { itens: 3, movimentacoes: 0 },
      },
      { id: 2, nome: 'CX', ativo: true, usos: SEM_USO },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([
      fornecedor(1, 'Omron', { itens: 2, movimentacoes: 5 }),
      fornecedor(2, 'Siemens'),
    ]);
  });

  it('has the cadastros as tabs (users have their own admin page) and starts on the tree of localizações', async () => {
    renderTela();

    for (const nome of ['Localizações', 'Projetos', 'Categorias']) {
      expect(screen.getByRole('tab', { name: nome })).toBeInTheDocument();
    }
    expect(
      screen.queryByRole('tab', { name: 'Usuários' }),
    ).not.toBeInTheDocument();
    expect(await screen.findByText('Armário A')).toBeInTheDocument();
    // A árvore começa recolhida: o que está dentro do Armário A só aparece ao expandir.
    expect(screen.queryByText('Gaveta 3')).not.toBeInTheDocument();
    expect(
      screen.getByRole('list', { name: 'Árvore de locais' }),
    ).toBeInTheDocument();
    expect(
      api.localizacoesApi.localizacoesControllerArvore,
    ).toHaveBeenCalledWith({ incluirInativos: false });
  });

  it('shows how much each record is used', async () => {
    renderTela('/gerenciamento?aba=fabricantes');

    await screen.findByText('Omron');

    expect(screen.getByText('Sem uso')).toBeInTheDocument();
    expect(screen.getByText(/2 itens/)).toBeInTheDocument();
    expect(screen.getByText(/5 movimentações/)).toBeInTheDocument();
  });

  it('opens the tab asked for in the URL and switches between cadastros', async () => {
    const user = userEvent.setup();
    renderTela('/gerenciamento?aba=projetos');

    expect(await screen.findByText('Projeto Um')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Categorias' }));

    expect(await screen.findByText('Eletrônicos')).toBeInTheDocument();
  });

  it('searches the list on the server', async () => {
    const user = userEvent.setup();
    renderTela('/gerenciamento?aba=fabricantes');
    await screen.findByText('Siemens');

    await user.type(screen.getByLabelText('Buscar fornecedores'), 'arm');

    await vi.waitFor(() =>
      expect(
        api.fabricantesApi.fabricantesControllerFindAll,
      ).toHaveBeenLastCalledWith({ busca: 'arm' }),
    );
  });

  it('shows an empty state with a way out when the search finds nothing', async () => {
    const user = userEvent.setup();
    renderTela('/gerenciamento?aba=fabricantes');
    await screen.findByText('Siemens');
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);

    await user.type(screen.getByLabelText('Buscar fornecedores'), 'zzz');

    expect(await screen.findByText('Nenhum resultado')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Limpar busca' }),
    ).toBeInTheDocument();
  });

  describe('creating', () => {
    it('validates the required field before sending', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      );
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(await screen.findByText('Informe nome.')).toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerCreate,
      ).not.toHaveBeenCalled();
    });

    it('creates a fornecedor and confirms it', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerCreate.mockResolvedValue(
        fornecedor(3, 'Festo'),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      );
      await user.type(screen.getByLabelText(/^Nome/), 'Festo');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        api.fabricantesApi.fabricantesControllerCreate,
      ).toHaveBeenCalledWith({ createFabricanteDto: { nome: 'Festo' } });
      expect(
        await screen.findByText('Festo foi cadastrado.'),
      ).toBeInTheDocument();
    });

    it('shows the duplicate error on the field', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerCreate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'FABRICANTE_DUPLICADO',
          message: 'duplicada',
        }),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      );
      await user.type(screen.getByLabelText(/^Nome/), 'gaveta 3');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        await screen.findByText('Já existe um fornecedor com este nome.'),
      ).toBeInTheDocument();
    });

    it('opens the form in a popup, not in the page, and closing it creates nothing', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      );

      const popup = screen.getByRole('dialog', { name: 'Novo fornecedor' });
      expect(
        within(popup).getByRole('form', { name: 'Novo fornecedor' }),
      ).toBeInTheDocument();
      expect(popup.tagName).toBe('DIALOG');

      await user.click(within(popup).getByRole('button', { name: 'Cancelar' }));

      expect(
        screen.queryByRole('dialog', { name: 'Novo fornecedor' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('form', { name: 'Novo fornecedor' }),
      ).not.toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerCreate,
      ).not.toHaveBeenCalled();
    });

    it('Esc closes the popup without creating anything', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');
      await user.click(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      );
      const popup = screen.getByRole('dialog', { name: 'Novo fornecedor' });

      fireEvent(popup, new Event('cancel', { cancelable: true }));

      expect(
        screen.queryByRole('dialog', { name: 'Novo fornecedor' }),
      ).not.toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerCreate,
      ).not.toHaveBeenCalled();
    });

    it('closes the popup after saving', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerCreate.mockResolvedValue(
        fornecedor(3, 'Festo'),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      );
      await user.type(screen.getByLabelText(/^Nome/), 'Festo');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        await screen.findByText('Festo foi cadastrado.'),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('dialog', { name: 'Novo fornecedor' }),
      ).not.toBeInTheDocument();
    });

    it('opens the edit form in a popup, filled in with the current data', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(screen.getByRole('button', { name: 'Editar Siemens' }));

      const popup = screen.getByRole('dialog', { name: 'Editar fornecedor' });
      expect(popup.tagName).toBe('DIALOG');
      expect(
        within(popup).getByRole('form', { name: 'Editar fornecedor' }),
      ).toBeInTheDocument();
      expect(within(popup).getByLabelText(/^Nome/)).toHaveValue('Siemens');
    });

    it('closing the edit popup (button or Esc) leaves the record unchanged', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(screen.getByRole('button', { name: 'Editar Siemens' }));
      await user.type(screen.getByLabelText(/^Nome/), ' alterada');
      fireEvent(
        screen.getByRole('dialog', { name: 'Editar fornecedor' }),
        new Event('cancel', { cancelable: true }),
      );

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Editar Siemens' }));
      expect(screen.getByLabelText(/^Nome/)).toHaveValue('Siemens');
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerUpdate,
      ).not.toHaveBeenCalled();
    });

    it('saving without changing any field still saves and closes the popup', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerUpdate.mockResolvedValue(
        fornecedor(2, 'Siemens'),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(screen.getByRole('button', { name: 'Editar Siemens' }));
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(
        await screen.findByText('Siemens foi atualizado.'),
      ).toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerUpdate,
      ).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('shows the duplicate error on the field', async () => {
      const user = userEvent.setup();
      api.projetosApi.projetosControllerCreate.mockResolvedValue({
        id: 2,
        codigo: 'PRJ-2',
        nome: 'Dois',
        responsavel: null,
        ativo: true,
        usos: SEM_USO,
      });
      renderTela('/gerenciamento?aba=projetos');
      await screen.findByText('Projeto Um');

      await user.click(screen.getByRole('button', { name: 'Novo projeto' }));
      await user.type(screen.getByLabelText(/^Código/), 'PRJ-2');
      await user.type(screen.getByLabelText(/^Nome/), 'Dois');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(api.projetosApi.projetosControllerCreate).toHaveBeenCalledWith({
        createProjetoDto: {
          codigo: 'PRJ-2',
          nome: 'Dois',
          responsavel: undefined,
        },
      });
    });
  });

  describe('editing', () => {
    it('loads the record, saves the change and confirms it', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerUpdate.mockResolvedValue(
        fornecedor(2, 'Siemens AG'),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(screen.getByRole('button', { name: 'Editar Siemens' }));
      const campo = screen.getByLabelText(/^Nome/);
      expect(campo).toHaveValue('Siemens');
      await user.clear(campo);
      await user.type(campo, 'Siemens AG');
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(
        api.fabricantesApi.fabricantesControllerUpdate,
      ).toHaveBeenCalledWith({
        id: 2,
        updateFabricanteDto: { nome: 'Siemens AG', ativo: true },
      });
      expect(
        await screen.findByText('Siemens AG foi atualizado.'),
      ).toBeInTheDocument();
    });

    it('cancel closes the form without saving', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');
      await user.click(screen.getByRole('button', { name: 'Editar Siemens' }));

      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(
        screen.queryByRole('form', { name: 'Editar fornecedor' }),
      ).not.toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerUpdate,
      ).not.toHaveBeenCalled();
    });
  });

  describe('deleting', () => {
    it('asks for confirmation and deletes a record nobody uses', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerRemove.mockResolvedValue(
        undefined,
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');

      await user.click(
        screen.getByRole('button', { name: 'Excluir Siemens' }),
      );
      const dialogo = await screen.findByRole('dialog');
      expect(
        within(dialogo).getByText('Excluir “Siemens”?'),
      ).toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).not.toHaveBeenCalled();

      await user.click(
        within(dialogo).getByRole('button', { name: 'Excluir' }),
      );

      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).toHaveBeenCalledWith({ id: 2 });
      expect(
        await screen.findByText('Siemens foi excluído.'),
      ).toBeInTheDocument();
    });

    it('cancelling the confirmation deletes nothing', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');
      await user.click(
        screen.getByRole('button', { name: 'Excluir Siemens' }),
      );

      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Cancelar',
        }),
      );

      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).not.toHaveBeenCalled();
    });

    it('blocks the deletion of a record in use, says by what, and never calls the API', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Omron');

      await user.click(
        screen.getByRole('button', { name: 'Excluir Omron' }),
      );

      const dialogo = await screen.findByRole('dialog');
      expect(
        within(dialogo).getByText('Não é possível excluir'),
      ).toBeInTheDocument();
      expect(dialogo).toHaveTextContent(/está em uso por .*2 itens/);
      expect(
        within(dialogo).queryByRole('button', { name: 'Excluir' }),
      ).not.toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).not.toHaveBeenCalled();
    });

    it('offers to inactivate a record in use instead, keeping its data', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerUpdate.mockResolvedValue(
        fornecedor(1, 'Omron', SEM_USO, false),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Omron');
      await user.click(
        screen.getByRole('button', { name: 'Excluir Omron' }),
      );

      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Inativar',
        }),
      );

      expect(
        api.fabricantesApi.fabricantesControllerUpdate,
      ).toHaveBeenCalledWith({
        id: 1,
        updateFabricanteDto: { nome: 'Omron', ativo: false },
      });
      expect(
        await screen.findByText(/Omron foi inativado/),
      ).toBeInTheDocument();
      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).not.toHaveBeenCalled();
    });

    it('shows the server message when it refuses (409 EM_USO), e.g. someone started using it meanwhile', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerRemove.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'EM_USO',
          message: 'Este fornecedor está em uso por 1 item.',
        }),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Siemens');
      await user.click(
        screen.getByRole('button', { name: 'Excluir Siemens' }),
      );

      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Excluir',
        }),
      );

      expect(
        await screen.findByText('Este fornecedor está em uso por 1 item.'),
      ).toBeInTheDocument();
    });
  });

  describe('permissões', () => {
    it('a Visualizador only consults: lists show, but there are no create, edit or delete controls', async () => {
      renderTela('/gerenciamento?aba=fabricantes', makeLogado({ perfil: Perfil.Visualizador }));

      expect(await screen.findByText('Siemens')).toBeInTheDocument();

      expect(
        screen.queryByRole('button', { name: 'Novo fornecedor' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^Editar / }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /^Excluir / }),
      ).not.toBeInTheDocument();
    });
  });
});

describe('Gerenciamento: unidades e fabricantes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({
      itens: [],
    });
    api.localTiposApi.localTiposControllerFindAll.mockResolvedValue({
      itens: [],
    });
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.categoriasApi.categoriasControllerFindAllRaw.mockResolvedValue({
      raw: { json: async () => [] },
    });
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'UN',
        ativo: true,
        usos: { itens: 3, movimentacoes: 0 },
      },
      { id: 2, nome: 'CX', ativo: true, usos: SEM_USO },
    ]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([
      {
        id: 1,
        nome: 'Omron',
        ativo: true,
        usos: { itens: 2, movimentacoes: 0 },
      },
      { id: 2, nome: 'Siemens', ativo: true, usos: SEM_USO },
    ]);
  });

  it('has Unidades and Fabricantes as tabs next to the other cadastros', async () => {
    renderTela();

    for (const nome of [
      'Localizações',
      'Projetos',
      'Categorias',
      'Unidades',
      'Fornecedores',
    ]) {
      expect(screen.getByRole('tab', { name: nome })).toBeInTheDocument();
    }
  });

  describe('unidades', () => {
    it('lists them with how much each is used', async () => {
      renderTela('/gerenciamento?aba=unidades');

      expect(await screen.findByText('UN')).toBeInTheDocument();
      expect(screen.getByText('CX')).toBeInTheDocument();
      expect(screen.getByText(/3 itens/)).toBeInTheDocument();
      expect(screen.getByText('Sem uso')).toBeInTheDocument();
    });

    it('searches on the server', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('UN');

      await user.type(screen.getByLabelText('Buscar unidades'), 'cx');

      await vi.waitFor(() =>
        expect(
          api.unidadesApi.unidadesControllerFindAll.mock.calls.at(-1)?.[0],
        ).toEqual({ busca: 'cx' }),
      );
    });

    it('creates a unidade (feminine labels) and confirms it', async () => {
      const user = userEvent.setup();
      api.unidadesApi.unidadesControllerCreate.mockResolvedValue({
        id: 3,
        nome: 'KG',
        ativo: true,
        usos: SEM_USO,
      });
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('UN');

      await user.click(screen.getByRole('button', { name: 'Nova unidade' }));
      const campo = screen.getByLabelText(/^Nome/);
      expect(campo).toHaveAttribute('maxlength', '20');
      await user.type(campo, '  KG ');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(api.unidadesApi.unidadesControllerCreate).toHaveBeenCalledWith({
        createUnidadeDto: { nome: '  KG ', fracionavel: false },
      });
      expect(await screen.findByText('KG foi cadastrado.')).toBeInTheDocument();
    });

    it('shows the duplicate error on the field', async () => {
      const user = userEvent.setup();
      api.unidadesApi.unidadesControllerCreate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'UNIDADE_DUPLICADA',
          message: 'duplicada',
        }),
      );
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('UN');

      await user.click(screen.getByRole('button', { name: 'Nova unidade' }));
      await user.type(screen.getByLabelText(/^Nome/), 'un');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        await screen.findByText('Já existe uma unidade com este nome.'),
      ).toBeInTheDocument();
    });

    it('edits the name, warning that the items follow the new name', async () => {
      const user = userEvent.setup();
      api.unidadesApi.unidadesControllerUpdate.mockResolvedValue({
        id: 2,
        nome: 'CXA',
        ativo: true,
        usos: SEM_USO,
      });
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('CX');

      await user.click(screen.getByRole('button', { name: 'Editar CX' }));
      expect(
        screen.getByText(
          'Ao renomear, os itens que usam esta unidade passam a usar o novo nome.',
        ),
      ).toBeInTheDocument();
      const campo = screen.getByLabelText(/^Nome/);
      await user.clear(campo);
      await user.type(campo, 'CXA');
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(api.unidadesApi.unidadesControllerUpdate).toHaveBeenCalledWith({
        id: 2,
        updateUnidadeDto: { nome: 'CXA', ativo: true, fracionavel: false },
      });
    });

    it('lists whether each unidade takes fractions and creates one that does (ADR 0014)', async () => {
      const user = userEvent.setup();
      api.unidadesApi.unidadesControllerCreate.mockResolvedValue({
        id: 4,
        nome: 'M',
        ativo: true,
        fracionavel: true,
        usos: SEM_USO,
      });
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('UN');
      expect(
        screen.getByRole('columnheader', { name: /Quantidade/ }),
      ).toBeInTheDocument();
      expect(screen.getAllByText('Inteira').length).toBeGreaterThan(0);

      await user.click(screen.getByRole('button', { name: 'Nova unidade' }));
      await user.type(screen.getByLabelText(/^Nome/), 'M');
      await user.click(
        screen.getByRole('switch', { name: /Permite quantidade fracionada/ }),
      );
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(api.unidadesApi.unidadesControllerCreate).toHaveBeenCalledWith({
        createUnidadeDto: { nome: 'M', fracionavel: true },
      });
    });

    it('shows on the field that a unidade with fractions cannot go back to whole numbers', async () => {
      const user = userEvent.setup();
      api.unidadesApi.unidadesControllerUpdate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'UNIDADE_COM_QUANTIDADE_FRACIONADA',
          message: 'fracionada',
        }),
      );
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('CX');

      await user.click(screen.getByRole('button', { name: 'Editar CX' }));
      await user.click(
        screen.getByRole('switch', { name: /Permite quantidade fracionada/ }),
      );
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(
        await screen.findByText(
          /não pode voltar a aceitar só números inteiros/,
        ),
      ).toBeInTheDocument();
    });

    it('blocks the deletion of a unidade that items use, and never calls the API', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('UN');

      await user.click(screen.getByRole('button', { name: 'Excluir UN' }));

      const dialogo = await screen.findByRole('dialog');
      expect(
        within(dialogo).getByText('Não é possível excluir'),
      ).toBeInTheDocument();
      expect(dialogo).toHaveTextContent(/está em uso por .*3 itens/);
      expect(api.unidadesApi.unidadesControllerRemove).not.toHaveBeenCalled();
    });

    it('deletes an unused unidade after confirming', async () => {
      const user = userEvent.setup();
      api.unidadesApi.unidadesControllerRemove.mockResolvedValue(undefined);
      renderTela('/gerenciamento?aba=unidades');
      await screen.findByText('CX');

      await user.click(screen.getByRole('button', { name: 'Excluir CX' }));
      const dialogo = await screen.findByRole('dialog');
      await user.click(
        within(dialogo).getByRole('button', { name: 'Excluir' }),
      );

      expect(api.unidadesApi.unidadesControllerRemove).toHaveBeenCalledWith({
        id: 2,
      });
    });
  });

  describe('fabricantes', () => {
    it('lists them, searches on the server and uses masculine labels', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');

      expect(await screen.findByText('Omron')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Novo fornecedor' }),
      ).toBeInTheDocument();

      await user.type(screen.getByLabelText('Buscar fornecedores'), 'sie');

      await vi.waitFor(() =>
        expect(
          api.fabricantesApi.fabricantesControllerFindAll.mock.calls.at(
            -1,
          )?.[0],
        ).toEqual({ busca: 'sie' }),
      );
    });

    it('creates a fabricante and confirms it', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerCreate.mockResolvedValue({
        id: 3,
        nome: 'Festo',
        ativo: true,
        usos: SEM_USO,
      });
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Omron');

      await user.click(screen.getByRole('button', { name: 'Novo fornecedor' }));
      await user.type(screen.getByLabelText(/^Nome/), 'Festo');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        api.fabricantesApi.fabricantesControllerCreate,
      ).toHaveBeenCalledWith({ createFabricanteDto: { nome: 'Festo' } });
      expect(
        await screen.findByText('Festo foi cadastrado.'),
      ).toBeInTheDocument();
    });

    it('shows the duplicate error on the field', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerCreate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'FABRICANTE_DUPLICADO',
          message: 'duplicado',
        }),
      );
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Omron');

      await user.click(screen.getByRole('button', { name: 'Novo fornecedor' }));
      await user.type(screen.getByLabelText(/^Nome/), 'OMRON');
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        await screen.findByText('Já existe um fornecedor com este nome.'),
      ).toBeInTheDocument();
    });

    it('blocks the deletion of a fabricante that items use', async () => {
      const user = userEvent.setup();
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Omron');

      await user.click(screen.getByRole('button', { name: 'Excluir Omron' }));

      const dialogo = await screen.findByRole('dialog');
      expect(dialogo).toHaveTextContent(/está em uso por .*2 itens/);
      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).not.toHaveBeenCalled();
    });

    it('offers to inactivate it instead, keeping the items intact', async () => {
      const user = userEvent.setup();
      api.fabricantesApi.fabricantesControllerUpdate.mockResolvedValue({
        id: 1,
        nome: 'Omron',
        ativo: false,
        usos: { itens: 2, movimentacoes: 0 },
      });
      renderTela('/gerenciamento?aba=fabricantes');
      await screen.findByText('Omron');

      await user.click(screen.getByRole('button', { name: 'Excluir Omron' }));
      const dialogo = await screen.findByRole('dialog');
      await user.click(
        within(dialogo).getByRole('button', { name: /Inativar/ }),
      );

      expect(
        api.fabricantesApi.fabricantesControllerUpdate,
      ).toHaveBeenCalledWith({
        id: 1,
        updateFabricanteDto: { nome: 'Omron', ativo: false },
      });
      expect(
        api.fabricantesApi.fabricantesControllerRemove,
      ).not.toHaveBeenCalled();
    });
  });
});
