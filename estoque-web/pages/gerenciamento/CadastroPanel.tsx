import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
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
  Toggle,
} from 'br-inova-design-system';
import { DataTable } from '../../components/DataTable';
import { errorMessage } from '../../api/apiError';
import { useSessao } from '../../auth/session';
import { useAvisos } from '../../hooks/useAvisos';
import { itensKey, movimentacoesKey } from '../../api/queries';
import { useDebounced } from '../../hooks/useDebounced';
import { ordenarLinhas } from '../../lib/ordenacao';
import type { Ordenacao } from '../../lib/ordenacao';
import { colunasParaExportar, leitorDeOrdem } from '../../lib/tabela';
import type { ColunaApp } from '../../lib/tabela';
import { DialogoModal } from '../../components/DialogoModal';
import { ExportarLista } from '../../components/ExportarLista';
import { descreverUsos, emUso } from '../../lib/usos';
import type { CadastroDef, Registro, Valores } from './cadastros';
import { ProjetoItens } from './ProjetoItens';
import type { ProjetoDoPainel } from './ProjetoItens';

interface Props {
  def: CadastroDef;
}

type Formulario = { modo: 'novo' } | { modo: 'editar'; registro: Registro };

/** A mutation outcome shown above the table (success or a blocked action). */
interface Aviso {
  tom: 'success' | 'danger' | 'warning';
  texto: string;
}

const vazio = (def: CadastroDef): Valores =>
  Object.fromEntries(def.campos.map(c => [c.nome, c.padrao ?? '']));

/**
 * One cadastro (usuários, localizações, projetos or categorias): search, list,
 * create, edit and delete. A record that items or movements still use cannot
 * be deleted — the screen says what depends on it and offers to inactivate it
 * instead; nothing related is ever erased.
 */
export function CadastroPanel({ def }: Props) {
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const { podeEditar } = useSessao();
  const [busca, setBusca] = useState('');
  const buscaDebounced = useDebounced(busca.trim(), 300);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  // Projetos only: the one whose items are open right under its row.
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const comItens = def.id === 'projetos';
  const [exclusao, setExclusao] = useState<{
    registro: Registro;
    el: HTMLElement;
  } | null>(null);

  const listaQ = useQuery({
    queryKey: [def.id, 'gerenciamento', buscaDebounced],
    queryFn: () => def.listar(buscaDebounced),
    placeholderData: previous => previous,
  });

  // Names appear in lists, items and reports: refresh all of them after a change.
  const atualizar = async () => {
    await queryClient.invalidateQueries({ queryKey: [def.id] });
    await queryClient.invalidateQueries({ queryKey: itensKey });
    await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
  };

  const excluirM = useMutation({
    mutationFn: (registro: Registro) => def.excluir(registro.id),
    onSuccess: async (_, registro) => {
      setExclusao(null);
      avisar({
        tom: 'success',
        texto: `${def.rotulo(registro)} foi excluído.`,
      });
      await atualizar();
    },
    onError: async error => {
      setExclusao(null);
      // 409 EM_USO: the API refused and deleted nothing; say why.
      setAviso({ tom: 'danger', texto: errorMessage(error) });
      await atualizar();
    },
  });

  const inativarM = useMutation({
    mutationFn: (registro: Registro) =>
      def.editar(registro.id, def.valores(registro), false),
    onSuccess: async (_, registro) => {
      setExclusao(null);
      avisar({
        tom: 'success',
        texto: `${def.rotulo(registro)} foi inativado e saiu das listas de seleção.`,
      });
      await atualizar();
    },
    onError: error => {
      setExclusao(null);
      setAviso({ tom: 'danger', texto: errorMessage(error) });
    },
  });

  const [ordem, setOrdem] = useState<Ordenacao | null>(null);
  const registros = listaQ.data ?? [];
  const novoRotulo = def.feminino
    ? `Nova ${def.singular}`
    : `Novo ${def.singular}`;

  const colunasDeAcao: ColunaApp<Registro>[] = podeEditar
    ? [
        {
          key: 'acoes',
          header: 'Ações',
          hideHeader: true,
          align: 'right',
          render: r => (
            <span className="app-row app-row--end">
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Editar ${def.rotulo(r)}`}
                onClick={() => {
                  setAviso(null);
                  setFormulario({ modo: 'editar', registro: r });
                }}
              >
                Editar
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-haspopup="dialog"
                aria-label={`Excluir ${def.rotulo(r)}`}
                onClick={event => {
                  // Read the element now: `currentTarget` is null once the handler returns.
                  const el = event.currentTarget;
                  setAviso(null);
                  setExclusao(atual =>
                    atual?.registro.id === r.id ? null : { registro: r, el },
                  );
                }}
              >
                Excluir
              </Button>
            </span>
          ),
        },
      ]
    : [];

  const colunas: ColunaApp<Registro>[] = [
    ...def.colunas,
    {
      key: 'uso',
      header: 'Em uso',
      sortable: true,
      ordem: r => r.usos.itens + r.usos.movimentacoes,
      exportar: [
        { header: 'Itens que usam', tipo: 'inteiro', valor: r => r.usos.itens },
        {
          header: 'Movimentações que usam',
          tipo: 'inteiro',
          valor: r => r.usos.movimentacoes,
        },
      ],
      render: r =>
        emUso(r.usos) ? (
          <span>{descreverUsos(r.usos)}</span>
        ) : (
          <span className="app-muted">Sem uso</span>
        ),
    },
    {
      key: 'ativo',
      header: 'Situação',
      sortable: true,
      ordem: r => (r.ativo ? 0 : 1),
      exportar: { valor: r => (r.ativo ? 'Ativo' : 'Inativo') },
      render: r => (
        <Badge variant={r.ativo ? 'success' : 'default'}>
          {r.ativo ? 'Ativo' : 'Inativo'}
        </Badge>
      ),
    },
    ...colunasDeAcao,
  ];
  const linhas = ordenarLinhas(registros, ordem, leitorDeOrdem(colunas));

  // A projeto that left the list (search, deletion) is forgotten.
  useEffect(() => {
    const lista = listaQ.data;
    if (lista && selecionado && !lista.some(r => r.id === selecionado)) {
      setSelecionado(null);
    }
  }, [listaQ.data, selecionado]);

  return (
    <div className="app-section">
      {aviso && (
        <InlineBanner tone={aviso.tom} onDismiss={() => setAviso(null)}>
          <span aria-live="polite">{aviso.texto}</span>
        </InlineBanner>
      )}

      <div className="app-row app-row--between">
        <div className="app-search">
          <Input
            label={`Buscar ${def.titulo.toLowerCase()}`}
            placeholder="Digite para filtrar a lista"
            value={busca}
            onChange={event => setBusca(event.target.value)}
          />
        </div>
        <div className="app-row">
          <ExportarLista
            colunas={colunasParaExportar(colunas)}
            obterLinhas={() => linhas}
            arquivo={def.id}
            planilha={def.titulo}
            disabled={linhas.length === 0}
          />
          {podeEditar && (
            <Button
              onClick={() => {
                setAviso(null);
                setFormulario({ modo: 'novo' });
              }}
            >
              {novoRotulo}
            </Button>
          )}
        </div>
      </div>

      {formulario && (
        <FormularioCadastro
          // A new key resets the fields when switching between records.
          key={formulario.modo === 'editar' ? formulario.registro.id : 'novo'}
          def={def}
          formulario={formulario}
          onCancelar={() => setFormulario(null)}
          onSalvo={async mensagem => {
            setFormulario(null);
            avisar({ tom: 'success', texto: mensagem });
            await atualizar();
          }}
        />
      )}

      {listaQ.isError && !listaQ.data ? (
        <ErrorState
          title={`Não foi possível carregar ${def.titulo.toLowerCase()}`}
          message={errorMessage(listaQ.error)}
          onRetry={() => listaQ.refetch()}
        />
      ) : (
        <Card padding="none">
          <DataTable
            caption={def.titulo}
            columns={colunas}
            rows={linhas}
            rowKey="id"
            sort={ordem}
            onSortChange={setOrdem}
            loading={listaQ.isLoading}
            loadingLabel={`Carregando ${def.titulo.toLowerCase()}…`}
            stickyFirstColumn={false}
            {...(comItens
              ? {
                  rowClassName: (linha: Registro) =>
                    linha.id === selecionado
                      ? 'app-row-selecionada'
                      : undefined,
                  // The items open right under their own projeto.
                  renderDetail: (linha: Registro) =>
                    linha.id === selecionado ? (
                      <ProjetoItens
                        projeto={linha as unknown as ProjetoDoPainel}
                      />
                    ) : null,
                  onRowClick: (linha: Registro) =>
                    setSelecionado(atual =>
                      atual === linha.id ? null : linha.id,
                    ),
                }
              : {})}
            emptyState={
              buscaDebounced ? (
                <EmptyState
                  title="Nenhum resultado"
                  description={`Nenhum registro corresponde a “${buscaDebounced}”.`}
                  action={
                    <Button variant="secondary" onClick={() => setBusca('')}>
                      Limpar busca
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title={`Nenhum${def.feminino ? 'a' : ''} ${def.singular} cadastrad${def.feminino ? 'a' : 'o'}`}
                  description={`Cadastre ${def.feminino ? 'a primeira' : 'o primeiro'} ${def.singular} para ${def.feminino ? 'usá-la' : 'usá-lo'} nas listas de seleção.`}
                  action={
                    podeEditar ? (
                      <Button
                        variant="secondary"
                        onClick={() => setFormulario({ modo: 'novo' })}
                      >
                        {novoRotulo}
                      </Button>
                    ) : undefined
                  }
                />
              )
            }
          />
        </Card>
      )}
      {comItens && registros.length > 0 && !selecionado && (
        <span className="app-hint">
          Clique num projeto para ver os itens vinculados a ele.
        </span>
      )}

      <AnchoredPopover
        open={!!exclusao}
        anchor={exclusao?.el ?? null}
        onClose={() => setExclusao(null)}
        ariaLabel={
          exclusao ? `Excluir ${def.rotulo(exclusao.registro)}` : 'Excluir'
        }
      >
        {exclusao && (
          <ConfirmarExclusao
            def={def}
            registro={exclusao.registro}
            pendente={excluirM.isPending || inativarM.isPending}
            onCancelar={() => setExclusao(null)}
            onExcluir={() => excluirM.mutate(exclusao.registro)}
            onInativar={() => inativarM.mutate(exclusao.registro)}
          />
        )}
      </AnchoredPopover>
    </div>
  );
}

/** Explicit confirmation, or an explicit block when something still uses the entry. */
function ConfirmarExclusao({
  def,
  registro,
  pendente,
  onCancelar,
  onExcluir,
  onInativar,
}: {
  def: CadastroDef;
  registro: Registro;
  pendente: boolean;
  onCancelar: () => void;
  onExcluir: () => void;
  onInativar: () => void;
}) {
  const rotulo = def.rotulo(registro);

  if (emUso(registro.usos)) {
    return (
      <div className="app-apop">
        <span className="app-strong">Não é possível excluir</span>
        <span>
          “{rotulo}” está em uso por {descreverUsos(registro.usos)}. Nada será
          apagado.
        </span>
        <span className="app-hint">
          Para tirá-lo das listas de seleção sem apagar dados, inative-o.
        </span>
        <div className="app-actions">
          <Button
            variant="ghost"
            size="sm"
            onClick={onCancelar}
            disabled={pendente}
          >
            Fechar
          </Button>
          {registro.ativo && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onInativar}
              loading={pendente}
            >
              Inativar
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-apop">
      <span className="app-strong">Excluir “{rotulo}”?</span>
      <span className="app-hint">
        Ninguém usa este registro. A exclusão não pode ser desfeita.
      </span>
      <div className="app-actions">
        <Button
          variant="ghost"
          size="sm"
          onClick={onCancelar}
          disabled={pendente}
        >
          Cancelar
        </Button>
        <Button
          variant="danger"
          size="sm"
          onClick={onExcluir}
          loading={pendente}
        >
          Excluir
        </Button>
      </div>
    </div>
  );
}

function FormularioCadastro({
  def,
  formulario,
  onCancelar,
  onSalvo,
}: {
  def: CadastroDef;
  formulario: Formulario;
  onCancelar: () => void;
  onSalvo: (mensagem: string) => Promise<void>;
}) {
  const editando = formulario.modo === 'editar';
  const registro = formulario.modo === 'editar' ? formulario.registro : null;
  const [valores, setValores] = useState<Valores>(
    registro ? def.valores(registro) : vazio(def),
  );
  const [ativo, setAtivo] = useState(registro?.ativo ?? true);
  const [enviado, setEnviado] = useState(false);

  const salvar = useMutation({
    mutationFn: () =>
      registro ? def.editar(registro.id, valores, ativo) : def.criar(valores),
    onSuccess: saved =>
      onSalvo(
        editando
          ? `${def.rotulo(saved)} foi atualizado.`
          : `${def.rotulo(saved)} foi cadastrado.`,
      ),
  });

  const erroServidor = def.erroDoCampo(salvar.error);
  const erroGenerico =
    salvar.isError && Object.keys(erroServidor).length === 0
      ? errorMessage(salvar.error)
      : null;

  const erros: Valores = {};
  for (const campo of def.campos) {
    if (
      campo.tipo !== 'booleano' &&
      campo.tipo !== 'opcoes' &&
      campo.obrigatorio &&
      !valores[campo.nome]?.trim()
    ) {
      erros[campo.nome] = `Informe ${campo.label.toLowerCase()}.`;
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (Object.keys(erros).length > 0) {
      return;
    }
    salvar.mutate();
  };

  const titulo = editando
    ? `Editar ${def.singular}`
    : def.feminino
      ? `Nova ${def.singular}`
      : `Novo ${def.singular}`;

  // Creating and editing share the same popup.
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
        <div className="app-form-grid">
          {def.campos.map(campo => {
            const bloqueio = registro
              ? def.campoBloqueado?.(registro, campo.nome)
              : undefined;
            if (campo.tipo === 'opcoes') {
              const opcoes = campo.opcoes?.(registro) ?? [];
              return (
                <fieldset
                  key={campo.nome}
                  className="app-form-wide app-opcoes"
                  disabled={salvar.isPending}
                >
                  <legend className="brds-label" id={`opcoes-${campo.nome}`}>
                    {campo.label}
                  </legend>
                  <div
                    role="radiogroup"
                    aria-labelledby={`opcoes-${campo.nome}`}
                    className="app-opcoes__lista"
                  >
                    {opcoes.map(opcao => (
                      <label
                        key={opcao.valor}
                        className={
                          'app-opcoes__opcao' +
                          (opcao.bloqueio ? ' app-opcoes__opcao--bloqueada' : '')
                        }
                      >
                        <input
                          type="radio"
                          name={campo.nome}
                          value={opcao.valor}
                          checked={valores[campo.nome] === opcao.valor}
                          disabled={!!opcao.bloqueio}
                          aria-label={opcao.rotulo}
                          aria-describedby={
                            opcao.bloqueio
                              ? `${campo.nome}-${opcao.valor}-motivo`
                              : undefined
                          }
                          onChange={() => {
                            setValores(previous => ({
                              ...previous,
                              [campo.nome]: opcao.valor,
                            }));
                            if (salvar.isError) salvar.reset();
                          }}
                        />
                        <span>
                          <span className="app-opcoes__rotulo">{opcao.rotulo}</span>
                          {opcao.bloqueio && (
                            <span
                              id={`${campo.nome}-${opcao.valor}-motivo`}
                              className="app-hint app-opcoes__motivo"
                            >
                              {opcao.bloqueio}
                            </span>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                  {campo.dica && <span className="app-hint">{campo.dica}</span>}
                  {erroServidor[campo.nome] && (
                    <span className="brds-error" role="alert">
                      {erroServidor[campo.nome]}
                    </span>
                  )}
                </fieldset>
              );
            }
            if (campo.tipo === 'booleano') {
              return (
                <div key={campo.nome} className="app-form-wide app-stack-1">
                  <Toggle
                    label={campo.label}
                    description={campo.dica}
                    checked={valores[campo.nome] === 'true'}
                    onChange={marcado => {
                      setValores(previous => ({
                        ...previous,
                        [campo.nome]: String(marcado),
                      }));
                      if (salvar.isError) salvar.reset();
                    }}
                    disabled={salvar.isPending || !!bloqueio}
                  />
                  {erroServidor[campo.nome] && (
                    <span className="brds-error" role="alert">
                      {erroServidor[campo.nome]}
                    </span>
                  )}
                </div>
              );
            }
            return (
              <Input
                key={campo.nome}
                label={campo.label}
                required={campo.obrigatorio}
                value={valores[campo.nome] ?? ''}
                maxLength={campo.maxLength}
                disabled={salvar.isPending || !!bloqueio}
                error={
                  erroServidor[campo.nome] ??
                  (enviado ? erros[campo.nome] : undefined)
                }
                hint={bloqueio ?? campo.dica}
                onChange={event => {
                  const valor = event.target.value;
                  setValores(previous => ({
                    ...previous,
                    [campo.nome]: valor,
                  }));
                  if (salvar.isError) salvar.reset();
                }}
              />
            );
          })}
        </div>
        {editando && (
          <Toggle
            label="Ativo"
            description="Inativo sai das listas de seleção, mas continua nos itens e nos lançamentos."
            checked={ativo}
            onChange={setAtivo}
            disabled={salvar.isPending}
          />
        )}
        {editando && def.dicaEdicao && (
          <span className="app-hint">{def.dicaEdicao}</span>
        )}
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
