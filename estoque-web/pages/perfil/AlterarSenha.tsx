import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Card,
  InlineBanner,
  Input,
  PageHeader,
} from 'br-inova-design-system';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { authApi } from '../../api/client';
import { useAvisos } from '../../hooks/useAvisos';
import { PageLayout } from '../../components/PageLayout';

const REGRAS =
  'De 8 a 128 caracteres, com pelo menos uma letra e um número, diferente da senha atual e do seu e-mail.';

/** The same minimum rules the server enforces (the server stays the authority). */
function motivoDeSenhaFraca(senha: string): string | undefined {
  if (senha.length < 8)
    return 'A nova senha precisa ter ao menos 8 caracteres.';
  if (senha.length > 128)
    return 'A nova senha pode ter no máximo 128 caracteres.';
  if (!/[A-Za-zÀ-ÿ]/.test(senha) || !/\d/.test(senha)) {
    return 'A nova senha precisa ter ao menos uma letra e um número.';
  }
  return undefined;
}

/**
 * "Alterar senha": current password, new password and confirmation. The
 * server validates everything and stores only the hash; the fields are
 * cleared after every attempt that reaches the server, and a password is
 * never shown, kept in the URL, in storage or written to a log.
 */
export function AlterarSenha() {
  const navigate = useNavigate();
  const { avisar } = useAvisos();

  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [enviado, setEnviado] = useState(false);

  const alterar = useMutation({
    mutationFn: () =>
      callApi(() =>
        authApi.authControllerAlterarSenha({
          alterarSenhaDto: { senhaAtual, novaSenha, confirmacao },
        }),
      ),
    onSuccess: () => {
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmacao('');
      setEnviado(false);
      avisar({
        tom: 'success',
        texto:
          'Senha alterada. Os outros acessos da sua conta foram encerrados.',
      });
    },
    onError: () => {
      // Nothing typed stays in the form after a refusal: the current password is typed again.
      setSenhaAtual('');
    },
  });

  const erros = {
    senhaAtual: !senhaAtual ? 'Informe a senha atual.' : undefined,
    novaSenha:
      (novaSenha ? motivoDeSenhaFraca(novaSenha) : 'Informe a nova senha.') ??
      (novaSenha === senhaAtual && novaSenha
        ? 'A nova senha precisa ser diferente da atual.'
        : undefined),
    confirmacao: !confirmacao
      ? 'Repita a nova senha.'
      : confirmacao !== novaSenha
        ? 'A confirmação é diferente da nova senha.'
        : undefined,
  };

  // What the server refused, shown on the field it is about.
  const api = alterar.error instanceof ApiError ? alterar.error : null;
  const doServidor = {
    senhaAtual: api?.code === 'SENHA_ATUAL_INCORRETA' ? api.message : undefined,
    novaSenha: api?.code === 'SENHA_FRACA' ? api.message : undefined,
    confirmacao:
      api?.code === 'CONFIRMACAO_DIFERENTE' ? api.message : undefined,
  };
  const erroGenerico =
    alterar.isError &&
    !doServidor.senhaAtual &&
    !doServidor.novaSenha &&
    !doServidor.confirmacao
      ? errorMessage(alterar.error)
      : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (erros.senhaAtual || erros.novaSenha || erros.confirmacao) {
      return;
    }
    alterar.mutate();
  };

  const campo = (chave: keyof typeof erros): { error?: string } => ({
    // What the server said wins over the local check (which sees the field cleared).
    error: doServidor[chave] ?? (enviado ? erros[chave] : undefined),
  });

  return (
    <PageLayout>
      <PageHeader
        title="Alterar senha"
        description="Troque a senha da sua conta."
        actions={
          <Button variant="ghost" onClick={() => navigate('/perfil')}>
            ← Voltar ao perfil
          </Button>
        }
      />

      <Card padding="lg">
        <form className="app-section" onSubmit={submit} noValidate>
          {erroGenerico && (
            <InlineBanner tone="danger">{erroGenerico}</InlineBanner>
          )}

          <div className="app-form-grid app-form-grid--single">
            <Input
              label="Senha atual"
              type="password"
              autoComplete="current-password"
              maxLength={128}
              value={senhaAtual}
              disabled={alterar.isPending}
              {...campo('senhaAtual')}
              onChange={event => {
                setSenhaAtual(event.target.value);
                alterar.reset();
              }}
            />
            <Input
              label="Nova senha"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={novaSenha}
              disabled={alterar.isPending}
              hint={REGRAS}
              {...campo('novaSenha')}
              onChange={event => {
                setNovaSenha(event.target.value);
                alterar.reset();
              }}
            />
            <Input
              label="Confirmar nova senha"
              type="password"
              autoComplete="new-password"
              maxLength={128}
              value={confirmacao}
              disabled={alterar.isPending}
              {...campo('confirmacao')}
              onChange={event => {
                setConfirmacao(event.target.value);
                alterar.reset();
              }}
            />
          </div>

          <div className="app-actions">
            <Button type="submit" loading={alterar.isPending}>
              Alterar senha
            </Button>
          </div>
        </form>
      </Card>
    </PageLayout>
  );
}
