/** Tamanho de USUARIO_INCLUSAO / USUARIO_ALTERACAO em toda tabela (ADR 0017). */
export const TAMANHO_DO_LOGIN = 30;

/**
 * O login de um usuário, o identificador que as colunas de auditoria guardam: a parte do e-mail
 * antes do `@`, em minúsculas, cortada em 30 caracteres. O gatilho do banco copia do
 * CLIENT_IDENTIFIER da sessão. Usuário sem e-mail (só no histórico) não tem login.
 */
export function loginDoUsuario(email: string | null | undefined): string {
  const arroba = (email ?? "").indexOf("@");
  if (arroba <= 0) return "";
  return (email as string).slice(0, arroba).trim().toLowerCase().slice(0, TAMANHO_DO_LOGIN);
}
