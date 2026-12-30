import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AnchoredPopover,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InlineBanner,
  Input,
  Select,
} from 'br-inova-design-system';
import { FiltroSuspenso } from '../../components/FiltroSuspenso';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { DataTable } from '../../components/DataTable';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { usuariosApi } from '../../api/client';
import { Perfil } from '../../api/generated';
import type { UsuarioResponseDto } from '../../api/generated';
import { meKey, PERFIL_LABEL } from '../../auth/session';
import { Ausente } from '../../components/Ausente';
import { DialogoModal } from '../../components/DialogoModal';
import { useAvisos } from '../../hooks/useAvisos';
import { PageLayout } from '../../components/PageLayout';
import { ExportarLista } from '../../components/ExportarLista';
import { useDebounced } from '../../hooks/useDebounced';
import { ordenarLinhas } from '../../lib/ordenacao';
import type { Ordenacao } from '../../lib/ordenacao';
import { colunasParaExportar, leitorDeOrdem } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';

const PERFIL_VARIANT = {
  [Perfil.Admin]: 'info',
  [Perfil.Editor]: 'success',
  [Perfil.Visualizador]: 'default',
} as const;

const PERFIL_DESCRICAO: Record<Perfil, string> = {
  [Perfil.Admin]: 'Admin — acesso total, inclusive a gestão de usuários',
  [Perfil.Editor]:
    'Editor — cria e edita itens e lançamentos, sem gerir usuários',
  [Perfil.Visualizador]: 'Visualizador — somente consulta',
};

const SITUACAO = [
  { value: '', label: 'Todos' },
  { value: 'true', label: 'Ativos' },
  { value: 'false', label: 'Inativos' },
];

interface Valores {
  nome: string;
  email: string;
  profissao: string;
  perfil: Perfil;
  senha: string;
}

type Formulario =
  { modo: 'novo' } | { modo: 'editar'; usuario: UsuarioResponseDto };

const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Admin-only page: every usuário with name, profession and profile. The same
 * `usuario` cadastro that names the author of each item and movement, now
 * also the account that signs in. Create, edit, change the profile, set or
 * reset the password and deactivate (with confirmation). The server refuses
 * to deactivate or demote the last active administrator.
 */
export function Usuarios({ incorporado = false }: { incorporado?: boolean }) {
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const [busca, setBusca] = useState('');
  const buscaDebounced = useDebounced(busca.trim(), 300);
  const [situacao, setSituacao] = useState('');
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [aviso, setAviso] = useState<{
    tom: 'success' | 'danger';
    texto: string;
  } | null>(null);
  const [desativacao, setDesativacao] = useState<{
    usuario: UsuarioResponseDto;
    el: HTMLElement;
  } | null>(null);

  const listaQ = useQuery({
    queryKey: ['usuarios', 'admin', buscaDebounced, situacao],
    queryFn: () =>
      callApi(() =>
        usuariosApi.usuariosControllerFindAll({
          busca: buscaDebounced || undefined,
          ativo: situacao === '' ? undefined : situacao === 'true',
        }),
      ),
    placeholderData: previous => previous,
  });

  const atualizar = async () => {
    await queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    // The admin may have changed their own profile or name.
    await queryClient.invalidateQueries({ queryKey: meKey });
  };

  const alterarAtivo = useMutation({
    mutationFn: ({
      usuario,
      ativo,
    }: {
      usuario: UsuarioResponseDto;
      ativo: boolean;
    }) =>
      callApi(() =>
        usuariosApi.usuariosControllerUpdate({
          id: usuario.id,
          updateUsuarioDto: { ativo },
        }),
      ),
    onSuccess: async (_, { usuario, ativo }) => {
      setDesativacao(null);
      avisar({
        tom: 'success',
        texto: ativo
          ? `${usuario.nome} foi reativado.`
          : `${usuario.nome} foi desativado e perdeu o acesso.`,
      });
      await atualizar();
    },
    onError: error => {
      setDesativacao(null);
      setAviso({ tom: 'danger', texto: errorMessage(error) });
    },
  });

  const [ordem, setOrdem] = useState<Ordenacao | null>(null);
  const usuarios = listaQ.data ?? [];

  const colunas: ColunaApp<UsuarioResponseDto>[] = [
    {
      key: 'nome',
      header: 'Nome',
      sortable: true,
      ordem: u => u.nome,
      render: u => <span className="app-strong">{u.nome}</span>,
      exportar: { valor: u => u.nome },
    },
    {
      key: 'profissao',
      header: 'Profissão',
      sortable: true,
      ordem: u => u.profissao,
      render: u => u.profissao ?? <Ausente />,
      exportar: { valor: u => u.profissao },
    },
    {
      key: 'perfil',
      header: 'Perfil',
      sortable: true,
      ordem: u => PERFIL_LABEL[u.perfil],
      exportar: { valor: u => PERFIL_LABEL[u.perfil] },
      render: u => (
        <Badge variant={PERFIL_VARIANT[u.perfil]}>
          {PERFIL_LABEL[u.perfil]}
        </Badge>
      ),
    },
    {
      key: 'email',
      header: 'E-mail',
      sortable: true,
      ordem: u => u.email,
      exportar: { valor: u => u.email },
      render: u => u.email ?? <span className="app-missing">Sem acesso</span>,
    },
    {
      key: 'ativo',
      header: 'Situação',
      sortable: true,
      ordem: u => (u.ativo ? 0 : 1),
      exportar: { valor: u => (u.ativo ? 'Ativo' : 'Inativo') },
      render: u => (
        <Badge variant={u.ativo ? 'success' : 'default'}>
          {u.ativo ? 'Ativo' : 'Inativo'}
        </Badge>
      ),
    },
    {
      key: 'acoes',
      header: 'Ações',
      hideHeader: true,
      align: 'right',
      render: u => (
        <span className="app-acoes-linha">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Editar ${u.nome}`}
            onClick={() => {
              setAviso(null);
              setFormulario({ modo: 'editar', usuario: u });
            }}
          >
            Editar
          </Button>
          {u.ativo ? (
            <Button
              variant="ghost"
              size="sm"
              aria-haspopup="dialog"
              aria-label={`Desativar ${u.nome}`}
              onClick={event => {
                // Read the element now: `currentTarget` is null once the handler returns.
                const el = event.currentTarget;
                setAviso(null);
                setDesativacao(atual =>
                  atual?.usuario.id === u.id ? null : { usuario: u, el },
                );
              }}
            >
              Desativar
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Reativar ${u.nome}`}
              loading={
                alterarAtivo.isPending &&
                alterarAtivo.variables?.usuario.id === u.id
              }
              onClick={() => {
                setAviso(null);
                alterarAtivo.mutate({ usuario: u, ativo: true });
              }}
            >
              Reativar
            </Button>
          )}
        </span>
      ),
    },
  ];
  const linhas = ordenarLinhas(usuarios, ordem, leitorDeOrdem(colunas));

  const acoes = (
    <span className="app-row">
      <ExportarLista
        colunas={colunasParaExportar(colunas)}
        obterLinhas={() => linhas}
        arquivo="usuarios"
        planilha="Usuários"
        disabled={linhas.length === 0}
      />
      <Button
        onClick={() => {
          setAviso(null);
          setFormulario({ modo: 'novo' });
        }}
      >
        Novo usuário
      </Button>
    </span>
  );
  // Inside the Administrativo tabs the page frame and title belong to the parent.
  const Quadro = incorporado ? SecaoIncorporada : PageLayout;

  return (
    <Quadro>
      {incorporado ? (
        <div className="app-row app-row--end">{acoes}</div>
      ) : (
        <CabecalhoPagina
          title="Usuários"
          description="Contas de acesso, profissão e perfil de permissão de cada pessoa."
          actions={acoes}
        />
      )}

      {aviso && (
        <InlineBanner tone={aviso.tom} onDismiss={() => setAviso(null)}>
          <span aria-live="polite">{aviso.texto}</span>
        </InlineBanner>
      )}

      {formulario && (
        <FormularioUsuario
          key={formulario.modo === 'editar' ? formulario.usuario.id : 'novo'}
          formulario={formulario}
          onCancelar={() => setFormulario(null)}
          onSalvo={async mensagem => {
            setFormulario(null);
            avisar({ tom: 'success', texto: mensagem });
            await atualizar();
          }}
        />
      )}

      <Card padding="sm">
        <div className="app-filters">
          <Input
            label="Buscar usuários"
            placeholder="Nome ou e-mail"
            value={busca}
            onChange={event => setBusca(event.target.value)}
          />
          <div className="app-stack-1">
            <span className="app-label">Situação</span>
            <FiltroSuspenso
              rotulo="Situação"
              ariaLabel="Filtrar por situação"
              options={SITUACAO}
              value={situacao}
              onChange={setSituacao}
            />
          </div>
        </div>
      </Card>

      {listaQ.isError && !listaQ.data ? (
        <ErrorState
          title="Não foi possível carregar os usuários"
          message={errorMessage(listaQ.error)}
          onRetry={() => listaQ.refetch()}
        />
      ) : (
        <Card padding="none">
          <DataTable
            caption="Usuários"
            columns={colunas}
            rows={linhas}
            rowKey="id"
            sort={ordem}
            onSortChange={setOrdem}
            loading={listaQ.isLoading}
            loadingLabel="Carregando usuários…"
            stickyFirstColumn={false}
            emptyState={
              <EmptyState
                title="Nenhum usuário encontrado"
                description="Nenhum usuário corresponde à busca e aos filtros atuais."
              />
            }
          />
        </Card>
      )}

      <AnchoredPopover
        open={!!desativacao}
        anchor={desativacao?.el ?? null}
        onClose={() => setDesativacao(null)}
        ariaLabel={
          desativacao ? `Desativar ${desativacao.usuario.nome}` : 'Desativar'
        }
      >
        {desativacao && (
          <div className="app-apop">
            <span className="app-strong">
              Desativar “{desativacao.usuario.nome}”?
            </span>
            <span className="app-hint">
              A pessoa perde o acesso agora e as sessões abertas dela são
              encerradas. O que ela já registrou continua no histórico. Dá para
              reativar depois.
            </span>
            <div className="app-actions">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDesativacao(null)}
                disabled={alterarAtivo.isPending}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={alterarAtivo.isPending}
                onClick={() =>
                  alterarAtivo.mutate({
                    usuario: desativacao.usuario,
                    ativo: false,
                  })
                }
              >
                Desativar
              </Button>
            </div>
          </div>
        )}
      </AnchoredPopover>
    </Quadro>
  );
}

function SecaoIncorporada({ children }: { children: ReactNode }) {
  return <div className="app-section">{children}</div>;
}

function FormularioUsuario({
  formulario,
  onCancelar,
  onSalvo,
}: {
  formulario: Formulario;
  onCancelar: () => void;
  onSalvo: (mensagem: string) => Promise<void>;
}) {
  const editando = formulario.modo === 'editar';
  const usuario = formulario.modo === 'editar' ? formulario.usuario : null;
  const [valores, setValores] = useState<Valores>({
    nome: usuario?.nome ?? '',
    email: usuario?.email ?? '',
    profissao: usuario?.profissao ?? '',
    perfil: usuario?.perfil ?? Perfil.Visualizador,
    senha: '',
  });
  const [enviado, setEnviado] = useState(false);
  const semAcesso = !!usuario && !usuario.temAcesso;
  // The name of someone who already appears in the history cannot change.
  const nomeTravado =
    !!usuario && usuario.usos.itens + usuario.usos.movimentacoes > 0;

  const salvar = useMutation({
    mutationFn: () => {
      const profissao = valores.profissao.trim();
      if (usuario) {
        return callApi(() =>
          usuariosApi.usuariosControllerUpdate({
            id: usuario.id,
            updateUsuarioDto: {
              nome: valores.nome.trim(),
              profissao: profissao || null,
              perfil: valores.perfil,
              // Only what was filled in: an empty password keeps the current one.
              ...(valores.senha ? { senha: valores.senha } : {}),
              // A name-only usuário receives its access with the e-mail + password.
              ...(semAcesso && valores.email.trim() && valores.senha
                ? { email: valores.email.trim() }
                : {}),
              ...(!semAcesso && valores.email.trim() !== usuario.email
                ? { email: valores.email.trim() }
                : {}),
            },
          }),
        );
      }
      return callApi(() =>
        usuariosApi.usuariosControllerCreate({
          createUsuarioDto: {
            nome: valores.nome.trim(),
            email: valores.email.trim(),
            profissao: profissao || undefined,
            perfil: valores.perfil,
            senha: valores.senha,
          },
        }),
      );
    },
    onSuccess: saved =>
      onSalvo(
        editando
          ? `${saved.nome} foi atualizado.`
          : `${saved.nome} foi cadastrado.`,
      ),
  });

  const erros: Partial<Record<keyof Valores, string>> = {};
  if (!valores.nome.trim()) erros.nome = 'Informe o nome.';
  const emailObrigatorio = !editando || !semAcesso || !!valores.senha;
  if (emailObrigatorio && !EMAIL_VALIDO.test(valores.email.trim())) {
    erros.email = 'Informe um e-mail válido.';
  }
  if (!editando && valores.senha.length < 8) {
    erros.senha = 'A senha inicial precisa ter pelo menos 8 caracteres.';
  } else if (valores.senha && valores.senha.length < 8) {
    erros.senha = 'A senha precisa ter pelo menos 8 caracteres.';
  } else if (semAcesso && valores.email.trim() && !valores.senha) {
    erros.senha = 'Para dar acesso, informe também a senha.';
  }

  // A conflict names the field that caused it (e-mail or name).
  const erroDoServidor: Partial<Record<keyof Valores, string>> = {};
  if (salvar.error instanceof ApiError) {
    if (salvar.error.code === 'EMAIL_DUPLICADO') {
      erroDoServidor.email = salvar.error.message;
    } else if (salvar.error.code === 'USUARIO_DUPLICADO') {
      erroDoServidor.nome = salvar.error.message;
    }
  }
  const erroGenerico =
    salvar.isError && Object.keys(erroDoServidor).length === 0
      ? errorMessage(salvar.error)
      : null;

  const set =
    <K extends keyof Valores>(campo: K) =>
    (valor: Valores[K]) => {
      setValores(anterior => ({ ...anterior, [campo]: valor }));
      if (salvar.isError) salvar.reset();
    };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (Object.keys(erros).length > 0) {
      return;
    }
    salvar.mutate();
  };

  const titulo = editando ? 'Editar usuário' : 'Novo usuário';

  // Creating and editing share the same popup (the one of Gerenciamento).
  return (
    <DialogoModal
      titulo={titulo}
      onFechar={onCancelar}
      ocupado={salvar.isPending}
    >
      <form
        className="app-dialog__body"
        onSubmit={submit}
        noValidate
        aria-label={titulo}
      >
        <h3 className="app-h3">{titulo}</h3>
        {erroGenerico && (
          <InlineBanner tone="danger">{erroGenerico}</InlineBanner>
        )}
        {semAcesso && (
          <InlineBanner tone="info">
            Este nome só consta no histórico e não consegue entrar. Para dar
            acesso, informe o e-mail e uma senha.
          </InlineBanner>
        )}
        <div className="app-form-grid">
          <Input
            label="Nome"
            required
            value={valores.nome}
            maxLength={120}
            disabled={salvar.isPending || nomeTravado}
            hint={
              nomeTravado
                ? 'Este nome consta no histórico e não pode ser alterado.'
                : undefined
            }
            error={erroDoServidor.nome ?? (enviado ? erros.nome : undefined)}
            onChange={event => set('nome')(event.target.value)}
          />
          <Input
            label="E-mail"
            type="email"
            required={emailObrigatorio}
            autoComplete="off"
            value={valores.email}
            maxLength={254}
            disabled={salvar.isPending}
            error={erroDoServidor.email ?? (enviado ? erros.email : undefined)}
            onChange={event => set('email')(event.target.value)}
          />
          <Input
            label="Profissão"
            value={valores.profissao}
            maxLength={120}
            hint="Opcional."
            disabled={salvar.isPending}
            onChange={event => set('profissao')(event.target.value)}
          />
          <Select
            label="Perfil"
            required
            value={valores.perfil}
            disabled={salvar.isPending}
            options={Object.values(Perfil).map(valor => ({
              value: valor,
              label: PERFIL_DESCRICAO[valor],
            }))}
            onChange={event => set('perfil')(event.target.value as Perfil)}
          />
          <Input
            label={editando ? 'Nova senha' : 'Senha inicial'}
            type="password"
            autoComplete="new-password"
            required={!editando}
            value={valores.senha}
            maxLength={128}
            disabled={salvar.isPending}
            hint={
              editando
                ? 'Deixe em branco para manter a senha atual. Ao redefinir, as sessões abertas da pessoa são encerradas.'
                : 'Mínimo de 8 caracteres. A pessoa pode ser orientada a pedir a troca depois.'
            }
            error={enviado ? erros.senha : undefined}
            onChange={event => set('senha')(event.target.value)}
          />
        </div>
        <div className="app-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancelar}
            disabled={salvar.isPending}
          >
            Cancelar
          </Button>
          <Button type="submit" loading={salvar.isPending}>
            {editando ? 'Salvar alterações' : 'Cadastrar'}
          </Button>
        </div>
      </form>
    </DialogoModal>
  );
}
