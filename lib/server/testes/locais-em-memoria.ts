import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import type { DepsDeLocais } from "@/lib/server/casos-de-uso/locais";
import { DuplicidadeError, ReferenciaInvalidaError } from "@/lib/server/db/erros-oracle";
import type { LocalDoCadastro } from "@/lib/server/dominio/local-arvore";
import { SEM_USO, type Usos } from "@/lib/server/dominio/usos";
import type {
  AlteracaoDeLocal,
  AlteracaoDeTipoDeLocal,
  NovoLocal,
  OperacoesDeLocais,
  RepositorioDeLocais,
  TipoDeLocalComUsos,
} from "@/lib/server/repositorios/locais";

const normalizar = (t: string) => t.trim().toLowerCase();

/**
 * Locais e tipos em memória, reproduzindo o que o banco garante: UK_LOC_NOME_PAI (nome único no mesmo
 * pai, entre ativos), UK_LOC_CODIGO, UK_LTP_NOME_LOWER, UK_LTP_SIGLA e a FK do pai na exclusão.
 */
export class LocaisEmMemoria implements RepositorioDeLocais {
  readonly locais: Omit<LocalDoCadastro, "tipoNome" | "usos">[] = [];
  readonly tipos: Omit<TipoDeLocalComUsos, "usos">[] = [];
  /** Ids de locais com saldo (linha de endereço com quantidade ou volume, de item não baixado). */
  readonly comSaldo = new Set<number>();
  /** Itens com endereço em cada local (por id). */
  readonly usos = new Map<number, Usos>();
  /** Números que a sequência vai devolver; acabando, segue de onde parou. */
  sequencia = 1;
  /** Códigos que o "banco" já tem por fora (outra sessão): forçam a colisão de UK_LOC_CODIGO. */
  readonly codigosOcupados = new Set<string>();
  /** Cada vez que o texto de exibição dos itens foi refeito: os ids dos locais (o local e seus descendentes). */
  readonly textosAtualizados: number[][] = [];
  private proximoId = 1;
  /** Fila da "trava da árvore": uma gravação serializada por vez, como o LOCK TABLE do Oracle (sem rollback). */
  private fila: Promise<unknown> = Promise.resolve();

  serializado<T>(fn: (locais: OperacoesDeLocais) => Promise<T>): Promise<T> {
    const vez = this.fila.then(() => fn(this));
    this.fila = vez.catch(() => undefined);
    return vez;
  }

  private comUsos(l: Omit<LocalDoCadastro, "tipoNome" | "usos">): LocalDoCadastro {
    return {
      ...l,
      tipoNome: this.tipos.find((t) => t.id === l.localTipoId)?.nome ?? null,
      usos: this.usos.get(l.id) ?? SEM_USO,
    };
  }

  /** Atalho de teste: um local direto na "tabela" (inclusive de sistema). */
  inserir(dados: Partial<LocalDoCadastro> & { nome: string }): number {
    const id = this.proximoId++;
    this.locais.push({
      id,
      nome: dados.nome,
      codigo: dados.codigo ?? `END-${String(id).padStart(4, "0")}`,
      paiId: dados.paiId ?? null,
      ativo: dados.ativo ?? true,
      sistema: dados.sistema ?? false,
      localTipoId: dados.localTipoId ?? null,
      descricao: dados.descricao ?? null,
    });
    return id;
  }

  async listar() {
    return this.locais.map((l) => this.comUsos(l));
  }

  async buscarPorId(id: number) {
    const l = this.locais.find((x) => x.id === id);
    return l ? this.comUsos(l) : null;
  }

  async temSaldo(localizacaoId: number) {
    return this.comSaldo.has(localizacaoId);
  }

  /** O local e todos os que estão dentro dele. */
  private subarvore(id: number): number[] {
    const ids = [id];
    for (let i = 0; i < ids.length; i++) for (const l of this.locais) if (l.paiId === ids[i] && !ids.includes(l.id)) ids.push(l.id);
    return ids;
  }

  async proximoNumeroDoCodigo() {
    return this.sequencia++;
  }

  /** UK_LOC_NOME_PAI: entre locais ATIVOS do mesmo pai (raiz = pai nenhum), sem diferenciar caixa. */
  private garantirNome(nome: string, paiId: number | null, ignorar?: number) {
    if (this.locais.some((l) => l.id !== ignorar && l.ativo && l.paiId === paiId && normalizar(l.nome) === normalizar(nome))) throw new DuplicidadeError("UK_LOC_NOME_PAI");
  }

  async criar(dados: NovoLocal) {
    this.garantirNome(dados.nome, dados.paiId);
    if (this.codigosOcupados.has(dados.codigo) || this.locais.some((l) => l.codigo === dados.codigo)) throw new DuplicidadeError("UK_LOC_CODIGO");
    if (dados.paiId !== null && !this.locais.some((l) => l.id === dados.paiId)) throw new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_PAI");
    return this.inserir({ ...dados, localTipoId: dados.tipoId });
  }

  async atualizar(id: number, dados: AlteracaoDeLocal) {
    const l = this.locais.find((x) => x.id === id);
    if (!l) return;
    if (dados.nome !== undefined && l.ativo) this.garantirNome(dados.nome, l.paiId, id);
    if (dados.tipoId !== undefined && dados.tipoId !== null && !this.tipos.some((t) => t.id === dados.tipoId)) {
      throw new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_TIPO");
    }
    if (dados.nome !== undefined) l.nome = dados.nome;
    if (dados.descricao !== undefined) l.descricao = dados.descricao;
    if (dados.tipoId !== undefined) l.localTipoId = dados.tipoId;
    if (dados.nome !== undefined) this.textosAtualizados.push(this.subarvore(id));
  }

  async mover(id: number, paiId: number | null) {
    const l = this.locais.find((x) => x.id === id);
    if (!l) return;
    if (l.ativo) this.garantirNome(l.nome, paiId, id);
    l.paiId = paiId;
    this.textosAtualizados.push(this.subarvore(id));
  }

  async definirAtivo(id: number, ativo: boolean) {
    const l = this.locais.find((x) => x.id === id);
    if (!l) return;
    if (ativo) this.garantirNome(l.nome, l.paiId, id);
    l.ativo = ativo;
  }

  async remover(id: number) {
    if (this.locais.some((l) => l.paiId === id)) throw new ReferenciaInvalidaError("FK_LAB_EST_LOCALIZACAO_PAI", "FILHO_EXISTENTE");
    const i = this.locais.findIndex((l) => l.id === id);
    if (i < 0) return false;
    this.locais.splice(i, 1);
    return true;
  }

  private tipoComUsos(t: Omit<TipoDeLocalComUsos, "usos">): TipoDeLocalComUsos {
    return { ...t, usos: this.locais.filter((l) => l.localTipoId === t.id).length };
  }

  async listarTipos() {
    return [...this.tipos].sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome))).map((t) => this.tipoComUsos(t));
  }

  async buscarTipo(id: number) {
    const t = this.tipos.find((x) => x.id === id);
    return t ? this.tipoComUsos(t) : null;
  }

  private garantirTipo(nome: string | undefined, sigla: string | null | undefined, ignorar?: number) {
    if (nome !== undefined && this.tipos.some((t) => t.id !== ignorar && normalizar(t.nome) === normalizar(nome))) throw new DuplicidadeError("UK_LTP_NOME_LOWER");
    if (sigla && this.tipos.some((t) => t.id !== ignorar && t.sigla === sigla)) throw new DuplicidadeError("UK_LTP_SIGLA");
  }

  async criarTipo(dados: { nome: string; sigla: string | null }) {
    this.garantirTipo(dados.nome, dados.sigla);
    const id = this.proximoId++;
    this.tipos.push({ id, nome: dados.nome, sigla: dados.sigla, ativo: true });
    return id;
  }

  async atualizarTipo(id: number, dados: AlteracaoDeTipoDeLocal) {
    const t = this.tipos.find((x) => x.id === id);
    if (!t) return;
    this.garantirTipo(dados.nome, dados.sigla, id);
    if (dados.nome !== undefined) t.nome = dados.nome;
    if (dados.sigla !== undefined) t.sigla = dados.sigla;
    if (dados.ativo !== undefined) t.ativo = dados.ativo;
  }
}

export function montarMundoDeLocais() {
  const locais = new LocaisEmMemoria();
  const eventos: (NovoEventoAuditoria | null)[] = [];
  const deps: DepsDeLocais = {
    locais,
    registrar: async (e) => {
      eventos.push(e);
    },
  };
  return { locais, eventos, deps };
}
