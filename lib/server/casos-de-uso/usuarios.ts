import {
  eventoDeCriacaoDeCadastro,
  eventoDeEdicaoDeCadastro,
  eventoDeExclusaoDeCadastro,
} from "@/lib/server/auditoria/cadastro";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { hashDaSenha } from "@/lib/server/auth/senha";
import { DuplicidadeError } from "@/lib/server/db/erros-oracle";
import type { Perfil } from "@/lib/server/dominio/perfil";
import { Usuario } from "@/lib/server/dominio/usuario";
import { conflitoEmUso, emUso } from "@/lib/server/dominio/usos";
import { conflito, naoEncontrado, requisicaoInvalida } from "@/lib/server/erros/http";
import type { RepositorioDeSessoes } from "@/lib/server/repositorios/sessoes";
import type { FiltroDeUsuario, RepositorioDeUsuarios } from "@/lib/server/repositorios/usuarios";

/**
 * Casos de uso do cadastro de Usuário (só admin; quem garante é a rota). Porte de
 * `usuarios.service.ts` da develop. Senhas são geradas em hash aqui e nunca saem desta camada em
 * texto claro.
 */

export interface DepsDeUsuarios {
  usuarios: RepositorioDeUsuarios;
  sessoes: RepositorioDeSessoes;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
}

/** Id e nome de um usuário ativo: tudo que o campo "Responsável" precisa. */
export interface Responsavel {
  id: number;
  nome: string;
}

export interface DadosDeNovoUsuario {
  nome: string;
  email: string;
  profissao?: string;
  perfil: Perfil;
  senha: string;
}

export interface DadosDeAlteracaoDeUsuario {
  nome?: string;
  ativo?: boolean;
  email?: string;
  profissao?: string | null;
  perfil?: Perfil;
  senha?: string;
}

/** Os campos de um usuário que o log compara, com seus rótulos (nunca a senha em si). */
const CAMPOS_USUARIO: Record<string, string> = {
  nome: "Nome",
  email: "E-mail",
  profissao: "Profissão",
  perfil: "Perfil",
  ativo: "Ativo",
  senha: "Senha",
};

export function listarUsuarios(deps: DepsDeUsuarios, filtro: FiltroDeUsuario): Promise<Usuario[]> {
  return deps.usuarios.listar(filtro);
}

/** Só usuários ativos, só com id e nome. */
export async function listarResponsaveis(deps: DepsDeUsuarios): Promise<Responsavel[]> {
  const usuarios = await deps.usuarios.listar({ ativo: true });
  return usuarios.map((u) => ({ id: u.id, nome: u.nome }));
}

function traduzirDuplicidade(erro: unknown): unknown {
  if (erro instanceof DuplicidadeError) {
    return erro.constraint.includes("EMAIL")
      ? conflito({ error: "EMAIL_DUPLICADO", message: "Já existe um usuário com este e-mail." })
      : conflito({ error: "USUARIO_DUPLICADO", message: "Já existe um usuário com este nome." });
  }
  return erro;
}

export async function criarUsuario(deps: DepsDeUsuarios, dados: DadosDeNovoUsuario): Promise<Usuario> {
  try {
    const criado = await deps.usuarios.criar({
      nome: Usuario.assertNomeValido(dados.nome),
      email: dados.email.trim().toLowerCase(),
      profissao: dados.profissao?.trim() || null,
      perfil: dados.perfil,
      senhaHash: await hashDaSenha(dados.senha),
    });
    await deps.registrar(
      eventoDeCriacaoDeCadastro("usuario", criado.id, criado.nome, {
        nome: criado.nome,
        email: criado.email,
        profissao: criado.profissao,
        perfil: criado.perfil,
      }),
    );
    return criado;
  } catch (erro) {
    throw traduzirDuplicidade(erro);
  }
}

async function garantirQueNaoEOUltimoAdmin(
  deps: DepsDeUsuarios,
  usuario: Usuario,
  deixariaDeSerAdminAtivo: boolean,
): Promise<void> {
  if (!deixariaDeSerAdminAtivo || usuario.perfil !== "ADMIN" || !usuario.ativo || !usuario.temAcesso) return;
  if ((await deps.usuarios.contarAdminsAtivos(usuario.id)) === 0) {
    throw conflito({
      error: "ULTIMO_ADMIN",
      message:
        "Este é o último administrador ativo: ele não pode ser inativado, excluído nem ter o perfil rebaixado.",
    });
  }
}

/**
 * - O nome de um usuário que já aparece em itens ou movimentações não muda (movimentação é
 *   imutável); inativar é permitido.
 * - O último administrador ativo não pode ser inativado nem rebaixado.
 * - Inativar, ou definir senha nova, encerra as sessões abertas do usuário.
 * - Um usuário que só tem nome ganha acesso recebendo e-mail e senha juntos.
 */
export async function atualizarUsuario(
  deps: DepsDeUsuarios,
  id: number,
  dados: DadosDeAlteracaoDeUsuario,
): Promise<Usuario> {
  const atual = await deps.usuarios.buscarPorId(id);
  if (!atual) throw naoEncontrado(`Usuário "${id}" não encontrado.`);

  const nome = dados.nome === undefined ? undefined : Usuario.assertNomeValido(dados.nome);
  const mudouDeNome = nome !== undefined && nome.toLowerCase() !== atual.nome.toLowerCase();
  if (mudouDeNome && emUso(atual.usos)) throw conflitoEmUso(`O usuário "${atual.nome}"`, atual.usos, "renomear");

  const perderiaAdmin = dados.ativo === false || (dados.perfil !== undefined && dados.perfil !== "ADMIN");
  await garantirQueNaoEOUltimoAdmin(deps, atual, perderiaAdmin);

  if (!atual.temAcesso && (dados.email === undefined) !== (dados.senha === undefined)) {
    throw requisicaoInvalida({
      error: "ACESSO_INCOMPLETO",
      message: "Para dar acesso a este usuário, informe o e-mail e a senha juntos.",
    });
  }

  try {
    const atualizado = await deps.usuarios.atualizar(id, {
      nome,
      ativo: dados.ativo,
      email: dados.email?.trim().toLowerCase(),
      profissao: dados.profissao === undefined ? undefined : dados.profissao?.trim() || null,
      perfil: dados.perfil,
      senhaHash: dados.senha === undefined ? undefined : await hashDaSenha(dados.senha),
    });
    if (!atualizado) throw naoEncontrado(`Usuário "${id}" não encontrado.`);

    if (dados.ativo === false || dados.senha !== undefined) await deps.sessoes.removerDoUsuario(id);

    await deps.registrar(
      eventoDeEdicaoDeCadastro(
        "usuario",
        atualizado.id,
        atualizado.nome,
        {
          nome: atual.nome,
          email: atual.email,
          profissao: atual.profissao,
          perfil: atual.perfil,
          ativo: atual.ativo,
        },
        {
          nome: atualizado.nome,
          email: atualizado.email,
          profissao: atualizado.profissao,
          perfil: atualizado.perfil,
          ativo: atualizado.ativo,
          // Só se mudou: a senha nunca vai para o log.
          senha: dados.senha === undefined ? undefined : "alterada",
        },
        CAMPOS_USUARIO,
        ["senha"],
      ),
    );
    return atualizado;
  } catch (erro) {
    throw traduzirDuplicidade(erro);
  }
}

/** Nunca exclui um usuário que aparece em itens ou movimentações. */
export async function excluirUsuario(deps: DepsDeUsuarios, id: number): Promise<void> {
  const usuario = await deps.usuarios.buscarPorId(id);
  if (!usuario) throw naoEncontrado(`Usuário "${id}" não encontrado.`);
  if (emUso(usuario.usos)) throw conflitoEmUso(`O usuário "${usuario.nome}"`, usuario.usos);
  await garantirQueNaoEOUltimoAdmin(deps, usuario, true);
  await deps.usuarios.remover(id);
  await deps.registrar(eventoDeExclusaoDeCadastro("usuario", id, usuario.nome));
}
