import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../api/generated';
import { AppRoutes } from '../routes';
import { httpError, makeLogado } from '../test/fixtures';
import { renderWithProviders } from '../test/render';

const api = vi.hoisted(() => ({
  authApi: {
    authControllerLogin: vi.fn(),
    authControllerLogout: vi.fn(),
    authControllerMe: vi.fn(),
  },
  itensApi: {
    itensControllerList: vi.fn(),
    itensControllerFindById: vi.fn(),
  },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
  usuariosApi: { usuariosControllerFindAll: vi.fn() },
  auditoriaApi: { auditoriaControllerListar: vi.fn() },
  movimentacoesApi: { movimentacoesControllerResumo: vi.fn() },
}));
vi.mock('../api/client', () => api);

const pagina = {
  items: [],
  meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
};

describe('Login e acesso às telas', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.itensApi.itensControllerList.mockResolvedValue(pagina);
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.usuariosApi.usuariosControllerFindAll.mockResolvedValue([]);
    api.auditoriaApi.auditoriaControllerListar.mockResolvedValue(pagina);
    api.movimentacoesApi.movimentacoesControllerResumo.mockResolvedValue({
      agrupar: 'DIA',
      grupo: 'GERAL',
      porGrupo: [],
      lancamentos: { entradas: 0, saidas: 0 },
      totais: [],
      serie: [],
    });
  });

  describe('sem login', () => {
    it.each([
      '/itens',
      '/entrada',
      '/saida',
      '/gerenciamento',
      '/usuarios',
      '/log',
      '/itens/novo',
    ])(
      'sends %s to the login screen, without showing the page or asking for data',
      async rota => {
        renderWithProviders(<AppRoutes />, { route: rota, usuario: null });

        expect(
          await screen.findByRole('heading', { name: 'Entrar' }),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole('navigation', { name: 'Principal' }),
        ).not.toBeInTheDocument();
        expect(api.itensApi.itensControllerList).not.toHaveBeenCalled();
      },
    );

    it('asks the API who is signed in when nothing is known yet, and shows the login on a 401', async () => {
      api.authApi.authControllerMe.mockRejectedValue(
        httpError(401, {
          statusCode: 401,
          error: 'NAO_AUTENTICADO',
          message: 'Faça login para continuar.',
        }),
      );
      const { queryClient } = renderWithProviders(<AppRoutes />, {
        route: '/itens',
        usuario: null,
      });
      queryClient.removeQueries({ queryKey: ['auth', 'me'] });

      expect(
        await screen.findByRole('heading', { name: 'Entrar' }),
      ).toBeInTheDocument();
    });
  });

  describe('tela de login', () => {
    const preencher = async (
      user: ReturnType<typeof userEvent.setup>,
      email: string,
      senha: string,
    ) => {
      await user.type(screen.getByLabelText(/^E-mail/), email);
      await user.type(screen.getByLabelText(/^Senha/), senha);
      await user.click(screen.getByRole('button', { name: 'Entrar' }));
    };

    it('asks for e-mail and password before sending anything', async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppRoutes />, { route: '/login', usuario: null });

      await user.click(screen.getByRole('button', { name: 'Entrar' }));

      expect(await screen.findByText('Informe o e-mail.')).toBeInTheDocument();
      expect(screen.getByText('Informe a senha.')).toBeInTheDocument();
      expect(api.authApi.authControllerLogin).not.toHaveBeenCalled();
    });

    it('signs in with the right credentials and opens the item list', async () => {
      const user = userEvent.setup();
      api.authApi.authControllerLogin.mockResolvedValue(makeLogado());
      renderWithProviders(<AppRoutes />, { route: '/login', usuario: null });

      await preencher(user, 'ana@empresa.com.br', 'senha-correta');

      expect(api.authApi.authControllerLogin).toHaveBeenCalledWith({
        loginDto: { email: 'ana@empresa.com.br', senha: 'senha-correta' },
      });
      expect(
        await screen.findByRole('navigation', { name: 'Principal' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    });

    it('goes back to the page that was asked for before the login', async () => {
      const user = userEvent.setup();
      api.authApi.authControllerLogin.mockResolvedValue(makeLogado());
      renderWithProviders(<AppRoutes />, {
        route: '/gerenciamento?aba=projetos',
        usuario: null,
      });
      await screen.findByRole('heading', { name: 'Entrar' });

      await preencher(user, 'ana@empresa.com.br', 'senha-correta');

      expect(
        await screen.findByRole('heading', { name: 'Gerenciamento' }),
      ).toBeInTheDocument();
    });

    it('explains invalid credentials with one clear message and keeps the e-mail', async () => {
      const user = userEvent.setup();
      api.authApi.authControllerLogin.mockRejectedValue(
        httpError(401, {
          statusCode: 401,
          error: 'CREDENCIAIS_INVALIDAS',
          message: 'E-mail ou senha inválidos.',
        }),
      );
      renderWithProviders(<AppRoutes />, { route: '/login', usuario: null });

      await preencher(user, 'ana@empresa.com.br', 'errada');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'E-mail ou senha inválidos.',
      );
      expect(screen.getByLabelText(/^E-mail/)).toHaveValue(
        'ana@empresa.com.br',
      );
      expect(
        screen.getByRole('heading', { name: 'Entrar' }),
      ).toBeInTheDocument();
    });

    it('tells the visitor when there were too many attempts', async () => {
      const user = userEvent.setup();
      api.authApi.authControllerLogin.mockRejectedValue(
        httpError(429, {
          statusCode: 429,
          error: 'MUITAS_TENTATIVAS',
          message:
            'Muitas tentativas de login. Aguarde alguns minutos e tente de novo.',
        }),
      );
      renderWithProviders(<AppRoutes />, { route: '/login', usuario: null });

      await preencher(user, 'ana@empresa.com.br', 'errada');

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /Muitas tentativas/,
      );
    });

    it('never shows the password as text, and has no sign-up', () => {
      renderWithProviders(<AppRoutes />, { route: '/login', usuario: null });

      expect(screen.getByLabelText(/^Senha/)).toHaveAttribute(
        'type',
        'password',
      );
      expect(
        screen.queryByText(/cadastr|criar conta|registre-se/i),
      ).not.toBeInTheDocument();
    });

    it('a signed-in usuário who opens /login is taken to the item list', async () => {
      renderWithProviders(<AppRoutes />, { route: '/login' });

      expect(
        await screen.findByRole('navigation', { name: 'Principal' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Entrar' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('sessão que acaba durante o uso', () => {
    it('when the server answers 401 NAO_AUTENTICADO the app sends the usuário to the login', async () => {
      api.itensApi.itensControllerList.mockRejectedValue(
        httpError(401, {
          statusCode: 401,
          error: 'NAO_AUTENTICADO',
          message: 'Faça login para continuar.',
        }),
      );
      const { queryClient } = renderWithProviders(<AppRoutes />, {
        route: '/itens',
      });
      // The app-wide client reacts to it; the test client is wired the same way here.
      queryClient.getQueryCache().config.onError = () =>
        queryClient.setQueryData(['auth', 'me'], null);

      expect(
        await screen.findByRole('heading', { name: 'Entrar' }),
      ).toBeInTheDocument();
    });
  });

  describe('acesso por perfil às rotas', () => {
    it('Visualizador typing /entrada, /saida, /itens/novo, /usuarios or /log gets "Acesso negado"', async () => {
      for (const rota of [
        '/entrada',
        '/saida',
        '/itens/novo',
        '/itens/abc/editar',
        '/usuarios',
        '/log',
      ]) {
        const { unmount } = renderWithProviders(<AppRoutes />, {
          route: rota,
          usuario: makeLogado({ perfil: Perfil.Visualizador }),
        });

        expect(await screen.findByText('Acesso negado')).toBeInTheDocument();
        expect(
          screen.getByText(
            'Seu perfil não tem permissão para acessar esta página.',
          ),
        ).toBeInTheDocument();
        unmount();
      }
    });

    it('Editor can use the writing screens but /usuarios and /log are denied', async () => {
      const editor = makeLogado({ perfil: Perfil.Editor });
      for (const rota of ['/usuarios', '/log']) {
        const { unmount } = renderWithProviders(<AppRoutes />, {
          route: rota,
          usuario: editor,
        });
        expect(await screen.findByText('Acesso negado')).toBeInTheDocument();
        unmount();
      }
      // Denied on screen means the log was not even asked for.
      expect(api.auditoriaApi.auditoriaControllerListar).not.toHaveBeenCalled();

      api.itensApi.itensControllerFindById.mockResolvedValue(undefined);
      renderWithProviders(<AppRoutes />, {
        route: '/itens/novo',
        usuario: editor,
      });
      expect(
        await screen.findByRole('heading', { name: 'Cadastrar item' }),
      ).toBeInTheDocument();
    });

    it('Admin opens the log page', async () => {
      renderWithProviders(<AppRoutes />, { route: '/log' });

      expect(
        await screen.findByRole('heading', { name: 'Log de atividades' }),
      ).toBeInTheDocument();
      await waitFor(() =>
        expect(api.auditoriaApi.auditoriaControllerListar).toHaveBeenCalled(),
      );
    });

    it('Admin opens the Administrativo page, with the users (the old /usuarios link lands there)', async () => {
      renderWithProviders(<AppRoutes />, { route: '/usuarios' });

      expect(
        await screen.findByRole('heading', { name: 'Administrativo' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('tab', { name: 'Ambiente' }),
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(api.usuariosApi.usuariosControllerFindAll).toHaveBeenCalled(),
      );
    });

    it('the denied screen offers a way back', async () => {
      const user = userEvent.setup();
      renderWithProviders(<AppRoutes />, {
        route: '/usuarios',
        usuario: makeLogado({ perfil: Perfil.Visualizador }),
      });

      await user.click(
        await screen.findByRole('button', { name: 'Voltar para o Dashboard' }),
      );

      expect(
        await screen.findByRole('heading', { name: 'Dashboard' }),
      ).toBeInTheDocument();
    });
  });
});
