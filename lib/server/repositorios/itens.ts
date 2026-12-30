import { type NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import type { PreviaExclusao, TipoArquivo } from "@/lib/server/auditoria/item";
import { type Binds, clob, emLista } from "@/lib/server/db/consulta";
import { ReferenciaInvalidaError } from "@/lib/server/db/erros-oracle";
import { escapeLike } from "@/lib/server/db/escape-like";
import { buscaSemAcentoSql, termoDeBusca } from "@/lib/server/db/sem-acento";
import { comTransacao, consultar, saidaNumero, type Sessao } from "@/lib/server/db/transacao";
import type { UsoDeCategoria } from "@/lib/server/dominio/ficha";
import {
  type CatalogoResumo,
  type FornecedorDaNota,
  type Item,
  type NotaFiscalDoItem,
  type ProjetoResumo,
  type StatusItem,
  normalizarUnidade,
} from "@/lib/server/dominio/item";
import {
  ItemInexistenteError,
  ItemJaVinculadoError,
  ItemNaoVinculadoError,
  ItemVinculadoAProjetoError,
  QuantidadeNoProjetoError,
} from "@/lib/server/dominio/item-erros";
import { type Direcao, type Page, type PageRequest, limitesSql, montarPagina, ordemSql } from "@/lib/server/paginacao/pagina";
import { inserirEventoAuditoria } from "./auditoria";
import { aplicarLocalDoItem, resolverLocalDoItemNaSessao } from "./item-enderecos";

/**
 * Acesso a LAB_EST_ITEM e aos vínculos de projeto, em SQL direto (porte do `item-repository.adapter`
 * da mesclagem anterior, que acrescentou a ficha do catálogo ao da develop). NUNCA grava
 * `QUANTIDADE` nem `VOLUME`: o saldo pertence às movimentações.
 *
 * As funções que gravam recebem a `Sessao` da transação de quem chama (por isso a importação de NF-e,
 * na etapa 3.2, pode criar itens dentro da sua própria transação, com o mesmo INSERT).
 */

/** Só ler (uma consulta avulsa ou a sessão de uma transação). */
export type Leitor = Pick<Sessao, "consultar">;
const avulso: Leitor = { consultar };

export const ORDENS_ITEM = [
  "codigo",
  "descricao",
  "np",
  "categoria",
  "localizacao",
  "quantidade",
  "estoqueMinimo",
  "valorUnitario",
  "valorTotal",
  "status",
] as const;
export type OrdemItem = (typeof ORDENS_ITEM)[number];

/** SQL de cada coluna ordenável (lista branca: o cliente só manda a chave). Texto ignora a caixa. */
const ORDEM_SQL: Record<OrdemItem, string> = {
  codigo: "LOWER(I.CODIGO)",
  descricao: "LOWER(I.DESCRICAO)",
  np: "LOWER(I.NP)",
  categoria: "LOWER(C.NOME)",
  localizacao: "LOWER(I.LOCALIZACAO)",
  quantidade: "I.QUANTIDADE",
  estoqueMinimo: "I.ESTOQUE_MINIMO",
  valorUnitario: "I.VALOR_UNITARIO",
  valorTotal: "(I.VALOR_UNITARIO * I.QUANTIDADE)",
  status: "I.STATUS",
};

/** Teto de segurança do relatório de estoque; muito acima de qualquer inventário real de laboratório. */
const SALDOS_LIMITE = 5000;

export interface ItemFiltro {
  busca?: string;
  notaFiscal?: string;
  numeroSerie?: string;
  categoriaId?: number;
  projetoId?: number;
  /** CNPJ (14 dígitos) do emitente de uma NF-e importada que deu entrada no item. */
  fornecedorCnpj?: string;
  status?: StatusItem;
  abaixoDoMinimo?: boolean;
  ordenarPor?: OrdemItem;
  direcao?: Direcao;
  /** Padrão true: equipamentos são itens e aparecem nas telas de estoque. Com false, só os que não são do catálogo. */
  incluirCatalogo?: boolean;
  somenteCatalogo?: boolean;
}

export interface SaldoFiltro {
  itemId?: number;
  categoriaId?: number;
  incluirCatalogo?: boolean;
}

/** Colunas de catálogo gravadas (já validadas); ausente = não mexe. */
export interface ColunasDeCatalogo {
  noCatalogo?: boolean;
  slug?: string;
  descricaoCurta?: string | null;
  descricaoCompleta?: string | null;
  anoLancamento?: number | null;
  catalogoAtivo?: boolean;
  destaque?: boolean;
  ordemDestaque?: number;
}

export interface NovoItem extends ColunasDeCatalogo {
  codigo: string;
  descricao: string;
  categoriaId: number;
  np: string | null;
  numeroSerie: string | null;
  fabricante: string | null;
  modelo: string | null;
  unidade: string;
  estoqueMinimo: number | null;
  valorUnitario: number | null;
  /** Texto legado do local (caminho completo, ou o nome quando único): resolvido para `localizacaoId` e nunca gravado como veio. */
  localizacao: string | null;
  /** O local do item (o certo): `null` = sem local (o saldo mora no Sem endereço). Ausente = não mexe. */
  localizacaoId?: number | null;
  projetoId: number | null;
  /** Projetos do item (vários): o item nasce vinculado a todos. */
  projetoIds?: number[];
  status: StatusItem;
  observacao: string | null;
  notaFiscal: string | null;
}

export type AlteracaoDeItem = Partial<NovoItem>;

export interface ItemDoProjeto {
  item: Item;
  quantidadeNoProjeto: number;
}

export interface ItemEProjeto {
  item: Item;
  projeto: { id: number; codigo: string; nome: string };
}

export interface ItensEProjeto {
  itens: Item[];
  projeto: { id: number; codigo: string; nome: string };
}

/** O que os casos de uso exigem do repositório (e o que os testes substituem). */
export interface DadosDeArquivo {
  arquivo: string;
  nome: string;
  /** Só o manual guarda o tamanho. */
  tamanho: number;
}

export interface RepositorioDeItens {
  listar(filtro: ItemFiltro, pagina: PageRequest): Promise<Page<Item>>;
  buscarPorId(id: number): Promise<Item | null>;
  /**
   * Define (ou, com `null`, remove) a imagem ou o manual do item, numa transação com o item travado. Devolve o nome do
   * arquivo ANTERIOR (para o caso de uso apagá-lo do disco depois), `null` se não havia, ou `undefined` se o item não existe.
   */
  definirArquivo(id: number, tipo: TipoArquivo, dados: DadosDeArquivo | null): Promise<string | null | undefined>;
  saldos(filtro: SaldoFiltro): Promise<Item[]>;
  /** Os emitentes distintos das NF-e importadas (cnpj e o nome da nota mais recente), por nome. */
  fornecedoresDasNotas(): Promise<FornecedorDaNota[]>;
  slugExiste(slug: string, ignorarId?: number): Promise<boolean>;
  slugDoItem(itemId: number): Promise<string | null>;
  usoDaCategoria(categoriaId: number): Promise<UsoDeCategoria | null>;
  criar(dados: NovoItem): Promise<Item>;
  atualizar(id: number, dados: AlteracaoDeItem): Promise<Item | null>;
  listarDoProjeto(projetoId: number): Promise<ItemDoProjeto[] | null>;
  unidadeFracionavel(nome: string): Promise<boolean>;
  temQuantidadeFracionada(itemId: number): Promise<boolean>;
  quantidadeQueFicariaSemVinculo(itemId: number, projetoId: number): Promise<number>;
  vincularAoProjeto(itemIds: number[], projetoId: number): Promise<ItensEProjeto>;
  desvincularDoProjeto(itemId: number, projetoId: number): Promise<ItemEProjeto | null>;
  previaExclusao(id: number): Promise<PreviaExclusao | null>;
  excluirComHistorico(
    id: number,
    quem: { id: number; nome: string },
    auditar: (previa: PreviaExclusao) => NovoEventoAuditoria,
  ): Promise<PreviaExclusao | null>;
}

// ── SQL ─────────────────────────────────────────────────────────────────────────────────────────

const COLUNAS_DO_ITEM = `I.ITEM_ID, I.CODIGO, I.DESCRICAO, I.CATEGORIA_ID, C.NOME AS CATEGORIA_NOME, I.NP, I.NUMERO_SERIE,
  I.FABRICANTE, I.MODELO, I.UNIDADE, I.QUANTIDADE, I.VOLUME, I.ESTOQUE_MINIMO, I.VALOR_UNITARIO, I.LOCALIZACAO,
  I.PROJETO_ID, P.CODIGO AS PROJETO_CODIGO, P.NOME AS PROJETO_NOME, I.STATUS, I.OBSERVACAO, I.NOTA_FISCAL,
  I.IMAGEM_ARQUIVO, I.IMAGEM_NOME, I.IMAGEM_ATUALIZADA_EM, I.MANUAL_ARQUIVO, I.MANUAL_NOME, I.MANUAL_TAMANHO,
  I.MANUAL_ATUALIZADO_EM, I.NO_CATALOGO, I.SLUG, I.CATALOGO_ATIVO, I.DESCRICAO_CURTA, I.DESCRICAO_COMPLETA,
  I.ANO_LANCAMENTO, I.DESTAQUE, I.ORDEM_DESTAQUE, I.MODELO3D_NOME,
  (SELECT MIN(E.LOCALIZACAO_ID) FROM LAB_EST_ITEM_ENDERECO E JOIN LAB_EST_LOCALIZACAO LE ON LE.LOCALIZACAO_ID = E.LOCALIZACAO_ID
    WHERE E.ITEM_ID = I.ITEM_ID AND LE.SISTEMA = 0) AS LOCALIZACAO_ID,
  I.USUARIO_INCLUSAO, I.DTHR_INCLUSAO, I.USUARIO_ALTERACAO, I.DTHR_ALTERACAO`;

const DE_ITEM = `FROM LAB_EST_ITEM I
  JOIN LAB_EST_CATEGORIA C ON C.CATEGORIA_ID = I.CATEGORIA_ID
  LEFT JOIN LAB_EST_PROJETO P ON P.PROJETO_ID = I.PROJETO_ID`;

/** Quantidade DE um item NUM projeto: derivada (entradas menos saídas das movimentações dele nele), nunca gravada. */
const QUANTIDADE_NO_PROJETO = `COALESCE(SUM(CASE WHEN TIPO = 'ENTRADA' THEN QUANTIDADE ELSE -QUANTIDADE END), 0)`;

/** LIKE sem diferenciar caixa, com o ESCAPE explícito que o texto digitado precisa (ver `escapeLike`). */
const ilike = (coluna: string, parametro: string): string => `UPPER(${coluna}) LIKE UPPER(${parametro}) ESCAPE '\\'`;

export const SQL_ITEM = {
  selecionar: (onde: string, ordem = "") => `SELECT ${COLUNAS_DO_ITEM} ${DE_ITEM}${onde ? ` WHERE ${onde}` : ""}${ordem ? ` ORDER BY ${ordem}` : ""}`,
  contar: (onde: string) => `SELECT COUNT(*) AS N ${DE_ITEM}${onde ? ` WHERE ${onde}` : ""}`,
  travar: `SELECT ITEM_ID AS ID, PROJETO_ID, CODIGO, UNIDADE, LOCALIZACAO FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId FOR UPDATE`,
  ligar: `INSERT INTO LAB_EST_ITEM_PROJETO (ITEM_ID, PROJETO_ID) VALUES (:itemId, :projetoId)`,
  jaLigado: `SELECT 1 AS UM FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId`,
  soltar: `DELETE FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId`,
  limparProjetoDireto: `UPDATE LAB_EST_ITEM SET PROJETO_ID = NULL WHERE ITEM_ID = :itemId`,
  ligacoesDoItem: `SELECT PROJETO_ID FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :itemId`,
  quantidadeNoProjeto: `SELECT ${QUANTIDADE_NO_PROJETO} AS QUANTIDADE FROM LAB_EST_MOVIMENTACAO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId`,
  somasDoProjeto: `SELECT ITEM_ID, ${QUANTIDADE_NO_PROJETO} AS QUANTIDADE FROM LAB_EST_MOVIMENTACAO WHERE PROJETO_ID = :projetoId GROUP BY ITEM_ID`,
  projetoExiste: `SELECT 1 AS UM FROM LAB_EST_PROJETO WHERE PROJETO_ID = :projetoId`,
  projetoPorId: `SELECT PROJETO_ID AS ID, CODIGO, NOME FROM LAB_EST_PROJETO WHERE PROJETO_ID = :projetoId`,
  itensLigadosAoProjeto: `SELECT ITEM_ID AS ID FROM LAB_EST_ITEM WHERE PROJETO_ID = :projetoId
       UNION
       SELECT ITEM_ID AS ID FROM LAB_EST_ITEM_PROJETO WHERE PROJETO_ID = :projetoId`,
  slugExiste: `SELECT COUNT(*) AS N FROM LAB_EST_ITEM WHERE LOWER(SLUG) = LOWER(:slug) AND ITEM_ID <> :ignorarId`,
  slugDoItem: `SELECT SLUG FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId`,
  usoDaCategoria: `SELECT USO FROM LAB_EST_CATEGORIA WHERE CATEGORIA_ID = :categoriaId`,
  temQuantidadeFracionada: `SELECT CASE WHEN
         EXISTS (SELECT 1 FROM LAB_EST_ITEM WHERE ITEM_ID = :itemId
                   AND (QUANTIDADE <> TRUNC(QUANTIDADE) OR ESTOQUE_MINIMO <> TRUNC(ESTOQUE_MINIMO)))
         OR EXISTS (SELECT 1 FROM LAB_EST_MOVIMENTACAO WHERE ITEM_ID = :itemId AND QUANTIDADE <> TRUNC(QUANTIDADE))
       THEN 1 ELSE 0 END AS EXISTE FROM DUAL`,
  previaItem: `SELECT ITEM_ID AS ID, CODIGO, DESCRICAO, QUANTIDADE, UNIDADE, VOLUME, IMAGEM_ARQUIVO, MANUAL_ARQUIVO
         FROM LAB_EST_ITEM WHERE ITEM_ID = :id`,
  previaMovimentacoes: `SELECT COUNT(*) AS TOTAL FROM LAB_EST_MOVIMENTACAO WHERE ITEM_ID = :id`,
  /** Um projeto ligado ao item (coluna antiga ou item_projeto) sempre bloqueia; um que só aparece no histórico bloqueia enquanto ativo. */
  previaProjetos: `SELECT P.PROJETO_ID AS ID, P.CODIGO, P.NOME, P.ATIVO,
              CASE WHEN P.PROJETO_ID = (SELECT PROJETO_ID FROM LAB_EST_ITEM WHERE ITEM_ID = :id)
                     OR P.PROJETO_ID IN (SELECT PROJETO_ID FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :id)
                   THEN 1 ELSE 0 END AS VINCULO_DIRETO
         FROM LAB_EST_PROJETO P
        WHERE P.PROJETO_ID = (SELECT PROJETO_ID FROM LAB_EST_ITEM WHERE ITEM_ID = :id)
           OR P.PROJETO_ID IN (SELECT PROJETO_ID FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :id)
           OR P.PROJETO_ID IN (SELECT PROJETO_ID FROM LAB_EST_MOVIMENTACAO WHERE ITEM_ID = :id AND PROJETO_ID IS NOT NULL)
        ORDER BY P.CODIGO`,
  /** Libera as movimentações DESTE item, só nesta transação, para a exclusão (ADR 0008). */
  definirExclusao: `BEGIN PCK_ESTOQUE_CTX.PRC_DEFINIR_EXCLUSAO_DE_ITEM(:itemId); END;`,
  excluirMovimentacoes: `DELETE FROM LAB_EST_MOVIMENTACAO WHERE ITEM_ID = :id`,
  excluirItem: `DELETE FROM LAB_EST_ITEM WHERE ITEM_ID = :id`,
  travarParaExcluir: `SELECT ITEM_ID FROM LAB_EST_ITEM WHERE ITEM_ID = :id FOR UPDATE`,
  fracionaveis: (listaSql: string) =>
    `SELECT LOWER(TRIM(NOME)) AS NOME FROM LAB_EST_UNIDADE WHERE FRACIONAVEL = 1 AND LOWER(TRIM(NOME)) IN (${listaSql})`,
  /** Uma linha por (item, nota): a nota importada que deu entrada no item, com a data da primeira movimentação dela. */
  notasFiscaisDosItens: (listaSql: string) =>
    `SELECT M.ITEM_ID, N.NOTA_FISCAL_IMPORTADA_ID AS ID, N.NUMERO, N.SERIE, N.CHAVE, N.EMITENTE_CNPJ, N.EMITENTE_NOME,
            MIN(M.DATA_MOV) AS VINCULADA_EM
       FROM LAB_EST_MOVIMENTACAO M
       JOIN LAB_EST_NF_IMPORTADA N ON N.NOTA_FISCAL_IMPORTADA_ID = M.NOTA_FISCAL_IMPORTADA_ID
      WHERE M.ITEM_ID IN (${listaSql})
      GROUP BY M.ITEM_ID, N.NOTA_FISCAL_IMPORTADA_ID, N.NUMERO, N.SERIE, N.CHAVE, N.EMITENTE_CNPJ, N.EMITENTE_NOME
      ORDER BY N.EMITENTE_CNPJ, MIN(M.DATA_MOV) DESC, N.NOTA_FISCAL_IMPORTADA_ID DESC`,
  fornecedoresDasNotas: `SELECT EMITENTE_CNPJ AS CNPJ,
            MAX(EMITENTE_NOME) KEEP (DENSE_RANK LAST ORDER BY DTHR_INCLUSAO, NOTA_FISCAL_IMPORTADA_ID) AS NOME
       FROM LAB_EST_NF_IMPORTADA
      GROUP BY EMITENTE_CNPJ
      ORDER BY 2, 1`,
  projetosDosItens: (listaSql: string) =>
    `SELECT V.ITEM_ID, P.PROJETO_ID AS ID, P.CODIGO, P.NOME
         FROM (SELECT ITEM_ID, PROJETO_ID FROM LAB_EST_ITEM WHERE ITEM_ID IN (${listaSql}) AND PROJETO_ID IS NOT NULL
               UNION
               SELECT ITEM_ID, PROJETO_ID FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID IN (${listaSql})) V
         JOIN LAB_EST_PROJETO P ON P.PROJETO_ID = V.PROJETO_ID
        ORDER BY P.CODIGO`,
} as const;

/** Colunas que o PATCH e o INSERT conhecem (lista branca: o nome da coluna nunca vem do cliente). */
const COLUNAS_ESCRITA: Record<Exclude<keyof AlteracaoDeItem, "projetoIds" | "localizacaoId">, string> = {
  codigo: "CODIGO",
  descricao: "DESCRICAO",
  categoriaId: "CATEGORIA_ID",
  np: "NP",
  numeroSerie: "NUMERO_SERIE",
  fabricante: "FABRICANTE",
  modelo: "MODELO",
  unidade: "UNIDADE",
  estoqueMinimo: "ESTOQUE_MINIMO",
  valorUnitario: "VALOR_UNITARIO",
  localizacao: "LOCALIZACAO",
  projetoId: "PROJETO_ID",
  status: "STATUS",
  observacao: "OBSERVACAO",
  notaFiscal: "NOTA_FISCAL",
  noCatalogo: "NO_CATALOGO",
  slug: "SLUG",
  descricaoCurta: "DESCRICAO_CURTA",
  descricaoCompleta: "DESCRICAO_COMPLETA",
  anoLancamento: "ANO_LANCAMENTO",
  catalogoAtivo: "CATALOGO_ATIVO",
  destaque: "DESTAQUE",
  ordemDestaque: "ORDEM_DESTAQUE",
};

/** Colunas CLOB: vão como CLOB (passam de 32 KB) e já sanitizadas. */
const COLUNAS_CLOB = new Set(["observacao", "descricaoCompleta"]);

const valorDeBind = (campo: string, valor: unknown): unknown => (COLUNAS_CLOB.has(campo) ? clob(valor as string | null) : valor);

/** As colunas de catálogo só entram no INSERT de um item marcado `noCatalogo`. */
export function montarInsertDeItem(dados: NovoItem): { sql: string; binds: Binds } {
  const base: Record<string, unknown> = {
    codigo: dados.codigo,
    descricao: dados.descricao,
    categoriaId: dados.categoriaId,
    np: dados.np,
    numeroSerie: dados.numeroSerie,
    fabricante: dados.fabricante,
    modelo: dados.modelo,
    unidade: dados.unidade,
    estoqueMinimo: dados.estoqueMinimo,
    valorUnitario: dados.valorUnitario,
    localizacao: dados.localizacao,
    projetoId: dados.projetoId,
    status: dados.status,
    observacao: dados.observacao,
    notaFiscal: dados.notaFiscal,
  };
  if (dados.noCatalogo) {
    base.noCatalogo = true;
    base.slug = dados.slug ?? null;
    base.descricaoCurta = dados.descricaoCurta ?? null;
    base.descricaoCompleta = dados.descricaoCompleta ?? null;
    base.anoLancamento = dados.anoLancamento ?? null;
    base.catalogoAtivo = dados.catalogoAtivo ?? true;
    base.destaque = dados.destaque ?? false;
    base.ordemDestaque = dados.ordemDestaque ?? 0;
  }
  const campos = Object.keys(base) as (keyof typeof COLUNAS_ESCRITA)[];
  const binds: Binds = {};
  for (const campo of campos) binds[campo] = valorDeBind(campo, base[campo]);
  binds.novoId = saidaNumero();
  return {
    sql: `INSERT INTO LAB_EST_ITEM (${campos.map((c) => COLUNAS_ESCRITA[c]).join(", ")})
     VALUES (${campos.map((c) => `:${c}`).join(", ")}) RETURNING ITEM_ID INTO :novoId`,
    binds,
  };
}

/** O UPDATE só com o que foi enviado (`undefined` = não mexe; `null` limpa). Nunca toca em saldo. */
export function montarUpdateDeItem(id: number, dados: AlteracaoDeItem): { sql: string; binds: Binds } | null {
  const atribuicoes: string[] = [];
  const binds: Binds = { itemId: id };
  for (const [campo, coluna] of Object.entries(COLUNAS_ESCRITA)) {
    const valor = dados[campo as keyof typeof COLUNAS_ESCRITA];
    if (valor === undefined) continue;
    atribuicoes.push(`${coluna} = :${campo}`);
    binds[campo] = valorDeBind(campo, valor);
  }
  if (atribuicoes.length === 0) return null;
  return { sql: `UPDATE LAB_EST_ITEM SET ${atribuicoes.join(", ")} WHERE ITEM_ID = :itemId`, binds };
}

// ── leitura e montagem do domínio ────────────────────────────────────────────────────────────────

interface Linha {
  item_id: number;
  codigo: string;
  descricao: string;
  categoria_id: number;
  categoria_nome: string;
  np: string | null;
  numero_serie: string | null;
  fabricante: string | null;
  modelo: string | null;
  unidade: string;
  quantidade: number;
  volume: number;
  estoque_minimo: number | null;
  valor_unitario: number | null;
  localizacao: string | null;
  localizacao_id: number | null;
  projeto_id: number | null;
  projeto_codigo: string | null;
  projeto_nome: string | null;
  status: string;
  observacao: string | null;
  nota_fiscal: string | null;
  imagem_arquivo: string | null;
  imagem_nome: string | null;
  imagem_atualizada_em: Date | null;
  manual_arquivo: string | null;
  manual_nome: string | null;
  manual_tamanho: number | null;
  manual_atualizado_em: Date | null;
  no_catalogo: number;
  slug: string | null;
  catalogo_ativo: number | null;
  descricao_curta: string | null;
  descricao_completa: string | null;
  ano_lancamento: number | null;
  destaque: number | null;
  ordem_destaque: number | null;
  modelo3d_nome: string | null;
  usuario_inclusao: string | null;
  dthr_inclusao: Date | null;
  usuario_alteracao: string | null;
  dthr_alteracao: Date | null;
}

function paraDominio(l: Linha, projetos: ProjetoResumo[] = [], fracionaveis: ReadonlySet<string> = new Set(), notasFiscais: NotaFiscalDoItem[] = []): Item {
  // A ficha mora na própria linha do item; só tem ficha quem já teve slug.
  const catalogo: CatalogoResumo | null = l.slug
    ? {
        slug: l.slug,
        ativo: l.catalogo_ativo === 1,
        descricaoCurta: l.descricao_curta,
        descricaoCompleta: l.descricao_completa,
        anoLancamento: l.ano_lancamento,
        destaque: l.destaque === 1,
        ordemDestaque: l.ordem_destaque ?? 0,
        modelo3dNome: l.modelo3d_nome,
      }
    : null;
  return {
    id: l.item_id,
    codigo: l.codigo,
    descricao: l.descricao,
    categoria: { id: l.categoria_id, nome: l.categoria_nome },
    np: l.np,
    numeroSerie: l.numero_serie,
    fabricante: l.fabricante,
    modelo: l.modelo,
    unidade: l.unidade,
    unidadeFracionavel: fracionaveis.has(normalizarUnidade(l.unidade)),
    quantidade: Number(l.quantidade),
    volume: Number(l.volume),
    estoqueMinimo: l.estoque_minimo === null ? null : Number(l.estoque_minimo),
    valorUnitario: l.valor_unitario === null ? null : Number(l.valor_unitario),
    localizacao: l.localizacao,
    localizacaoId: l.localizacao_id === null ? null : Number(l.localizacao_id),
    projeto: l.projeto_id === null ? null : { id: l.projeto_id, codigo: l.projeto_codigo ?? "", nome: l.projeto_nome ?? "" },
    projetos,
    notasFiscais,
    noCatalogo: l.no_catalogo === 1,
    catalogo,
    status: l.status as StatusItem,
    observacao: l.observacao,
    notaFiscal: l.nota_fiscal,
    imagemArquivo: l.imagem_arquivo,
    imagemNome: l.imagem_nome,
    imagemAtualizadaEm: l.imagem_atualizada_em,
    manualArquivo: l.manual_arquivo,
    manualNome: l.manual_nome,
    manualTamanho: l.manual_tamanho,
    manualAtualizadoEm: l.manual_atualizado_em,
    // As colunas de auditoria (ADR 0017) guardam o LOGIN de quem fez; um item nunca alterado ainda
    // não tem alteração, e a API continua mostrando a criação como a última mudança.
    criadoEm: l.dthr_inclusao ?? new Date(0),
    criadoPor: l.usuario_inclusao ?? "",
    alteradoEm: l.dthr_alteracao ?? l.dthr_inclusao ?? new Date(0),
    alteradoPor: l.usuario_alteracao ?? l.usuario_inclusao ?? "",
  };
}

/** Todos os projetos de cada item: a coluna antiga e os vínculos, por código. */
export async function projetosDosItens(leitor: Leitor, ids: number[]): Promise<Map<number, ProjetoResumo[]>> {
  const porItem = new Map<number, ProjetoResumo[]>();
  if (ids.length === 0) return porItem;
  const lista = emLista("id", ids);
  const linhas = await leitor.consultar<{ item_id: number; id: number; codigo: string; nome: string }>(
    SQL_ITEM.projetosDosItens(lista.sql),
    lista.binds,
  );
  for (const l of linhas) {
    const atuais = porItem.get(l.item_id) ?? [];
    atuais.push({ id: l.id, codigo: l.codigo, nome: l.nome });
    porItem.set(l.item_id, atuais);
  }
  return porItem;
}

/** As NF-e importadas de cada item (uma por nota), por CNPJ do emitente e da mais recente para a mais antiga. */
export async function notasFiscaisDosItens(leitor: Leitor, ids: number[]): Promise<Map<number, NotaFiscalDoItem[]>> {
  const porItem = new Map<number, NotaFiscalDoItem[]>();
  if (ids.length === 0) return porItem;
  const lista = emLista("id", ids);
  const linhas = await leitor.consultar<{
    item_id: number;
    id: number;
    numero: string;
    serie: string;
    chave: string;
    emitente_cnpj: string;
    emitente_nome: string;
    vinculada_em: Date;
  }>(SQL_ITEM.notasFiscaisDosItens(lista.sql), lista.binds);
  for (const l of linhas) {
    const atuais = porItem.get(l.item_id) ?? [];
    atuais.push({
      id: Number(l.id),
      numero: l.numero,
      serie: l.serie,
      chave: l.chave,
      emitenteCnpj: l.emitente_cnpj,
      emitenteNome: l.emitente_nome,
      vinculadaEm: l.vinculada_em,
    });
    porItem.set(l.item_id, atuais);
  }
  return porItem;
}

/** Os nomes (aparados, em minúsculas) das unidades que aceitam quantidade fracionada (ADR 0014). */
export async function unidadesFracionaveisDe(leitor: Leitor, unidades: string[]): Promise<Set<string>> {
  const nomes = [...new Set(unidades.map(normalizarUnidade))];
  if (nomes.length === 0) return new Set();
  const lista = emLista("nome", nomes);
  const linhas = await leitor.consultar<{ nome: string }>(SQL_ITEM.fracionaveis(lista.sql), lista.binds);
  return new Set(linhas.map((l) => l.nome));
}

/** Monta os itens completos (projetos e fração da unidade) a partir das linhas. */
async function montar(leitor: Leitor, linhas: Linha[], comProjetos = true): Promise<Item[]> {
  const [projetos, fracionaveis, notas] = await Promise.all([
    comProjetos ? projetosDosItens(leitor, linhas.map((l) => l.item_id)) : Promise.resolve(new Map<number, ProjetoResumo[]>()),
    unidadesFracionaveisDe(leitor, linhas.map((l) => l.unidade)),
    comProjetos ? notasFiscaisDosItens(leitor, linhas.map((l) => l.item_id)) : Promise.resolve(new Map<number, NotaFiscalDoItem[]>()),
  ]);
  return linhas.map((l) => paraDominio(l, projetos.get(l.item_id) ?? [], fracionaveis, notas.get(l.item_id) ?? []));
}

/** O item, lido com o leitor dado (numa transação, ele enxerga o que ela gravou). */
export async function buscarItemNa(leitor: Leitor, id: number): Promise<Item | null> {
  const [linha] = await leitor.consultar<Linha>(SQL_ITEM.selecionar("I.ITEM_ID = :id"), { id });
  return linha ? (await montar(leitor, [linha]))[0] : null;
}

// ── escrita (sempre com a sessão de quem chama) ───────────────────────────────────────────────────

/** Trava a linha do item (o mesmo lock das movimentações) e lê o que as regras de vínculo precisam. */
async function travarItem(sessao: Sessao, itemId: number) {
  const [item] = await sessao.consultar<{ id: number; projeto_id: number | null; codigo: string; unidade: string; localizacao: string | null }>(SQL_ITEM.travar, { itemId });
  return item ?? null;
}

/** Trava os itens em ordem crescente de id (duas importações nunca esperam pelos locks uma da outra). */
export async function travarItensNa(sessao: Sessao, ids: number[]): Promise<void> {
  for (const id of [...new Set(ids)].sort((a, b) => a - b)) await travarItem(sessao, id);
}

/** Insere o item e seus vínculos de projeto com a sessão dada; devolve o id novo. */
export async function inserirItem(sessao: Sessao, dados: NovoItem): Promise<number> {
  // O local vem por id (ou pelo texto legado, resolvido aqui): o texto de exibição é gravado depois, como caminho.
  const local = await resolverLocalDoItemNaSessao(sessao, { localizacaoId: dados.localizacaoId, localizacao: dados.localizacao });
  const { sql, binds } = montarInsertDeItem({ ...dados, localizacao: null });
  const { saidas } = await sessao.executar(sql, binds);
  const id = Number(saidas.novoId);
  if (local.informado && local.localizacaoId !== null) await aplicarLocalDoItem(sessao, id, local.localizacaoId);
  // Os projetos do item novo (vários), na mesma transação.
  for (const projetoId of new Set(dados.projetoIds ?? [])) {
    if (projetoId !== dados.projetoId) await sessao.executar(SQL_ITEM.ligar, { itemId: id, projetoId });
  }
  return id;
}

/** Liga um item travado a um projeto (se já está ligado, é erro). */
async function ligar(sessao: Sessao, item: { id: number; projeto_id: number | null; codigo: string }, projetoId: number): Promise<void> {
  const jaLigado = await sessao.consultar(SQL_ITEM.jaLigado, { itemId: item.id, projetoId });
  if (item.projeto_id === projetoId || jaLigado.length > 0) throw new ItemJaVinculadoError(item.codigo);
  await sessao.executar(SQL_ITEM.ligar, { itemId: item.id, projetoId });
}

/**
 * Solta um item travado de um projeto, só enquanto a quantidade dele ali é zero. Só o vínculo com
 * ESSE projeto some; o item e as movimentações nunca são tocados.
 */
async function soltar(sessao: Sessao, item: { id: number; projeto_id: number | null; unidade: string }, projetoId: number): Promise<void> {
  const direto = item.projeto_id === projetoId;
  const [{ n: extras }] = await sessao.consultar<{ n: number }>(
    "SELECT COUNT(*) AS N FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId",
    { itemId: item.id, projetoId },
  );
  if (!direto && Number(extras) === 0) throw new ItemNaoVinculadoError();

  const [{ quantidade }] = await sessao.consultar<{ quantidade: number }>(SQL_ITEM.quantidadeNoProjeto, { itemId: item.id, projetoId });
  const noProjeto = Number(quantidade);
  if (noProjeto > 0) {
    const [projeto] = await sessao.consultar<{ codigo: string }>("SELECT CODIGO FROM LAB_EST_PROJETO WHERE PROJETO_ID = :projetoId", { projetoId });
    throw new QuantidadeNoProjetoError(noProjeto, item.unidade, projeto?.codigo);
  }
  await sessao.executar(SQL_ITEM.soltar, { itemId: item.id, projetoId });
  if (direto) await sessao.executar(SQL_ITEM.limparProjetoDireto, { itemId: item.id });
}

/** Deixa os projetos de um item travado EXATAMENTE como `desejados`: liga os novos e solta os demais. */
async function sincronizarProjetos(
  sessao: Sessao,
  item: { id: number; projeto_id: number | null; codigo: string; unidade: string },
  desejados: number[],
): Promise<void> {
  const ligacoes = await sessao.consultar<{ projeto_id: number }>(SQL_ITEM.ligacoesDoItem, { itemId: item.id });
  const atuais = new Set(ligacoes.map((l) => l.projeto_id));
  if (item.projeto_id) atuais.add(item.projeto_id);
  const alvo = new Set(desejados);
  for (const projetoId of alvo) if (!atuais.has(projetoId)) await ligar(sessao, item, projetoId);
  for (const projetoId of atuais) if (!alvo.has(projetoId)) await soltar(sessao, item, projetoId);
}

/**
 * Liga o item ao projeto dentro de uma transação em andamento, a menos que já esteja ligado.
 * `true` quando ligou agora. (Usada pela importação de NF-e.)
 */
export async function vincularNa(sessao: Sessao, itemId: number, projetoId: number): Promise<boolean> {
  const item = await travarItem(sessao, itemId);
  if (!item) throw new ItemInexistenteError(itemId);
  try {
    await ligar(sessao, item, projetoId);
    return true;
  } catch (erro) {
    if (erro instanceof ItemJaVinculadoError) return false;
    throw erro;
  }
}

/** Lê o que a exclusão do item apagaria (com a sessão dada: dentro da transação da exclusão, vê o mesmo que ela). */
async function lerPrevia(leitor: Leitor, id: number): Promise<PreviaExclusao | null> {
  const [item] = await leitor.consultar<{
    id: number;
    codigo: string;
    descricao: string;
    quantidade: number;
    unidade: string;
    volume: number;
    imagem_arquivo: string | null;
    manual_arquivo: string | null;
  }>(SQL_ITEM.previaItem, { id });
  if (!item) return null;
  const [{ total }] = await leitor.consultar<{ total: number }>(SQL_ITEM.previaMovimentacoes, { id });
  const linhas = await leitor.consultar<{ id: number; codigo: string; nome: string; ativo: number; vinculo_direto: number }>(
    SQL_ITEM.previaProjetos,
    { id },
  );
  return {
    id: item.id,
    codigo: item.codigo,
    descricao: item.descricao,
    saldo: Number(item.quantidade),
    unidade: item.unidade,
    volume: Number(item.volume),
    movimentacoes: Number(total),
    projetos: linhas.map((l) => ({
      id: l.id,
      codigo: l.codigo,
      nome: l.nome,
      ativo: !!l.ativo,
      bloqueia: !!l.vinculo_direto || !!l.ativo,
    })),
    imagemArquivo: item.imagem_arquivo,
    manualArquivo: item.manual_arquivo,
  };
}

// ── o repositório ────────────────────────────────────────────────────────────────────────────────

export const repositorioDeItens: RepositorioDeItens = {
  async listar(filtro, pagina) {
    const condicoes: string[] = [];
    const binds: Binds = {};
    if (filtro.busca?.trim()) {
      condicoes.push(`(${buscaSemAcentoSql("I.CODIGO")} OR ${buscaSemAcentoSql("I.NP")} OR ${buscaSemAcentoSql("I.DESCRICAO")})`);
      binds.busca = termoDeBusca(filtro.busca);
    }
    if (filtro.numeroSerie?.trim()) {
      condicoes.push(ilike("I.NUMERO_SERIE", ":numeroSerie"));
      binds.numeroSerie = `%${escapeLike(filtro.numeroSerie.trim())}%`;
    }
    if (filtro.notaFiscal?.trim()) {
      // A nota registrada no item, ou qualquer movimentação do histórico que veio dessa nota (NF-e
      // importada, ADR 0013) ou cujo documento a cita: um item que só RECEBEU uma entrada da nota
      // (não foi criado por ela) também é achado.
      condicoes.push(`(${ilike("I.NOTA_FISCAL", ":notaFiscal")} OR EXISTS (
            SELECT 1 FROM LAB_EST_MOVIMENTACAO MOV
              LEFT JOIN LAB_EST_NF_IMPORTADA NOTA ON NOTA.NOTA_FISCAL_IMPORTADA_ID = MOV.NOTA_FISCAL_IMPORTADA_ID
             WHERE MOV.ITEM_ID = I.ITEM_ID
               AND (${ilike("MOV.DOCUMENTO", ":notaFiscal")} OR ${ilike("NOTA.NUMERO", ":notaFiscal")})))`);
      binds.notaFiscal = `%${escapeLike(filtro.notaFiscal.trim())}%`;
    }
    if (filtro.categoriaId) {
      condicoes.push("I.CATEGORIA_ID = :categoriaId");
      binds.categoriaId = filtro.categoriaId;
    }
    if (filtro.projetoId) {
      // Ligado pela coluna antiga ou por uma linha de item_projeto.
      condicoes.push(`(I.PROJETO_ID = :projetoId OR I.ITEM_ID IN (SELECT IP.ITEM_ID FROM LAB_EST_ITEM_PROJETO IP WHERE IP.PROJETO_ID = :projetoId))`);
      binds.projetoId = filtro.projetoId;
    }
    if (filtro.fornecedorCnpj) {
      // O emitente de qualquer NF-e importada que deu entrada neste item (o histórico é a fonte).
      condicoes.push(`EXISTS (
            SELECT 1 FROM LAB_EST_MOVIMENTACAO MOVF
              JOIN LAB_EST_NF_IMPORTADA NOTAF ON NOTAF.NOTA_FISCAL_IMPORTADA_ID = MOVF.NOTA_FISCAL_IMPORTADA_ID
             WHERE MOVF.ITEM_ID = I.ITEM_ID AND NOTAF.EMITENTE_CNPJ = :fornecedorCnpj)`);
      binds.fornecedorCnpj = filtro.fornecedorCnpj;
    }
    if (filtro.status) {
      condicoes.push("I.STATUS = :status");
      binds.status = filtro.status;
    }
    if (filtro.abaixoDoMinimo) condicoes.push("I.ESTOQUE_MINIMO IS NOT NULL AND I.QUANTIDADE < I.ESTOQUE_MINIMO");
    if (filtro.incluirCatalogo === false) condicoes.push("I.NO_CATALOGO = 0");
    if (filtro.somenteCatalogo === true) condicoes.push("I.NO_CATALOGO = 1");

    const onde = condicoes.join(" AND ");
    // Valores vazios sempre por último; o código e o id desempatam, para as páginas não repetirem nem pularem.
    const ordem = ordemSql(ORDEM_SQL, filtro.ordenarPor ?? "codigo", filtro.direcao, "I.CODIGO ASC, I.ITEM_ID ASC");
    const { sql: limite, binds: bindsDoLimite } = limitesSql(pagina);
    const [linhas, [total]] = await Promise.all([
      consultar<Linha>(`${SQL_ITEM.selecionar(onde, ordem)} ${limite}`, { ...binds, ...bindsDoLimite }),
      consultar<{ n: number }>(SQL_ITEM.contar(onde), binds),
    ]);
    return montarPagina(await montar(avulso, linhas), Number(total?.n ?? 0), pagina);
  },

  async buscarPorId(id) {
    return buscarItemNa(avulso, id);
  },

  async saldos(filtro) {
    const condicoes = ["I.STATUS <> 'BAIXADO'"];
    const binds: Binds = {};
    if (filtro.itemId) {
      condicoes.push("I.ITEM_ID = :itemId");
      binds.itemId = filtro.itemId;
    }
    if (filtro.categoriaId) {
      condicoes.push("I.CATEGORIA_ID = :categoriaId");
      binds.categoriaId = filtro.categoriaId;
    }
    if (filtro.incluirCatalogo === false) condicoes.push("I.NO_CATALOGO = 0");
    const linhas = await consultar<Linha>(
      `${SQL_ITEM.selecionar(condicoes.join(" AND "), "I.QUANTIDADE DESC, I.CODIGO ASC")} FETCH FIRST ${SALDOS_LIMITE} ROWS ONLY`,
      binds,
    );
    return montar(avulso, linhas, false);
  },

  async fornecedoresDasNotas() {
    const linhas = await consultar<{ cnpj: string; nome: string }>(SQL_ITEM.fornecedoresDasNotas);
    return linhas.map((l) => ({ cnpj: l.cnpj, nome: l.nome }));
  },

  async slugExiste(slug, ignorarId) {
    const [linha] = await consultar<{ n: number }>(SQL_ITEM.slugExiste, { slug, ignorarId: ignorarId ?? -1 });
    return Number(linha?.n ?? 0) > 0;
  },

  async slugDoItem(itemId) {
    const [linha] = await consultar<{ slug: string | null }>(SQL_ITEM.slugDoItem, { itemId });
    return linha?.slug ?? null;
  },

  async usoDaCategoria(categoriaId) {
    const [linha] = await consultar<{ uso: UsoDeCategoria }>(SQL_ITEM.usoDaCategoria, { categoriaId });
    return linha?.uso ?? null;
  },

  async criar(dados) {
    const id = await comTransacao((sessao) => inserirItem(sessao, dados));
    const criado = await buscarItemNa(avulso, id);
    if (!criado) throw new Error("Item recém-criado não encontrado.");
    return criado;
  },

  async atualizar(id, dados) {
    const { projetoIds, localizacaoId, localizacao, ...campos } = dados;
    const encontrado = await comTransacao(async (sessao) => {
      // O mesmo lock das movimentações: as quantidades conferidas pelo caso de uso não podem mexer.
      const item = await travarItem(sessao, id);
      if (!item) return false;
      // O local por id (ou o texto legado resolvido): move o saldo e refaz o texto, sem gravar o texto como veio.
      // O formulário reenvia o texto atual a cada edição: o MESMO texto que o item já tem não é uma mudança de local
      // (e não pode falhar mesmo que não resolva mais, por exemplo um texto antigo de um local que não existe).
      const mesmoTexto = localizacaoId === undefined && localizacao !== undefined && (localizacao ?? "").trim() === (item.localizacao ?? "").trim();
      const local = mesmoTexto ? { informado: false as const } : await resolverLocalDoItemNaSessao(sessao, { localizacaoId, localizacao });
      if (projetoIds !== undefined) await sincronizarProjetos(sessao, item, projetoIds);
      // Só as colunas de cadastro são gravadas, por nome, num UPDATE só: o saldo nunca é tocado.
      const update = montarUpdateDeItem(id, campos);
      if (update) await sessao.executar(update.sql, update.binds);
      if (local.informado) await aplicarLocalDoItem(sessao, id, local.localizacaoId);
      return true;
    });
    return encontrado ? buscarItemNa(avulso, id) : null;
  },

  async definirArquivo(id, tipo, dados) {
    return comTransacao(async (sessao) => {
      const coluna = tipo === "imagem" ? "IMAGEM_ARQUIVO" : "MANUAL_ARQUIVO";
      const [atual] = await sessao.consultar<{ arquivo: string | null }>(`SELECT ${coluna} AS ARQUIVO FROM LAB_EST_ITEM WHERE ITEM_ID = :id FOR UPDATE`, { id });
      if (!atual) return undefined;
      const agora = dados ? new Date() : null;
      if (tipo === "imagem") {
        await sessao.executar("UPDATE LAB_EST_ITEM SET IMAGEM_ARQUIVO = :arquivo, IMAGEM_NOME = :nome, IMAGEM_ATUALIZADA_EM = :agora WHERE ITEM_ID = :id", {
          id,
          arquivo: dados?.arquivo ?? null,
          nome: dados?.nome ?? null,
          agora,
        });
      } else {
        await sessao.executar(
          "UPDATE LAB_EST_ITEM SET MANUAL_ARQUIVO = :arquivo, MANUAL_NOME = :nome, MANUAL_TAMANHO = :tamanho, MANUAL_ATUALIZADO_EM = :agora WHERE ITEM_ID = :id",
          { id, arquivo: dados?.arquivo ?? null, nome: dados?.nome ?? null, tamanho: dados?.tamanho ?? null, agora },
        );
      }
      return atual.arquivo;
    });
  },

  async listarDoProjeto(projetoId) {
    if ((await consultar(SQL_ITEM.projetoExiste, { projetoId })).length === 0) return null;
    // Ligado pela coluna antiga ou por uma linha de item_projeto; uma linha por item.
    const ligados = await consultar<{ id: number }>(SQL_ITEM.itensLigadosAoProjeto, { projetoId });
    if (ligados.length === 0) return [];
    const lista = emLista("id", ligados.map((l) => l.id));
    const [linhas, somas] = await Promise.all([
      consultar<Linha>(SQL_ITEM.selecionar(`I.ITEM_ID IN (${lista.sql})`, "I.CODIGO ASC"), lista.binds),
      consultar<{ item_id: number; quantidade: number }>(SQL_ITEM.somasDoProjeto, { projetoId }),
    ]);
    const porItem = new Map(somas.map((s) => [s.item_id, Number(s.quantidade)]));
    const itens = await montar(avulso, linhas);
    return itens.map((item) => ({ item, quantidadeNoProjeto: porItem.get(item.id) ?? 0 }));
  },

  async unidadeFracionavel(nome) {
    return (await unidadesFracionaveisDe(avulso, [nome])).size > 0;
  },

  async temQuantidadeFracionada(itemId) {
    const [{ existe }] = await consultar<{ existe: number }>(SQL_ITEM.temQuantidadeFracionada, { itemId });
    return existe === 1;
  },

  async quantidadeQueFicariaSemVinculo(itemId, projetoId) {
    const [{ n: extras }] = await consultar<{ n: number }>(
      "SELECT COUNT(*) AS N FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID = :itemId AND PROJETO_ID = :projetoId",
      { itemId, projetoId },
    );
    if (Number(extras) > 0) return 0; // continua ligado por item_projeto
    const [{ quantidade }] = await consultar<{ quantidade: number }>(SQL_ITEM.quantidadeNoProjeto, { itemId, projetoId });
    return Math.max(Number(quantidade), 0);
  },

  async vincularAoProjeto(itemIds, projetoId) {
    const pedidos = [...new Set(itemIds)];
    const projeto = await comTransacao(async (sessao) => {
      const [achado] = await sessao.consultar<{ id: number; codigo: string; nome: string }>(SQL_ITEM.projetoPorId, { projetoId });
      if (!achado) throw new ReferenciaInvalidaError("FK_LAB_EST_ITEM_PROJETO_PRJ");
      // Sempre na mesma ordem, para duas requisições nunca esperarem pelos locks uma da outra.
      for (const itemId of [...pedidos].sort((a, b) => a - b)) {
        const item = await travarItem(sessao, itemId);
        if (!item) throw new ItemInexistenteError(itemId);
        await ligar(sessao, item, projetoId);
      }
      return achado;
    });
    const itens = await Promise.all(pedidos.map((id) => buscarItemNa(avulso, id)));
    return { itens: itens.filter((i): i is Item => i !== null), projeto };
  },

  async desvincularDoProjeto(itemId, projetoId) {
    const projeto = await comTransacao(async (sessao) => {
      // O mesmo lock das movimentações: nada mexe no item entre a checagem e a mudança.
      const item = await travarItem(sessao, itemId);
      if (!item) return null;
      const [achado] = await sessao.consultar<{ id: number; codigo: string; nome: string }>(SQL_ITEM.projetoPorId, { projetoId });
      if (!achado) throw new ItemNaoVinculadoError();
      await soltar(sessao, item, projetoId);
      return achado;
    });
    if (!projeto) return null;
    const item = await buscarItemNa(avulso, itemId);
    return item ? { item, projeto } : null;
  },

  async previaExclusao(id) {
    return lerPrevia(avulso, id);
  },

  async excluirComHistorico(id, quem, auditar) {
    return comTransacao(async (sessao) => {
      // O mesmo lock das movimentações: nada move o item enquanto ele vai embora.
      await sessao.consultar(SQL_ITEM.travarParaExcluir, { id });
      const previa = await lerPrevia(sessao, id);
      if (!previa) return null;
      if (previa.projetos.some((p) => p.bloqueia)) throw new ItemVinculadoAProjetoError(previa.projetos);
      // O gatilho deixa as movimentações DESTE item irem, só nesta transação.
      await sessao.executar(SQL_ITEM.definirExclusao, { itemId: id });
      await sessao.executar(SQL_ITEM.excluirMovimentacoes, { id });
      await sessao.executar(SQL_ITEM.excluirItem, { id });
      await inserirEventoAuditoria(quem, auditar(previa), sessao);
      return previa;
    });
  },
};
