import type { AcaoLog, EntidadeLog, EventoAuditoria, NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { buscaSemAcentoSql, termoDeBusca } from "@/lib/server/db/sem-acento";
import { consultar, executar, type Sessao } from "@/lib/server/db/transacao";
import { type Page, type PageRequest, limitesSql, montarPagina } from "@/lib/server/paginacao/pagina";

/** Maior `rotulo` que a coluna comporta (um maior é cortado, nunca recusado). */
const ROTULO_MAX = 300;

export interface AtorDoEvento {
  id: number;
  nome: string;
}

export const SQL_INSERIR_EVENTO = `INSERT INTO LAB_EST_AUDITORIA
       (USUARIO_ID, USUARIO_NOME, ACAO, ENTIDADE, ENTIDADE_ID, ROTULO, RESUMO, DETALHES)
     VALUES (:usuarioId, :usuarioNome, :acao, :entidade, :entidadeId, :rotulo, :resumo, :detalhes)`;

/**
 * O único INSERT do log de atividades. Com uma `Sessao`, grava DENTRO da transação de quem muda
 * os dados (entrada, saída e exclusão de item), de modo que o registro existe exatamente quando a
 * mudança existe; sem ela, grava sozinho (cadastros, que registram depois do commit).
 */
export async function inserirEventoAuditoria(
  ator: AtorDoEvento,
  evento: NovoEventoAuditoria,
  sessao?: Pick<Sessao, "executar">,
): Promise<void> {
  const executa = sessao ? sessao.executar.bind(sessao) : executar;
  await executa(SQL_INSERIR_EVENTO, {
    usuarioId: ator.id,
    usuarioNome: ator.nome,
    acao: evento.acao,
    entidade: evento.entidade,
    entidadeId: evento.entidadeId,
    rotulo: evento.rotulo.slice(0, ROTULO_MAX),
    resumo: evento.resumo,
    detalhes: JSON.stringify(evento.detalhes ?? {}),
  });
}

export interface FiltroDeAuditoria {
  /** Início do período (inclusive). */
  de?: Date;
  /**
   * Fim do período, EXCLUSIVO. A API diz que "ate" é inclusivo até o milissegundo e o banco guarda
   * microssegundos, então quem chama passa o instante 1 ms depois do que o usuário digitou.
   */
  ate?: Date;
  usuarioId?: number;
  acao?: AcaoLog;
  entidade?: EntidadeLog;
  /** Texto parcial, sem diferenciar maiúsculas nem acentos, sobre o rótulo e o resumo. */
  busca?: string;
}

export const COLUNAS_DO_EVENTO =
  "AUDITORIA_ID, OCORRIDO_EM, USUARIO_ID, USUARIO_NOME, ACAO, ENTIDADE, ENTIDADE_ID, ROTULO, RESUMO, DETALHES";

/** O WHERE da listagem (só condições fixas; os valores vão por bind). */
export function montarFiltroDeAuditoria(filtro: FiltroDeAuditoria): { where: string; binds: Record<string, unknown> } {
  const condicoes: string[] = [];
  const binds: Record<string, unknown> = {};
  if (filtro.de) {
    condicoes.push("OCORRIDO_EM >= :de");
    binds.de = filtro.de;
  }
  if (filtro.ate) {
    condicoes.push("OCORRIDO_EM < :ate");
    binds.ate = filtro.ate;
  }
  if (filtro.usuarioId) {
    condicoes.push("USUARIO_ID = :usuarioId");
    binds.usuarioId = filtro.usuarioId;
  }
  if (filtro.acao) {
    condicoes.push("ACAO = :acao");
    binds.acao = filtro.acao;
  }
  if (filtro.entidade) {
    condicoes.push("ENTIDADE = :entidade");
    binds.entidade = filtro.entidade;
  }
  if (filtro.busca?.trim()) {
    condicoes.push(`(${buscaSemAcentoSql("ROTULO")} OR ${buscaSemAcentoSql("RESUMO")})`);
    binds.busca = termoDeBusca(filtro.busca);
  }
  return { where: condicoes.length ? ` WHERE ${condicoes.join(" AND ")}` : "", binds };
}

interface LinhaDeEvento {
  auditoria_id: number;
  ocorrido_em: Date;
  usuario_id: number | null;
  usuario_nome: string;
  acao: string;
  entidade: string;
  entidade_id: number | null;
  rotulo: string | null;
  resumo: string | null;
  detalhes: string | null;
}

/** DETALHES é um CLOB com JSON (a coluna tem CHECK IS JSON); texto ilegível vira objeto vazio. */
function lerDetalhes(texto: string | null): Record<string, unknown> {
  try {
    const valor: unknown = texto ? JSON.parse(texto) : {};
    return valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const SQL_LISTAR_EVENTOS = (where: string, limite: string) =>
  `SELECT ${COLUNAS_DO_EVENTO} FROM LAB_EST_AUDITORIA${where} ORDER BY OCORRIDO_EM DESC, AUDITORIA_ID DESC ${limite}`;

/** Log de atividades, do mais recente ao mais antigo (o id desempata, para as páginas não repetirem nem pularem). */
export async function listarEventosDeAuditoria(
  filtro: FiltroDeAuditoria,
  pagina: PageRequest,
): Promise<Page<EventoAuditoria>> {
  const { where, binds } = montarFiltroDeAuditoria(filtro);
  const { sql: limite, binds: bindsDoLimite } = limitesSql(pagina);
  const [linhas, [total]] = await Promise.all([
    consultar<LinhaDeEvento>(SQL_LISTAR_EVENTOS(where, limite), { ...binds, ...bindsDoLimite }),
    consultar<{ n: number }>(`SELECT COUNT(*) AS N FROM LAB_EST_AUDITORIA${where}`, binds),
  ]);
  return montarPagina(
    linhas.map((l) => ({
      id: l.auditoria_id,
      ocorridoEm: l.ocorrido_em,
      usuarioId: l.usuario_id,
      usuarioNome: l.usuario_nome,
      acao: l.acao as AcaoLog,
      entidade: l.entidade as EntidadeLog,
      entidadeId: l.entidade_id,
      rotulo: l.rotulo ?? "",
      resumo: l.resumo ?? "",
      detalhes: lerDetalhes(l.detalhes),
    })),
    total?.n ?? 0,
    pagina,
  );
}
