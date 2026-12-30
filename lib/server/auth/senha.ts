import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Hash de senha com scrypt (memória-intensivo) e sal aleatório de 16 bytes por senha, só com o
 * `crypto` do Node (porte de `password-hasher.ts` da develop). Guardado como
 * `scrypt$N$r$p$sal(base64)$hash(base64)`. Os parâmetros de custo ficam DENTRO de cada hash,
 * então podem subir depois sem invalidar as senhas já salvas. A senha nunca é guardada,
 * devolvida nem registrada em log.
 *
 * O script scripts/criar-admin.mjs repete este formato (ele roda com `node` puro, sem TypeScript);
 * um teste garante que os dois continuam compatíveis.
 */

type OpcoesScrypt = { N: number; r: number; p: number; maxmem: number };

const scryptAsync = (senha: string, sal: Buffer, tamanho: number, opcoes: OpcoesScrypt): Promise<Buffer> =>
  new Promise((resolver, rejeitar) => {
    scrypt(senha, sal, tamanho, opcoes, (erro, chave) => (erro ? rejeitar(erro) : resolver(chave)));
  });

const N = 16384;
const R = 8;
const P = 1;
const TAMANHO = 64;
const MAXMEM = 64 * 1024 * 1024;

export async function hashDaSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  const derivada = await scryptAsync(senha, sal, TAMANHO, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${sal.toString("base64")}$${derivada.toString("base64")}`;
}

export async function senhaConfere(senha: string, armazenado: string): Promise<boolean> {
  const partes = armazenado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [, n, r, p, sal, hash] = partes;
  const esperado = Buffer.from(hash, "base64");
  const derivada = await scryptAsync(senha, Buffer.from(sal, "base64"), esperado.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAXMEM,
  });
  return derivada.length === esperado.length && timingSafeEqual(derivada, esperado);
}

export const SENHA_MIN = 8;
export const SENHA_MAX = 128;

/** Por que uma senha nova não serve, ou null quando serve. */
export function motivoDeSenhaFraca(novaSenha: string, email: string): string | null {
  if (novaSenha.length < SENHA_MIN || novaSenha.length > SENHA_MAX) {
    return `A nova senha deve ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres.`;
  }
  if (!/\p{L}/u.test(novaSenha) || !/\d/.test(novaSenha)) {
    return "A nova senha deve ter ao menos uma letra e um número.";
  }
  if (novaSenha.trim().toLowerCase() === email.trim().toLowerCase()) {
    return "A nova senha não pode ser igual ao seu e-mail.";
  }
  return null;
}
