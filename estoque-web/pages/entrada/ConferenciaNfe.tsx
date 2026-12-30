import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  InlineBanner,
  Input,
  MultiSelectPopover,
  SectionHeading,
  Segmented,
  Spinner,
  Toggle,
} from 'br-inova-design-system';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { DataTable } from '../../components/DataTable';
import type { DataTableColumn } from 'br-inova-design-system';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { notasFiscaisApi } from '../../api/client';
import {
  itensKey,
  movimentacoesKey,
  projetosKey,
  projetosQuery,
  unidadesQuery,
} from '../../api/queries';
import type {
  ImportacaoNotaFiscalResponseDto,
  LinhaDaPreviaDto,
  PreviaNotaFiscalResponseDto,
} from '../../api/generated';
import { DialogoModal } from '../../components/DialogoModal';
import { SelecaoEmModal } from '../../components/SelecaoEmModal';
import { ItemPicker } from '../../components/ItemPicker';
import { PageLayout, TextLink } from '../../components/PageLayout';
import {
  CategoriaSelect,
  FabricanteSelect,
  LocalizacaoSelect,
  UnidadeSelect,
} from '../../components/selects';
import { useAvisos } from '../../hooks/useAvisos';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { focarMensagem } from '../../lib/foco';
import { idsDaSelecao } from '../../lib/ids';
import { filtrarNumero, selecionarAoFocar } from '../../lib/numerico';
import { formatDateTime, formatMoney, formatNumber } from '../../lib/format';
import { novoUuid } from '../../lib/uuid';
import {
  corpoDaImportacao,
  errosDaLinha,
  estadoInicial,
  itemDaLinha,
  resumoDaConferencia,
  unidadeFracionavel,
} from './conferencia';
import type {
  ErrosDaLinha,
  LinhaEstado,
  NovoItemEstado,
  PadroesDaNota,
} from './conferencia';
import { ImportarNfeDropzone } from './ImportarNfeDropzone';

interface LinhaDaTabela {
  previa: LinhaDaPreviaDto;
  estado: LinhaEstado;
  erros: ErrosDaLinha;
  fracionavel: boolean;
}

/**
 * "Conferência da NF-e": the XML chosen on the Entrada screen is read by the server (nothing is saved)
 * and each item of the note is checked here before anything enters the stock. Without the XML (the page
 * was reloaded) it goes back to the drag area.
 */
export function ConferenciaNfe() {
  const location = useLocation();
  const xml = (location.state as { xml?: string } | null)?.xml;

  if (!xml) {
    return (
      <PageLayout>
        <CabecalhoPagina
          title="Conferência da NF-e"
          description="Escolha o XML da nota para conferir os itens."
        />
        <ImportarNfeDropzone />
      </PageLayout>
    );
  }
  return <Conferencia key={xml} xml={xml} />;
}

function Conferencia({ xml }: { xml: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const projetosQ = useQuery(projetosQuery);
  const unidadesQ = useQuery(unidadesQuery);
  // On a phone the table becomes one card per item of the note (same cells, stacked).
  const celular = useMediaQuery('(max-width: 768px)');

  const [linhas, setLinhas] = useState<LinhaEstado[]>([]);
  const [padroes, setPadroes] = useState<PadroesDaNota>({
    categoriaId: null,
    projetoIds: [],
    localizacao: '',
  });
  // The line whose data is being edited in the popup.
  const [editando, setEditando] = useState<number | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] =
    useState<ImportacaoNotaFiscalResponseDto | null>(null);
  const [erroDaLinha, setErroDaLinha] = useState<{
    nItem: number;
    mensagem: string;
  } | null>(null);
  const [jaImportada, setJaImportada] = useState<{
    em: Date | null;
    por: string;
  } | null>(null);
  const [tentouConfirmar, setTentouConfirmar] = useState(false);
  const erroRef = useRef<HTMLDivElement>(null);
  const linhaComErroRef = useRef<HTMLSpanElement | null>(null);
  // One key per import, kept while the outcome is unknown (network failure, 5xx) so a resend
  // can never import twice; renewed after a success or a definite refusal (ADR 0009).
  const chaveIdempotencia = useRef(novoUuid());

  const previaM = useMutation({
    mutationFn: () =>
      callApi(() =>
        notasFiscaisApi.notasFiscaisControllerPrevia({
          previaNotaFiscalDto: { xml },
        }),
      ),
    onSuccess: (previa: PreviaNotaFiscalResponseDto) => {
      setLinhas(estadoInicial(previa));
      setJaImportada(previa.jaImportada);
    },
  });
  // The preview is asked when the screen opens. No "already started" guard: in development React runs
  // effects twice (Strict Mode), and a guard that skips the second run leaves the first call without a
  // listener, so its answer never reaches the screen ("Lendo a nota…" forever). The preview saves
  // nothing, so asking twice in development is harmless; in production the effect runs once.
  useEffect(() => {
    previaM.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const previa = previaM.data;

  const importarM = useMutation({
    mutationFn: () =>
      callApi(() =>
        notasFiscaisApi.notasFiscaisControllerImportar({
          importarNotaFiscalDto: corpoDaImportacao(xml, linhas, padroes),
          idempotencyKey: chaveIdempotencia.current,
        }),
      ),
    onSuccess: async dados => {
      chaveIdempotencia.current = novoUuid();
      setConfirmando(false);
      setResultado(dados);
      avisar({
        tom: 'success',
        texto: `NF-e ${dados.notaFiscal.numero} importada: ${dados.itensCriados.length} ${
          dados.itensCriados.length === 1 ? 'item criado' : 'itens criados'
        } e ${dados.entradas.length} ${
          dados.entradas.length === 1 ? 'lançamento' : 'lançamentos'
        }.`,
      });
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
      await queryClient.invalidateQueries({ queryKey: projetosKey });
    },
    onError: error => {
      setConfirmando(false);
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        chaveIdempotencia.current = novoUuid();
      }
      if (
        error instanceof ApiError &&
        error.code === 'NOTA_FISCAL_JA_IMPORTADA'
      ) {
        setJaImportada({
          em: error.body?.em ? new Date(String(error.body.em)) : null,
          por: String(error.body?.por ?? ''),
        });
      }
      const nItem =
        error instanceof ApiError && typeof error.body?.nItem === 'number'
          ? error.body.nItem
          : null;
      setErroDaLinha(
        nItem === null ? null : { nItem, mensagem: errorMessage(error) },
      );
    },
  });
  useEffect(() => {
    // A refused line gets the focus (its message is next to it); any other refusal, the banner.
    if (importarM.isError)
      focarMensagem(linhaComErroRef.current ?? erroRef.current);
  }, [importarM.isError, importarM.submittedAt]);

  const nomesDosProjetos = useMemo(
    () =>
      new Map(
        (projetosQ.data ?? []).map(projeto => [projeto.id, projeto.codigo]),
      ),
    [projetosQ.data],
  );

  // ---- derived: one row per item of the note, with what is wrong with it (only if it is marked)
  const tabela: LinhaDaTabela[] = (previa?.linhas ?? []).flatMap(daPrevia => {
    const estado = linhas.find(linha => linha.nItem === daPrevia.nItem);
    if (!estado) return [];
    const fracionavel = unidadeFracionavel(estado, daPrevia, unidadesQ.data);
    return [
      {
        previa: daPrevia,
        estado,
        fracionavel,
        erros: estado.marcada ? errosDaLinha(estado, fracionavel, padroes) : {},
      },
    ];
  });
  const marcadas = linhas.filter(linha => linha.marcada).length;
  const comErro = tabela.some(l => Object.keys(l.erros).length > 0);
  const podeConfirmar =
    !!previa &&
    !jaImportada &&
    marcadas > 0 &&
    !comErro &&
    !importarM.isPending;

  const alterar = (nItem: number, mudanca: Partial<LinhaEstado>) => {
    setLinhas(atuais =>
      atuais.map(l => (l.nItem === nItem ? { ...l, ...mudanca } : l)),
    );
    if (erroDaLinha?.nItem === nItem) setErroDaLinha(null);
  };
  const alterarNovo = (nItem: number, mudanca: Partial<NovoItemEstado>) => {
    setLinhas(atuais =>
      atuais.map(l =>
        l.nItem === nItem
          ? { ...l, novoItem: { ...l.novoItem, ...mudanca } }
          : l,
      ),
    );
  };
  const marcarTodas = (marcada: boolean) =>
    setLinhas(atuais =>
      atuais.map(l => ({
        ...l,
        // "Marcar todas" never turns on a line the server said cannot enter as it is.
        marcada:
          marcada &&
          (previa?.linhas.find(p => p.nItem === l.nItem)?.impedimentos.length ??
            0) === 0,
      })),
    );

  const confirmar = () => {
    setTentouConfirmar(true);
    if (!podeConfirmar) return;
    setConfirmando(true);
  };

  const opcoesDeProjeto = (projetosQ.data ?? []).map(projeto => ({
    value: projeto.id,
    label: `${projeto.codigo} — ${projeto.nome}`,
  }));

  // ------------------------------------------------------------------ render
  if (resultado) {
    return (
      <PageLayout>
        <CabecalhoPagina
          title={`NF-e ${resultado.notaFiscal.numero} importada`}
          description="Os itens e as entradas já estão no estoque."
        />
        <Card padding="md">
          <div className="app-section">
            <SectionHeading>Itens criados</SectionHeading>
            {resultado.itensCriados.length === 0 ? (
              <span className="app-muted">
                Nenhum item novo: só houve entradas em itens existentes.
              </span>
            ) : (
              resultado.itensCriados.map(item => (
                <div key={item.id} className="app-row">
                  <span className="app-strong">{item.codigo}</span>
                  <span className="app-descricao">{item.descricao}</span>
                  <TextLink to={`/itens/${item.id}/historico`}>
                    Ver histórico
                  </TextLink>
                </div>
              ))
            )}
            <SectionHeading>Entradas lançadas</SectionHeading>
            {resultado.entradas.map(mov => (
              <div key={mov.id} className="app-row">
                <Badge variant={mov.projeto ? 'info' : 'success'}>
                  {mov.projeto ? 'Alocação' : 'Compra'}
                </Badge>
                <span className="app-strong">{mov.item.codigo}</span>
                <span>
                  {formatNumber(mov.quantidade)} {mov.item.unidade}
                </span>
                {mov.projeto && (
                  <span className="app-muted">{mov.projeto.codigo}</span>
                )}
                <TextLink to={`/itens/${mov.itemId}/historico`}>
                  Ver histórico
                </TextLink>
              </div>
            ))}
            <div className="app-actions">
              <Button variant="ghost" onClick={() => navigate('/itens')}>
                Ir para itens
              </Button>
              <Button onClick={() => navigate('/entrada')}>
                Importar outra nota
              </Button>
            </div>
          </div>
        </Card>
      </PageLayout>
    );
  }

  if (previaM.isPending || (!previa && !previaM.isError)) {
    return (
      <PageLayout>
        <CabecalhoPagina title="Conferência da NF-e" />
        <Spinner label="Lendo a nota…" />
      </PageLayout>
    );
  }
  if (previaM.isError || !previa) {
    return (
      <PageLayout>
        <CabecalhoPagina title="Conferência da NF-e" />
        <InlineBanner tone="danger">{errorMessage(previaM.error)}</InlineBanner>
        <div className="app-actions">
          <Button onClick={() => navigate('/entrada')}>
            Escolher outro arquivo
          </Button>
        </div>
      </PageLayout>
    );
  }

  const colunas: DataTableColumn<LinhaDaTabela>[] = [
    {
      key: 'importar',
      header: 'Importar',
      render: ({ previa: p, estado }) => (
        <Toggle
          label={`Importar ${p.codigoFornecedor}`}
          checked={estado.marcada}
          onChange={marcada => alterar(estado.nItem, { marcada })}
        />
      ),
    },
    {
      key: 'fornecedor',
      header: 'Item da nota',
      width: 280,
      render: ({ previa: p }) => (
        <div className="app-stack-1">
          <span>
            <span className="app-muted">{p.nItem}.</span>{' '}
            <span className="app-strong">{p.codigoFornecedor}</span>
          </span>
          <span className="app-nfe-desc" title={p.descricao}>
            {p.descricao}
          </span>
          <span className="app-muted">
            {formatNumber(p.quantidade)} {p.unidade} ·{' '}
            {formatMoney(p.valorUnitario)}
            {p.ncm ? ` · NCM ${p.ncm}` : ''}
          </span>
        </div>
      ),
    },
    {
      key: 'lancar',
      header: 'Quantidade a lançar',
      render: ({ estado, erros, fracionavel }) => (
        <div className="app-nfe-celula">
          <Input
            label={`Quantidade da linha ${estado.nItem}`}
            inputMode={fracionavel ? 'decimal' : 'numeric'}
            value={estado.quantidade}
            onFocus={selecionarAoFocar}
            onChange={event =>
              alterar(estado.nItem, {
                quantidade: filtrarNumero(event.target.value),
              })
            }
            error={erros.quantidade}
          />
        </div>
      ),
    },
    {
      key: 'acao',
      header: 'Ação',
      render: ({ estado }) => (
        <div className="app-stack-1">
          <Segmented
            ariaLabel={`Ação da linha ${estado.nItem}`}
            value={estado.acao}
            onChange={acao =>
              alterar(estado.nItem, { acao: acao as 'CRIAR' | 'ENTRADA' })
            }
            options={[
              { value: 'CRIAR', label: 'Criar novo' },
              { value: 'ENTRADA', label: 'Item existente' },
            ]}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-haspopup="dialog"
            aria-label={`Editar a linha ${estado.nItem}`}
            onClick={() => setEditando(estado.nItem)}
          >
            Editar
          </Button>
        </div>
      ),
    },
    {
      key: 'item',
      header: 'Item do estoque',
      render: ({ estado, erros }) =>
        estado.acao === 'ENTRADA' ? (
          estado.item ? (
            <div className="app-stack-1">
              <span>
                <span className="app-strong">{estado.item.codigo}</span>{' '}
                {estado.item.descricao}
              </span>
              <span className="app-muted">
                Saldo: {formatNumber(estado.item.quantidade)}{' '}
                {estado.item.unidade}
              </span>
              {erros.item && (
                <span className="brds-error" role="alert">
                  {erros.item}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => alterar(estado.nItem, { item: null })}
              >
                Trocar item
              </Button>
            </div>
          ) : (
            <ItemPicker
              error={estado.marcada ? erros.item : undefined}
              onSelect={item =>
                alterar(estado.nItem, { item: itemDaLinha(item) })
              }
            />
          )
        ) : (
          <div className="app-stack-1">
            <span>
              <span className="app-strong">{estado.novoItem.codigo}</span> ·{' '}
              {estado.novoItem.descricao}
            </span>
            <span className="app-muted">Unidade {estado.novoItem.unidade}</span>
          </div>
        ),
    },
    {
      key: 'situacao',
      header: 'Situação',
      render: ({ previa: p, estado, erros }) => (
        <div className="app-stack-1">
          <Badge variant={p.sugestao.tipo === 'NENHUMA' ? 'default' : 'info'}>
            {p.sugestao.tipo === 'VINCULO'
              ? 'Sugerido pelo vínculo'
              : p.sugestao.tipo === 'CODIGO'
                ? 'Mesmo código'
                : 'Novo'}
          </Badge>
          {p.impedimentos.map(impedimento => (
            <Badge key={impedimento.codigo} variant="danger">
              {impedimento.mensagem}
            </Badge>
          ))}
          {estado.marcada &&
            Object.entries(erros)
              .filter(([campo]) => campo !== 'quantidade' && campo !== 'item')
              .map(([campo, mensagem]) => (
                <span key={campo} className="brds-error" role="alert">
                  {mensagem}
                </span>
              ))}
          {erroDaLinha?.nItem === estado.nItem && (
            <span
              ref={linhaComErroRef}
              tabIndex={-1}
              className="brds-error"
              role="alert"
              data-linha-com-erro
            >
              {erroDaLinha.mensagem}
            </span>
          )}
        </div>
      ),
    },
  ];

  const emitente = previa.nota.emitente;
  const linhaEmEdicao =
    editando === null
      ? undefined
      : tabela.find(linha => linha.previa.nItem === editando);

  return (
    <PageLayout>
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate('/entrada')}>
          ← Voltar para a entrada
        </Button>
      </div>
      <CabecalhoPagina
        title="Conferência da NF-e"
        description="Confira os itens da nota. Nada entra no estoque até você confirmar."
      />

      <Card padding="md">
        <div className="app-section">
          <SectionHeading>Nota</SectionHeading>
          <div className="app-form-grid">
            <Dado
              rotulo="NF-e"
              valor={`${previa.nota.numero} · série ${previa.nota.serie}`}
            />
            <Dado rotulo="Emitente" valor={emitente.nome} />
            <Dado rotulo="CNPJ do emitente" valor={emitente.cnpj} />
            <Dado
              rotulo="Emissão"
              valor={formatDateTime(previa.nota.emitidaEm)}
            />
            <Dado
              rotulo="Valor total"
              valor={formatMoney(previa.nota.valorTotal)}
            />
            <div className="app-stack-1">
              <span className="app-muted">Situação</span>
              <span>
                <Badge variant={previa.nota.autorizada ? 'success' : 'warning'}>
                  {previa.nota.autorizada
                    ? 'Autorizada'
                    : 'Sem autorização confirmada'}
                </Badge>
              </span>
            </div>
          </div>
          <span className="app-muted">Chave: {previa.nota.chave}</span>
        </div>
      </Card>

      {jaImportada && (
        <InlineBanner tone="danger">
          Esta nota já foi importada
          {jaImportada.em ? ` em ${formatDateTime(jaImportada.em)}` : ''}
          {jaImportada.por ? ` por ${jaImportada.por}` : ''}. Para lançar algum
          item que ficou de fora, use o formulário de entrada.{' '}
          <TextLink to={`/itens?nf=${encodeURIComponent(previa.nota.numero)}`}>
            Ver itens
          </TextLink>
        </InlineBanner>
      )}
      {previa.avisos.map((aviso, indice) => (
        <InlineBanner
          key={`${aviso.codigo}-${aviso.nItem ?? indice}`}
          tone="warning"
        >
          {aviso.mensagem}
        </InlineBanner>
      ))}

      <Card padding="md">
        <div className="app-section">
          <SectionHeading>Padrões para todas as linhas</SectionHeading>
          <div className="app-form-grid">
            <CategoriaSelect
              label="Categoria dos itens novos"
              placeholder="Escolha a categoria"
              value={padroes.categoriaId}
              onChange={valor =>
                setPadroes(p => ({ ...p, categoriaId: valor }))
              }
              hint="Vale para os itens novos que não têm categoria própria."
            />
            <div className="brds-field app-multi-campo">
              <span className="brds-label">Projetos</span>
              <MultiSelectPopover
                label="Escolha os projetos"
                ariaLabel="Projetos da nota"
                options={opcoesDeProjeto}
                selected={padroes.projetoIds}
                onChange={escolhidos =>
                  setPadroes(p => ({
                    ...p,
                    projetoIds: idsDaSelecao(escolhidos),
                  }))
                }
                searchable
                searchPlaceholder="Buscar projeto"
                emptyText="Nenhum projeto cadastrado."
              />
              <span className="app-hint">
                A quantidade é comprada no estoque principal e alocada ao
                projeto. Com vários, vai toda ao primeiro; os outros só vinculam
                o item.
              </span>
            </div>
            <LocalizacaoSelect
              placeholder="Escolha a localização"
              value={padroes.localizacao || null}
              onChange={valor =>
                setPadroes(p => ({ ...p, localizacao: valor ?? '' }))
              }
            />
          </div>
        </div>
      </Card>

      <Card padding="md">
        <div className="app-section">
          <div className="app-row app-row--between">
            <SectionHeading>Itens da nota</SectionHeading>
            <div className="app-row">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => marcarTodas(true)}
              >
                Marcar todos
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => marcarTodas(false)}
              >
                Desmarcar todos
              </Button>
            </div>
          </div>
          {celular ? (
            <div className="app-nfe-cartoes">
              {tabela.map(linha => (
                <div
                  key={linha.previa.nItem}
                  className={`app-nfe-cartao${linha.estado.marcada ? '' : ' app-nfe-cartao--ignorado'}`}
                >
                  {colunas.map(coluna => (
                    <div key={coluna.key} className="app-stack-1">
                      {coluna.key !== 'importar' && (
                        <span className="app-muted">{coluna.header}</span>
                      )}
                      {coluna.render ? coluna.render(linha, 0) : null}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="app-nfe-tabela">
              <DataTable<LinhaDaTabela>
                caption="Itens da nota fiscal"
                columns={colunas}
                rows={tabela}
                rowKey={linha => linha.previa.nItem}
                rowTone={linha =>
                  linha.estado.marcada ? undefined : 'warning'
                }
              />
            </div>
          )}
        </div>
      </Card>

      <div
        ref={erroRef}
        tabIndex={-1}
        aria-live="assertive"
        className="app-error-anchor"
      >
        {importarM.isError && !erroDaLinha && !jaImportada && (
          <InlineBanner tone="danger">
            {errorMessage(importarM.error)}
          </InlineBanner>
        )}
        {tentouConfirmar &&
          !podeConfirmar &&
          !jaImportada &&
          marcadas === 0 && (
            <InlineBanner tone="warning">
              Marque ao menos uma linha para importar.
            </InlineBanner>
          )}
        {tentouConfirmar && !podeConfirmar && comErro && (
          <InlineBanner tone="warning">
            Corrija as linhas com erro antes de confirmar.
          </InlineBanner>
        )}
      </div>

      <div className="app-nfe-rodape">
        <span className="app-strong" aria-live="polite">
          {resumoDaConferencia(linhas, previa, padroes, nomesDosProjetos)}
        </span>
        <div className="app-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={() => navigate('/entrada')}
            disabled={importarM.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={confirmar}
            disabled={importarM.isPending || !!jaImportada}
            loading={importarM.isPending}
          >
            Confirmar importação
          </Button>
        </div>
      </div>

      {linhaEmEdicao && (
        <DialogoModal
          titulo={`Editar a linha ${linhaEmEdicao.previa.nItem}`}
          onFechar={() => setEditando(null)}
          larga
        >
          <div className="app-dialog__body">
            <h3 className="app-h3">
              Linha {linhaEmEdicao.previa.nItem} ·{' '}
              {linhaEmEdicao.previa.descricao}
            </h3>
            <DetalheDaLinha
              linha={linhaEmEdicao}
              emitente={emitente.nome}
              opcoesDeProjeto={opcoesDeProjeto}
              padroes={padroes}
              onAlterar={mudanca =>
                alterar(linhaEmEdicao.previa.nItem, mudanca)
              }
              onAlterarNovo={mudanca =>
                alterarNovo(linhaEmEdicao.previa.nItem, mudanca)
              }
            />
            <div className="app-actions">
              <Button type="button" onClick={() => setEditando(null)}>
                Concluir
              </Button>
            </div>
          </div>
        </DialogoModal>
      )}

      {confirmando && (
        <DialogoModal
          titulo="Confirmar importação"
          onFechar={() => setConfirmando(false)}
          ocupado={importarM.isPending}
        >
          <div className="app-dialog__body">
            <h3 className="app-h3">Importar a NF-e {previa.nota.numero}?</h3>
            <span>
              {resumoDaConferencia(linhas, previa, padroes, nomesDosProjetos)}
            </span>
            <span className="app-hint">
              Tudo é gravado de uma vez: se alguma linha for recusada, nada
              entra no estoque.
            </span>
            <div className="app-actions">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setConfirmando(false)}
                disabled={importarM.isPending}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                loading={importarM.isPending}
                // The button locks while the request runs: a double click sends ONE import.
                onClick={() => !importarM.isPending && importarM.mutate()}
              >
                Importar
              </Button>
            </div>
          </div>
        </DialogoModal>
      )}
    </PageLayout>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="app-stack-1">
      <span className="app-muted">{rotulo}</span>
      <span className="app-strong">{valor}</span>
    </div>
  );
}

/** What can be edited of a line (in a popup): the new item's data, volume, projetos, value. */
function DetalheDaLinha({
  linha,
  emitente,
  opcoesDeProjeto,
  padroes,
  onAlterar,
  onAlterarNovo,
}: {
  linha: LinhaDaTabela;
  emitente: string;
  opcoesDeProjeto: Array<{ value: number; label: string }>;
  padroes: PadroesDaNota;
  onAlterar: (mudanca: Partial<LinhaEstado>) => void;
  onAlterarNovo: (mudanca: Partial<NovoItemEstado>) => void;
}) {
  const { estado, erros, previa } = linha;
  const novo = estado.novoItem;
  const projetos = estado.projetoIds ?? padroes.projetoIds;

  return (
    <div className="app-section app-nfe-detalhe">
      {estado.acao === 'CRIAR' && (
        <div className="app-form-grid">
          <Input
            label="Código"
            required
            maxLength={40}
            value={novo.codigo}
            error={estado.marcada ? erros.codigo : undefined}
            onChange={event => onAlterarNovo({ codigo: event.target.value })}
          />
          <Input
            label="Descrição"
            required
            maxLength={255}
            value={novo.descricao}
            error={estado.marcada ? erros.descricao : undefined}
            onChange={event => onAlterarNovo({ descricao: event.target.value })}
          />
          <CategoriaSelect
            placeholder="Da nota"
            value={novo.categoriaId}
            onChange={valor => onAlterarNovo({ categoriaId: valor })}
            error={estado.marcada ? erros.categoria : undefined}
            hint="Vazio: a categoria da nota."
          />
          <UnidadeSelect
            placeholder="Escolha ou digite a unidade"
            value={novo.unidade || null}
            onChange={valor => onAlterarNovo({ unidade: valor ?? '' })}
            error={estado.marcada ? erros.unidade : undefined}
          />
          <div className="app-stack-1">
            <FabricanteSelect
              placeholder="Escolha ou digite o fornecedor"
              value={novo.fabricante || null}
              onChange={valor => onAlterarNovo({ fabricante: valor ?? '' })}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                onAlterarNovo({ fabricante: emitente.slice(0, 120) })
              }
            >
              Usar o emitente
            </Button>
          </div>
          <Input
            label="Modelo"
            maxLength={120}
            value={novo.modelo}
            onChange={event => onAlterarNovo({ modelo: event.target.value })}
          />
          <LocalizacaoSelect
            placeholder="Da nota"
            value={novo.localizacao || null}
            onChange={valor => onAlterarNovo({ localizacao: valor ?? '' })}
            hint="Vazio: a localização da nota."
          />
          <Input
            label="Valor unitário (R$)"
            inputMode="decimal"
            value={novo.valorUnitario}
            onFocus={selecionarAoFocar}
            onChange={event =>
              onAlterarNovo({
                valorUnitario: filtrarNumero(event.target.value),
              })
            }
            error={estado.marcada ? erros.valorUnitario : undefined}
          />
        </div>
      )}
      {estado.acao === 'ENTRADA' && (
        <Toggle
          label="Atualizar o valor unitário do item com o da nota"
          description={`O valor da nota é ${formatMoney(previa.valorUnitario)}. Desligado, o valor do item não muda.`}
          checked={estado.atualizarValorUnitario}
          onChange={atualizarValorUnitario =>
            onAlterar({ atualizarValorUnitario })
          }
        />
      )}
      <div className="app-form-grid">
        <Input
          label="Volume (caixas, opcional)"
          inputMode="numeric"
          value={estado.volume}
          onFocus={selecionarAoFocar}
          onChange={event =>
            onAlterar({ volume: filtrarNumero(event.target.value) })
          }
          error={estado.marcada ? erros.volume : undefined}
        />
        <div className="brds-field app-multi-campo">
          <span className="brds-label">Projetos desta linha</span>
          <SelecaoEmModal
            rotulo={
              estado.projetoIds === null ? 'Os da nota' : 'Escolha os projetos'
            }
            titulo={`Projetos da linha ${previa.nItem}`}
            options={opcoesDeProjeto}
            selected={projetos}
            onChange={escolhidos =>
              onAlterar({ projetoIds: idsDaSelecao(escolhidos) })
            }
            buscarPlaceholder="Buscar projeto"
            vazio="Nenhum projeto cadastrado."
          />
          {estado.projetoIds !== null && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onAlterar({ projetoIds: null })}
            >
              Usar os projetos da nota
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
