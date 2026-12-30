import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RespostaRegistrada } from "./cliente-gerado";

/**
 * Confere as respostas das rotas nativas com o contrato do LABORATÓRIO (`lib/api/openapi.json`), o que o cliente tipado do navegador
 * conhece. O cliente do laboratório não valida a resposta (só a tipa): um campo com nome ou tipo diferente chegaria às telas como
 * `undefined`, sem erro. Aqui cada resposta de sucesso registrada é conferida com o esquema da operação: campos obrigatórios,
 * `null` só onde o esquema aceita, tipos, enums e objetos aninhados.
 */

interface Esquema {
  $ref?: string;
  type?: string;
  nullable?: boolean;
  enum?: unknown[];
  format?: string;
  properties?: Record<string, Esquema>;
  required?: string[];
  items?: Esquema;
  allOf?: Esquema[];
  oneOf?: Esquema[];
  anyOf?: Esquema[];
}

interface OpenApi {
  paths: Record<string, Record<string, { responses?: Record<string, { content?: Record<string, { schema?: Esquema }> }> }>>;
  components?: { schemas?: Record<string, Esquema> };
}

const contrato = JSON.parse(readFileSync(join(process.cwd(), "lib", "api", "openapi.json"), "utf8")) as OpenApi;

interface Operacao {
  metodo: string;
  caminho: string;
  padrao: RegExp;
  esquema: Esquema | null;
}

const operacoes: Operacao[] = Object.entries(contrato.paths).flatMap(([caminho, metodos]) =>
  Object.entries(metodos)
    .filter(([m]) => ["get", "post", "patch", "put", "delete"].includes(m))
    .map(([m, op]) => {
      const sucesso = Object.entries(op.responses ?? {}).find(([codigo]) => codigo.startsWith("2"))?.[1];
      return {
        metodo: m.toUpperCase(),
        caminho,
        padrao: new RegExp(`^${caminho.replace(/\{\w+\}/g, "[^/]+")}$`),
        esquema: sucesso?.content?.["application/json"]?.schema ?? null,
      };
    }),
);

const nomeDoRef = (ref: string) => ref.replace("#/components/schemas/", "");

/** Resolve `$ref` e junta `allOf`; o `nullable` do nó de fora vale. */
function resolver(esquema: Esquema): Esquema {
  let atual = esquema;
  if (atual.$ref) {
    const alvo = contrato.components?.schemas?.[nomeDoRef(atual.$ref)] ?? {};
    atual = { ...resolver(alvo), nullable: esquema.nullable ?? alvo.nullable };
  }
  if (atual.allOf?.length) {
    const partes = atual.allOf.map(resolver);
    atual = {
      ...atual,
      type: atual.type ?? partes.find((p) => p.type)?.type,
      properties: Object.assign({}, ...partes.map((p) => p.properties ?? {}), atual.properties),
      required: [...new Set([...(atual.required ?? []), ...partes.flatMap((p) => p.required ?? [])])],
      nullable: atual.nullable ?? partes.some((p) => p.nullable),
    };
  }
  return atual;
}

function conferir(valor: unknown, bruto: Esquema, onde: string, problemas: string[]): void {
  const esquema = resolver(bruto);
  if (valor === null) {
    if (!esquema.nullable) problemas.push(`${onde}: veio null, mas o contrato não aceita`);
    return;
  }
  if (esquema.oneOf || esquema.anyOf) return; // união: o contrato do laboratório quase não usa; não conferimos
  if (esquema.enum && !esquema.enum.includes(valor)) problemas.push(`${onde}: "${String(valor)}" não está no enum (${esquema.enum.join(", ")})`);
  switch (esquema.type) {
    case "object": {
      if (typeof valor !== "object" || Array.isArray(valor)) {
        problemas.push(`${onde}: esperava objeto`);
        return;
      }
      const objeto = valor as Record<string, unknown>;
      for (const nome of esquema.required ?? []) if (!(nome in objeto) || objeto[nome] === undefined) problemas.push(`${onde}.${nome}: campo obrigatório ausente`);
      for (const [nome, filho] of Object.entries(esquema.properties ?? {})) if (nome in objeto && objeto[nome] !== undefined) conferir(objeto[nome], filho, `${onde}.${nome}`, problemas);
      return;
    }
    case "array":
      if (!Array.isArray(valor)) problemas.push(`${onde}: esperava lista`);
      else if (esquema.items) valor.forEach((e, i) => conferir(e, esquema.items as Esquema, `${onde}[${i}]`, problemas));
      return;
    case "string":
      if (typeof valor !== "string") problemas.push(`${onde}: esperava texto, veio ${typeof valor}`);
      else if (esquema.format === "date-time" && Number.isNaN(Date.parse(valor))) problemas.push(`${onde}: data inválida "${valor}"`);
      return;
    case "integer":
      if (typeof valor !== "number" || !Number.isInteger(valor)) problemas.push(`${onde}: esperava inteiro, veio ${JSON.stringify(valor)}`);
      return;
    case "number":
      if (typeof valor !== "number") problemas.push(`${onde}: esperava número, veio ${typeof valor}`);
      return;
    case "boolean":
      if (typeof valor !== "boolean") problemas.push(`${onde}: esperava booleano, veio ${typeof valor}`);
      return;
    default:
  }
}

/** Confere as respostas de sucesso registradas com o contrato do laboratório. */
export function problemasDeContratoDoLaboratorio(registro: readonly RespostaRegistrada[]): { problemas: string[]; conferidas: string[]; semEsquema: string[] } {
  const problemas: string[] = [];
  const conferidas = new Set<string>();
  const semEsquema = new Set<string>();
  for (const r of registro) {
    if (r.status < 200 || r.status >= 300) continue;
    // Entre vários padrões possíveis (/itens/saldos casa com /itens/{id}), vale o mais específico.
    const op = operacoes
      .filter((o) => o.metodo === r.metodo && o.padrao.test(r.caminho))
      .sort((x, y) => (x.caminho.match(/\{/g)?.length ?? 0) - (y.caminho.match(/\{/g)?.length ?? 0))[0];
    if (!op) {
      problemas.push(`${r.metodo} ${r.caminho}: o contrato do laboratório não tem essa operação`);
      continue;
    }
    if (!op.esquema) {
      semEsquema.add(`${op.metodo} ${op.caminho}`);
      continue;
    }
    conferidas.add(`${op.metodo} ${op.caminho}`);
    conferir(r.corpo, op.esquema, `${op.metodo} ${op.caminho}`, problemas);
  }
  return { problemas: [...new Set(problemas)], conferidas: [...conferidas], semEsquema: [...semEsquema] };
}
