import type { UsuarioLogado } from "@/lib/server/dominio/perfil";
import type { Usuario } from "@/lib/server/dominio/usuario";

/** UsuarioLogadoDto da develop: o que a sessão devolve sobre quem está logado. */
export const dtoDeUsuarioLogado = (u: UsuarioLogado) => ({
  id: u.id,
  nome: u.nome,
  email: u.email,
  profissao: u.profissao,
  perfil: u.perfil,
});

/** UsuarioResponseDto da develop: a linha do cadastro de usuários (nunca o hash da senha). */
export const dtoDeUsuario = (u: Usuario) => ({
  id: u.id,
  nome: u.nome,
  ativo: u.ativo,
  email: u.email,
  profissao: u.profissao,
  perfil: u.perfil,
  temAcesso: u.temAcesso,
  usos: u.usos,
});
