import { comTransacao, consultar, executar, saidaNumero, type Sessao } from "@/lib/server/db/transacao";
import type { LocalDoCadastro } from "@/lib/server/dominio/local-arvore";
import { SEM_USO, type Usos } from "@/lib/server/dominio/usos";
import { atualizarTextoDaSubarvore } from "./item-enderecos";

/**
 * Acesso a LAB_EST_LOCALIZACAO (árvore de locais) e LAB_EST_LOCAL_TIPO, em SQL direto (mesmo
 * formato de `projetos.ts`). O repositório só lê e grava: as regras (ciclo, saldo, sistema, perfil)
 * ficam no domínio e nos casos de uso. Os erros do banco chegam traduzidos (`DuplicidadeError` com o
 * nome da constraint, `ReferenciaInvalidaError`, `CodigoImutavelError`) e os casos de uso dão a
 * mensagem. A tabela de locais é pequena: a árvore é lida inteira e montada no domínio.
 */

export interface NovoLocal {
  nome: string;
  codigo: string;
  paiId: number | null;
  tipoId: number | null;
  descricao: string | null;
}

/** O que o PATCH pode mudar. O código nunca muda (o gatilho recusa com ORA-20101). */
export interface AlteracaoDeLocal {
  nome?: string;
  descricao?: string | null;
  tipoId?: number | null;
}

export interface TipoDeLocalComUsos {
  id: number;
  nome: string;
  sigla: string | null;
  ativo: boolean;
  /** Locais que usam o tipo. */
  usos: number;
}

export interface AlteracaoDeTipoDeLocal {
  nome?: string;
  sigla?: string | null;
  ativo?: boolean;
}

export interface RepositorioDeLocais extends OperacoesDeLocais {
  /**
   * Roda `fn` numa transação com a árvore travada para escrita (uma gravação de locais por vez; as
   * leituras de outras telas seguem livres). Quem valida a árvore e grava (criar, alterar, mover) lê
   * o estado DENTRO de `fn`, depois da trava: dois "mover" simultâneos não gravam ciclo. Commit no
   * fim de `fn`; qualquer erro desfaz tudo.
   */
  serializado<T>(fn: (locais: OperacoesDeLocais) => Promise<T>): Promise<T>;
}

export interface OperacoesDeLocais {
  /** Todos os locais (ativos e inativos), com o nome do tipo e os itens que os usam. */
  listar(): Promise<LocalDoCadastro[]>;
  buscarPorId(id: number): Promise<LocalDoCadastro | null>;
  /** O local tem saldo? Há linha de endereço dele com quantidade ou volume, de item não baixado. */
  temSaldo(localizacaoId: number): Promise<boolean>;
  /** O próximo número de SEQ_LOC_CODIGO (a mesma sequência do gatilho). */
  proximoNumeroDoCodigo(): Promise<number>;
  criar(dados: NovoLocal): Promise<number>;
  /** Renomear também refaz o texto de exibição (o caminho) dos itens do local e dos descendentes, na mesma transação. */
  atualizar(id: number, dados: AlteracaoDeLocal): Promise<void>;
  /** Mover também refaz o texto de exibição dos itens do local e dos descendentes, na mesma transação. */
  mover(id: number, paiId: number | null): Promise<void>;
  definirAtivo(id: number, ativo: boolean): Promise<void>;
  remover(id: number): Promise<boolean>;

  listarTipos(): Promise<TipoDeLocalComUsos[]>;
  buscarTipo(id: number): Promise<TipoDeLocalComUsos | null>;
  criarTipo(dados: { nome: string; sigla: string | null }): Promise<number>;
  atualizarTipo(id: number, dados: AlteracaoDeTipoDeLocal): Promise<void>;
}

const COLUNAS_LOCAL = `L.LOCALIZACAO_ID, L.NOME, L.ATIVO, L.CODIGO, L.LOCALIZACAO_PAI_ID, L.LOCAL_TIPO_ID, L.DESCRICAO, L.SISTEMA,
       T.NOME AS TIPO_NOME`;
const DE_LOCAIS = `FROM LAB_EST_LOCALIZACAO L LEFT JOIN LAB_EST_LOCAL_TIPO T ON T.ID = L.LOCAL_TIPO_ID`;
const COLUNAS_TIPO = `T.ID, T.NOME, T.SIGLA, T.ATIVO,
       (SELECT COUNT(*) FROM LAB_EST_LOCALIZACAO L WHERE L.LOCAL_TIPO_ID = T.ID) AS USOS`;

export const SQL_LOCAL = {
  listar: `SELECT ${COLUNAS_LOCAL} ${DE_LOCAIS}`,
  porId: `SELECT ${COLUNAS_LOCAL} ${DE_LOCAIS} WHERE L.LOCALIZACAO_ID = :id`,
  /** Item baixado não ocupa o local; o saldo é o das linhas de endereço (LAB_EST_ITEM_ENDERECO). */
  temSaldo: `SELECT CASE WHEN EXISTS (
         SELECT 1 FROM LAB_EST_ITEM_ENDERECO E JOIN LAB_EST_ITEM I ON I.ITEM_ID = E.ITEM_ID
          WHERE E.LOCALIZACAO_ID = :id AND (E.QUANTIDADE > 0 OR E.VOLUME > 0) AND NVL(I.STATUS, 'DISPONIVEL') <> 'BAIXADO'
       ) THEN 1 ELSE 0 END AS EXISTE FROM DUAL`,
  /** Itens com endereço em cada local (a linha existe quando o item mora ali, mesmo sem saldo). */
  usos: `SELECT LOCALIZACAO_ID AS CHAVE, COUNT(*) AS N FROM LAB_EST_ITEM_ENDERECO GROUP BY LOCALIZACAO_ID`,
  proximoNumero: `SELECT SEQ_LOC_CODIGO.NEXTVAL AS N FROM DUAL`,
  inserir: `INSERT INTO LAB_EST_LOCALIZACAO (NOME, ATIVO, CODIGO, LOCALIZACAO_PAI_ID, LOCAL_TIPO_ID, DESCRICAO, SISTEMA)
     VALUES (:nome, 1, :codigo, :paiId, :tipoId, :descricao, 0) RETURNING LOCALIZACAO_ID INTO :novoId`,
  mover: `UPDATE LAB_EST_LOCALIZACAO SET LOCALIZACAO_PAI_ID = :paiId WHERE LOCALIZACAO_ID = :id`,
  ativo: `UPDATE LAB_EST_LOCALIZACAO SET ATIVO = :ativo WHERE LOCALIZACAO_ID = :id`,
  excluir: `DELETE FROM LAB_EST_LOCALIZACAO WHERE LOCALIZACAO_ID = :id`,
  listarTipos: `SELECT ${COLUNAS_TIPO} FROM LAB_EST_LOCAL_TIPO T ORDER BY LOWER(T.NOME)`,
  tipoPorId: `SELECT ${COLUNAS_TIPO} FROM LAB_EST_LOCAL_TIPO T WHERE T.ID = :id`,
  inserirTipo: `INSERT INTO LAB_EST_LOCAL_TIPO (NOME, SIGLA, ATIVO) VALUES (:nome, :sigla, 1) RETURNING ID INTO :novoId`,
} as const;

/** Itens com endereço em cada local, por id. */
async function usosPorLocal(leitor: Pick<Sessao, "consultar">): Promise<Map<number, Usos>> {
  const linhas = await leitor.consultar<{ chave: number; n: number }>(SQL_LOCAL.usos);
  return new Map(linhas.map((l) => [Number(l.chave), { itens: Number(l.n), movimentacoes: 0 }]));
}

/** Colunas que o PATCH de local pode mexer (lista branca; CODIGO nunca está aqui). */
const COLUNAS_ALTERAVEIS: Record<keyof AlteracaoDeLocal, string> = {
  nome: "NOME",
  descricao: "DESCRICAO",
  tipoId: "LOCAL_TIPO_ID",
};

const COLUNAS_ALTERAVEIS_TIPO: Record<keyof AlteracaoDeTipoDeLocal, string> = {
  nome: "NOME",
  sigla: "SIGLA",
  ativo: "ATIVO",
};

/** `UPDATE ... SET` só com os campos enviados; `null` quando nada mudou. */
export function montarUpdate<T extends object>(
  tabela: string,
  colunaId: string,
  colunas: Record<keyof T, string>,
  id: number,
  dados: T,
): { sql: string; binds: Record<string, unknown> } | null {
  const atribuicoes: string[] = [];
  const binds: Record<string, unknown> = { id };
  for (const [campo, coluna] of Object.entries(colunas) as [string, string][]) {
    const valor = (dados as Record<string, unknown>)[campo];
    if (valor === undefined) continue;
    atribuicoes.push(`${coluna} = :${campo}`);
    binds[campo] = valor;
  }
  if (atribuicoes.length === 0) return null;
  return { sql: `UPDATE ${tabela} SET ${atribuicoes.join(", ")} WHERE ${colunaId} = :id`, binds };
}

interface LinhaLocal {
  localizacao_id: number;
  nome: string;
  ativo: number;
  codigo: string | null;
  localizacao_pai_id: number | null;
  local_tipo_id: number | null;
  descricao: string | null;
  sistema: number;
  tipo_nome: string | null;
}

interface LinhaTipo {
  id: number;
  nome: string;
  sigla: string | null;
  ativo: number;
  usos: number;
}


const paraDominio = (l: LinhaLocal, usos: LocalDoCadastro["usos"]): LocalDoCadastro => ({
  id: l.localizacao_id,
  nome: l.nome,
  ativo: l.ativo === 1,
  // O gatilho preenche o código em todo INSERT; o vazio só aparece em dado anterior à carga.
  codigo: l.codigo ?? "",
  paiId: l.localizacao_pai_id,
  localTipoId: l.local_tipo_id,
  descricao: l.descricao,
  sistema: l.sistema === 1,
  tipoNome: l.tipo_nome,
  usos,
});

const tipoParaDominio = (l: LinhaTipo): TipoDeLocalComUsos => ({
  id: l.id,
  nome: l.nome,
  sigla: l.sigla,
  ativo: l.ativo === 1,
  usos: Number(l.usos),
});

/**
 * Trava de escrita da árvore: SHARE ROW EXCLUSIVE deixa todo mundo LER a tabela, mas só uma
 * transação por vez grava nela (as outras escritas esperam até o commit). É tomada como PRIMEIRO
 * comando da transação, antes de qualquer leitura ou escrita, então não há espera circular entre duas
 * operações de locais (sem deadlock). `WAIT 10`: se algo segurar a tabela por mais de 10 s, falha com
 * ORA-30006 (traduzido para `RecursoOcupadoError`, 409) em vez de pendurar a requisição.
 */
export const SQL_TRAVA_DA_ARVORE = "LOCK TABLE LAB_EST_LOCALIZACAO IN SHARE ROW EXCLUSIVE MODE WAIT 10";

/** As operações sobre uma sessão: avulsa (cada comando com o próprio commit) ou dentro de uma transação. */
function operacoes(sessao: Sessao, emTransacao: boolean): OperacoesDeLocais {
  const leitor = { consultar: sessao.consultar.bind(sessao) };
  /** Dentro de uma transação já aberta (serializado) usa a sessão; avulso, abre uma só para os comandos andarem juntos. */
  const naTransacao = (fn: (s: Sessao) => Promise<void>): Promise<void> => (emTransacao ? fn(sessao) : comTransacao(fn));
  return {
    async listar() {
      const linhas = await sessao.consultar<LinhaLocal>(SQL_LOCAL.listar);
      const usos = await usosPorLocal(leitor);
      return linhas.map((l) => paraDominio(l, usos.get(l.localizacao_id) ?? SEM_USO));
    },

    async buscarPorId(id) {
      const [linha] = await sessao.consultar<LinhaLocal>(SQL_LOCAL.porId, { id });
      if (!linha) return null;
      return paraDominio(linha, (await usosPorLocal(leitor)).get(linha.localizacao_id) ?? SEM_USO);
    },

    async temSaldo(id) {
      const [{ existe }] = await sessao.consultar<{ existe: number }>(SQL_LOCAL.temSaldo, { id });
      return existe === 1;
    },

    async proximoNumeroDoCodigo() {
      const [{ n }] = await sessao.consultar<{ n: number }>(SQL_LOCAL.proximoNumero);
      return Number(n);
    },

    async criar(dados) {
      const { saidas } = await sessao.executar(SQL_LOCAL.inserir, { ...dados, novoId: saidaNumero() });
      return Number(saidas.novoId);
    },

    async atualizar(id, dados) {
      const update = montarUpdate("LAB_EST_LOCALIZACAO", "LOCALIZACAO_ID", COLUNAS_ALTERAVEIS, id, dados);
      if (!update) return;
      await naTransacao(async (s) => {
        await s.executar(update.sql, update.binds);
        // O texto de exibição dos itens é o caminho: renomear muda o caminho do local e de tudo que está dentro dele.
        if (dados.nome !== undefined) await atualizarTextoDaSubarvore(s, id);
      });
    },

    async mover(id, paiId) {
      await naTransacao(async (s) => {
        await s.executar(SQL_LOCAL.mover, { id, paiId });
        await atualizarTextoDaSubarvore(s, id);
      });
    },

    async definirAtivo(id, ativo) {
      await sessao.executar(SQL_LOCAL.ativo, { id, ativo });
    },

    async remover(id) {
      const { linhasAfetadas } = await sessao.executar(SQL_LOCAL.excluir, { id });
      return linhasAfetadas > 0;
    },

    async listarTipos() {
      return (await sessao.consultar<LinhaTipo>(SQL_LOCAL.listarTipos)).map(tipoParaDominio);
    },

    async buscarTipo(id) {
      const [linha] = await sessao.consultar<LinhaTipo>(SQL_LOCAL.tipoPorId, { id });
      return linha ? tipoParaDominio(linha) : null;
    },

    async criarTipo(dados) {
      const { saidas } = await sessao.executar(SQL_LOCAL.inserirTipo, { ...dados, novoId: saidaNumero() });
      return Number(saidas.novoId);
    },

    async atualizarTipo(id, dados) {
      const update = montarUpdate("LAB_EST_LOCAL_TIPO", "ID", COLUNAS_ALTERAVEIS_TIPO, id, dados);
      if (update) await sessao.executar(update.sql, update.binds);
    },
  };
}

/** Fora de transação: cada leitura numa conexão emprestada, cada gravação com commit imediato. */
const avulsa: Sessao = { consultar, executar };

export const repositorioDeLocais: RepositorioDeLocais = {
  ...operacoes(avulsa, false),

  serializado(fn) {
    return comTransacao(async (sessao) => {
      await sessao.executar(SQL_TRAVA_DA_ARVORE);
      return fn(operacoes(sessao, true));
    });
  },
};
