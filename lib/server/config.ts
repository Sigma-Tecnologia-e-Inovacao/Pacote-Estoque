import "server-only";

import { z } from "zod";

/**
 * lib/server/config.ts
 * Configuração do servidor, lida e validada EM EXECUÇÃO (nunca no build): nada aqui
 * pode ser trocado por constante em tempo de compilação. A função pura
 * `lerConfig(env)` não toca em `process.env` (testável); `obterConfig()` guarda o
 * resultado do processo. A falta de variável derruba a subida (ver instrumentation.ts)
 * com a lista dos NOMES com problema, nunca com valores.
 */

const MB = 1024 * 1024;

/** Texto vazio na variável vale como "não definida". */
const vazioParaIndefinido = (valor: unknown) =>
  typeof valor === "string" && valor.trim() === "" ? undefined : valor;

const texto = (nome: string) =>
  z.preprocess(
    vazioParaIndefinido,
    z.string({ required_error: `${nome} é obrigatória.` }).trim().min(1, `${nome} é obrigatória.`),
  );

const inteiroPositivo = (nome: string, padrao: number) =>
  z.preprocess(
    vazioParaIndefinido,
    z.coerce
      .number({ invalid_type_error: `${nome} deve ser um número inteiro positivo.` })
      .int(`${nome} deve ser um número inteiro positivo.`)
      .positive(`${nome} deve ser um número inteiro positivo.`)
      .default(padrao),
  );

/** Nome de schema Oracle sem aspas: validado porque entra em ALTER SESSION SET CURRENT_SCHEMA. */
const SCHEMA_ORACLE = /^[A-Za-z][A-Za-z0-9_$#]{0,127}$/;

const esquema = z.object({
  DB_ORACLE_HOST: texto("DB_ORACLE_HOST"),
  DB_ORACLE_PORT: inteiroPositivo("DB_ORACLE_PORT", 1521),
  DB_ORACLE_SERVICE: texto("DB_ORACLE_SERVICE"),
  DB_ORACLE_USER: texto("DB_ORACLE_USER"),
  DB_ORACLE_PASSWORD: texto("DB_ORACLE_PASSWORD"),
  /** Pasta do Instant Client (modo thick). Sem ela o driver roda em modo thin. */
  DB_ORACLE_CLIENT_LIB: z.preprocess(vazioParaIndefinido, z.string().trim().optional()),
  /** Schema dono dos objetos (INOVA): o usuário de aplicação NÃO é o dono. */
  DB_ORACLE_SCHEMA: texto("DB_ORACLE_SCHEMA").pipe(
    z.string().regex(SCHEMA_ORACLE, "DB_ORACLE_SCHEMA deve ser um nome de schema Oracle válido."),
  ),
  /**
   * Maior número de conexões do pool. Precisa caber no SESSIONS_PER_USER do perfil do usuário no Oracle
   * (sobrando uma para scripts como criar-admin); acima disso as requisições dão ORA-02391. O teto de 10
   * mantém a folga das threads do libuv (UV_THREADPOOL_SIZE=16 na imagem).
   */
  DB_ORACLE_POOL_MAX: z.preprocess(
    vazioParaIndefinido,
    z.coerce
      .number({ invalid_type_error: "DB_ORACLE_POOL_MAX deve ser um número inteiro de 1 a 10." })
      .int("DB_ORACLE_POOL_MAX deve ser um número inteiro de 1 a 10.")
      .min(1, "DB_ORACLE_POOL_MAX deve ser um número inteiro de 1 a 10.")
      .max(10, "DB_ORACLE_POOL_MAX deve ser um número inteiro de 1 a 10.")
      .default(10),
  ),
  UPLOADS_DIR: z.preprocess(vazioParaIndefinido, z.string().trim().default("uploads")),
  URL_PUBLICA_BASE: texto("URL_PUBLICA_BASE").pipe(
    z
      .string()
      .url("URL_PUBLICA_BASE deve ser uma URL completa (https://...).")
      .refine((u) => /^https?:\/\//i.test(u), "URL_PUBLICA_BASE deve começar com http:// ou https://.")
      .transform((u) => u.replace(/\/+$/, "")),
  ),
  /** Maior corpo JSON aceito, em MB (o XML da NF-e viaja dentro do JSON). */
  CORPO_JSON_LIMITE_MB: inteiroPositivo("CORPO_JSON_LIMITE_MB", 2),
  /** Duração absoluta da sessão, em horas (não renova com o uso): 8 = um dia de trabalho. */
  SESSAO_HORAS: inteiroPositivo("SESSAO_HORAS", 8),
  /** Cookie só por HTTPS. Padrão: ligado em produção, desligado em desenvolvimento (http puro). */
  COOKIE_SECURE: z.preprocess(
    vazioParaIndefinido,
    z
      .enum(["true", "false"], { errorMap: () => ({ message: "COOKIE_SECURE deve ser true ou false." }) })
      .optional(),
  ),
  /** Quantos proxies confiáveis (Kong) há na frente: o IP do cliente é o N-ésimo de X-Forwarded-For, da direita. 0 = não confia em cabeçalho. */
  TRUST_PROXY: z.preprocess(
    vazioParaIndefinido,
    z.coerce
      .number({ invalid_type_error: "TRUST_PROXY deve ser um número inteiro de 0 a 5." })
      .int("TRUST_PROXY deve ser um número inteiro de 0 a 5.")
      .min(0, "TRUST_PROXY deve ser um número inteiro de 0 a 5.")
      .max(5, "TRUST_PROXY deve ser um número inteiro de 0 a 5.")
      .default(1),
  ),
  /** Origens extras (além de URL_PUBLICA_BASE) aceitas em requisição que grava, separadas por vírgula. */
  ORIGENS_PERMITIDAS: z.preprocess(
    vazioParaIndefinido,
    z
      .string()
      .default("")
      .transform((lista) =>
        lista
          .split(",")
          .map((o) => o.trim().replace(/\/+$/, ""))
          .filter(Boolean),
      ),
  ),
  /** Limites de arquivo enviado, em MB (a pasta é UPLOADS_DIR). Vídeo e apresentação vão em streaming para o disco. */
  MAX_IMAGEM_MB: inteiroPositivo("MAX_IMAGEM_MB", 5),
  MAX_MANUAL_MB: inteiroPositivo("MAX_MANUAL_MB", 20),
  MAX_VIDEO_MB: inteiroPositivo("MAX_VIDEO_MB", 800),
  MAX_APRESENTACAO_MB: inteiroPositivo("MAX_APRESENTACAO_MB", 800),
  MAX_MODELO3D_MB: inteiroPositivo("MAX_MODELO3D_MB", 200),
  /** Otimização Draco do GLB, num worker thread: quantas ao mesmo tempo, memória do worker (MB) e tempo máximo (s). */
  MODELO3D_OTIMIZACAO_CONCORRENCIA: inteiroPositivo("MODELO3D_OTIMIZACAO_CONCORRENCIA", 1),
  MODELO3D_WORKER_MEMORIA_MB: inteiroPositivo("MODELO3D_WORKER_MEMORIA_MB", 2048),
  MODELO3D_OTIMIZACAO_TIMEOUT_S: inteiroPositivo("MODELO3D_OTIMIZACAO_TIMEOUT_S", 120),
  /** Canal ao vivo das TVs: validade do play guardado (min), intervalo do ping do SSE (s), conexões por sala e casts por minuto por endereço. */
  TV_PLAY_VALIDADE_MIN: inteiroPositivo("TV_PLAY_VALIDADE_MIN", 30),
  TV_CANAL_PING_S: inteiroPositivo("TV_CANAL_PING_S", 20),
  TV_CANAL_MAX_CONEXOES: inteiroPositivo("TV_CANAL_MAX_CONEXOES", 50),
  CAST_LIMITE_POR_MINUTO: inteiroPositivo("CAST_LIMITE_POR_MINUTO", 10),
  NFE_XML_LIMITE_KB: inteiroPositivo("NFE_XML_LIMITE_KB", 1024),
  NFE_LINHAS_LIMITE: inteiroPositivo("NFE_LINHAS_LIMITE", 500),
  /** CNPJs da empresa, só dígitos, separados por vírgula. Vazio = destinatário não é conferido. */
  NFE_CNPJS_EMPRESA: z.preprocess(
    vazioParaIndefinido,
    z
      .string()
      .default("")
      .transform((lista) =>
        lista
          .split(",")
          .map((c) => c.replace(/\D/g, ""))
          .filter(Boolean),
      ),
  ),
});

export interface Config {
  db: {
    host: string;
    port: number;
    service: string;
    user: string;
    password: string;
    clientLib?: string;
    schema: string;
    /** Maior número de conexões do pool. */
    poolMax: number;
  };
  /** Maior corpo JSON aceito, em bytes. */
  corpoJsonLimiteBytes: number;
  uploadsDir: string;
  /** Canal ao vivo das TVs (SSE) e cast público. */
  tv: { playValidadeMs: number; canalPingMs: number; canalMaxConexoes: number; castLimitePorMinuto: number };
  /** Limites da otimização do GLB (worker thread). */
  otimizacaoDeGlb: { concorrencia: number; memoriaMb: number; timeoutMs: number };
  /** Maior tamanho aceito por tipo de arquivo enviado, em bytes. */
  limitesDeArquivo: { imagem: number; manual: number; video: number; apresentacao: number; modelo3d: number };
  sessaoHoras: number;
  cookieSeguro: boolean;
  /** Número de proxies confiáveis na frente (0 = nenhum). */
  trustProxy: number;
  /** Origens aceitas em requisição que grava: URL_PUBLICA_BASE e as de ORIGENS_PERMITIDAS. */
  origensPermitidas: string[];
  urlPublicaBase: string;
  nfe: { xmlLimiteKb: number; linhasLimite: number; cnpjsEmpresa: string[] };
}

/** Erro de configuração: a mensagem lista só nomes de variáveis e o motivo, nunca valores. */
export class ErroDeConfiguracao extends Error {
  constructor(readonly problemas: string[]) {
    super(`Configuração inválida:\n- ${problemas.join("\n- ")}`);
    this.name = "ErroDeConfiguracao";
  }
}

export function lerConfig(env: Record<string, string | undefined>): Config {
  const resultado = esquema.safeParse(env);
  if (!resultado.success) {
    const problemas = [
      ...new Set(
        resultado.error.issues.map((i) =>
          i.path.length > 0 ? `${String(i.path[0])}: ${i.message}` : i.message,
        ),
      ),
    ];
    throw new ErroDeConfiguracao(problemas);
  }
  const v = resultado.data;
  return {
    db: {
      host: v.DB_ORACLE_HOST,
      port: v.DB_ORACLE_PORT,
      service: v.DB_ORACLE_SERVICE,
      user: v.DB_ORACLE_USER,
      password: v.DB_ORACLE_PASSWORD,
      clientLib: v.DB_ORACLE_CLIENT_LIB,
      schema: v.DB_ORACLE_SCHEMA,
      poolMax: v.DB_ORACLE_POOL_MAX,
    },
    corpoJsonLimiteBytes: v.CORPO_JSON_LIMITE_MB * 1024 * 1024,
    uploadsDir: v.UPLOADS_DIR,
    tv: {
      playValidadeMs: v.TV_PLAY_VALIDADE_MIN * 60 * 1000,
      canalPingMs: v.TV_CANAL_PING_S * 1000,
      canalMaxConexoes: v.TV_CANAL_MAX_CONEXOES,
      castLimitePorMinuto: v.CAST_LIMITE_POR_MINUTO,
    },
    otimizacaoDeGlb: {
      concorrencia: v.MODELO3D_OTIMIZACAO_CONCORRENCIA,
      memoriaMb: v.MODELO3D_WORKER_MEMORIA_MB,
      timeoutMs: v.MODELO3D_OTIMIZACAO_TIMEOUT_S * 1000,
    },
    limitesDeArquivo: {
      imagem: v.MAX_IMAGEM_MB * MB,
      manual: v.MAX_MANUAL_MB * MB,
      video: v.MAX_VIDEO_MB * MB,
      apresentacao: v.MAX_APRESENTACAO_MB * MB,
      modelo3d: v.MAX_MODELO3D_MB * MB,
    },
    sessaoHoras: v.SESSAO_HORAS,
    cookieSeguro: v.COOKIE_SECURE ? v.COOKIE_SECURE === "true" : env.NODE_ENV === "production",
    trustProxy: v.TRUST_PROXY,
    origensPermitidas: [new URL(v.URL_PUBLICA_BASE).origin, ...v.ORIGENS_PERMITIDAS],
    urlPublicaBase: v.URL_PUBLICA_BASE,
    nfe: {
      xmlLimiteKb: v.NFE_XML_LIMITE_KB,
      linhasLimite: v.NFE_LINHAS_LIMITE,
      cnpjsEmpresa: v.NFE_CNPJS_EMPRESA,
    },
  };
}

let guardada: Config | undefined;

/** Configuração do processo, lida de `process.env` na primeira chamada (em execução). */
export function obterConfig(): Config {
  guardada ??= lerConfig(process.env);
  return guardada;
}
