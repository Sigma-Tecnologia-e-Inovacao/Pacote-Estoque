import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Teste de CONTRATO entre o cliente gerado da develop (estoque-web/api/generated, o que as telas usam) e as rotas
 * nativas de app/v1. Duas partes:
 *  1. `fetchEmProcesso`: um `fetch` que, em vez de ir à rede, chama o Route Handler certo em processo (como os
 *     testes de integração) e registra cada resposta;
 *  2. `problemasDeContrato`: confere cada resposta registrada com o modelo que o cliente espera (campos
 *     obrigatórios presentes, `null` só onde o modelo aceita, objetos aninhados também).
 * O cliente gerado NÃO valida a resposta (só copia campos), então sem esta conferência um campo com nome
 * diferente chegaria às telas como `undefined`, sem erro nenhum.
 */

declare global {
  interface ImportMeta {
    glob(padrao: string, opcoes: { eager: true }): Record<string, Record<string, unknown>>;
  }
}

const modulosDeRota = import.meta.glob("/app/v1/**/route.ts", { eager: true });

interface Rota {
  segmentos: string[];
  modulo: Record<string, unknown>;
}

const rotas: Rota[] = Object.entries(modulosDeRota).map(([arquivo, modulo]) => ({
  segmentos: arquivo.replace(/^\/app\//, "").replace(/\/route\.ts$/, "").split("/"),
  modulo,
}));

/** Acha a rota pelos segmentos do caminho; segmento fixo vale mais que `[param]`. */
function acharRota(caminho: string): { rota: Rota; params: Record<string, string | string[]> } | null {
  const partes = caminho.replace(/^\//, "").split("/").map(decodeURIComponent);
  let melhor: { rota: Rota; params: Record<string, string | string[]>; pontos: number } | null = null;
  for (const rota of rotas) {
    const params: Record<string, string | string[]> = {};
    let pontos = 0;
    let ok = true;
    for (let i = 0; i < rota.segmentos.length && ok; i++) {
      const seg = rota.segmentos[i];
      const catchAll = /^\[\.\.\.(\w+)\]$/.exec(seg);
      if (catchAll) {
        params[catchAll[1]] = partes.slice(i);
        if (partes.length <= i) ok = false;
        pontos += 0.5;
        break;
      }
      const dinamico = /^\[(\w+)\]$/.exec(seg);
      if (dinamico) {
        if (partes[i] === undefined) ok = false;
        else params[dinamico[1]] = partes[i];
      } else if (seg === partes[i]) pontos += 2;
      else ok = false;
      if (i === rota.segmentos.length - 1 && partes.length !== rota.segmentos.length) ok = false;
    }
    if (ok && (!melhor || pontos > melhor.pontos)) melhor = { rota, params, pontos };
  }
  return melhor;
}

export interface RespostaRegistrada {
  metodo: string;
  caminho: string;
  status: number;
  corpo: unknown;
}

export interface EmProcesso {
  fetchApi: (url: string, init?: RequestInit) => Promise<Response>;
  registro: RespostaRegistrada[];
}

/** `cabecalhosFixos` (ex.: Cookie) entram em toda chamada, como o navegador mandaria. */
export function fetchEmProcesso(cabecalhosFixos: () => Record<string, string>): EmProcesso {
  const registro: RespostaRegistrada[] = [];
  const fetchApi = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const alvo = new URL(url);
    const achada = acharRota(alvo.pathname);
    if (!achada) return new Response(JSON.stringify({ error: "SEM_ROTA", message: `Sem rota nativa para ${alvo.pathname}` }), { status: 404 });
    const metodo = (init.method ?? "GET").toUpperCase();
    const manipulador = achada.rota.modulo[metodo] as ((r: Request, c: unknown) => Promise<Response>) | undefined;
    if (!manipulador) return new Response(JSON.stringify({ error: "METODO", message: `${metodo} não existe em ${alvo.pathname}` }), { status: 405 });
    const cabecalhos = new Headers(init.headers);
    for (const [k, v] of Object.entries(cabecalhosFixos())) cabecalhos.set(k, v);
    const req = new Request(alvo.toString(), { method: metodo, headers: cabecalhos, body: (init.body as BodyInit | null | undefined) ?? undefined });
    const resposta = await manipulador(req, { params: Promise.resolve(achada.params) });
    const texto = await resposta.clone().text();
    let corpo: unknown = null;
    try {
      corpo = texto ? JSON.parse(texto) : null;
    } catch {
      corpo = texto;
    }
    registro.push({ metodo, caminho: alvo.pathname, status: resposta.status, corpo });
    return resposta;
  };
  return { fetchApi, registro };
}

// ── modelos e operações do cliente gerado ───────────────────────────────────────────────────────

const PASTA = join(process.cwd(), "estoque-web", "api", "generated");

/** Os arquivos gerados podem vir com CRLF (checkout no Windows): as expressões abaixo assumem LF. */
const lerSemCr = (caminho: string): string => readFileSync(caminho, "utf8").split("\r").join("");

interface Propriedade {
  tipo: string;
  opcional: boolean;
}
const modelos = new Map<string, Map<string, Propriedade>>();

for (const arquivo of readdirSync(join(PASTA, "models"))) {
  if (!arquivo.endsWith(".ts") || arquivo === "index.ts") continue;
  const nome = arquivo.replace(/\.ts$/, "");
  const texto = lerSemCr(join(PASTA, "models", arquivo));
  const bloco = new RegExp(`export interface ${nome} \\{([\\s\\S]*?)\\n\\}`).exec(texto);
  if (!bloco) continue; // enum (const + type), não é objeto
  const props = new Map<string, Propriedade>();
  const semComentario = bloco[1].replace(/\/\*\*[\s\S]*?\*\//g, "");
  for (const m of semComentario.matchAll(/^\s*(\w+)(\?)?:\s*([^;]+);/gm)) props.set(m[1], { tipo: m[3].trim().replace(/\s+/g, " "), opcional: !!m[2] });
  modelos.set(nome, props);
}

interface Operacao {
  metodo: string;
  padrao: RegExp;
  caminhoDoCliente: string;
  /** Modelo da resposta e se é uma lista dele; `null` = sem corpo ou corpo livre. */
  modelo: { nome: string; lista: boolean } | null;
}
const operacoes: Operacao[] = [];

for (const arquivo of readdirSync(join(PASTA, "apis"))) {
  if (!arquivo.endsWith("Api.ts")) continue;
  const texto = lerSemCr(join(PASTA, "apis", arquivo));
  const blocos = texto.split(/\n {2}\/\*\*\n {3}\* Creates request options for /).slice(1);
  for (const b of blocos) {
    const caminho = /let urlPath = `([^`]+)`/.exec(b)?.[1];
    const metodo = /method: '(\w+)'/.exec(b)?.[1];
    if (!caminho || !metodo) continue;
    const raw = b.slice(b.search(/async \w+Raw\(/));
    const lista = /jsonValue\.map\(/.test(raw);
    const nome = /(\w+)FromJSON/.exec(raw)?.[1] ?? null;
    operacoes.push({
      metodo,
      caminhoDoCliente: caminho,
      padrao: new RegExp(`^${caminho.replace(/\{\w+\}/g, "[^/]+")}$`),
      modelo: nome && modelos.has(nome) ? { nome, lista } : null,
    });
  }
}

const baseDoTipo = (tipo: string): { nome: string; lista: boolean; aceitaNulo: boolean } => {
  const aceitaNulo = /\bnull\b/.test(tipo);
  const sem = tipo.replace(/\s*\|\s*null/g, "").replace(/null\s*\|\s*/g, "").trim();
  const lista = /^Array<(.+)>$/.exec(sem);
  return { nome: lista ? lista[1] : sem, lista: !!lista, aceitaNulo };
};

function conferir(valor: unknown, modelo: string, onde: string, problemas: string[]): void {
  const props = modelos.get(modelo);
  if (!props) return;
  if (valor === null || typeof valor !== "object" || Array.isArray(valor)) {
    problemas.push(`${onde}: esperava objeto ${modelo}, veio ${valor === null ? "null" : Array.isArray(valor) ? "lista" : typeof valor}`);
    return;
  }
  const objeto = valor as Record<string, unknown>;
  for (const [nome, prop] of props) {
    const presente = nome in objeto && objeto[nome] !== undefined;
    if (!presente) {
      if (!prop.opcional) problemas.push(`${onde}.${nome}: campo obrigatório de ${modelo} ausente`);
      continue;
    }
    const { nome: filho, lista, aceitaNulo } = baseDoTipo(prop.tipo);
    const v = objeto[nome];
    if (v === null) {
      if (!aceitaNulo && !prop.opcional) problemas.push(`${onde}.${nome}: veio null, mas ${modelo}.${nome} é ${prop.tipo}`);
      continue;
    }
    if (modelos.has(filho)) {
      if (lista) {
        if (!Array.isArray(v)) problemas.push(`${onde}.${nome}: esperava lista de ${filho}`);
        else v.forEach((e, i) => conferir(e, filho, `${onde}.${nome}[${i}]`, problemas));
      } else conferir(v, filho, `${onde}.${nome}`, problemas);
    } else if (lista && !Array.isArray(v)) problemas.push(`${onde}.${nome}: esperava lista`);
    else if (!lista && filho === "number" && typeof v !== "number") problemas.push(`${onde}.${nome}: esperava número, veio ${typeof v}`);
    else if (!lista && filho === "string" && typeof v !== "string") problemas.push(`${onde}.${nome}: esperava texto, veio ${typeof v}`);
    else if (!lista && filho === "boolean" && typeof v !== "boolean") problemas.push(`${onde}.${nome}: esperava booleano, veio ${typeof v}`);
  }
}

/** Confere as respostas de sucesso registradas com os modelos do cliente. Devolve a lista de problemas (vazia = tudo certo). */
export function problemasDeContrato(registro: readonly RespostaRegistrada[]): { problemas: string[]; conferidas: string[] } {
  const problemas: string[] = [];
  const conferidas = new Set<string>();
  for (const r of registro) {
    if (r.status < 200 || r.status >= 300) continue;
    // Entre vários padrões possíveis (/itens/saldos casa com /itens/{id}), vale o mais específico: o de menos {param}.
    const op = operacoes
      .filter((o) => o.metodo === r.metodo && o.padrao.test(r.caminho))
      .sort((x, y) => (x.caminhoDoCliente.match(/{/g)?.length ?? 0) - (y.caminhoDoCliente.match(/{/g)?.length ?? 0))[0];
    if (!op) {
      problemas.push(`${r.metodo} ${r.caminho}: o cliente gerado não tem essa operação`);
      continue;
    }
    if (!op.modelo) continue;
    conferidas.add(`${op.metodo} ${op.caminhoDoCliente} -> ${op.modelo.nome}${op.modelo.lista ? "[]" : ""}`);
    const onde = `${r.metodo} ${op.caminhoDoCliente}`;
    if (op.modelo.lista) {
      if (!Array.isArray(r.corpo)) problemas.push(`${onde}: esperava lista de ${op.modelo.nome}`);
      else r.corpo.forEach((e, i) => conferir(e, op.modelo!.nome, `${onde}[${i}]`, problemas));
    } else conferir(r.corpo, op.modelo.nome, onde, problemas);
  }
  return { problemas: [...new Set(problemas)], conferidas: [...conferidas] };
}
