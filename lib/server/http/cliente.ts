import { ErroHttp } from "@/lib/server/erros/http";

/**
 * Pedaços HTTP da identificação do cliente: cookie de sessão, endereço IP e Origin. Funções puras
 * (a configuração entra por parâmetro), para os testes não precisarem do ambiente.
 */

/** Nome do cookie de sessão (HttpOnly: a página nunca vê o valor). */
export const SESSAO_COOKIE = "estoque_sessao";

/** Lê UM cookie do cabeçalho `Cookie` (sem precisar de biblioteca). */
export function lerCookie(cabecalho: string | null | undefined, nome: string): string | undefined {
  for (const parte of (cabecalho ?? "").split(";")) {
    const indice = parte.indexOf("=");
    if (indice > 0 && parte.slice(0, indice).trim() === nome) {
      try {
        return decodeURIComponent(parte.slice(indice + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export interface OpcoesDoCookie {
  seguro: boolean;
}

/** O `Set-Cookie` que abre a sessão: HttpOnly, SameSite=Lax, Secure em produção. */
export function cookieDeSessao(token: string, horas: number, { seguro }: OpcoesDoCookie): string {
  return [
    `${SESSAO_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${Math.round(horas * 3600)}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(seguro ? ["Secure"] : []),
  ].join("; ");
}

/** O `Set-Cookie` que apaga o cookie de sessão. */
export function cookieDeSaida({ seguro }: OpcoesDoCookie): string {
  return [
    `${SESSAO_COOKIE}=`,
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "HttpOnly",
    "SameSite=Lax",
    ...(seguro ? ["Secure"] : []),
  ].join("; ");
}

/**
 * Endereço do cliente para o freio de login. Atrás do Kong, `X-Forwarded-For` é a lista
 * "o que o cliente mandou, ..., o que cada proxy acrescentou"; só os `confiaveis` últimos itens
 * vieram de proxy nosso, então o cliente real é o N-ésimo contado da DIREITA. Os itens da esquerda
 * o cliente pode forjar, e por isso nunca contam. Com `confiaveis` = 0 nenhum cabeçalho é aceito
 * e todos viram o mesmo endereço (o freio passa a valer por e-mail apenas).
 */
export function ipDoCliente(cabecalhos: Headers, confiaveis: number): string {
  if (confiaveis <= 0) return "desconhecido";
  const itens = (cabecalhos.get("x-forwarded-for") ?? "")
    .split(",")
    .map((i) => i.trim())
    .filter(Boolean);
  if (itens.length === 0) return cabecalhos.get("x-real-ip")?.trim() || "desconhecido";
  return itens[Math.max(0, itens.length - confiaveis)];
}

const METODOS_SEGUROS = ["GET", "HEAD", "OPTIONS"];

export const ehLeitura = (metodo: string): boolean => METODOS_SEGUROS.includes(metodo.toUpperCase());

/**
 * Defesa em profundidade contra requisição de outro site que leva o cookie: uma escrita vinda de
 * uma página de OUTRA origem é recusada (403). Sem cabeçalho Origin (cliente que não é navegador)
 * a requisição segue: quem manda é o cookie de sessão.
 */
export function exigirOrigemPermitida(req: Request, permitidas: readonly string[]): void {
  if (ehLeitura(req.method)) return;
  const origem = req.headers.get("origin");
  if (origem && !permitidas.includes(origem)) {
    throw new ErroHttp(403, { error: "ORIGEM_NAO_PERMITIDA", message: "Origem não permitida." });
  }
}
