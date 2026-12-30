import "server-only";

import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";
import { autenticar } from "@/lib/server/casos-de-uso/auth";
import { obterConfig } from "@/lib/server/config";
import { type Perfil, type UsuarioLogado, podeAtuarComo } from "@/lib/server/dominio/perfil";
import { acessoNegado, naoAutenticado } from "@/lib/server/erros/http";
import { tratar } from "@/lib/server/erros/tratar";
import { SESSAO_COOKIE, ehLeitura, exigirOrigemPermitida, lerCookie } from "@/lib/server/http/cliente";
import { depsDeAuth } from "./dependencias";

/**
 * lib/server/auth/rota.ts
 * Envoltório de TODO Route Handler (substitui o AuthGuard e o AtorInterceptor do Nest):
 *
 *  - `rota({ perfil }, handler)`: exige sessão válida e o perfil mínimo. Sem `perfil`, vale a
 *    regra padrão da develop: ler exige VISUALIZADOR e qualquer coisa que grava exige EDITOR.
 *    O perfil é lido do banco a cada requisição, então trocar de perfil ou inativar vale na hora.
 *    Uma escrita vinda de outra origem é recusada ANTES de olhar a sessão (403).
 *  - `rotaPublica(handler)`: sem login (o próprio login, a saúde).
 *
 * Os dois já embrulham `tratar` e rodam o handler com o usuário como ator da requisição.
 */

export interface ArgumentosDaRota<Contexto> {
  req: Request;
  usuario: UsuarioLogado;
  /** O token da sessão em uso (para trocar de senha sem derrubar a sessão atual). */
  token: string;
  contexto: Contexto;
}

export function rota<Contexto = unknown>(
  opcoes: { perfil?: Perfil },
  handler: (argumentos: ArgumentosDaRota<Contexto>) => Response | Promise<Response>,
): (req: Request, contexto: Contexto) => Promise<Response> {
  return tratar<Contexto>(async (req, contexto) => {
    exigirOrigemPermitida(req, obterConfig().origensPermitidas);

    const token = lerCookie(req.headers.get("cookie"), SESSAO_COOKIE);
    const usuario = token ? await autenticar(depsDeAuth(), token) : null;
    if (!token || !usuario) throw naoAutenticado();

    const minimo = opcoes.perfil ?? (ehLeitura(req.method) ? "VISUALIZADOR" : "EDITOR");
    if (!podeAtuarComo(usuario.perfil, minimo)) throw acessoNegado();

    return AtorDaRequisicao.executarComo(usuario, () => handler({ req, usuario, token, contexto }));
  });
}

export function rotaPublica<Contexto = unknown>(
  handler: (argumentos: { req: Request; contexto: Contexto }) => Response | Promise<Response>,
): (req: Request, contexto: Contexto) => Promise<Response> {
  return tratar<Contexto>((req, contexto) => handler({ req, contexto }));
}
