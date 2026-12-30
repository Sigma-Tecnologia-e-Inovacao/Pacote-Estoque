import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { eventoDeMovimentacao } from "@/lib/server/auditoria/movimentacao";
import { clob, emLista } from "@/lib/server/db/consulta";
import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import { comTransacao, consultar, saidaNumero, type Sessao } from "@/lib/server/db/transacao";
import type { Item } from "@/lib/server/dominio/item";
import { loginDoUsuario } from "@/lib/server/dominio/login";
import type { ItemMovimentavel, Movimentacao } from "@/lib/server/dominio/movimentacao";
import type { ItemSugerido } from "@/lib/server/dominio/nfe/previa";
import { type AtorDoEvento, inserirEventoAuditoria } from "./auditoria";
import { SQL_ITEM, type NovoItem, buscarItemNa, inserirItem, travarItensNa, vincularNa } from "./itens";
import { nomeDoLoginSql } from "./login-sql";
import { type NovaMovimentacao, registrarNa, repositorioDeMovimentacoes } from "./movimentacoes";

/**
 * Acesso às notas fiscais importadas (porte do `nota-fiscal-repository.adapter` da develop), em SQL
 * direto. As leituras servem à prévia (que nunca grava); `executarImportacao` abre a transação ÚNICA da
 * importação (ADR 0013) e entrega as escritas: item novo, vínculo a projeto e movimentação passam pelo
 * MESMO código do cadastro e do lançamento avulso (`inserirItem`, `vincularNa`, `registrarNa`).
 */

export interface NovaNotaImportada {
  chave: string;
  numero: string;
  serie: string;
  emitenteCnpj: string;
  emitenteNome: string;
  emitidaEm: Date;
  valorTotal: number;
  xml: string;
  chaveIdempotencia: string | null;
  importadaPor: string;
}

/** A nota já foi importada (a chave de acesso é única). */
export class NotaFiscalJaImportadaError extends Error {
  constructor(
    readonly em: Date,
    readonly por: string,
  ) {
    super("NF-e já importada");
    this.name = "NotaFiscalJaImportadaError";
  }
}

/** A mesma `Idempotency-Key` do mesmo usuário já importou (outra requisição chegou primeiro). */
export class ImportacaoJaFeitaError extends Error {
  constructor() {
    super("Importação já feita com esta chave");
    this.name = "ImportacaoJaFeitaError";
  }
}

export interface ResultadoDaImportacao {
  notaFiscal: { id: number; chave: string; numero: string };
  itensCriados: Item[];
  entradas: Movimentacao[];
}

export interface ImportacaoPorChave {
  chaveDaNota: string;
  resultado: ResultadoDaImportacao;
}

/** As escritas da importação, todas na MESMA transação. */
export interface TransacaoDeImportacao {
  /** Grava a nota; lança `NotaFiscalJaImportadaError` ou `ImportacaoJaFeitaError` se ela (ou a chave) já existe. */
  inserirNota(nota: NovaNotaImportada): Promise<number>;
  garantirUnidades(unidades: Array<{ nome: string; fracionavel: boolean }>): Promise<void>;
  criarItem(dados: NovoItem): Promise<Item>;
  buscarItem(id: number): Promise<Item | null>;
  /** `null` quando o projeto não existe; `vinculou` falso quando o item já estava ligado. */
  vincularAoProjeto(itemId: number, projetoId: number): Promise<{ vinculou: boolean; projeto: { id: number; codigo: string; nome: string } } | null>;
  gravarDePara(emitenteCnpj: string, codigoFornecedor: string, itemId: number): Promise<void>;
  travarItens(ids: number[]): Promise<void>;
  registrarMovimentacao(nova: NovaMovimentacao, validar: (item: ItemMovimentavel) => void): Promise<Movimentacao | null>;
  atualizarValorUnitario(itemId: number, valorUnitario: number): Promise<void>;
  registrarLog(evento: NovoEventoAuditoria): Promise<void>;
  finalizarNota(notaId: number, itensCriadosIds: number[]): Promise<void>;
}

export interface RepositorioDeNotasFiscais {
  buscarImportada(chave: string): Promise<{ em: Date; por: string } | null>;
  buscarVinculos(emitenteCnpj: string, codigosFornecedor: string[]): Promise<Map<string, ItemSugerido>>;
  buscarItensPorCodigo(codigos: string[]): Promise<Map<string, ItemSugerido>>;
  /** Nome (minúsculo, sem espaços das pontas) -> aceita fração. Só as que existem. */
  buscarUnidades(nomes: string[]): Promise<Map<string, boolean>>;
  executarImportacao<T>(ator: AtorDoEvento, executar: (tx: TransacaoDeImportacao) => Promise<T>): Promise<T>;
  buscarImportacaoPorChave(usuario: string, chaveIdempotencia: string): Promise<ImportacaoPorChave | null>;
}

// ── SQL ─────────────────────────────────────────────────────────────────────────────────────────

/** Colunas comuns às duas buscas de item (tudo o que a prévia mostra). Oracle não tem booleano no SELECT: flags vêm 1/0. */
const COLUNAS_DO_ITEM = `I.ITEM_ID AS ID, I.CODIGO, I.DESCRICAO, I.UNIDADE, I.STATUS,
  CASE WHEN I.NP IS NOT NULL THEN 1 ELSE 0 END AS POSSUI_NP, I.QUANTIDADE,
  COALESCE((SELECT U.FRACIONAVEL FROM LAB_EST_UNIDADE U
             WHERE LOWER(TRIM(U.NOME)) = LOWER(TRIM(I.UNIDADE)) FETCH FIRST 1 ROWS ONLY), 0) AS UNIDADE_FRACIONAVEL`;

export const SQL_NOTA = {
  importada: `SELECT N.DTHR_INCLUSAO AS EM, ${nomeDoLoginSql("N.USUARIO_INCLUSAO")} AS POR FROM LAB_EST_NF_IMPORTADA N WHERE N.CHAVE = :chave`,
  vinculos: (lista: string) => `SELECT LOWER(V.CODIGO_FORNECEDOR) AS CHAVE, ${COLUNAS_DO_ITEM}
         FROM LAB_EST_ITEM_COD_FORNEC V
         JOIN LAB_EST_ITEM I ON I.ITEM_ID = V.ITEM_ID
        WHERE V.EMITENTE_CNPJ = :cnpj AND LOWER(V.CODIGO_FORNECEDOR) IN (${lista})`,
  porCodigo: (lista: string) => `SELECT LOWER(I.CODIGO) AS CHAVE, ${COLUNAS_DO_ITEM} FROM LAB_EST_ITEM I WHERE LOWER(I.CODIGO) IN (${lista})`,
  unidades: (lista: string) => `SELECT LOWER(TRIM(NOME)) AS NOME, FRACIONAVEL FROM LAB_EST_UNIDADE WHERE LOWER(TRIM(NOME)) IN (${lista})`,
  projetosDosItens: (lista: string) => `SELECT V.ITEM_ID, P.PROJETO_ID AS ID, P.CODIGO, P.NOME
           FROM (SELECT ITEM_ID, PROJETO_ID FROM LAB_EST_ITEM WHERE ITEM_ID IN (${lista}) AND PROJETO_ID IS NOT NULL
                 UNION
                 SELECT ITEM_ID, PROJETO_ID FROM LAB_EST_ITEM_PROJETO WHERE ITEM_ID IN (${lista})) V
           JOIN LAB_EST_PROJETO P ON P.PROJETO_ID = V.PROJETO_ID
          ORDER BY P.CODIGO`,
  porChaveDeIdempotencia: `SELECT NOTA_FISCAL_IMPORTADA_ID AS ID, CHAVE, NUMERO, ITENS_CRIADOS_IDS
         FROM LAB_EST_NF_IMPORTADA
        WHERE (CASE WHEN CHAVE_IDEMPOTENCIA IS NOT NULL THEN USUARIO_INCLUSAO END) = :login AND CHAVE_IDEMPOTENCIA = :chaveIdempotencia`,
  inserir: `INSERT INTO LAB_EST_NF_IMPORTADA
       (CHAVE, NUMERO, SERIE, EMITENTE_CNPJ, EMITENTE_NOME, EMITIDA_EM, VALOR_TOTAL, XML, ITENS_CRIADOS_IDS, CHAVE_IDEMPOTENCIA)
     VALUES (:chave, :numero, :serie, :emitenteCnpj, :emitenteNome, :emitidaEm, :valorTotal, :xml, :itensCriados, :chaveIdempotencia)
     RETURNING NOTA_FISCAL_IMPORTADA_ID INTO :novoId`,
  existente: `SELECT N.DTHR_INCLUSAO AS EM, ${nomeDoLoginSql("N.USUARIO_INCLUSAO")} AS POR, N.USUARIO_INCLUSAO AS LOGIN, N.CHAVE_IDEMPOTENCIA
         FROM LAB_EST_NF_IMPORTADA N WHERE N.CHAVE = :chave`,
  inserirUnidade: `INSERT INTO LAB_EST_UNIDADE (NOME, ATIVO, FRACIONAVEL) VALUES (:nome, 1, :fracionavel)`,
  atualizarDePara: `UPDATE LAB_EST_ITEM_COD_FORNEC SET ITEM_ID = :itemId
        WHERE EMITENTE_CNPJ = :emitenteCnpj AND LOWER(CODIGO_FORNECEDOR) = LOWER(:codigoFornecedor)`,
  inserirDePara: `INSERT INTO LAB_EST_ITEM_COD_FORNEC (EMITENTE_CNPJ, CODIGO_FORNECEDOR, ITEM_ID) VALUES (:emitenteCnpj, :codigoFornecedor, :itemId)`,
  valorUnitario: `UPDATE LAB_EST_ITEM SET VALOR_UNITARIO = :valorUnitario WHERE ITEM_ID = :itemId`,
  finalizar: `UPDATE LAB_EST_NF_IMPORTADA SET ITENS_CRIADOS_IDS = :ids WHERE NOTA_FISCAL_IMPORTADA_ID = :notaId`,
} as const;


interface LinhaDeItem {
  chave: string;
  id: number;
  codigo: string;
  descricao: string;
  unidade: string;
  unidade_fracionavel: number;
  status: string;
  possui_np: number;
  quantidade: number;
}

/** Monta os itens sugeridos, com os projetos a que cada um está ligado (a coluna e os vínculos). */
async function montarSugestoes(linhas: LinhaDeItem[]): Promise<Map<string, ItemSugerido>> {
  const ids = [...new Set(linhas.map((l) => l.id))];
  const projetos = new Map<number, Array<{ id: number; codigo: string; nome: string }>>();
  if (ids.length > 0) {
    const lista = emLista("id", ids);
    const achados = await consultar<{ item_id: number; id: number; codigo: string; nome: string }>(SQL_NOTA.projetosDosItens(lista.sql), lista.binds);
    for (const a of achados) {
      const doItem = projetos.get(a.item_id) ?? [];
      doItem.push({ id: a.id, codigo: a.codigo, nome: a.nome });
      projetos.set(a.item_id, doItem);
    }
  }
  return new Map(
    linhas.map((l) => [
      l.chave,
      {
        id: l.id,
        codigo: l.codigo,
        descricao: l.descricao,
        unidade: l.unidade,
        unidadeFracionavel: l.unidade_fracionavel === 1,
        status: l.status,
        possuiNp: l.possui_np === 1,
        quantidade: Number(l.quantidade),
        projetos: projetos.get(l.id) ?? [],
      },
    ]),
  );
}

/** Roda um INSERT e trata a violação de unicidade (ORA-00001) como "nada inserido" (falso): no Oracle ela não aborta a transação. */
async function ignorandoDuplicidade(inserir: () => Promise<unknown>): Promise<boolean> {
  try {
    await inserir();
    return true;
  } catch (erro) {
    if (erro instanceof DuplicidadeError) return false;
    throw erro;
  }
}

const loginDaRequisicao = (): string => loginDoUsuario(AtorDaRequisicao.atual()?.email);

function transacao(sessao: Sessao, ator: AtorDoEvento): TransacaoDeImportacao {
  return {
    async inserirNota(nota) {
      // Nota (ou chave) repetida não aborta a transação, então ainda dá para ver quem chegou primeiro.
      // Duas importações simultâneas esperam aqui uma pela outra.
      let novoId: number | null = null;
      const inseriu = await ignorandoDuplicidade(async () => {
        const { saidas } = await sessao.executar(SQL_NOTA.inserir, {
          chave: nota.chave,
          numero: nota.numero,
          serie: nota.serie,
          emitenteCnpj: nota.emitenteCnpj,
          emitenteNome: nota.emitenteNome,
          emitidaEm: nota.emitidaEm,
          valorTotal: nota.valorTotal,
          xml: clob(nota.xml),
          itensCriados: clob("[]"),
          chaveIdempotencia: nota.chaveIdempotencia,
          novoId: saidaNumero(),
        });
        novoId = Number(saidas.novoId);
      });
      if (inseriu && novoId !== null) return novoId;

      const [existente] = await sessao.consultar<{ em: Date; por: string; login: string; chave_idempotencia: string | null }>(SQL_NOTA.existente, { chave: nota.chave });
      if (!existente || (nota.chaveIdempotencia !== null && existente.chave_idempotencia === nota.chaveIdempotencia && existente.login === loginDaRequisicao())) {
        // A chave já foi usada por este usuário (para esta nota ou para outra).
        throw new ImportacaoJaFeitaError();
      }
      throw new NotaFiscalJaImportadaError(existente.em, existente.por);
    },

    async garantirUnidades(unidades) {
      // Ordem alfabética: duas importações criando unidades nunca esperam as linhas uma da outra.
      const ordenadas = [...unidades].sort((a, b) => a.nome.toLowerCase().localeCompare(b.nome.toLowerCase()));
      // Um nome que já existe (ORA-00001) é deixado como está.
      for (const { nome, fracionavel } of ordenadas) await ignorandoDuplicidade(() => sessao.executar(SQL_NOTA.inserirUnidade, { nome, fracionavel }));
    },

    async criarItem(dados) {
      const id = await inserirItem(sessao, dados);
      return (await buscarItemNa(sessao, id)) as Item;
    },

    buscarItem: (id) => buscarItemNa(sessao, id),

    async vincularAoProjeto(itemId, projetoId) {
      const [projeto] = await sessao.consultar<{ id: number; codigo: string; nome: string }>(SQL_ITEM.projetoPorId, { projetoId });
      if (!projeto) return null;
      return { vinculou: await vincularNa(sessao, itemId, projetoId), projeto };
    },

    async gravarDePara(emitenteCnpj, codigoFornecedor, itemId) {
      // Upsert do vínculo "código do fornecedor -> item" (único por CNPJ + código sem diferenciar caixa):
      // UPDATE primeiro; sem linha, INSERT; se outra importação chegou no meio (ORA-00001), UPDATE de novo.
      const atualizar = async () => (await sessao.executar(SQL_NOTA.atualizarDePara, { itemId, emitenteCnpj, codigoFornecedor })).linhasAfetadas;
      if ((await atualizar()) > 0) return;
      const inserido = await ignorandoDuplicidade(() => sessao.executar(SQL_NOTA.inserirDePara, { emitenteCnpj, codigoFornecedor, itemId }));
      if (!inserido) await atualizar();
    },

    travarItens: (ids) => travarItensNa(sessao, ids),

    registrarMovimentacao: (nova, validar) => registrarNa(sessao, nova, validar, { ator, evento: eventoDeMovimentacao }),

    async atualizarValorUnitario(itemId, valorUnitario) {
      await sessao.executar(SQL_NOTA.valorUnitario, { itemId, valorUnitario });
    },

    registrarLog: (evento) => inserirEventoAuditoria(ator, evento, sessao),

    async finalizarNota(notaId, itensCriadosIds) {
      await sessao.executar(SQL_NOTA.finalizar, { notaId, ids: clob(JSON.stringify(itensCriadosIds)) });
    },
  };
}

export const repositorioDeNotasFiscais: RepositorioDeNotasFiscais = {
  async buscarImportada(chave) {
    // A nota guarda o login de quem importou (ADR 0017); as mensagens mostram o nome.
    const [linha] = await consultar<{ em: Date; por: string }>(SQL_NOTA.importada, { chave });
    return linha ? { em: linha.em, por: linha.por } : null;
  },

  async buscarVinculos(emitenteCnpj, codigosFornecedor) {
    if (codigosFornecedor.length === 0) return new Map();
    const lista = emLista("cod", codigosFornecedor.map((c) => c.toLowerCase()));
    return montarSugestoes(await consultar<LinhaDeItem>(SQL_NOTA.vinculos(lista.sql), { cnpj: emitenteCnpj, ...lista.binds }));
  },

  async buscarItensPorCodigo(codigos) {
    if (codigos.length === 0) return new Map();
    const lista = emLista("cod", codigos.map((c) => c.toLowerCase()));
    return montarSugestoes(await consultar<LinhaDeItem>(SQL_NOTA.porCodigo(lista.sql), lista.binds));
  },

  async buscarUnidades(nomes) {
    if (nomes.length === 0) return new Map();
    const lista = emLista("nome", nomes.map((n) => n.trim().toLowerCase()));
    const linhas = await consultar<{ nome: string; fracionavel: number }>(SQL_NOTA.unidades(lista.sql), lista.binds);
    return new Map(linhas.map((l) => [l.nome, l.fracionavel === 1]));
  },

  executarImportacao: (ator, executar) => comTransacao((sessao) => executar(transacao(sessao, ator))),

  async buscarImportacaoPorChave(_usuario, chaveIdempotencia) {
    const [nota] = await consultar<{ id: number; chave: string; numero: string; itens_criados_ids: string }>(SQL_NOTA.porChaveDeIdempotencia, {
      login: loginDaRequisicao(),
      chaveIdempotencia,
    });
    if (!nota) return null;
    const itensCriados: Item[] = [];
    // Um CLOB com um array JSON de números: os ids dos itens que a importação criou.
    for (const id of JSON.parse(nota.itens_criados_ids) as number[]) {
      const item = await buscarItemNa({ consultar }, id);
      if (item) itensCriados.push(item);
    }
    return {
      chaveDaNota: nota.chave,
      resultado: { notaFiscal: { id: nota.id, chave: nota.chave, numero: nota.numero }, itensCriados, entradas: await repositorioDeMovimentacoes.listarDaNota(nota.id) },
    };
  },
};
