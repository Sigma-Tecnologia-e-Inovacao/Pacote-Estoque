import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil as PerfilAcesso } from '../../api/generated';
import { httpError, makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { Perfil } from './Perfil';

const api = vi.hoisted(() => ({
  authApi: { authControllerAtualizarPerfil: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const atualizar = api.authApi.authControllerAtualizarPerfil;

function Where() {
  const { pathname } = useLocation();
  return <output aria-label="local">{pathname}</output>;
}

const renderPerfil = (usuario = makeLogado()) =>
  renderWithProviders(
    <>
      <Perfil />
      <Where />
    </>,
    { route: '/perfil', usuario },
  );

const salvar = () => screen.getByRole('button', { name: 'Salvar alterações' });

describe('Perfil', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('shows the data of the signed-in user', () => {
    renderPerfil();

    expect(screen.getByLabelText('Nome')).toHaveValue('Ana Souza');
    expect(screen.getByLabelText('Profissão')).toHaveValue('Engenheira');
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@empresa.com.br');
    expect(screen.getByLabelText('Perfil de acesso')).toHaveValue('Admin');
  });

  it('e-mail and permission profile are read-only: there is no way to change the profile here', () => {
    renderPerfil();

    expect(screen.getByLabelText('E-mail')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Perfil de acesso')).toHaveAttribute(
      'readonly',
    );
    expect(
      screen.queryByRole('combobox', { name: /Perfil/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('radio', { name: /Admin|Editor|Visualizador/ }),
    ).not.toBeInTheDocument();
  });

  it('"Salvar alterações" stays disabled until something changes', async () => {
    const user = userEvent.setup();
    renderPerfil();
    expect(salvar()).toBeDisabled();

    await user.type(screen.getByLabelText('Profissão'), ' sênior');
    expect(salvar()).toBeEnabled();

    await user.clear(screen.getByLabelText('Profissão'));
    await user.type(screen.getByLabelText('Profissão'), 'Engenheira');
    expect(salvar()).toBeDisabled();
  });

  it('saves the name and the profession, and never sends the profile, e-mail or active flag', async () => {
    const user = userEvent.setup();
    atualizar.mockResolvedValue(
      makeLogado({ nome: 'Ana Maria Souza', profissao: 'Gerente' }),
    );
    renderPerfil();

    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), '  Ana Maria Souza ');
    await user.clear(screen.getByLabelText('Profissão'));
    await user.type(screen.getByLabelText('Profissão'), 'Gerente');
    await user.click(salvar());

    await waitFor(() => expect(atualizar).toHaveBeenCalledTimes(1));
    expect(atualizar.mock.calls[0][0]).toEqual({
      atualizarPerfilDto: { nome: 'Ana Maria Souza', profissao: 'Gerente' },
    });
    const dto = atualizar.mock.calls[0][0].atualizarPerfilDto;
    for (const proibido of ['perfil', 'ativo', 'email', 'senha']) {
      expect(dto).not.toHaveProperty(proibido);
    }
  });

  it('confirms with a message and keeps the new data in the session', async () => {
    const user = userEvent.setup();
    atualizar.mockResolvedValue(makeLogado({ profissao: 'Gerente' }));
    const { queryClient } = renderPerfil();

    await user.clear(screen.getByLabelText('Profissão'));
    await user.type(screen.getByLabelText('Profissão'), 'Gerente');
    await user.click(salvar());

    expect(
      await screen.findByText('Seus dados foram atualizados.'),
    ).toBeInTheDocument();
    expect(
      (queryClient.getQueryData(['auth', 'me']) as { profissao: string })
        .profissao,
    ).toBe('Gerente');
  });

  it('an empty profession is sent as null (it clears the field)', async () => {
    const user = userEvent.setup();
    atualizar.mockResolvedValue(makeLogado({ profissao: null }));
    renderPerfil();

    await user.clear(screen.getByLabelText('Profissão'));
    await user.click(salvar());

    await waitFor(() => expect(atualizar).toHaveBeenCalled());
    expect(atualizar.mock.calls[0][0].atualizarPerfilDto.profissao).toBeNull();
  });

  it('refuses an empty name without calling the API', async () => {
    const user = userEvent.setup();
    renderPerfil();

    await user.clear(screen.getByLabelText('Nome'));
    await user.click(salvar());

    expect(await screen.findByText('Informe o nome.')).toBeInTheDocument();
    expect(atualizar).not.toHaveBeenCalled();
  });

  it('shows the 409 EM_USO message on the Nome field (the name is in the history)', async () => {
    const user = userEvent.setup();
    atualizar.mockRejectedValue(
      httpError(409, {
        error: 'EM_USO',
        message:
          'O usuário "Ana Souza" não pode ser renomeado: consta em 3 itens e 5 movimentações.',
      }),
    );
    renderPerfil();

    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Outro nome');
    await user.click(salvar());

    expect(
      await screen.findByText(/não pode ser renomeado: consta em 3 itens/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toBeInvalid();
    // The data of the session did not change.
    expect(screen.queryByText('Seus dados foram atualizados.')).toBeNull();
  });

  it('shows the 409 duplicated-name message on the Nome field', async () => {
    const user = userEvent.setup();
    atualizar.mockRejectedValue(
      httpError(409, {
        error: 'USUARIO_DUPLICADO',
        message: 'Já existe um usuário com este nome.',
      }),
    );
    renderPerfil();

    await user.type(screen.getByLabelText('Nome'), ' 2');
    await user.click(salvar());

    expect(
      await screen.findByText('Já existe um usuário com este nome.'),
    ).toBeInTheDocument();
  });

  it('any other failure is shown in a banner', async () => {
    const user = userEvent.setup();
    atualizar.mockRejectedValue(httpError(500, { message: 'Erro interno.' }));
    renderPerfil();

    await user.type(screen.getByLabelText('Profissão'), 'x');
    await user.click(salvar());

    expect(await screen.findByRole('alert')).toHaveTextContent('Erro interno.');
  });

  it('works for a Visualizador too, and has a shortcut to "Alterar senha"', async () => {
    const user = userEvent.setup();
    renderPerfil(makeLogado({ perfil: PerfilAcesso.Visualizador }));

    expect(screen.getByLabelText('Perfil de acesso')).toHaveValue(
      'Visualizador',
    );
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }));

    expect(screen.getByLabelText('local').textContent).toBe('/perfil/senha');
  });
});
