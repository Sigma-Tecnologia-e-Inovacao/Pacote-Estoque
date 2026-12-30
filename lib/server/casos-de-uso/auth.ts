import { createHash, randomBytes } from "node:crypto";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { eventoDeEdicaoDeCadastro } from "@/lib/server/auditoria/cadastro";
import type { LimitadorDeLogin } from "@/lib/server/auth/limitador";
import { hashDaSenha, motivoDeSenhaFraca, senhaConfere } from "@/lib/server/auth/senha";
import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import type { UsuarioLogado } from "@/lib/server/dominio/perfil";
import { Usuario } from "@/lib/server/dominio/usuario";
import { conflitoEmUso, emUso } from "@/lib/server/dominio/usos";
import { ErroHttp, conflito, muitasRequisicoes, naoAutenticado, naoProcessavel } from "@/lib/server/erros/http";
import type { RepositorioDeSessoes } from "@/lib/server/repositorios/sessoes";
import type { RepositorioDeUsuarios } from "@/lib/server/repositorios/usuarios";

/**
 * Login, logout e consulta de sessão (porte de `auth.service.ts` da develop). O token da sessão
 * tem 256 bits aleatórios, viaja só num cookie HttpOnly, e só o SHA-256 dele é guardado.
 * Depende apenas de portas (`DepsDeAuth`): os repositórios reais entram em
 * lib/server/auth/dependencias.ts, e os testes trocam por versões em memória.
 */

export interface DepsDeAuth {
  usuarios: RepositorioDeUsuarios;
  sessoes: RepositorioDeSessoes;
  limitador: LimitadorDeLogin;
  sessaoHoras: number;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
  agora?: () => number;
}

/** SHA-256 do token: o que o banco guarda no lugar do token. */
export const hashDoToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export const paraUsuarioLogado = (usuario: Usuario): UsuarioLogado => ({
  id: usuario.id,
  nome: usuario.nome,
  email: usuario.email as string,
  profissao: usuario.profissao,
  perfil: usuario.perfil,
});

/** Um hash válido de uma senha aleatória, conferido quando o e-mail não existe. */
let hashFalso: Promise<string> | undefined;

export interface ResultadoDoLogin {
  token: string;
  expiraEm: Date;
  usuario: UsuarioLogado;
}

function bloqueio(deps: DepsDeAuth, email: string, ip: string, mensagem: string): ErroHttp {
  return muitasRequisicoes({ error: "MUITAS_TENTATIVAS", message: mensagem }, deps.limitador.segundosAteLiberar(email, ip));
}

export async function login(deps: DepsDeAuth, email: string, senha: string, ip: string): Promise<ResultadoDoLogin> {
  const normalizado = email.trim().toLowerCase();
  if (deps.limitador.bloqueado(normalizado, ip)) {
    throw bloqueio(deps, normalizado, ip, "Muitas tentativas de login. Aguarde alguns minutos e tente de novo.");
  }

  const credenciais = await deps.usuarios.buscarCredenciaisPorEmail(normalizado);

  // Sempre uma conferência de hash, mesmo com e-mail desconhecido: o tempo de resposta não pode
  // revelar quais e-mails existem.
  hashFalso ??= hashDaSenha(randomBytes(16).toString("hex"));
  const confere = await senhaConfere(senha, credenciais?.senhaHash ?? (await hashFalso));

  if (!credenciais || !confere || !credenciais.usuario.ativo) {
    deps.limitador.falhou(normalizado, ip);
    throw naoAutenticadoCredenciais();
  }

  deps.limitador.limpar(normalizado, ip);
  await deps.sessoes.removerVencidas();

  const token = randomBytes(32).toString("base64url");
  const expiraEm = new Date((deps.agora?.() ?? Date.now()) + deps.sessaoHoras * 3600 * 1000);
  await deps.sessoes.criar({ usuarioId: credenciais.usuario.id, tokenHash: hashDoToken(token), expiraEm });
  return { token, expiraEm, usuario: paraUsuarioLogado(credenciais.usuario) };
}

function naoAutenticadoCredenciais(): ErroHttp {
  return new ErroHttp(401, { error: "CREDENCIAIS_INVALIDAS", message: "E-mail ou senha inválidos." });
}

export async function logout(deps: DepsDeAuth, token: string): Promise<void> {
  await deps.sessoes.remover(hashDoToken(token));
}

/** O usuário ativo de uma sessão válida, ou null. */
export async function autenticar(deps: DepsDeAuth, token: string): Promise<UsuarioLogado | null> {
  const usuario = await deps.sessoes.buscarUsuarioPorToken(hashDoToken(token));
  return usuario && usuario.temAcesso ? paraUsuarioLogado(usuario) : null;
}

/**
 * O usuário logado edita o próprio nome e profissão, nunca perfil, e-mail nem status. Mesma regra
 * da tela de admin para renomear: um nome que já aparece em itens ou movimentações não muda.
 */
export async function atualizarPerfil(
  deps: DepsDeAuth,
  usuarioId: number,
  dados: { nome?: string; profissao?: string | null },
): Promise<UsuarioLogado> {
  const atual = await deps.usuarios.buscarPorId(usuarioId);
  if (!atual) throw naoAutenticado();

  const nome = dados.nome === undefined ? undefined : Usuario.assertNomeValido(dados.nome);
  if (nome !== undefined && nome.toLowerCase() !== atual.nome.toLowerCase() && emUso(atual.usos)) {
    throw conflitoEmUso(`O usuário "${atual.nome}"`, atual.usos, "renomear");
  }

  try {
    const atualizado = await deps.usuarios.atualizar(usuarioId, {
      nome,
      profissao: dados.profissao === undefined ? undefined : dados.profissao?.trim() || null,
    });
    const depois = atualizado ?? atual;
    const evento = eventoDeEdicaoDeCadastro(
      "usuario",
      depois.id,
      depois.nome,
      { nome: atual.nome, profissao: atual.profissao },
      { nome: depois.nome, profissao: depois.profissao },
      { nome: "Nome", profissao: "Profissão" },
    );
    if (evento) await deps.registrar({ ...evento, resumo: `Alterou o próprio perfil. ${evento.resumo}` });
    return paraUsuarioLogado(depois);
  } catch (erro) {
    if (erro instanceof DuplicidadeError) {
      throw conflito({ error: "USUARIO_DUPLICADO", message: "Já existe um usuário com este nome." });
    }
    throw erro;
  }
}

/**
 * Troca a senha do usuário logado depois de conferir a atual. Senha atual errada conta no mesmo
 * freio do login. As outras sessões terminam; a que está em uso continua aberta.
 */
export async function alterarSenha(
  deps: DepsDeAuth,
  usuario: UsuarioLogado,
  dados: { senhaAtual: string; novaSenha: string; confirmacao: string },
  tokenAtual: string | undefined,
  ip: string,
): Promise<void> {
  if (deps.limitador.bloqueado(usuario.email, ip)) {
    throw bloqueio(
      deps,
      usuario.email,
      ip,
      "Muitas tentativas com a senha atual errada. Aguarde alguns minutos e tente de novo.",
    );
  }
  const credenciais = await deps.usuarios.buscarCredenciaisPorId(usuario.id);
  if (!credenciais) throw naoAutenticado();

  if (!(await senhaConfere(dados.senhaAtual, credenciais.senhaHash))) {
    deps.limitador.falhou(usuario.email, ip);
    throw naoProcessavel({ error: "SENHA_ATUAL_INCORRETA", message: "A senha atual não confere." });
  }
  deps.limitador.limpar(usuario.email, ip);

  if (dados.novaSenha !== dados.confirmacao) {
    throw naoProcessavel({ error: "CONFIRMACAO_DIFERENTE", message: "A confirmação é diferente da nova senha." });
  }
  const motivo =
    motivoDeSenhaFraca(dados.novaSenha, usuario.email) ??
    (dados.novaSenha === dados.senhaAtual ? "A nova senha deve ser diferente da atual." : null);
  if (motivo) throw naoProcessavel({ error: "SENHA_FRACA", message: motivo });

  await deps.usuarios.atualizar(usuario.id, { senhaHash: await hashDaSenha(dados.novaSenha) });
  await deps.registrar({
    acao: "EDICAO",
    entidade: "usuario",
    entidadeId: usuario.id,
    rotulo: usuario.nome,
    // Só que aconteceu: a senha nunca vai para o log.
    resumo: "Alterou a própria senha.",
    detalhes: {},
  });
  if (tokenAtual) await deps.sessoes.removerDoUsuarioExceto(usuario.id, hashDoToken(tokenAtual));
  else await deps.sessoes.removerDoUsuario(usuario.id);
}
