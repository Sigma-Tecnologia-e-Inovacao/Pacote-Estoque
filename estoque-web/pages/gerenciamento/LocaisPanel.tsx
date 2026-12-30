import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InlineBanner,
  Input,
  Select,
  Spinner,
  Textarea,
  Toggle,
} from 'br-inova-design-system';
import { callApi, errorMessage } from '../../api/apiError';
import { localizacoesApi } from '../../api/client';
import type { LocalizacaoNoDto } from '../../api/generated';
import {
  arvoreDeLocaisQuery,
  itensKey,
  locaisKey,
  movimentacoesKey,
  tiposDeLocalQuery,
} from '../../api/queries';
import { useSessao } from '../../auth/session';
import { DialogoModal } from '../../components/DialogoModal';
import { EtiquetasModal } from '../../components/EtiquetasModal';
import { useAvisos } from '../../hooks/useAvisos';
import { descreverUsos, emUso } from '../../lib/usos';
import { TiposDeLocalDialogo } from './TiposDeLocalDialogo';

type Dialogo =
  | { tipo: 'novo'; paiId?: number }
  | { tipo: 'editar'; local: LocalizacaoNoDto }
  | { tipo: 'mover'; local: LocalizacaoNoDto }
  | { tipo: 'inativar'; local: LocalizacaoNoDto }
  | { tipo: 'excluir'; local: LocalizacaoNoDto }
  | { tipo: 'tipos' }
  | { tipo: 'etiquetas'; ids: number[] };

/** Todos os nós da árvore, em ordem (pai antes dos filhos). */
function achatar(nos: LocalizacaoNoDto[]): LocalizacaoNoDto[] {
  return nos.flatMap((n) => [n, ...achatar(n.filhos)]);
}

/** Os ids do nó e de tudo o que está dentro dele. */
function idsDe(no: LocalizacaoNoDto): Set<number> {
  return new Set(achatar([no]).map((n) => n.id));
}

/**
 * Aba Localizações do gerenciamento: a árvore de locais (expansível), com criar, renomear, mover,
 * inativar e excluir conforme o perfil, e o cadastro dos tipos de local. Editor cria, edita e exclui;
 * só o Admin move e inativa (a API recusa os demais). Local de sistema não tem ações.
 */
export function LocaisPanel() {
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const { podeEditar, ehAdmin } = useSessao();
  const [inativos, setInativos] = useState(false);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Locais expandidos pela pessoa; por padrão tudo começa recolhido.
  const [expandidos, setExpandidos] = useState<Set<number>>(new Set());

  const arvoreQ = useQuery(arvoreDeLocaisQuery(inativos));
  const raizes = useMemo(() => arvoreQ.data?.itens ?? [], [arvoreQ.data]);

  // Nomes aparecem em listas, itens e relatórios: atualiza tudo depois de uma mudança.
  const atualizar = async () => {
    await queryClient.invalidateQueries({ queryKey: locaisKey });
    await queryClient.invalidateQueries({ queryKey: ['localizacoes'] });
    await queryClient.invalidateQueries({ queryKey: itensKey });
    await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
  };

  const alternar = (id: number) =>
    setExpandidos((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });

  const abrir = (proximo: Dialogo) => {
    setAviso(null);
    setDialogo(proximo);
  };

  return (
    <div className="app-section">
      {aviso && (
        <InlineBanner tone="danger" onDismiss={() => setAviso(null)}>
          <span aria-live="polite">{aviso}</span>
        </InlineBanner>
      )}

      <div className="app-row app-row--between">
        <Toggle
          label="Mostrar inativos"
          checked={inativos}
          onChange={setInativos}
        />
        {podeEditar && (
          <div className="app-row">
            <Button
              variant="secondary"
              onClick={() => abrir({ tipo: 'tipos' })}
            >
              Tipos de local
            </Button>
            <Button onClick={() => abrir({ tipo: 'novo' })}>Novo local</Button>
          </div>
        )}
      </div>

      {arvoreQ.isError && !arvoreQ.data ? (
        <ErrorState
          title="Não foi possível carregar as localizações"
          message={errorMessage(arvoreQ.error)}
          onRetry={() => arvoreQ.refetch()}
        />
      ) : arvoreQ.isLoading ? (
        <div className="app-center">
          <Spinner label="Carregando localizações…" />
        </div>
      ) : raizes.length === 0 ? (
        <EmptyState
          title="Nenhuma localização cadastrada"
          description="Cadastre a primeira localização para usá-la nas listas de seleção."
          action={
            podeEditar ? (
              <Button
                variant="secondary"
                onClick={() => abrir({ tipo: 'novo' })}
              >
                Novo local
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card padding="none">
          <ul className="app-arvore" aria-label="Árvore de locais">
            {raizes.map((no) => (
              <Ramo
                key={no.id}
                no={no}
                expandidos={expandidos}
                alternar={alternar}
                abrir={abrir}
                podeEditar={podeEditar}
                ehAdmin={ehAdmin}
              />
            ))}
          </ul>
        </Card>
      )}

      {dialogo?.tipo === 'etiquetas' && (
        <EtiquetasModal
          tipo="local"
          ids={dialogo.ids}
          onFechar={() => setDialogo(null)}
        />
      )}
      {dialogo?.tipo === 'tipos' && (
        <TiposDeLocalDialogo onFechar={() => setDialogo(null)} />
      )}
      {(dialogo?.tipo === 'novo' || dialogo?.tipo === 'editar') && (
        <FormularioLocal
          key={dialogo.tipo === 'editar' ? dialogo.local.id : 'novo'}
          local={dialogo.tipo === 'editar' ? dialogo.local : null}
          paiInicial={dialogo.tipo === 'novo' ? dialogo.paiId : undefined}
          raizes={raizes}
          onFechar={() => setDialogo(null)}
          onSalvo={async (mensagem) => {
            setDialogo(null);
            avisar({ tom: 'success', texto: mensagem });
            await atualizar();
          }}
        />
      )}
      {dialogo?.tipo === 'mover' && (
        <MoverLocal
          local={dialogo.local}
          raizes={raizes}
          onFechar={() => setDialogo(null)}
          onSalvo={async (mensagem) => {
            setDialogo(null);
            avisar({ tom: 'success', texto: mensagem });
            await atualizar();
          }}
        />
      )}
      {dialogo?.tipo === 'inativar' && (
        <InativarLocal
          local={dialogo.local}
          onFechar={() => setDialogo(null)}
          onSalvo={async (mensagem) => {
            setDialogo(null);
            avisar({ tom: 'success', texto: mensagem });
            await atualizar();
          }}
        />
      )}
      {dialogo?.tipo === 'excluir' && (
        <ExcluirLocal
          local={dialogo.local}
          ehAdmin={ehAdmin}
          onFechar={() => setDialogo(null)}
          onInativar={() =>
            setDialogo({ tipo: 'inativar', local: dialogo.local })
          }
          onExcluido={async (mensagem) => {
            setDialogo(null);
            avisar({ tom: 'success', texto: mensagem });
            await atualizar();
          }}
          onErro={async (mensagem) => {
            setDialogo(null);
            setAviso(mensagem);
            await atualizar();
          }}
        />
      )}
    </div>
  );
}

interface RamoProps {
  no: LocalizacaoNoDto;
  expandidos: Set<number>;
  alternar: (id: number) => void;
  abrir: (dialogo: Dialogo) => void;
  podeEditar: boolean;
  ehAdmin: boolean;
}

/** Um local e, aninhados dentro dele, os locais que ele contém. */
function Ramo({
  no,
  expandidos,
  alternar,
  abrir,
  podeEditar,
  ehAdmin,
}: RamoProps) {
  const temFilhos = no.filhos.length > 0;
  const aberto = expandidos.has(no.id);
  // Local de sistema não é editado por ninguém (a API também recusa).
  const comAcoes = podeEditar && !no.sistema;

  return (
    <li className="app-arvore__item">
      <div
        className={
          'app-arvore__linha' + (no.ativo ? '' : ' app-arvore__linha--inativo')
        }
      >
        <div className="app-arvore__info">
          {temFilhos ? (
            <button
              type="button"
              className="app-arvore__seta"
              aria-expanded={aberto}
              aria-label={`${aberto ? 'Recolher' : 'Expandir'} ${no.nome}`}
              onClick={() => alternar(no.id)}
            >
              <span aria-hidden="true">{aberto ? '▾' : '▸'}</span>
            </button>
          ) : (
            <span className="app-arvore__seta app-arvore__seta--vazia" />
          )}
          <span className="app-arvore__nome">
            <span className="app-strong">{no.nome}</span>
            {no.tipoNome && (
              <span className="app-arvore__tipo">{no.tipoNome}</span>
            )}
            <span className="app-arvore__codigo">{no.codigo}</span>
            {no.sistema && <Badge variant="default">Local do sistema</Badge>}
            {!no.ativo && <Badge variant="default">Inativo</Badge>}
            {emUso(no.usos) && (
              <span className="app-muted">{descreverUsos(no.usos)}</span>
            )}
          </span>
        </div>
        <div className="app-arvore__acoes">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Etiqueta de ${no.nome}`}
            onClick={() => abrir({ tipo: 'etiquetas', ids: [no.id] })}
          >
            Etiqueta
          </Button>
          {temFilhos && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Etiquetas de ${no.nome} e do que há dentro`}
              onClick={() =>
                abrir({
                  tipo: 'etiquetas',
                  ids: achatar([no]).map((n) => n.id),
                })
              }
            >
              Etiquetas do grupo
            </Button>
          )}
          {comAcoes && (
            <>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Adicionar local dentro de ${no.nome}`}
                onClick={() => abrir({ tipo: 'novo', paiId: no.id })}
              >
                Adicionar
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Editar ${no.nome}`}
                onClick={() => abrir({ tipo: 'editar', local: no })}
              >
                Editar
              </Button>
              {ehAdmin && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Mover ${no.nome}`}
                  onClick={() => abrir({ tipo: 'mover', local: no })}
                >
                  Mover
                </Button>
              )}
              {ehAdmin && no.ativo && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Inativar ${no.nome}`}
                  onClick={() => abrir({ tipo: 'inativar', local: no })}
                >
                  Inativar
                </Button>
              )}
              {ehAdmin && !no.ativo && <Reativar no={no} />}
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Excluir ${no.nome}`}
                onClick={() => abrir({ tipo: 'excluir', local: no })}
              >
                Excluir
              </Button>
            </>
          )}
        </div>
      </div>
      {temFilhos && aberto && (
        <ul className="app-arvore__filhos">
          {no.filhos.map((filho) => (
            <Ramo
              key={filho.id}
              no={filho}
              expandidos={expandidos}
              alternar={alternar}
              abrir={abrir}
              podeEditar={podeEditar}
              ehAdmin={ehAdmin}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Reativar não pede confirmação: é desfazer a inativação. */
function Reativar({ no }: { no: LocalizacaoNoDto }) {
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const reativarM = useMutation({
    mutationFn: () =>
      callApi(() =>
        localizacoesApi.localizacoesControllerUpdate({
          id: no.id,
          updateLocalizacaoDto: { ativo: true },
        }),
      ),
    onSuccess: async () => {
      avisar({ tom: 'success', texto: `${no.nome} foi reativado.` });
      await queryClient.invalidateQueries({ queryKey: locaisKey });
      await queryClient.invalidateQueries({ queryKey: ['localizacoes'] });
    },
    onError: (error) => avisar({ tom: 'danger', texto: errorMessage(error) }),
  });
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Reativar ${no.nome}`}
      onClick={() => reativarM.mutate()}
      loading={reativarM.isPending}
    >
      Reativar
    </Button>
  );
}

/** Opções de local pai: locais ativos que não são de sistema, com o caminho completo. */
function opcoesDePai(
  raizes: LocalizacaoNoDto[],
  excluir?: Set<number>,
): { value: string; label: string }[] {
  return achatar(raizes)
    .filter((n) => n.ativo && !n.sistema && !excluir?.has(n.id))
    .map((n) => ({ value: String(n.id), label: n.caminho }));
}

interface FormularioProps {
  local: LocalizacaoNoDto | null;
  paiInicial?: number;
  raizes: LocalizacaoNoDto[];
  onFechar: () => void;
  onSalvo: (mensagem: string) => Promise<void>;
}

function FormularioLocal({
  local,
  paiInicial,
  raizes,
  onFechar,
  onSalvo,
}: FormularioProps) {
  const editando = !!local;
  const tiposQ = useQuery(tiposDeLocalQuery(false));
  const [nome, setNome] = useState(local?.nome ?? '');
  const [tipoId, setTipoId] = useState(
    local?.tipoId ? String(local.tipoId) : '',
  );
  const [paiId, setPaiId] = useState(paiInicial ? String(paiInicial) : '');
  const [descricao, setDescricao] = useState(local?.descricao ?? '');
  const [enviado, setEnviado] = useState(false);

  const tipos = tiposQ.data?.itens ?? [];
  const tipo = tipos.find((t) => String(t.id) === tipoId);
  const opcoesDeTipo = [
    { value: '', label: 'Sem tipo' },
    ...tipos.map((t) => ({ value: String(t.id), label: t.nome })),
    // O tipo atual do local, se foi inativado depois, continua visível.
    ...(local?.tipoId && !tipos.some((t) => t.id === local.tipoId)
      ? [
          {
            value: String(local.tipoId),
            label: local.tipoNome ?? 'Tipo inativo',
          },
        ]
      : []),
  ];

  const salvarM = useMutation({
    mutationFn: () =>
      local
        ? callApi(() =>
            localizacoesApi.localizacoesControllerUpdate({
              id: local.id,
              updateLocalizacaoDto: {
                nome: nome.trim(),
                descricao: descricao.trim(),
                tipoId: tipoId ? Number(tipoId) : null,
              },
            }),
          )
        : callApi(() =>
            localizacoesApi.localizacoesControllerCreate({
              createLocalizacaoDto: {
                nome: nome.trim(),
                ...(paiId ? { paiId: Number(paiId) } : {}),
                ...(tipoId ? { tipoId: Number(tipoId) } : {}),
                ...(descricao.trim() ? { descricao: descricao.trim() } : {}),
              },
            }),
          ),
    onSuccess: (saved) =>
      onSalvo(
        editando
          ? `${saved.nome} foi atualizado.`
          : `${saved.nome} foi cadastrado (${saved.codigo}).`,
      ),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (!nome.trim()) return;
    salvarM.mutate();
  };

  const titulo = editando ? 'Editar local' : 'Novo local';
  const mudou = () => {
    if (salvarM.isError) salvarM.reset();
  };

  return (
    <DialogoModal
      titulo={titulo}
      onFechar={onFechar}
      ocupado={salvarM.isPending}
    >
      <form
        className="app-dialog__body"
        onSubmit={submit}
        noValidate
        aria-label={titulo}
      >
        <h3 className="app-h3">{titulo}</h3>
        {salvarM.isError && (
          <InlineBanner tone="danger">
            {errorMessage(salvarM.error)}
          </InlineBanner>
        )}
        <div className="app-form-grid">
          <Input
            label="Nome"
            required
            value={nome}
            maxLength={120}
            disabled={salvarM.isPending}
            error={enviado && !nome.trim() ? 'Informe o nome.' : undefined}
            hint='O nome é único dentro do mesmo local e não pode ter o caractere ">".'
            onChange={(event) => {
              setNome(event.target.value);
              mudou();
            }}
          />
          <Select
            label="Tipo"
            value={tipoId}
            options={opcoesDeTipo}
            disabled={salvarM.isPending}
            onChange={(event) => {
              setTipoId(event.target.value);
              mudou();
            }}
          />
          {!editando && (
            <Select
              label="Local pai"
              value={paiId}
              options={[
                { value: '', label: 'Raiz (sem local pai)' },
                ...opcoesDePai(raizes),
              ]}
              disabled={salvarM.isPending}
              onChange={(event) => {
                setPaiId(event.target.value);
                mudou();
              }}
            />
          )}
        </div>
        {editando ? (
          <span className="app-hint">
            Código: <span className="app-arvore__codigo">{local.codigo}</span>{' '}
            (não muda).
          </span>
        ) : (
          <span className="app-hint">
            Código:{' '}
            <span className="app-arvore__codigo">
              {tipo?.sigla ? `${tipo.sigla}-` : 'END-'}
            </span>{' '}
            — o número é gerado ao salvar.
          </span>
        )}
        <Textarea
          label="Descrição"
          value={descricao}
          maxLength={300}
          rows={2}
          disabled={salvarM.isPending}
          hint="Opcional."
          onChange={(event) => {
            setDescricao(event.target.value);
            mudou();
          }}
        />
        <div className="app-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={onFechar}
            disabled={salvarM.isPending}
          >
            Cancelar
          </Button>
          <Button type="submit" loading={salvarM.isPending}>
            {editando ? 'Salvar alterações' : 'Cadastrar'}
          </Button>
        </div>
      </form>
    </DialogoModal>
  );
}

function MoverLocal({
  local,
  raizes,
  onFechar,
  onSalvo,
}: {
  local: LocalizacaoNoDto;
  raizes: LocalizacaoNoDto[];
  onFechar: () => void;
  onSalvo: (mensagem: string) => Promise<void>;
}) {
  const [paiId, setPaiId] = useState(local.paiId ? String(local.paiId) : '');
  // Nem o próprio local nem o que está dentro dele podem ser o novo pai (seria um ciclo).
  const opcoes = [
    { value: '', label: 'Raiz (sem local pai)' },
    ...opcoesDePai(raizes, idsDe(local)),
  ];

  const moverM = useMutation({
    mutationFn: () =>
      callApi(() =>
        localizacoesApi.localizacoesControllerMover({
          id: local.id,
          moverLocalizacaoDto: { paiId: paiId ? Number(paiId) : null },
        }),
      ),
    onSuccess: (moved) => onSalvo(`${moved.nome} foi movido.`),
  });

  return (
    <DialogoModal
      titulo="Mover local"
      onFechar={onFechar}
      ocupado={moverM.isPending}
    >
      <form
        className="app-dialog__body"
        noValidate
        aria-label="Mover local"
        onSubmit={(event) => {
          event.preventDefault();
          moverM.mutate();
        }}
      >
        <h3 className="app-h3">Mover “{local.nome}”</h3>
        {moverM.isError && (
          <InlineBanner tone="danger">
            {errorMessage(moverM.error)}
          </InlineBanner>
        )}
        <Select
          label="Novo local pai"
          value={paiId}
          options={opcoes}
          disabled={moverM.isPending}
          onChange={(event) => {
            setPaiId(event.target.value);
            if (moverM.isError) moverM.reset();
          }}
        />
        <span className="app-hint">
          O código do local não muda. Local com saldo ou item não pode receber
          outros locais dentro.
        </span>
        <div className="app-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={onFechar}
            disabled={moverM.isPending}
          >
            Cancelar
          </Button>
          <Button type="submit" loading={moverM.isPending}>
            Mover
          </Button>
        </div>
      </form>
    </DialogoModal>
  );
}

function InativarLocal({
  local,
  onFechar,
  onSalvo,
}: {
  local: LocalizacaoNoDto;
  onFechar: () => void;
  onSalvo: (mensagem: string) => Promise<void>;
}) {
  const inativarM = useMutation({
    mutationFn: () =>
      callApi(() =>
        localizacoesApi.localizacoesControllerUpdate({
          id: local.id,
          updateLocalizacaoDto: { ativo: false },
        }),
      ),
    onSuccess: () =>
      onSalvo(`${local.nome} foi inativado e saiu das listas de seleção.`),
  });

  return (
    <DialogoModal
      titulo="Inativar local"
      onFechar={onFechar}
      ocupado={inativarM.isPending}
    >
      <div className="app-dialog__body">
        <h3 className="app-h3">Inativar “{local.nome}”?</h3>
        {inativarM.isError && (
          <InlineBanner tone="danger">
            {errorMessage(inativarM.error)}
          </InlineBanner>
        )}
        <span>
          O local sai das listas de seleção, mas continua nos itens e nos
          lançamentos. Para inativar, ele não pode ter locais ativos dentro nem
          saldo.
        </span>
        <div className="app-actions">
          <Button
            variant="ghost"
            onClick={onFechar}
            disabled={inativarM.isPending}
          >
            Cancelar
          </Button>
          <Button
            variant="secondary"
            onClick={() => inativarM.mutate()}
            loading={inativarM.isPending}
          >
            Inativar
          </Button>
        </div>
      </div>
    </DialogoModal>
  );
}

function ExcluirLocal({
  local,
  ehAdmin,
  onFechar,
  onInativar,
  onExcluido,
  onErro,
}: {
  local: LocalizacaoNoDto;
  ehAdmin: boolean;
  onFechar: () => void;
  onInativar: () => void;
  onExcluido: (mensagem: string) => Promise<void>;
  onErro: (mensagem: string) => Promise<void>;
}) {
  const excluirM = useMutation({
    mutationFn: () =>
      callApi(() =>
        localizacoesApi.localizacoesControllerRemove({ id: local.id }),
      ),
    onSuccess: () => onExcluido(`${local.nome} foi excluído.`),
    // 409: a API recusou e não apagou nada; ela diz o motivo (em uso, locais dentro).
    onError: (error) => onErro(errorMessage(error)),
  });

  if (emUso(local.usos)) {
    return (
      <DialogoModal titulo="Excluir local" onFechar={onFechar}>
        <div className="app-dialog__body">
          <h3 className="app-h3">Não é possível excluir</h3>
          <span>
            “{local.nome}” está em uso por {descreverUsos(local.usos)}. Nada
            será apagado.
          </span>
          {ehAdmin && local.ativo && (
            <span className="app-hint">
              Para tirá-lo das listas de seleção sem apagar dados, inative-o.
            </span>
          )}
          <div className="app-actions">
            <Button variant="ghost" onClick={onFechar}>
              Fechar
            </Button>
            {ehAdmin && local.ativo && (
              <Button variant="secondary" onClick={onInativar}>
                Inativar
              </Button>
            )}
          </div>
        </div>
      </DialogoModal>
    );
  }

  return (
    <DialogoModal
      titulo="Excluir local"
      onFechar={onFechar}
      ocupado={excluirM.isPending}
    >
      <div className="app-dialog__body">
        <h3 className="app-h3">Excluir “{local.nome}”?</h3>
        <span className="app-hint">
          Ninguém usa este local. A exclusão não pode ser desfeita. Local com
          locais dentro não pode ser excluído.
        </span>
        <div className="app-actions">
          <Button
            variant="ghost"
            onClick={onFechar}
            disabled={excluirM.isPending}
          >
            Cancelar
          </Button>
          <Button
            variant="danger"
            onClick={() => excluirM.mutate()}
            loading={excluirM.isPending}
          >
            Excluir
          </Button>
        </div>
      </div>
    </DialogoModal>
  );
}
