import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { LimitadorDeLogin } from "@/lib/server/auth/limitador";
import { hashDaSenha } from "@/lib/server/auth/senha";
import type { DepsDeAuth } from "@/lib/server/casos-de-uso/auth";
import type { DepsDeUsuarios } from "@/lib/server/casos-de-uso/usuarios";
import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import type { Perfil } from "@/lib/server/dominio/perfil";
import { Usuario } from "@/lib/server/dominio/usuario";
import { SEM_USO, type Usos } from "@/lib/server/dominio/usos";
import type { RepositorioDeSessoes } from "@/lib/server/repositorios/sessoes";
import type {
  AlteracaoDeUsuario,
  FiltroDeUsuario,
  NovoUsuario,
  RepositorioDeUsuarios,
} from "@/lib/server/repositorios/usuarios";

/**
 * Repositórios EM MEMÓRIA para testar os casos de uso sem banco. Reproduzem o contrato dos
 * repositórios reais (inclusive a unicidade de nome e e-mail sem diferenciar maiúsculas).
 */

interface Registro {
  id: number;
  nome: string;
  ativo: boolean;
  email: string | null;
  profissao: string | null;
  perfil: Perfil;
  senhaHash: string | null;
}

export class UsuariosEmMemoria implements RepositorioDeUsuarios {
  readonly registros: Registro[] = [];
  /** Usos por nome (minúsculo), para simular "o nome consta no histórico". */
  readonly usos = new Map<string, Usos>();
  private proximoId = 1;

  private paraDominio(r: Registro, comUsos = true): Usuario {
    return new Usuario(
      r.id,
      r.nome,
      r.ativo,
      comUsos ? (this.usos.get(r.nome.toLowerCase()) ?? SEM_USO) : undefined,
      r.email,
      r.profissao,
      r.perfil,
    );
  }

  async semear(dados: { nome: string; email?: string | null; senha?: string; perfil?: Perfil; ativo?: boolean }) {
    const registro: Registro = {
      id: this.proximoId++,
      nome: dados.nome,
      ativo: dados.ativo ?? true,
      email: dados.email ?? null,
      profissao: null,
      perfil: dados.perfil ?? "VISUALIZADOR",
      senhaHash: dados.senha ? await hashDaSenha(dados.senha) : null,
    };
    this.registros.push(registro);
    return registro;
  }

  async listar(filtro: FiltroDeUsuario) {
    return this.registros
      .filter((r) => filtro.ativo === undefined || r.ativo === filtro.ativo)
      .filter((r) => !filtro.busca || `${r.nome} ${r.email ?? ""}`.toLowerCase().includes(filtro.busca.toLowerCase()))
      .sort((a, b) => a.nome.toLowerCase().localeCompare(b.nome.toLowerCase()))
      .map((r) => this.paraDominio(r));
  }

  async buscarPorId(id: number) {
    const r = this.registros.find((x) => x.id === id);
    return r ? this.paraDominio(r) : null;
  }

  async buscarCredenciaisPorEmail(email: string) {
    const r = this.registros.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    return r?.senhaHash ? { usuario: this.paraDominio(r, false), senhaHash: r.senhaHash } : null;
  }

  async buscarCredenciaisPorId(id: number) {
    const r = this.registros.find((x) => x.id === id);
    return r?.senhaHash ? { usuario: this.paraDominio(r, false), senhaHash: r.senhaHash } : null;
  }

  async contarAdminsAtivos(exceto?: number) {
    return this.registros.filter((r) => r.perfil === "ADMIN" && r.ativo && r.email && r.id !== exceto).length;
  }

  private garantirLivre(nome?: string, email?: string, ignorar?: number) {
    if (nome !== undefined && this.registros.some((r) => r.id !== ignorar && r.nome.toLowerCase() === nome.toLowerCase())) {
      throw new DuplicidadeError("UK_USU_NOME_LOWER");
    }
    if (email !== undefined && this.registros.some((r) => r.id !== ignorar && r.email?.toLowerCase() === email.toLowerCase())) {
      throw new DuplicidadeError("UK_USU_EMAIL_LOWER");
    }
  }

  async criar(dados: NovoUsuario) {
    this.garantirLivre(dados.nome, dados.email);
    const r = await this.semear({ nome: dados.nome, email: dados.email, perfil: dados.perfil });
    r.profissao = dados.profissao;
    r.senhaHash = dados.senhaHash;
    return this.paraDominio(r);
  }

  async atualizar(id: number, dados: AlteracaoDeUsuario) {
    const r = this.registros.find((x) => x.id === id);
    if (!r) return null;
    this.garantirLivre(dados.nome, dados.email, id);
    if (dados.nome !== undefined) r.nome = dados.nome;
    if (dados.ativo !== undefined) r.ativo = dados.ativo;
    if (dados.email !== undefined) r.email = dados.email;
    if (dados.profissao !== undefined) r.profissao = dados.profissao;
    if (dados.perfil !== undefined) r.perfil = dados.perfil;
    if (dados.senhaHash !== undefined) r.senhaHash = dados.senhaHash;
    return this.paraDominio(r);
  }

  async remover(id: number) {
    const i = this.registros.findIndex((r) => r.id === id);
    if (i < 0) return false;
    this.registros.splice(i, 1);
    return true;
  }
}

export class SessoesEmMemoria implements RepositorioDeSessoes {
  readonly sessoes: { usuarioId: number; tokenHash: string; expiraEm: Date }[] = [];
  agora = () => Date.now();

  constructor(private readonly usuarios: UsuariosEmMemoria) {}

  async criar(dados: { usuarioId: number; tokenHash: string; expiraEm: Date }) {
    this.sessoes.push(dados);
  }

  async buscarUsuarioPorToken(tokenHash: string) {
    const s = this.sessoes.find((x) => x.tokenHash === tokenHash && x.expiraEm.getTime() > this.agora());
    const usuario = s ? await this.usuarios.buscarPorId(s.usuarioId) : null;
    return usuario?.ativo ? usuario : null;
  }

  async remover(tokenHash: string) {
    this.apagar((s) => s.tokenHash === tokenHash);
  }

  async removerDoUsuario(usuarioId: number) {
    this.apagar((s) => s.usuarioId === usuarioId);
  }

  async removerDoUsuarioExceto(usuarioId: number, tokenHash: string) {
    this.apagar((s) => s.usuarioId === usuarioId && s.tokenHash !== tokenHash);
  }

  async removerVencidas() {
    this.apagar((s) => s.expiraEm.getTime() <= this.agora());
  }

  private apagar(quando: (s: { usuarioId: number; tokenHash: string; expiraEm: Date }) => boolean) {
    for (let i = this.sessoes.length - 1; i >= 0; i--) if (quando(this.sessoes[i])) this.sessoes.splice(i, 1);
  }
}

export function montarMundoEmMemoria() {
  const usuarios = new UsuariosEmMemoria();
  const sessoes = new SessoesEmMemoria(usuarios);
  const eventos: (NovoEventoAuditoria | null)[] = [];
  const registrar = async (evento: NovoEventoAuditoria | null) => {
    eventos.push(evento);
  };
  const deps: DepsDeAuth & DepsDeUsuarios = {
    usuarios,
    sessoes,
    limitador: new LimitadorDeLogin(),
    sessaoHoras: 8,
    registrar,
  };
  return { usuarios, sessoes, eventos, deps };
}

// ── cadastros de apoio ──────────────────────────────────────────────────────────────────────────

import { DuplicidadeError as DuplicidadeDeCadastro, UnidadeComQuantidadeFracionadaError } from "@/lib/server/db/erros-oracle";
import type { Cadastro, DefinicaoDeCadastro, Projeto } from "@/lib/server/dominio/cadastro";
import type { DepsDeCadastros } from "@/lib/server/casos-de-uso/cadastros";
import type { DepsDeProjetos } from "@/lib/server/casos-de-uso/projetos";
import type {
  AlteracaoDeCadastro,
  FiltroDeCadastro,
  NovoCadastro,
  RepositorioDeCadastros,
} from "@/lib/server/repositorios/cadastros";
import type { AlteracaoDeProjeto, FiltroDeProjeto, NovoProjeto, RepositorioDeProjetos } from "@/lib/server/repositorios/projetos";

const normalizar = (texto: string) => texto.trim().toLowerCase();

/** Cadastros simples em memória (uma "tabela" por tipo). Reproduz a unicidade sem diferenciar caixa nem espaços. */
export class CadastrosEmMemoria implements RepositorioDeCadastros {
  private readonly tabelas = new Map<string, Cadastro[]>();
  private proximoId = 1;
  /** Usos por tipo e chave (id ou nome em minúsculas), para simular itens que usam o cadastro. */
  readonly usos = new Map<string, Usos>();
  /** Nomes de unidade que têm saldo ou movimentação fracionados. */
  readonly unidadesComFracao = new Set<string>();
  /** Renomeações que chegaram aos itens: [tipo, antigo, novo]. */
  readonly renomeadosNosItens: [string, string, string][] = [];

  private tabela(def: DefinicaoDeCadastro): Cadastro[] {
    if (!this.tabelas.has(def.tipo)) this.tabelas.set(def.tipo, []);
    return this.tabelas.get(def.tipo) as Cadastro[];
  }

  private chaveDeUso(def: DefinicaoDeCadastro, c: Cadastro): string {
    return `${def.tipo}:${normalizar(c.nome)}`;
  }

  private comUsos(def: DefinicaoDeCadastro, c: Cadastro): Cadastro {
    return { ...c, usos: this.usos.get(this.chaveDeUso(def, c)) ?? SEM_USO };
  }

  async listar(def: DefinicaoDeCadastro, filtro: FiltroDeCadastro) {
    return this.tabela(def)
      .filter((c) => filtro.ativo === undefined || c.ativo === filtro.ativo)
      .filter((c) => !filtro.busca || normalizar(c.nome).includes(normalizar(filtro.busca)))
      .sort((a, b) => normalizar(a.nome).localeCompare(normalizar(b.nome)))
      .map((c) => this.comUsos(def, c));
  }

  async buscarPorId(def: DefinicaoDeCadastro, id: number) {
    const c = this.tabela(def).find((x) => x.id === id);
    return c ? this.comUsos(def, c) : null;
  }

  private garantirLivre(def: DefinicaoDeCadastro, nome: string, ignorar?: number) {
    if (this.tabela(def).some((c) => c.id !== ignorar && normalizar(c.nome) === normalizar(nome))) {
      throw new DuplicidadeDeCadastro(def.duplicada.constraint);
    }
  }

  async criar(def: DefinicaoDeCadastro, dados: NovoCadastro) {
    this.garantirLivre(def, dados.nome);
    const c: Cadastro = {
      id: this.proximoId++,
      nome: dados.nome,
      ativo: true,
      usos: SEM_USO,
      ...(def.temFracionavel ? { fracionavel: dados.fracionavel ?? false } : {}),
    };
    this.tabela(def).push(c);
    return this.comUsos(def, c);
  }

  async atualizar(def: DefinicaoDeCadastro, id: number, dados: AlteracaoDeCadastro) {
    const c = this.tabela(def).find((x) => x.id === id);
    if (!c) return null;
    if (dados.nome !== undefined) this.garantirLivre(def, dados.nome, id);
    if (def.temFracionavel && dados.fracionavel === false && c.fracionavel && this.unidadesComFracao.has(normalizar(c.nome))) {
      throw new UnidadeComQuantidadeFracionadaError(c.nome);
    }
    const antigo = c.nome;
    if (dados.nome !== undefined) c.nome = dados.nome;
    if (dados.ativo !== undefined) c.ativo = dados.ativo;
    if (dados.fracionavel !== undefined && def.temFracionavel) c.fracionavel = dados.fracionavel;
    if (dados.nome !== undefined && dados.nome !== antigo) {
      this.renomeadosNosItens.push([def.tipo, antigo, dados.nome]);
    }
    return this.comUsos(def, c);
  }

  async remover(def: DefinicaoDeCadastro, id: number) {
    const t = this.tabela(def);
    const i = t.findIndex((c) => c.id === id);
    if (i < 0) return false;
    t.splice(i, 1);
    return true;
  }
}

export class ProjetosEmMemoria implements RepositorioDeProjetos {
  readonly registros: Projeto[] = [];
  readonly usos = new Map<number, Usos>();
  private proximoId = 1;

  private comUsos(p: Projeto): Projeto {
    return { ...p, usos: this.usos.get(p.id) ?? SEM_USO };
  }

  async listar(filtro: FiltroDeProjeto) {
    return this.registros
      .filter((p) => filtro.ativo === undefined || p.ativo === filtro.ativo)
      .filter((p) => !filtro.busca || normalizar(`${p.codigo} ${p.nome} ${p.responsavel ?? ""}`).includes(normalizar(filtro.busca)))
      .sort((a, b) => a.codigo.localeCompare(b.codigo))
      .map((p) => this.comUsos(p));
  }

  async buscarPorId(id: number) {
    const p = this.registros.find((x) => x.id === id);
    return p ? this.comUsos(p) : null;
  }

  private garantirLivre(codigo?: string, nome?: string, ignorar?: number) {
    if (codigo !== undefined && this.registros.some((p) => p.id !== ignorar && normalizar(p.codigo) === normalizar(codigo))) {
      throw new DuplicidadeDeCadastro("UK_PRJ_CODIGO_LOWER");
    }
    if (nome !== undefined && this.registros.some((p) => p.id !== ignorar && normalizar(p.nome) === normalizar(nome))) {
      throw new DuplicidadeDeCadastro("UK_PRJ_NOME_LOWER");
    }
  }

  async criar(dados: NovoProjeto) {
    this.garantirLivre(dados.codigo, dados.nome);
    const p: Projeto = { id: this.proximoId++, ...dados, ativo: true, usos: SEM_USO };
    this.registros.push(p);
    return this.comUsos(p);
  }

  async atualizar(id: number, dados: AlteracaoDeProjeto) {
    const p = this.registros.find((x) => x.id === id);
    if (!p) return null;
    this.garantirLivre(dados.codigo, dados.nome, id);
    if (dados.codigo !== undefined) p.codigo = dados.codigo;
    if (dados.nome !== undefined) p.nome = dados.nome;
    if (dados.responsavel !== undefined) p.responsavel = dados.responsavel;
    if (dados.ativo !== undefined) p.ativo = dados.ativo;
    return this.comUsos(p);
  }

  async remover(id: number) {
    const i = this.registros.findIndex((p) => p.id === id);
    if (i < 0) return false;
    this.registros.splice(i, 1);
    return true;
  }
}

import type { Categoria, UsoDaCategoria } from "@/lib/server/dominio/categoria";
import type { DepsDeCategorias } from "@/lib/server/casos-de-uso/categorias";
import type {
  AlteracaoDeCategoria,
  FiltroDeCategoria,
  NovaCategoria,
  RepositorioDeCategorias,
} from "@/lib/server/repositorios/categorias";
import { usosQueOFiltroAceita } from "@/lib/server/repositorios/categorias";

/** Categorias em memória, com slug único (sem diferenciar caixa) e a contagem de equipamentos do catálogo. */
export class CategoriasEmMemoria implements RepositorioDeCategorias {
  readonly registros: Categoria[] = [];
  /** Itens por categoria e quantos deles são equipamentos do catálogo. */
  readonly usos = new Map<number, { itens: number; equipamentos: number }>();
  private proximoId = 1;
  /** Slugs que "outra requisição" pega entre a checagem e a gravação (corrida). */
  readonly slugsRoubadosNaCorrida: string[] = [];

  private comUsos(c: Categoria): Categoria {
    const u = this.usos.get(c.id) ?? { itens: 0, equipamentos: 0 };
    return { ...c, usos: { itens: u.itens, movimentacoes: 0 }, equipamentos: u.equipamentos };
  }

  async listar(filtro: FiltroDeCategoria) {
    return this.registros
      .filter((c) => filtro.ativo === undefined || c.ativo === filtro.ativo)
      .filter((c) => !filtro.busca || normalizar(c.nome).includes(normalizar(filtro.busca)))
      .filter((c) => !filtro.uso || usosQueOFiltroAceita(filtro.uso).includes(c.uso))
      .sort((a, b) => a.nome.localeCompare(b.nome))
      .map((c) => this.comUsos(c));
  }

  async buscarPorId(id: number) {
    const c = this.registros.find((x) => x.id === id);
    return c ? this.comUsos(c) : null;
  }

  async slugExiste(slug: string, ignorarId?: number) {
    return this.registros.some((c) => c.id !== ignorarId && c.slug.toLowerCase() === slug.toLowerCase());
  }

  private garantirNomeLivre(nome: string, ignorar?: number) {
    if (this.registros.some((c) => c.id !== ignorar && normalizar(c.nome) === normalizar(nome))) {
      throw new DuplicidadeDeCadastro("UK_CAT_NOME_LOWER");
    }
  }

  async criar(dados: NovaCategoria) {
    this.garantirNomeLivre(dados.nome);
    // Simula a corrida: o slug escolhido foi tomado por outra requisição antes do INSERT.
    if (this.slugsRoubadosNaCorrida.includes(dados.slug)) {
      this.slugsRoubadosNaCorrida.splice(this.slugsRoubadosNaCorrida.indexOf(dados.slug), 1);
      this.registros.push({ id: this.proximoId++, nome: `outra ${dados.slug}`, ativo: true, usos: SEM_USO, slug: dados.slug, uso: "AMBOS", equipamentos: 0, criadoEm: null });
      throw new DuplicidadeDeCadastro("UK_LAB_EST_CATEGORIA_SLUG");
    }
    if (await this.slugExiste(dados.slug)) throw new DuplicidadeDeCadastro("UK_LAB_EST_CATEGORIA_SLUG");
    const c: Categoria = { id: this.proximoId++, nome: dados.nome, ativo: true, usos: SEM_USO, slug: dados.slug, uso: dados.uso, equipamentos: 0, criadoEm: new Date() };
    this.registros.push(c);
    return this.comUsos(c);
  }

  async atualizar(id: number, dados: AlteracaoDeCategoria) {
    const c = this.registros.find((x) => x.id === id);
    if (!c) return null;
    if (dados.nome !== undefined) this.garantirNomeLivre(dados.nome, id);
    if (dados.nome !== undefined) c.nome = dados.nome;
    if (dados.ativo !== undefined) c.ativo = dados.ativo;
    if (dados.slug !== undefined) c.slug = dados.slug;
    if (dados.uso !== undefined) c.uso = dados.uso as UsoDaCategoria;
    return this.comUsos(c);
  }

  async remover(id: number) {
    const i = this.registros.findIndex((c) => c.id === id);
    if (i < 0) return false;
    this.registros.splice(i, 1);
    return true;
  }
}

export function montarMundoDeCadastros() {
  const categorias = new CategoriasEmMemoria();
  const cadastros = new CadastrosEmMemoria();
  const projetos = new ProjetosEmMemoria();
  const eventos: (NovoEventoAuditoria | null)[] = [];
  const registrar = async (e: NovoEventoAuditoria | null) => {
    eventos.push(e);
  };
  const depsCadastros: DepsDeCadastros = { cadastros, registrar };
  const depsProjetos: DepsDeProjetos = { projetos, registrar };
  const depsCategorias: DepsDeCategorias = { categorias, registrar };
  return { cadastros, projetos, categorias, eventos, depsCadastros, depsProjetos, depsCategorias };
}
