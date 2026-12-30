import { randomBytes } from "node:crypto";
import { hashDaSenha } from "@/lib/server/auth/senha";
import { consultar, executar, saidaNumero } from "@/lib/server/db/transacao";
import type { Perfil } from "@/lib/server/dominio/perfil";

/**
 * Apoio das suítes de integração que gravam no Oracle de DESENVOLVIMENTO (o banco de testes,
 * antes de a aplicação ir para produção). Regras que essas suítes seguem:
 *
 *  - NUNCA esvaziam tabela nem apagam dado que não criaram (a develop fazia `resetData`; aqui o
 *    banco tem dados reais de quem desenvolve). Só mexem em registros que elas mesmas criaram, e
 *    todos levam o prefixo ZZ / o domínio `invalido.test`, para serem reconhecidos e limpos.
 *  - Chamam os Route Handlers EM PROCESSO (a função `POST`, `GET`... exportada pela rota), com um
 *    `Request` de verdade: passam por validação, sessão, perfil, Origin e banco como em produção,
 *    sem subir servidor.
 *  - O log de atividades é imutável (gatilho do banco): os registros que os testes geram ficam
 *    lá para sempre, com nomes ZZ. É o custo de testar em banco real.
 */

export const SENHA_DE_TESTE = "SenhaDeTeste1";
const DOMINIO = "invalido.test";

export interface UsuarioDeTeste {
  id: number;
  nome: string;
  email: string;
  perfil: Perfil;
  cookie: string;
}

const criados: number[] = [];

/**
 * Apaga o que sobrou de uma execução anterior que caiu no meio (só os usuários ZZ de teste, e só os
 * de mais de 1 hora: os arquivos de teste rodam em paralelo e um não pode apagar os usuários do outro).
 */
export async function limparRestosDeTeste(): Promise<void> {
  await executar(`DELETE FROM LAB_EST_USUARIO WHERE EMAIL LIKE 'zz.teste.%@${DOMINIO}' AND DTHR_INCLUSAO < SYSDATE - 1/24`);
}

/** Cria um usuário de teste direto no banco (com senha conhecida) e o deixa para ser removido. */
export async function inserirUsuarioDeTeste(perfil: Perfil, rotulo = "u"): Promise<Omit<UsuarioDeTeste, "cookie">> {
  const sufixo = randomBytes(4).toString("hex");
  const nome = `ZZ Teste ${rotulo} ${sufixo}`;
  const email = `zz.teste.${rotulo}.${sufixo}@${DOMINIO}`;
  const { saidas } = await executar(
    `INSERT INTO LAB_EST_USUARIO (NOME, EMAIL, SENHA_HASH, PERFIL) VALUES (:nome, :email, :hash, :perfil) RETURNING USUARIO_ID INTO :novoId`,
    { nome, email, hash: await hashDaSenha(SENHA_DE_TESTE), perfil, novoId: saidaNumero() },
  );
  const id = Number(saidas.novoId);
  criados.push(id);
  return { id, nome, email, perfil };
}

/** Remove os usuários criados por este arquivo de teste (as sessões saem junto: ON DELETE CASCADE). */
export async function removerUsuariosDeTeste(): Promise<void> {
  for (const id of criados.splice(0)) {
    await executar(`DELETE FROM LAB_EST_USUARIO WHERE USUARIO_ID = :id`, { id });
  }
}

export function lembrarParaRemover(id: number): void {
  criados.push(id);
}

type Manipulador = (req: Request, contexto: never) => Promise<Response> | Response;

export interface OpcoesDaChamada {
  cookie?: string;
  corpo?: unknown;
  origem?: string;
  cabecalhos?: Record<string, string>;
  /** Parâmetros de rota dinâmica (`/v1/usuarios/{id}`). */
  params?: Record<string, string>;
}

export interface RespostaDeTeste {
  status: number;
  corpo: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  cabecalhos: Headers;
}

/** Chama um Route Handler em processo e devolve status e corpo já lido. */
export async function chamar(
  manipulador: Manipulador,
  metodo: string,
  caminho: string,
  { cookie, corpo, origem, cabecalhos, params }: OpcoesDaChamada = {},
): Promise<RespostaDeTeste> {
  const req = new Request(`http://app.local${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(origem ? { Origin: origem } : {}),
      ...cabecalhos,
    },
    body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
  });
  const resposta = await (manipulador as (r: Request, c: unknown) => Promise<Response>)(req, {
    params: Promise.resolve(params ?? {}),
  });
  const texto = await resposta.text();
  return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null, cabecalhos: resposta.headers };
}

/** O valor `estoque_sessao=...` a mandar de volta, tirado do Set-Cookie do login. */
export function cookieDe(resposta: RespostaDeTeste): string {
  const setCookie = resposta.cabecalhos.get("set-cookie") ?? "";
  const m = /estoque_sessao=([^;]*)/.exec(setCookie);
  if (!m) throw new Error("A resposta não trouxe o cookie de sessão.");
  return `estoque_sessao=${m[1]}`;
}

/** Linhas de uma consulta avulsa (para conferir o que o banco guardou). */
export const lerNoBanco = consultar;
