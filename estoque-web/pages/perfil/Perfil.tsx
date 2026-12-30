import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  InlineBanner,
  Input,
  PageHeader,
} from 'br-inova-design-system';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { authApi } from '../../api/client';
import { meKey, PERFIL_LABEL, useSessao } from '../../auth/session';
import { useAvisos } from '../../hooks/useAvisos';
import { PageLayout } from '../../components/PageLayout';

/**
 * "Perfil": the data the signed-in user can change about themselves (name and
 * profession). The e-mail and the permission profile are shown but only an
 * administrator changes them, in Usuários; the server refuses them here.
 */
export function Perfil() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { usuario } = useSessao();
  const { avisar } = useAvisos();

  const [nome, setNome] = useState(usuario?.nome ?? '');
  const [profissao, setProfissao] = useState(usuario?.profissao ?? '');
  const [enviado, setEnviado] = useState(false);

  // The form starts from the data of the session (which may arrive a moment later).
  useEffect(() => {
    if (usuario) {
      setNome(usuario.nome);
      setProfissao(usuario.profissao ?? '');
    }
  }, [usuario]);

  const salvar = useMutation({
    mutationFn: () =>
      callApi(() =>
        authApi.authControllerAtualizarPerfil({
          atualizarPerfilDto: {
            nome: nome.trim(),
            profissao: profissao.trim() === '' ? null : profissao.trim(),
          },
        }),
      ),
    onSuccess: atualizado => {
      queryClient.setQueryData(meKey, atualizado);
      avisar({ tom: 'success', texto: 'Seus dados foram atualizados.' });
    },
  });

  if (!usuario) {
    return null;
  }

  const erroNome = !nome.trim() ? 'Informe o nome.' : undefined;
  const alterado =
    nome.trim() !== usuario.nome ||
    (profissao.trim() || null) !== (usuario.profissao ?? null);

  // 409: the name already exists or appears in the history (the server says which).
  const erroServidor =
    salvar.error instanceof ApiError && salvar.error.status === 409
      ? salvar.error.message
      : undefined;
  const erroGenerico =
    salvar.isError && !erroServidor ? errorMessage(salvar.error) : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (erroNome || !alterado) {
      return;
    }
    salvar.mutate();
  };

  return (
    <PageLayout>
      <PageHeader
        title="Perfil"
        description="Seus dados de acesso e de identificação."
        actions={
          <Button variant="secondary" onClick={() => navigate('/perfil/senha')}>
            Alterar senha
          </Button>
        }
      />

      <Card padding="lg">
        <form className="app-section" onSubmit={submit} noValidate>
          {erroGenerico && (
            <InlineBanner tone="danger">{erroGenerico}</InlineBanner>
          )}

          <div className="app-form-grid">
            <Input
              label="Nome"
              autoComplete="name"
              maxLength={120}
              value={nome}
              disabled={salvar.isPending}
              error={enviado ? (erroNome ?? erroServidor) : erroServidor}
              hint="Se o seu nome já consta em itens ou lançamentos, só um administrador pode alterá-lo."
              onChange={event => {
                setNome(event.target.value);
                salvar.reset();
              }}
            />
            <Input
              label="Profissão"
              autoComplete="organization-title"
              maxLength={120}
              value={profissao}
              disabled={salvar.isPending}
              onChange={event => {
                setProfissao(event.target.value);
                salvar.reset();
              }}
            />
            <Input
              label="E-mail"
              value={usuario.email}
              readOnly
              hint="Só um administrador altera o e-mail."
            />
            <Input
              label="Perfil de acesso"
              value={PERFIL_LABEL[usuario.perfil]}
              readOnly
              hint="Só um administrador altera o perfil de permissão."
            />
          </div>

          <div className="app-actions">
            <Button
              type="submit"
              loading={salvar.isPending}
              disabled={!alterado}
            >
              Salvar alterações
            </Button>
          </div>
        </form>
      </Card>
    </PageLayout>
  );
}
