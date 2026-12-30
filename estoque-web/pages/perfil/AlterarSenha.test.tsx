import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { httpError } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { AlterarSenha } from './AlterarSenha';

const api = vi.hoisted(() => ({
  authApi: { authControllerAlterarSenha: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const alterar = api.authApi.authControllerAlterarSenha;

const renderSenha = () =>
  renderWithProviders(<AlterarSenha />, { route: '/perfil/senha' });

const atual = () => screen.getByLabelText('Senha atual');
const nova = () => screen.getByLabelText('Nova senha');
const confirmacao = () => screen.getByLabelText('Confirmar nova senha');
const enviar = () => screen.getByRole('button', { name: 'Alterar senha' });

const preencher = async (
  user: ReturnType<typeof userEvent.setup>,
  valores = {
    atual: 'Senha-antiga1',
    nova: 'Senha-nova-9',
    conf: 'Senha-nova-9',
  },
) => {
  await user.type(atual(), valores.atual);
  await user.type(nova(), valores.nova);
  await user.type(confirmacao(), valores.conf);
};

describe('Alterar senha', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('has the three password fields, hidden (type password), with the right autocomplete', () => {
    renderSenha();

    expect(atual()).toHaveAttribute('type', 'password');
    expect(nova()).toHaveAttribute('type', 'password');
    expect(confirmacao()).toHaveAttribute('type', 'password');
    expect(atual()).toHaveAttribute('autocomplete', 'current-password');
    expect(nova()).toHaveAttribute('autocomplete', 'new-password');
    expect(confirmacao()).toHaveAttribute('autocomplete', 'new-password');
  });

  it('states the minimum rules next to the new password', () => {
    renderSenha();

    expect(
      screen.getByText(
        /De 8 a 128 caracteres, com pelo menos uma letra e um número/,
      ),
    ).toBeInTheDocument();
  });

  it('sends the three values to the API when everything is valid', async () => {
    const user = userEvent.setup();
    alterar.mockResolvedValue(undefined);
    renderSenha();

    await preencher(user);
    await user.click(enviar());

    await waitFor(() => expect(alterar).toHaveBeenCalledTimes(1));
    expect(alterar.mock.calls[0][0]).toEqual({
      alterarSenhaDto: {
        senhaAtual: 'Senha-antiga1',
        novaSenha: 'Senha-nova-9',
        confirmacao: 'Senha-nova-9',
      },
    });
  });

  it('clears the fields and confirms (without repeating the password) after success', async () => {
    const user = userEvent.setup();
    alterar.mockResolvedValue(undefined);
    renderSenha();
    await preencher(user);

    await user.click(enviar());

    expect(
      await screen.findByText(
        /Senha alterada\. Os outros acessos da sua conta/,
      ),
    ).toBeInTheDocument();
    expect(atual()).toHaveValue('');
    expect(nova()).toHaveValue('');
    expect(confirmacao()).toHaveValue('');
    expect(document.body.textContent).not.toContain('Senha-nova-9');
  });

  describe('local validation (the server stays the authority)', () => {
    it('requires every field', async () => {
      const user = userEvent.setup();
      renderSenha();

      await user.click(enviar());

      expect(screen.getByText('Informe a senha atual.')).toBeInTheDocument();
      expect(screen.getByText('Informe a nova senha.')).toBeInTheDocument();
      expect(screen.getByText('Repita a nova senha.')).toBeInTheDocument();
      expect(alterar).not.toHaveBeenCalled();
    });

    it.each([
      ['curta1', 'A nova senha precisa ter ao menos 8 caracteres.'],
      [
        'somenteletras',
        'A nova senha precisa ter ao menos uma letra e um número.',
      ],
      ['123456789', 'A nova senha precisa ter ao menos uma letra e um número.'],
    ])('refuses the weak new password "%s"', async (fraca, mensagem) => {
      const user = userEvent.setup();
      renderSenha();

      await preencher(user, {
        atual: 'Senha-antiga1',
        nova: fraca,
        conf: fraca,
      });
      await user.click(enviar());

      expect(screen.getByText(mensagem)).toBeInTheDocument();
      expect(alterar).not.toHaveBeenCalled();
    });

    it('refuses a new password equal to the current one', async () => {
      const user = userEvent.setup();
      renderSenha();

      await preencher(user, {
        atual: 'Mesma-senha1',
        nova: 'Mesma-senha1',
        conf: 'Mesma-senha1',
      });
      await user.click(enviar());

      expect(
        screen.getByText('A nova senha precisa ser diferente da atual.'),
      ).toBeInTheDocument();
      expect(alterar).not.toHaveBeenCalled();
    });

    it('refuses a confirmation that differs', async () => {
      const user = userEvent.setup();
      renderSenha();

      await preencher(user, {
        atual: 'Senha-antiga1',
        nova: 'Senha-nova-9',
        conf: 'Senha-nova-8',
      });
      await user.click(enviar());

      expect(
        screen.getByText('A confirmação é diferente da nova senha.'),
      ).toBeInTheDocument();
      expect(alterar).not.toHaveBeenCalled();
    });

    it('does not scold before the first attempt to send', async () => {
      const user = userEvent.setup();
      renderSenha();

      await user.type(nova(), 'x');

      expect(
        screen.queryByText('A nova senha precisa ter ao menos 8 caracteres.'),
      ).not.toBeInTheDocument();
    });
  });

  describe('what the server answers', () => {
    it('SENHA_ATUAL_INCORRETA marks the current-password field and clears it to be typed again', async () => {
      const user = userEvent.setup();
      alterar.mockRejectedValue(
        httpError(422, {
          error: 'SENHA_ATUAL_INCORRETA',
          message: 'A senha atual está incorreta.',
        }),
      );
      renderSenha();
      await preencher(user);

      await user.click(enviar());

      await waitFor(() => expect(atual()).toBeInvalid());
      expect(atual()).toHaveValue('');
      // The new password and its confirmation are kept.
      expect(nova()).toHaveValue('Senha-nova-9');
    });

    it('SENHA_FRACA goes on the new-password field', async () => {
      const user = userEvent.setup();
      alterar.mockRejectedValue(
        httpError(422, {
          error: 'SENHA_FRACA',
          message: 'A nova senha não pode ser igual ao seu e-mail.',
        }),
      );
      renderSenha();
      await preencher(user);

      await user.click(enviar());

      expect(
        await screen.findByText(
          'A nova senha não pode ser igual ao seu e-mail.',
        ),
      ).toBeInTheDocument();
      expect(nova()).toBeInvalid();
    });

    it('CONFIRMACAO_DIFERENTE goes on the confirmation field', async () => {
      const user = userEvent.setup();
      alterar.mockRejectedValue(
        httpError(422, {
          error: 'CONFIRMACAO_DIFERENTE',
          message: 'A confirmação não confere.',
        }),
      );
      renderSenha();
      await preencher(user);

      await user.click(enviar());

      expect(
        await screen.findByText('A confirmação não confere.'),
      ).toBeInTheDocument();
      expect(confirmacao()).toBeInvalid();
    });

    it('any other error (e.g. too many attempts) is shown in a banner', async () => {
      const user = userEvent.setup();
      alterar.mockRejectedValue(
        httpError(429, {
          error: 'MUITAS_TENTATIVAS',
          message: 'Muitas tentativas. Aguarde alguns minutos.',
        }),
      );
      renderSenha();
      await preencher(user);

      await user.click(enviar());

      expect(
        await screen.findByText('Muitas tentativas. Aguarde alguns minutos.'),
      ).toBeInTheDocument();
    });

    it('editing a field after an error clears that error', async () => {
      const user = userEvent.setup();
      alterar.mockRejectedValue(
        httpError(422, {
          error: 'SENHA_FRACA',
          message: 'A nova senha não pode ser igual ao seu e-mail.',
        }),
      );
      renderSenha();
      await preencher(user);
      await user.click(enviar());
      await screen.findByText('A nova senha não pode ser igual ao seu e-mail.');

      await user.type(nova(), 'x');

      expect(
        screen.queryByText('A nova senha não pode ser igual ao seu e-mail.'),
      ).not.toBeInTheDocument();
    });
  });

  it('never keeps a password in the URL or in the browser storage', async () => {
    const user = userEvent.setup();
    alterar.mockResolvedValue(undefined);
    renderSenha();
    await preencher(user);
    await user.click(enviar());
    await screen.findByText(/Senha alterada/);

    const guardado = JSON.stringify({ ...window.localStorage });
    expect(guardado).not.toContain('Senha-nova-9');
    expect(guardado).not.toContain('Senha-antiga1');
    expect(window.location.href).not.toContain('Senha');
  });
});
