import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { httpError, makeUsuario } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Usuarios } from './Usuarios';

const api = vi.hoisted(() => ({
  usuariosApi: {
    usuariosControllerFindAll: vi.fn(),
    usuariosControllerCreate: vi.fn(),
    usuariosControllerUpdate: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const ana = makeUsuario({
  id: 1,
  nome: 'Ana Souza',
  email: 'ana@empresa.com.br',
  profissao: 'Engenheira',
  perfil: Perfil.Admin,
  usos: { itens: 3, movimentacoes: 9 },
});
const bruno = makeUsuario({ id: 2 });
const dora = makeUsuario({
  id: 3,
  nome: 'Dora Antiga',
  email: null,
  profissao: null,
  perfil: Perfil.Visualizador,
  temAcesso: false,
});

const renderTela = () =>
  renderWithProviders(
    <Routes>
      <Route path="/usuarios" element={<Usuarios />} />
    </Routes>,
    { route: '/usuarios' },
  );

describe('Página de usuários (admin)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.usuariosApi.usuariosControllerFindAll.mockResolvedValue([
      ana,
      bruno,
      dora,
    ]);
  });

  it('lists everyone with name, profession and profile (and the e-mail)', async () => {
    renderTela();

    expect(await screen.findByText('Bruno Lima')).toBeInTheDocument();
    const linha = screen.getByText('Bruno Lima').closest('tr') as HTMLElement;
    expect(within(linha).getByText('Técnico')).toBeInTheDocument();
    expect(within(linha).getByText('Editor')).toBeInTheDocument();
    expect(within(linha).getByText('bruno@empresa.com.br')).toBeInTheDocument();
    const daAna = screen.getByText('Ana Souza').closest('tr') as HTMLElement;
    expect(within(daAna).getByText('Admin')).toBeInTheDocument();
  });

  it('keeps the actions in fixed slots: Editar first, then Desativar or Reativar, in every row', async () => {
    api.usuariosApi.usuariosControllerFindAll.mockResolvedValue([
      ana,
      makeUsuario({ id: 4, nome: 'Eva Inativa', ativo: false }),
    ]);
    renderTela();
    await screen.findByText('Eva Inativa');

    for (const [nome, segunda] of [
      ['Ana Souza', 'Desativar'],
      ['Eva Inativa', 'Reativar'],
    ]) {
      const acoes = screen
        .getByText(nome)
        .closest('tr')
        ?.querySelector('.app-acoes-linha') as HTMLElement;
      expect(
        [...acoes.children].map(botao => botao.getAttribute('aria-label')),
      ).toEqual([`Editar ${nome}`, `${segunda} ${nome}`]);
    }
  });

  it('marks a name that only exists in the history as having no access, and a missing profession in italic gray', async () => {
    renderTela();

    const linha = (await screen.findByText('Dora Antiga')).closest(
      'tr',
    ) as HTMLElement;

    expect(within(linha).getByText('Sem acesso')).toBeInTheDocument();
    expect(within(linha).getByText('—')).toHaveClass('app-missing');
  });

  it('searches by name or e-mail and filters by situation, on the server', async () => {
    const user = userEvent.setup();
    renderTela();
    await screen.findByText('Bruno Lima');

    await user.type(screen.getByLabelText('Buscar usuários'), 'bru');
    await vi.waitFor(() =>
      expect(
        api.usuariosApi.usuariosControllerFindAll,
      ).toHaveBeenLastCalledWith({
        busca: 'bru',
        ativo: undefined,
      }),
    );

    await user.click(screen.getByRole('radio', { name: 'Inativos' }));
    await vi.waitFor(() =>
      expect(
        api.usuariosApi.usuariosControllerFindAll,
      ).toHaveBeenLastCalledWith({
        busca: 'bru',
        ativo: false,
      }),
    );
  });

  describe('creating', () => {
    const abrir = async (user: ReturnType<typeof userEvent.setup>) => {
      renderTela();
      await screen.findByText('Bruno Lima');
      await user.click(screen.getByRole('button', { name: 'Novo usuário' }));
    };

    it('opens the form in a popup and closing it (button or Esc) creates nobody', async () => {
      const user = userEvent.setup();
      await abrir(user);

      const popup = screen.getByRole('dialog', { name: 'Novo usuário' });
      expect(popup.tagName).toBe('DIALOG');
      await user.type(within(popup).getByLabelText(/^Nome/), 'Fulano');
      fireEvent(popup, new Event('cancel', { cancelable: true }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Novo usuário' }));
      expect(screen.getByLabelText(/^Nome/)).toHaveValue('');
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(api.usuariosApi.usuariosControllerCreate).not.toHaveBeenCalled();
    });

    it('asks for name, e-mail, profession, profile and initial password, and validates before sending', async () => {
      const user = userEvent.setup();
      await abrir(user);
      for (const campo of [
        /^Nome/,
        /^E-mail/,
        /^Profissão/,
        /^Perfil/,
        /^Senha inicial/,
      ]) {
        expect(screen.getByLabelText(campo)).toBeInTheDocument();
      }

      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(await screen.findByText('Informe o nome.')).toBeInTheDocument();
      expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument();
      expect(
        screen.getByText(
          'A senha inicial precisa ter pelo menos 8 caracteres.',
        ),
      ).toBeInTheDocument();
      expect(api.usuariosApi.usuariosControllerCreate).not.toHaveBeenCalled();
    });

    it('creates the usuário with the chosen profile and confirms it', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerCreate.mockResolvedValue(
        makeUsuario({ nome: 'Carla Dias' }),
      );
      await abrir(user);

      await user.type(screen.getByLabelText(/^Nome/), 'Carla Dias');
      await user.type(screen.getByLabelText(/^E-mail/), 'carla@empresa.com.br');
      await user.type(screen.getByLabelText(/^Profissão/), 'Analista');
      await user.selectOptions(
        screen.getByLabelText(/^Perfil/),
        Perfil.Visualizador,
      );
      await user.type(
        screen.getByLabelText(/^Senha inicial/),
        'senha-inicial-1',
      );
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(api.usuariosApi.usuariosControllerCreate).toHaveBeenCalledWith({
        createUsuarioDto: {
          nome: 'Carla Dias',
          email: 'carla@empresa.com.br',
          profissao: 'Analista',
          perfil: 'VISUALIZADOR',
          senha: 'senha-inicial-1',
        },
      });
      expect(
        await screen.findByText('Carla Dias foi cadastrado.'),
      ).toBeInTheDocument();
    });

    it('shows a duplicate e-mail on the e-mail field', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerCreate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'EMAIL_DUPLICADO',
          message: 'Já existe um usuário com este e-mail.',
        }),
      );
      await abrir(user);

      await user.type(screen.getByLabelText(/^Nome/), 'Carla Dias');
      await user.type(screen.getByLabelText(/^E-mail/), 'bruno@empresa.com.br');
      await user.type(
        screen.getByLabelText(/^Senha inicial/),
        'senha-inicial-1',
      );
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));

      expect(
        await screen.findByText('Já existe um usuário com este e-mail.'),
      ).toBeInTheDocument();
    });
  });

  describe('editing', () => {
    it('opens the edit form in a popup, filled in with the current data', async () => {
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Editar Bruno Lima' }),
      );

      const popup = screen.getByRole('dialog', { name: 'Editar usuário' });
      expect(popup.tagName).toBe('DIALOG');
      expect(within(popup).getByLabelText(/^Nome/)).toHaveValue('Bruno Lima');
      expect(within(popup).getByLabelText(/^Profissão/)).toHaveValue('Técnico');
    });

    it('closing the edit popup (button or Esc) does not change the usuário', async () => {
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Editar Bruno Lima' }),
      );
      await user.type(screen.getByLabelText(/^Profissão/), ' x');
      fireEvent(
        screen.getByRole('dialog', { name: 'Editar usuário' }),
        new Event('cancel', { cancelable: true }),
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Editar Bruno Lima' }),
      );
      expect(screen.getByLabelText(/^Profissão/)).toHaveValue('Técnico');
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(api.usuariosApi.usuariosControllerUpdate).not.toHaveBeenCalled();
    });

    it('closes the edit popup after saving', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerUpdate.mockResolvedValue(bruno);
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Editar Bruno Lima' }),
      );
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(
        await screen.findByText('Bruno Lima foi atualizado.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('edits profession and profile without touching the password when it is left blank', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerUpdate.mockResolvedValue(bruno);
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Editar Bruno Lima' }),
      );
      await user.selectOptions(screen.getByLabelText(/^Perfil/), Perfil.Admin);
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(api.usuariosApi.usuariosControllerUpdate).toHaveBeenCalledWith({
        id: 2,
        updateUsuarioDto: {
          nome: 'Bruno Lima',
          profissao: 'Técnico',
          perfil: 'ADMIN',
        },
      });
      expect(
        await screen.findByText('Bruno Lima foi atualizado.'),
      ).toBeInTheDocument();
    });

    it('resets the password when a new one is typed', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerUpdate.mockResolvedValue(bruno);
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Editar Bruno Lima' }),
      );
      await user.type(screen.getByLabelText(/^Nova senha/), 'outra-senha-9');
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(api.usuariosApi.usuariosControllerUpdate).toHaveBeenCalledWith({
        id: 2,
        updateUsuarioDto: expect.objectContaining({ senha: 'outra-senha-9' }),
      });
    });

    it('locks the name of someone who is already in the history', async () => {
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('Ana Souza');

      await user.click(
        screen.getByRole('button', { name: 'Editar Ana Souza' }),
      );

      expect(screen.getByLabelText(/^Nome/)).toBeDisabled();
      expect(screen.getByText(/consta no histórico/)).toBeInTheDocument();
    });

    it('gives access to a name that only existed in the history: e-mail and password go together', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerUpdate.mockResolvedValue(dora);
      renderTela();
      await screen.findByText('Dora Antiga');
      await user.click(
        screen.getByRole('button', { name: 'Editar Dora Antiga' }),
      );
      expect(screen.getByText(/só consta no histórico/)).toBeInTheDocument();

      await user.type(screen.getByLabelText(/^E-mail/), 'dora@empresa.com.br');
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );
      expect(
        await screen.findByText('Para dar acesso, informe também a senha.'),
      ).toBeInTheDocument();
      expect(api.usuariosApi.usuariosControllerUpdate).not.toHaveBeenCalled();

      await user.type(screen.getByLabelText(/^Nova senha/), 'senha-da-dora-1');
      await user.click(
        screen.getByRole('button', { name: 'Salvar alterações' }),
      );

      expect(api.usuariosApi.usuariosControllerUpdate).toHaveBeenCalledWith({
        id: 3,
        updateUsuarioDto: expect.objectContaining({
          email: 'dora@empresa.com.br',
          senha: 'senha-da-dora-1',
        }),
      });
    });
  });

  describe('desativar', () => {
    it('asks for confirmation first and only then deactivates', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerUpdate.mockResolvedValue(
        makeUsuario({ id: 2, ativo: false }),
      );
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Desativar Bruno Lima' }),
      );
      const dialogo = await screen.findByRole('dialog');
      expect(
        within(dialogo).getByText('Desativar “Bruno Lima”?'),
      ).toBeInTheDocument();
      expect(dialogo).toHaveTextContent(/perde o acesso/);
      expect(api.usuariosApi.usuariosControllerUpdate).not.toHaveBeenCalled();

      await user.click(
        within(dialogo).getByRole('button', { name: 'Desativar' }),
      );

      expect(api.usuariosApi.usuariosControllerUpdate).toHaveBeenCalledWith({
        id: 2,
        updateUsuarioDto: { ativo: false },
      });
      expect(
        await screen.findByText(/Bruno Lima foi desativado/),
      ).toBeInTheDocument();
    });

    it('cancelling deactivates nothing', async () => {
      const user = userEvent.setup();
      renderTela();
      await screen.findByText('Bruno Lima');
      await user.click(
        screen.getByRole('button', { name: 'Desativar Bruno Lima' }),
      );

      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Cancelar',
        }),
      );

      expect(api.usuariosApi.usuariosControllerUpdate).not.toHaveBeenCalled();
    });

    it('says why when the server refuses to deactivate the last active admin', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerUpdate.mockRejectedValue(
        httpError(409, {
          statusCode: 409,
          error: 'ULTIMO_ADMIN',
          message:
            'Este é o último administrador ativo: ele não pode ser inativado, excluído nem ter o perfil rebaixado.',
        }),
      );
      renderTela();
      await screen.findByText('Ana Souza');
      await user.click(
        screen.getByRole('button', { name: 'Desativar Ana Souza' }),
      );

      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Desativar',
        }),
      );

      expect(
        await screen.findByText(/último administrador ativo/),
      ).toBeInTheDocument();
    });

    it('reactivates an inactive usuário without asking', async () => {
      const user = userEvent.setup();
      api.usuariosApi.usuariosControllerFindAll.mockResolvedValue([
        makeUsuario({ id: 2, ativo: false }),
      ]);
      api.usuariosApi.usuariosControllerUpdate.mockResolvedValue(bruno);
      renderTela();
      await screen.findByText('Bruno Lima');

      await user.click(
        screen.getByRole('button', { name: 'Reativar Bruno Lima' }),
      );

      expect(api.usuariosApi.usuariosControllerUpdate).toHaveBeenCalledWith({
        id: 2,
        updateUsuarioDto: { ativo: true },
      });
    });
  });
});
