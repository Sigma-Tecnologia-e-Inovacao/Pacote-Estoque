import { useState } from 'react';
import type { FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, InlineBanner, Input } from 'br-inova-design-system';
import { errorMessage, callApi } from '../api/apiError';
import { authApi } from '../api/client';
import { logoUrl } from '../lib/logo';
import { env } from '../config/env';
import { meKey, useSessao } from './session';

/**
 * Login screen: e-mail and password. There is no public sign-up — accounts
 * are created by an administrator. Wrong credentials get one clear message
 * that does not say which of the two was wrong.
 */
export function LoginPage() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const { usuario, carregando } = useSessao();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviado, setEnviado] = useState(false);

  const entrar = useMutation({
    mutationFn: () =>
      callApi(() =>
        authApi.authControllerLogin({
          loginDto: { email: email.trim(), senha },
        }),
      ),
    onSuccess: logado => {
      // Nothing cached belongs to the previous session. Once the usuário is in
      // the cache, the redirect below takes them to where they were going.
      queryClient.clear();
      queryClient.setQueryData(meKey, logado);
    },
  });

  // Where the visitor was going when the guard sent them here.
  const origem = (
    location.state as { from?: { pathname: string; search?: string } } | null
  )?.from;
  const destino = origem
    ? `${origem.pathname}${origem.search ?? ''}`
    : '/dashboard';

  if (!carregando && usuario) {
    return <Navigate to={destino} replace />;
  }

  const erros = {
    email: !email.trim() ? 'Informe o e-mail.' : undefined,
    senha: !senha ? 'Informe a senha.' : undefined,
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (erros.email || erros.senha) {
      return;
    }
    entrar.mutate();
  };

  return (
    <main className="app-login">
      <div className="app-login__column">
        <div className="app-login__brand">
          <img
            className="app-login__logo"
            src={logoUrl}
            alt="Calçados Beira Rio"
          />
          <div className="app-login__heading">
            <h1 className="app-login__title">{env.appName}</h1>
            <p className="app-login__subtitle">
              Controle de estoque do laboratório de automação
            </p>
          </div>
        </div>

        <Card padding="lg">
          <form className="app-login__form" onSubmit={submit} noValidate>
            <h2 className="app-login__form-title">Entrar</h2>

            {entrar.isError && (
              <InlineBanner tone="danger">
                {errorMessage(entrar.error)}
              </InlineBanner>
            )}

            <Input
              label="E-mail"
              type="email"
              autoComplete="username"
              required
              value={email}
              disabled={entrar.isPending}
              error={enviado ? erros.email : undefined}
              onChange={event => setEmail(event.target.value)}
            />
            <Input
              label="Senha"
              type="password"
              autoComplete="current-password"
              required
              value={senha}
              disabled={entrar.isPending}
              error={enviado ? erros.senha : undefined}
              onChange={event => setSenha(event.target.value)}
            />
            <Button
              type="submit"
              size="lg"
              loading={entrar.isPending}
              className="app-login__submit"
            >
              Entrar
            </Button>
          </form>
        </Card>
      </div>
    </main>
  );
}
