import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { type Binds, clob } from "@/lib/server/db/consulta";
import { escapeLike } from "@/lib/server/db/escape-like";
import { comTransacao, consultar, saidaNumero, type Sessao } from "@/lib/server/db/transacao";
import {
  type ItemMovimentavel,
  type MotivoMovimentacao,
  type Movimentacao,
  type TipoMovimentacao,
  efeitoNoEstoque,
  volumeDaMovimentacao,
} from "@/lib/server/dominio/movimentacao";
import {
  EnderecoNaoAceitaSaldoError,
  EnderecoObrigatorioError,
  EnderecoSemSaldoError,
  SaldoInsuficienteNoEnderecoError,
  SaldoPorEnderecoDivergenteError,
  aplicarDelta,
  enderecosComSaldo,
  escolherEndereco,
  somaBate,
} from "@/lib/server/dominio/endereco";
import { normalizarUnidade } from "@/lib/server/dominio/item";
import type { LinhaGrupo, LinhaResumo, Agrupamento, GrupoResumo } from "@/lib/server/dominio/resumo";
import { type Direcao, type Page, type PageRequest, limitesSql, montarPagina, ordemSql } from "@/lib/server/paginacao/pagina";
import { type AtorDoEvento, inserirEventoAuditoria } from "./auditoria";
import { aplicarNoEndereco, definirEnderecoDoItem, idDoRecebimento, idDoSemEndereco, localDoEnderecoAceitaSaldo, recalcularTextoDoItem, travarEnderecosDoItem } from "./item-enderecos";

/**
 * Acesso às movimentações (porte do `movimentacao-repository.adapter` da develop), em SQL direto.
 * `registrarNa` é o ÚNICO código do sistema que muda o saldo de um item (ADR 0002): na transação de
 * quem chama, trava a linha do item (`FOR UPDATE`), deixa a aplicação validar com os valores
 * travados, insere a movimentação, aplica um UPDATE relativo no saldo e grava o log.
 */

export interface NovaMovimentacao {
  itemId: number;
  tipo: TipoMovimentacao;
  motivo: MotivoMovimentacao;
  quantidade: number;
  volume: number;
  projetoId: number | null;
  responsavel: string | null;
  documento: string | null;
  destino: string | null;
  observacao: string | null;
  usuario: string;
  /**
   * O endereço que PERDE o saldo (saída, alocação a projeto) ou GANHA (entrada, devolução ao estoque). Ausente: o único
   * endereço do item, ou o de maior saldo na entrada; saída de item em vários endereços sem ele é recusada.
   */
  localizacaoId?: number | null;
  /**
   * Entrada de item que ainda não tem endereço: vai para o "Recebimento" em vez do "Sem endereço" (a NF-e importada). Só vale
   * sem `localizacaoId` e sem linha de endereço do item.
   */
  receberNoRecebimento?: boolean;
  /** Feita na tela do projeto (padrão falso): ver `efeitoNoEstoque`. */
  deProjeto?: boolean;
  /** A NF-e importada de onde veio (ADR 0013). */
  notaFiscalId?: number | null;
  /** `Idempotency-Key`: a mesma chave do mesmo usuário nunca cria uma segunda movimentação. */
  chaveIdempotencia: string | null;
}

export interface AuditoriaDaMovimentacao {
  ator: AtorDoEvento;
  evento: (movimentacao: Movimentacao) => NovoEventoAuditoria;
}

/** Limites de período em `DATA_MOV`: dia de calendário (cortado no fuso) ou instante exato (`ate` exclusivo). */
export interface PeriodoFiltro {
  de?: Date;
  deData?: string;
  ate?: Date;
  ateData?: string;
}

export const ORDENS_MOVIMENTACAO = [
  "dataMov",
  "tipo",
  "motivo",
  "item",
  "quantidade",
  "volume",
  "valor",
  "projeto",
  "localizacao",
  "responsavel",
  "documento",
  "usuario",
] as const;
export type OrdemMovimentacao = (typeof ORDENS_MOVIMENTACAO)[number];

export interface FiltroDeMovimentacoes extends PeriodoFiltro {
  ordenarPor?: OrdemMovimentacao;
  direcao?: Direcao;
  itemId?: number;
  tipo?: TipoMovimentacao;
  projetoId?: number;
  categoriaId?: number;
  /** Parte da nota fiscal do item, sem diferenciar caixa. */
  notaFiscal?: string;
  /** Só movimentações de itens que estão NESTA localização agora (texto de exibição do item). */
  localizacao?: string;
  /** Só movimentações que mexeram neste local OU em qualquer local dentro dele (a origem ou o destino da transferência). */
  localizacaoId?: number;
  /** Só o histórico sem endereço (antes do endereçamento, ou que não mexe em endereço). Vale mais que `localizacaoId`. */
  semEndereco?: boolean;
  /** Fuso IANA que corta os dias de calendário (padrão UTC). */
  fusoHorario?: string;
}

export interface FiltroDoResumo extends PeriodoFiltro {
  projetoId?: number;
  itemId?: number;
  categoriaId?: number;
  notaFiscal?: string;
  localizacao?: string;
  localizacaoId?: number;
  semEndereco?: boolean;
  agrupar: Agrupamento;
  grupo: GrupoResumo;
  fusoHorario: string;
}

// ── SQL ─────────────────────────────────────────────────────────────────────────────────────────

const COLUNAS_DA_MOVIMENTACAO = `MOV.MOVIMENTACAO_ID, MOV.ITEM_ID, MOV.TIPO, MOV.MOTIVO, MOV.QUANTIDADE, MOV.VOLUME,
  MOV.PROJETO_ID, MOV.RESPONSAVEL, MOV.DOCUMENTO, MOV.DESTINO, MOV.OBSERVACAO, MOV.DATA_MOV, MOV.USUARIO,
  MOV.DE_PROJETO, MOV.NOTA_FISCAL_IMPORTADA_ID, MOV.LOCALIZACAO_ID, MOV.LOCALIZACAO_DESTINO_ID,
  ITM.CODIGO AS ITEM_CODIGO, ITM.DESCRICAO AS ITEM_DESCRICAO, ITM.UNIDADE AS ITEM_UNIDADE,
  ITM.LOCALIZACAO AS ITEM_LOCALIZACAO, ITM.VALOR_UNITARIO AS ITEM_VALOR_UNITARIO,
  PRJ.CODIGO AS PROJETO_CODIGO, PRJ.NOME AS PROJETO_NOME, NF.NUMERO AS NF_NUMERO, NF.SERIE AS NF_SERIE`;

const DE_MOVIMENTACAO = `FROM LAB_EST_MOVIMENTACAO MOV
  JOIN LAB_EST_ITEM ITM ON ITM.ITEM_ID = MOV.ITEM_ID
  LEFT JOIN LAB_EST_PROJETO PRJ ON PRJ.PROJETO_ID = MOV.PROJETO_ID
  LEFT JOIN LAB_EST_NF_IMPORTADA NF ON NF.NOTA_FISCAL_IMPORTADA_ID = MOV.NOTA_FISCAL_IMPORTADA_ID`;

/** Colunas por onde a lista pode ser ordenada (lista branca: o cliente só manda a chave). */
const ORDEM_SQL: Record<OrdemMovimentacao, string> = {
  dataMov: "MOV.DATA_MOV",
  tipo: "MOV.TIPO",
  motivo: "MOV.MOTIVO",
  item: "LOWER(ITM.CODIGO)",
  quantidade: "MOV.QUANTIDADE",
  volume: "MOV.VOLUME",
  valor: "(MOV.QUANTIDADE * ITM.VALOR_UNITARIO)",
  projeto: "LOWER(PRJ.CODIGO)",
  localizacao: "LOWER(ITM.LOCALIZACAO)",
  responsavel: "LOWER(MOV.RESPONSAVEL)",
  documento: "LOWER(MOV.DOCUMENTO)",
  usuario: "LOWER(MOV.USUARIO)",
};

export const SQL_MOVIMENTACAO = {
  /** Trava a linha do item e lê o que as regras precisam (um só passo, sem LIMIT: Oracle recusa FOR UPDATE com ele). */
  travarItem: `SELECT ITEM_ID, CODIGO, STATUS, NP, UNIDADE, QUANTIDADE, VOLUME FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId FOR UPDATE`,
  /** A condição repete a expressão do índice único UK_MOV_CHAVE_IDEMPOTENCIA; sem ela o Oracle lê a tabela inteira. */
  porChave: `SELECT ${COLUNAS_DA_MOVIMENTACAO} ${DE_MOVIMENTACAO}
     WHERE (CASE WHEN MOV.CHAVE_IDEMPOTENCIA IS NOT NULL THEN MOV.USUARIO END) = :usuario AND MOV.CHAVE_IDEMPOTENCIA = :chave`,
  projeto: `SELECT CODIGO, NOME FROM LAB_EST_PROJETO WHERE PROJETO_ID = :projetoId`,
  vinculo: `SELECT CASE WHEN :projetoId = (SELECT PROJETO_ID FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId)
                      OR EXISTS (SELECT 1 FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId)
                    THEN 1 ELSE 0 END AS VINCULADO FROM DUAL`,
  quantidadeNoProjeto: `SELECT COALESCE(SUM(CASE WHEN TIPO = 'ENTRADA' THEN QUANTIDADE ELSE -QUANTIDADE END), 0) AS QUANTIDADE
       FROM LAB_EST_MOVIMENTACAO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId`,
  fracionavel: `SELECT COALESCE((SELECT FRACIONAVEL FROM LAB_EST_UNIDADE WHERE LOWER(TRIM(NOME)) = LOWER(TRIM(:unidade)) FETCH FIRST 1 ROWS ONLY), 0) AS FRACIONAVEL FROM DUAL`,
  inserir: `INSERT INTO LAB_EST_MOVIMENTACAO
       (ITEM_ID, TIPO, MOTIVO, QUANTIDADE, VOLUME, PROJETO_ID, RESPONSAVEL, DOCUMENTO, DESTINO, OBSERVACAO, USUARIO,
        DE_PROJETO, NOTA_FISCAL_IMPORTADA_ID, CHAVE_IDEMPOTENCIA, LOCALIZACAO_ID, LOCALIZACAO_DESTINO_ID)
     VALUES (:itemId, :tipo, :motivo, :quantidade, :volume, :projetoId, :responsavel, :documento, :destino, :observacao,
        :usuario, :deProjeto, :notaFiscalId, :chave, :localizacaoId, :localizacaoDestinoId)
     RETURNING MOVIMENTACAO_ID INTO :novoId`,
  /** Oracle não tem UPDATE ... RETURNING fora do PL/SQL: o UPDATE é seguido de um SELECT (a linha está travada por esta transação). */
  aplicarSaldo: `UPDATE LAB_EST_ITEM SET QUANTIDADE = QUANTIDADE + :deltaQuantidade, VOLUME = VOLUME + :deltaVolume WHERE ITEM_ID = :itemId`,
  saldo: `SELECT QUANTIDADE, VOLUME FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId`,
  porId: `SELECT ${COLUNAS_DA_MOVIMENTACAO} ${DE_MOVIMENTACAO} WHERE MOV.MOVIMENTACAO_ID = :id`,
  daNota: `SELECT ${COLUNAS_DA_MOVIMENTACAO} ${DE_MOVIMENTACAO} WHERE MOV.NOTA_FISCAL_IMPORTADA_ID = :notaFiscalId ORDER BY MOV.DATA_MOV, MOV.MOVIMENTACAO_ID`,
  usuarioAtivo: `SELECT NOME FROM LAB_EST_USUARIO WHERE ATIVO = 1 AND LOWER(TRIM(NOME)) = LOWER(TRIM(:nome)) FETCH FIRST 1 ROWS ONLY`,
  itemExiste: `SELECT COUNT(*) AS N FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId`,
  listar: (onde: string, ordem: string, limite: string) =>
    `SELECT ${COLUNAS_DA_MOVIMENTACAO} ${DE_MOVIMENTACAO}${onde ? ` WHERE ${onde}` : ""} ORDER BY ${ordem} ${limite}`,
  contar: (onde: string) => `SELECT COUNT(*) AS N ${DE_MOVIMENTACAO}${onde ? ` WHERE ${onde}` : ""}`,
} as const;

// ── fragmentos de fuso horário (Oracle) ─────────────────────────────────────────────────────────

/** `data` é um YYYY-MM-DD e `fuso` um nome IANA, ambos por bind (um bind em AT TIME ZONE precisa de parênteses). */
const inicioDoDiaSql = (data: string, fuso: string): string => `FROM_TZ(CAST(TO_DATE(${data}, 'YYYY-MM-DD') AS TIMESTAMP), ${fuso})`;
const inicioDoDiaSeguinteSql = (data: string, fuso: string): string => `FROM_TZ(CAST(TO_DATE(${data}, 'YYYY-MM-DD') + 1 AS TIMESTAMP), ${fuso})`;
const horaLocalSql = (coluna: string, fuso: string): string => `CAST((${coluna} AT TIME ZONE (${fuso})) AS TIMESTAMP)`;

/** Primeiro dia do mês/semana/dia de um instante, no fuso, como 'YYYY-MM-DD'. O formato é um de três literais fixos. */
export const inicioDoPeriodoSql = (coluna: string, fuso: string, agrupar: Agrupamento): string => {
  const formato = { MES: "MM", SEMANA: "IW", DIA: "DD" }[agrupar];
  return `TO_CHAR(TRUNC(${horaLocalSql(coluna, fuso)}, '${formato}'), 'YYYY-MM-DD')`;
};

const ilike = (coluna: string, parametro: string): string => `UPPER(${coluna}) LIKE UPPER(${parametro}) ESCAPE '\\'`;

/** O WHERE comum à lista e ao resumo (só condições fixas; valores por bind). */
export function montarFiltroDeMovimentacoes(
  filtro: PeriodoFiltro & Pick<FiltroDeMovimentacoes, "itemId" | "tipo" | "projetoId" | "categoriaId" | "notaFiscal" | "localizacao" | "localizacaoId" | "semEndereco" | "fusoHorario">,
): { condicoes: string[]; binds: Binds } {
  const condicoes: string[] = [];
  const binds: Binds = {};
  if (filtro.itemId) {
    condicoes.push("MOV.ITEM_ID = :itemId");
    binds.itemId = filtro.itemId;
  }
  if (filtro.tipo) {
    condicoes.push("MOV.TIPO = :tipo");
    binds.tipo = filtro.tipo;
  }
  if (filtro.projetoId) {
    condicoes.push("MOV.PROJETO_ID = :projetoId");
    binds.projetoId = filtro.projetoId;
  }
  if (filtro.categoriaId) {
    condicoes.push("ITM.CATEGORIA_ID = :categoriaId");
    binds.categoriaId = filtro.categoriaId;
  }
  if (filtro.notaFiscal?.trim()) {
    condicoes.push(ilike("ITM.NOTA_FISCAL", ":notaFiscal"));
    binds.notaFiscal = `%${escapeLike(filtro.notaFiscal.trim())}%`;
  }
  if (filtro.localizacao?.trim()) {
    condicoes.push("LOWER(TRIM(ITM.LOCALIZACAO)) = LOWER(TRIM(:localizacao))");
    binds.localizacao = filtro.localizacao;
  }
  if (filtro.semEndereco) {
    condicoes.push("MOV.LOCALIZACAO_ID IS NULL");
  } else if (filtro.localizacaoId) {
    // O local e tudo que está dentro dele; a transferência conta nos dois lados (origem e destino).
    const subarvore = "SELECT LOCALIZACAO_ID FROM LAB_EST_LOCALIZACAO START WITH LOCALIZACAO_ID = :localizacaoId CONNECT BY NOCYCLE PRIOR LOCALIZACAO_ID = LOCALIZACAO_PAI_ID";
    condicoes.push(`(MOV.LOCALIZACAO_ID IN (${subarvore}) OR MOV.LOCALIZACAO_DESTINO_ID IN (${subarvore}))`);
    binds.localizacaoId = filtro.localizacaoId;
  }
  if (filtro.de) {
    condicoes.push("MOV.DATA_MOV >= :de");
    binds.de = filtro.de;
  }
  if (filtro.ate) {
    condicoes.push("MOV.DATA_MOV < :ate");
    binds.ate = filtro.ate;
  }
  // Dias de calendário são cortados no fuso de quem pergunta; o bind do fuso só entra se for usado.
  if (filtro.deData || filtro.ateData) binds.fuso = filtro.fusoHorario ?? "UTC";
  if (filtro.deData) {
    condicoes.push(`MOV.DATA_MOV >= ${inicioDoDiaSql(":deData", ":fuso")}`);
    binds.deData = filtro.deData;
  }
  if (filtro.ateData) {
    condicoes.push(`MOV.DATA_MOV < ${inicioDoDiaSeguinteSql(":ateData", ":fuso")}`);
    binds.ateData = filtro.ateData;
  }
  return { condicoes, binds };
}

// ── linhas ──────────────────────────────────────────────────────────────────────────────────────

interface LinhaDeMovimentacao {
  movimentacao_id: number;
  item_id: number;
  tipo: string;
  motivo: string;
  quantidade: number;
  volume: number;
  projeto_id: number | null;
  responsavel: string | null;
  documento: string | null;
  destino: string | null;
  observacao: string | null;
  data_mov: Date;
  usuario: string;
  de_projeto: number;
  nota_fiscal_importada_id: number | null;
  localizacao_id: number | null;
  localizacao_destino_id: number | null;
  item_codigo: string;
  item_descricao: string;
  item_unidade: string;
  item_localizacao: string | null;
  item_valor_unitario: number | null;
  projeto_codigo: string | null;
  projeto_nome: string | null;
  nf_numero: string | null;
  nf_serie: string | null;
}

function paraDominio(l: LinhaDeMovimentacao, saldoApos: { quantidade: number; volume: number } | null): Movimentacao {
  return {
    id: l.movimentacao_id,
    item: {
      id: l.item_id,
      codigo: l.item_codigo,
      descricao: l.item_descricao,
      unidade: l.item_unidade,
      localizacao: l.item_localizacao,
      valorUnitario: l.item_valor_unitario === null ? null : Number(l.item_valor_unitario),
    },
    tipo: l.tipo as TipoMovimentacao,
    motivo: l.motivo as MotivoMovimentacao,
    quantidade: Number(l.quantidade),
    volume: Number(l.volume),
    projeto: l.projeto_id ? { id: l.projeto_id, codigo: l.projeto_codigo as string, nome: l.projeto_nome as string } : null,
    responsavel: l.responsavel,
    documento: l.documento,
    destino: l.destino,
    observacao: l.observacao,
    dataMov: l.data_mov,
    usuario: l.usuario,
    deProjeto: l.de_projeto === 1,
    notaFiscal: l.nota_fiscal_importada_id ? { id: l.nota_fiscal_importada_id, numero: l.nf_numero as string, serie: l.nf_serie as string } : null,
    localizacaoId: l.localizacao_id === null ? null : Number(l.localizacao_id),
    localizacaoDestinoId: l.localizacao_destino_id === null ? null : Number(l.localizacao_destino_id),
    saldoAposQuantidade: saldoApos?.quantidade ?? null,
    saldoAposVolume: saldoApos?.volume ?? null,
  };
}

type Leitor = Pick<Sessao, "consultar">;

async function lerSaldo(leitor: Leitor, itemId: number): Promise<{ quantidade: number; volume: number }> {
  const [saldo] = await leitor.consultar<{ quantidade: number; volume: number }>(SQL_MOVIMENTACAO.saldo, { itemId });
  return { quantidade: Number(saldo.quantidade), volume: Number(saldo.volume) };
}

/** A movimentação que já usou esta chave (do mesmo usuário), com o saldo atual do item; `null` se não houve. */
export async function lerMovimentacaoPorChave(leitor: Leitor, usuario: string, chave: string): Promise<Movimentacao | null> {
  const [linha] = await leitor.consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.porChave, { usuario, chave });
  return linha ? paraDominio(linha, await lerSaldo(leitor, linha.item_id)) : null;
}

/** Uma movimentação pelo id, com o saldo atual do item (dentro da transação que a gravou, é o saldo depois dela). */
export async function lerMovimentacaoPorId(leitor: Leitor, id: number): Promise<Movimentacao> {
  const [linha] = await leitor.consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.porId, { id });
  return paraDominio(linha, await lerSaldo(leitor, linha.item_id));
}

/**
 * O corpo de `registrar`, com a sessão de uma transação que outro abriu. A importação de NF-e (ADR 0013)
 * chama uma vez por movimentação dentro da própria transação: o lançamento avulso e o importado passam
 * pelo MESMO código. Devolve `null` quando o item não existe.
 */
export async function registrarNa(
  sessao: Sessao,
  nova: NovaMovimentacao,
  validar: (item: ItemMovimentavel) => void,
  auditoria?: AuditoriaDaMovimentacao,
): Promise<Movimentacao | null> {
  // SELECT ... FOR UPDATE: outra movimentação do mesmo item espera aqui até esta transação acabar.
  const [item] = await sessao.consultar<{ item_id: number; codigo: string; status: string; np: string | null; unidade: string; quantidade: number; volume: number }>(
    SQL_MOVIMENTACAO.travarItem,
    { itemId: nova.itemId },
  );
  if (!item) return null;

  // A chave é procurada DEPOIS da trava: um gêmeo concorrente espera o primeiro e então o encontra.
  if (nova.chaveIdempotencia) {
    const [previa] = await sessao.consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.porChave, { usuario: nova.usuario, chave: nova.chaveIdempotencia });
    if (previa) return paraDominio(previa, { quantidade: Number(item.quantidade), volume: Number(item.volume) });
  }

  // Movimentação num projeto: o item está ligado a ele, e quanto tem lá?
  let noProjeto: ItemMovimentavel["noProjeto"] = null;
  if (nova.projetoId) {
    const [projeto] = await sessao.consultar<{ codigo: string; nome: string }>(SQL_MOVIMENTACAO.projeto, { projetoId: nova.projetoId });
    // Projeto que não existe é recusado pela chave estrangeira (PROJETO_INEXISTENTE).
    if (projeto) {
      const [{ vinculado }] = await sessao.consultar<{ vinculado: number }>(SQL_MOVIMENTACAO.vinculo, { itemId: nova.itemId, projetoId: nova.projetoId });
      const [{ quantidade }] = await sessao.consultar<{ quantidade: number }>(SQL_MOVIMENTACAO.quantidadeNoProjeto, { itemId: nova.itemId, projetoId: nova.projetoId });
      noProjeto = { codigo: projeto.codigo, nome: projeto.nome, vinculado: vinculado === 1, quantidade: Number(quantidade) };
    }
  }

  // A unidade do item aceita fração (ADR 0014)? Lido com o item travado.
  const [{ fracionavel }] = await sessao.consultar<{ fracionavel: number }>(SQL_MOVIMENTACAO.fracionavel, { unidade: normalizarUnidade(item.unidade) });

  const quantidadeDoItem = Number(item.quantidade);
  const volumeDoItem = Number(item.volume);
  validar({
    noProjeto,
    unidadeFracionavel: fracionavel === 1,
    id: item.item_id,
    codigo: item.codigo,
    status: item.status,
    possuiNp: item.np !== null,
    unidade: item.unidade,
    quantidade: quantidadeDoItem,
    volume: volumeDoItem,
  });

  const deProjeto = nova.deProjeto ?? false;

  // Como o estoque PRINCIPAL muda (ver `efeitoNoEstoque`); movimentação que o deixa quieto nem toca o item.
  const sinal = efeitoNoEstoque({ tipo: nova.tipo, motivo: nova.motivo, deProjeto });

  // Saldo por endereço: o MESMO delta vai para a linha do endereço escolhido, sob a trava do item. Tudo é validado
  // ANTES de gravar a movimentação, para uma recusa não deixar nada para trás.
  let alvo: { localizacaoId: number; moverLinhaUnica: boolean; deltaQuantidade: number; deltaVolume: number } | null = null;
  // Saída sem volume leva a parte proporcional do volume (ADR 0007): do ENDEREÇO de onde sai (com um endereço só, é o
  // do item); no estoque do projeto o volume é o informado.
  let volume = deProjeto ? nova.volume : volumeDaMovimentacao({ quantidade: quantidadeDoItem, volume: volumeDoItem }, { tipo: nova.tipo, quantidade: nova.quantidade, volume: nova.volume });
  if (sinal !== 0) {
    const linhas = await travarEnderecosDoItem(sessao, nova.itemId);
    const entrando = sinal > 0;
    const escolha = escolherEndereco(linhas, { localizacaoId: nova.localizacaoId, sentido: entrando ? "entrada" : "saida" });
    if (!escolha.ok) throw escolha.motivo === "ENDERECO_OBRIGATORIO" ? new EnderecoObrigatorioError() : new EnderecoSemSaldoError();
    let localizacaoId = escolha.localizacaoId;
    const itemSemEndereco = localizacaoId === null;
    let moverLinhaUnica = false;
    // Só a ENTRADA é desviada quando o local deixou de aceitar saldo (inativado ou com locais dentro): a saída tira de
    // onde o saldo está. Endereço informado que não aceita é recusa; o do item, com uma linha só, leva a linha e o saldo
    // para o Sem endereço; com várias, só a entrada vai para lá.
    if (entrando && localizacaoId !== null && !(await localDoEnderecoAceitaSaldo(sessao, localizacaoId))) {
      if (nova.localizacaoId != null) throw new EnderecoNaoAceitaSaldoError();
      // Só as linhas com saldo contam (as zeradas não são endereço e saem com a mudança).
      moverLinhaUnica = enderecosComSaldo(linhas).length <= 1;
      localizacaoId = null;
    }
    if (localizacaoId === null) localizacaoId = entrando && itemSemEndereco && nova.receberNoRecebimento ? await idDoRecebimento(sessao) : await idDoSemEndereco(sessao);
    const atual = linhas.find((l) => l.localizacaoId === localizacaoId) ?? null;
    if (!deProjeto && atual && !entrando) {
      volume = volumeDaMovimentacao({ quantidade: atual.quantidade, volume: atual.volume }, { tipo: nova.tipo, quantidade: nova.quantidade, volume: nova.volume });
    }
    const delta = { quantidade: sinal * nova.quantidade, volume: sinal * volume };
    const resultado = aplicarDelta(atual, delta);
    if (!resultado.ok) {
      const detalhes = { quantidadeNoEndereco: resultado.quantidadeNoEndereco, volumeNoEndereco: resultado.volumeNoEndereco };
      // Soma batendo, o endereço só não tem o bastante (erro de quem lançou); sem bater, o saldo foi mexido por fora.
      throw somaBate({ quantidade: quantidadeDoItem, volume: volumeDoItem }, linhas) ? new SaldoInsuficienteNoEnderecoError(detalhes) : new SaldoPorEnderecoDivergenteError(detalhes);
    }
    alvo = { localizacaoId, moverLinhaUnica, deltaQuantidade: delta.quantidade, deltaVolume: delta.volume };
  }

  const { saidas } = await sessao.executar(SQL_MOVIMENTACAO.inserir, {
    itemId: nova.itemId,
    tipo: nova.tipo,
    motivo: nova.motivo,
    quantidade: nova.quantidade,
    volume,
    projetoId: nova.projetoId,
    responsavel: nova.responsavel,
    documento: nova.documento,
    destino: nova.destino,
    observacao: clob(nova.observacao),
    usuario: nova.usuario,
    deProjeto,
    notaFiscalId: nova.notaFiscalId ?? null,
    chave: nova.chaveIdempotencia,
    localizacaoId: alvo?.localizacaoId ?? null,
    localizacaoDestinoId: null,
    novoId: saidaNumero(),
  });
  const id = Number(saidas.novoId);

  if (alvo) {
    await sessao.executar(SQL_MOVIMENTACAO.aplicarSaldo, { itemId: nova.itemId, deltaQuantidade: sinal * nova.quantidade, deltaVolume: sinal * volume });
    // O item passa a morar no destino (o Sem endereço, quando o local dele não aceita mais saldo).
    if (alvo.moverLinhaUnica) await definirEnderecoDoItem(sessao, { itemId: nova.itemId, localizacaoId: alvo.localizacaoId });
    await aplicarNoEndereco(sessao, { itemId: nova.itemId, localizacaoId: alvo.localizacaoId, deltaQuantidade: alvo.deltaQuantidade, deltaVolume: alvo.deltaVolume });
    await recalcularTextoDoItem(sessao, nova.itemId);
  }
  const saldo = await lerSaldo(sessao, nova.itemId);

  const [linha] = await sessao.consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.porId, { id });
  const registrada = paraDominio(linha, saldo);
  if (auditoria) await inserirEventoAuditoria(auditoria.ator, auditoria.evento(registrada), sessao);
  return registrada;
}

export interface RepositorioDeMovimentacoes {
  registrar(nova: NovaMovimentacao, validar: (item: ItemMovimentavel) => void, auditoria?: AuditoriaDaMovimentacao): Promise<Movimentacao | null>;
  buscarPorChave(usuario: string, chave: string): Promise<Movimentacao | null>;
  listarDaNota(notaFiscalId: number): Promise<Movimentacao[]>;
  buscarUsuarioAtivo(nome: string): Promise<string | null>;
  itemExiste(itemId: number): Promise<boolean>;
  listar(filtro: FiltroDeMovimentacoes, pagina: PageRequest): Promise<Page<Movimentacao>>;
  resumir(filtro: FiltroDoResumo): Promise<{ serie: LinhaResumo[]; porGrupo: LinhaGrupo[] }>;
}

export const repositorioDeMovimentacoes: RepositorioDeMovimentacoes = {
  registrar: (nova, validar, auditoria) => comTransacao((sessao) => registrarNa(sessao, nova, validar, auditoria)),

  async buscarPorChave(usuario, chave) {
    const [linha] = await consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.porChave, { usuario, chave });
    if (!linha) return null;
    return paraDominio(linha, await lerSaldo({ consultar }, linha.item_id));
  },

  async listarDaNota(notaFiscalId) {
    const linhas = await consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.daNota, { notaFiscalId });
    return Promise.all(linhas.map(async (l) => paraDominio(l, await lerSaldo({ consultar }, l.item_id))));
  },

  async buscarUsuarioAtivo(nome) {
    const [linha] = await consultar<{ nome: string }>(SQL_MOVIMENTACAO.usuarioAtivo, { nome });
    return linha?.nome ?? null;
  },

  async itemExiste(itemId) {
    const [linha] = await consultar<{ n: number }>(SQL_MOVIMENTACAO.itemExiste, { itemId });
    return Number(linha?.n ?? 0) > 0;
  },

  async listar(filtro, pagina) {
    const { condicoes, binds } = montarFiltroDeMovimentacoes(filtro);
    const onde = condicoes.join(" AND ");
    // Sem coluna escolhida: mais recentes primeiro. Vazios sempre por último; empate: mais recente.
    const ordem = filtro.ordenarPor
      ? ordemSql(ORDEM_SQL, filtro.ordenarPor, filtro.direcao, filtro.ordenarPor === "dataMov" ? "MOV.MOVIMENTACAO_ID DESC" : "MOV.DATA_MOV DESC, MOV.MOVIMENTACAO_ID DESC")
      : "MOV.DATA_MOV DESC, MOV.MOVIMENTACAO_ID DESC";
    const { sql: limite, binds: bindsDoLimite } = limitesSql(pagina);
    const [linhas, [total]] = await Promise.all([
      consultar<LinhaDeMovimentacao>(SQL_MOVIMENTACAO.listar(onde, ordem, limite), { ...binds, ...bindsDoLimite }),
      consultar<{ n: number }>(SQL_MOVIMENTACAO.contar(onde), binds),
    ]);
    return montarPagina(linhas.map((l) => paraDominio(l, null)), Number(total?.n ?? 0), pagina);
  },

  async resumir(filtro) {
    const { condicoes, binds: bindsDoFiltro } = montarFiltroDeMovimentacoes(filtro);
    // A transferência só muda o item de lugar: não é entrada nem saída de estoque.
    condicoes.push("MOV.TIPO <> 'TRANSFERENCIA'");
    // O fuso é bind, nunca texto no SQL; o resumo o usa sempre (o período é cortado nele).
    const binds: Binds = { ...bindsDoFiltro, fuso: filtro.fusoHorario };
    const clausulaWhere = condicoes.length ? `WHERE ${condicoes.join(" AND ")}` : "";

    // Oracle não tem GROUP BY posicional: a expressão do período se repete.
    const periodo = inicioDoPeriodoSql("MOV.DATA_MOV", ":fuso", filtro.agrupar);
    const linhas = await consultar<{ periodo: string; unidade: string; tipo: string; lancamentos: number; quantidade: number; volume: number }>(
      `SELECT ${periodo} AS PERIODO, ITM.UNIDADE AS UNIDADE, MOV.TIPO AS TIPO, COUNT(*) AS LANCAMENTOS,
              SUM(MOV.QUANTIDADE) AS QUANTIDADE, SUM(MOV.VOLUME) AS VOLUME
         FROM LAB_EST_MOVIMENTACAO MOV
         JOIN LAB_EST_ITEM ITM ON ITM.ITEM_ID = MOV.ITEM_ID
        ${clausulaWhere}
        GROUP BY ${periodo}, ITM.UNIDADE, MOV.TIPO
        ORDER BY 1, 2, 3`,
      binds,
    );
    const serie: LinhaResumo[] = linhas.map((l) => ({
      periodo: l.periodo,
      unidade: l.unidade,
      tipo: l.tipo as TipoMovimentacao,
      lancamentos: Number(l.lancamentos),
      quantidade: Number(l.quantidade),
      volume: Number(l.volume),
    }));
    if (filtro.grupo === "GERAL") return { serie, porGrupo: [] };
    return { serie, porGrupo: await resumirPorGrupo(filtro.grupo, binds, clausulaWhere) };
  },
};

/**
 * Totais por projeto (o da movimentação) ou por localização (a do item AGORA). Sem projeto ou local cai
 * no balde "Sem projeto" / "Sem localização" (`chave` nula). Usa os mesmos filtros e binds da série.
 */
async function resumirPorGrupo(grupo: GrupoResumo, bindsDaSerie: Binds, clausulaWhere: string): Promise<LinhaGrupo[]> {
  const binds: Binds = { ...bindsDaSerie };
  // Bind que o comando não menciona é recusado pelo Oracle.
  if (!clausulaWhere.includes(":fuso")) delete binds.fuso;

  const porProjeto = grupo === "PROJETO";
  // ('' é NULL no Oracle; o separador é ASCII porque o banco é ISO-8859-1.)
  const chave = porProjeto ? "TO_CHAR(PROJ.PROJETO_ID)" : "LOWER(TRIM(ITM.LOCALIZACAO))";
  const rotulo = porProjeto
    ? `CASE WHEN PROJ.PROJETO_ID IS NULL THEN 'Sem projeto' ELSE PROJ.CODIGO || ' - ' || PROJ.NOME END`
    : `COALESCE(MIN(TRIM(ITM.LOCALIZACAO)), 'Sem localização')`;
  const juncao = porProjeto ? "LEFT JOIN LAB_EST_PROJETO PROJ ON PROJ.PROJETO_ID = MOV.PROJETO_ID" : "";
  const agrupamento = porProjeto ? "PROJ.PROJETO_ID, PROJ.CODIGO, PROJ.NOME, ITM.UNIDADE, MOV.TIPO" : "LOWER(TRIM(ITM.LOCALIZACAO)), ITM.UNIDADE, MOV.TIPO";

  const linhas = await consultar<{ chave: string | null; rotulo: string; unidade: string; tipo: string; lancamentos: number; quantidade: number; volume: number }>(
    `SELECT ${chave} AS CHAVE, ${rotulo} AS ROTULO, ITM.UNIDADE AS UNIDADE, MOV.TIPO AS TIPO, COUNT(*) AS LANCAMENTOS,
            SUM(MOV.QUANTIDADE) AS QUANTIDADE, SUM(MOV.VOLUME) AS VOLUME
       FROM LAB_EST_MOVIMENTACAO MOV
       JOIN LAB_EST_ITEM ITM ON ITM.ITEM_ID = MOV.ITEM_ID
       ${juncao}
      ${clausulaWhere}
      GROUP BY ${agrupamento}
      ORDER BY 2, 3, 4`,
    binds,
  );
  return linhas.map((l) => ({
    chave: l.chave === null || l.chave === "" ? null : String(l.chave),
    rotulo: l.rotulo,
    unidade: l.unidade,
    tipo: l.tipo as TipoMovimentacao,
    lancamentos: Number(l.lancamentos),
    quantidade: Number(l.quantidade),
    volume: Number(l.volume),
  }));
}
