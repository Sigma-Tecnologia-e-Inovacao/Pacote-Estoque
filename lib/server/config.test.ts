import { describe, expect, it } from "vitest";
import { ErroDeConfiguracao, lerConfig } from "@/lib/server/config";

const base = {
  DB_ORACLE_HOST: "banco.exemplo",
  DB_ORACLE_SERVICE: "servico",
  DB_ORACLE_USER: "usuario_app",
  DB_ORACLE_PASSWORD: "senha-de-teste",
  DB_ORACLE_SCHEMA: "INOVA",
  URL_PUBLICA_BASE: "https://lab.exemplo.com.br/",
};

describe("lerConfig", () => {
  it("aplica os padrões e normaliza a URL pública (sem barra final)", () => {
    const c = lerConfig(base);
    expect(c.db.port).toBe(1521);
    expect(c.uploadsDir).toBe("uploads");
    expect(c.limitesDeArquivo).toEqual({ imagem: 5 * 1024 * 1024, manual: 20 * 1024 * 1024, video: 800 * 1024 * 1024, apresentacao: 800 * 1024 * 1024, modelo3d: 200 * 1024 * 1024 });
    expect(c.corpoJsonLimiteBytes).toBe(2 * 1024 * 1024);
    expect(c.urlPublicaBase).toBe("https://lab.exemplo.com.br");
    expect(c.nfe).toEqual({ xmlLimiteKb: 1024, linhasLimite: 500, cnpjsEmpresa: [] });
    expect(c.db.clientLib).toBeUndefined();
    expect(c.db.poolMax).toBe(10);
  });

  it("aceita DB_ORACLE_POOL_MAX de 1 a 10 (cabe no SESSIONS_PER_USER do usuário)", () => {
    expect(lerConfig({ ...base, DB_ORACLE_POOL_MAX: "5" }).db.poolMax).toBe(5);
    expect(() => lerConfig({ ...base, DB_ORACLE_POOL_MAX: "0" })).toThrow(/DB_ORACLE_POOL_MAX/);
    expect(() => lerConfig({ ...base, DB_ORACLE_POOL_MAX: "11" })).toThrow(/DB_ORACLE_POOL_MAX/);
    expect(() => lerConfig({ ...base, DB_ORACLE_POOL_MAX: "2.5" })).toThrow(/DB_ORACLE_POOL_MAX/);
  });

  it("lê CNPJs só com dígitos e valores numéricos", () => {
    const c = lerConfig({
      ...base,
      NFE_CNPJS_EMPRESA: "00.000.000/0001-00, 11.111.111/0001-11",
      NFE_XML_LIMITE_KB: "2048",
      DB_ORACLE_PORT: "1522",
      DB_ORACLE_CLIENT_LIB: "/opt/oracle/x",
    });
    expect(c.nfe.cnpjsEmpresa).toEqual(["00000000000100", "11111111000111"]);
    expect(c.nfe.xmlLimiteKb).toBe(2048);
    expect(c.db.port).toBe(1522);
    expect(c.db.clientLib).toBe("/opt/oracle/x");
  });

  it("trata texto vazio como variável não definida", () => {
    expect(() => lerConfig({ ...base, DB_ORACLE_HOST: "  " })).toThrow(/DB_ORACLE_HOST/);
    expect(lerConfig({ ...base, UPLOADS_DIR: "" }).uploadsDir).toBe("uploads");
  });

  it("lista os NOMES das variáveis que faltam", () => {
    try {
      lerConfig({});
      throw new Error("deveria falhar");
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroDeConfiguracao);
      const mensagem = (erro as Error).message;
      for (const nome of [
        "DB_ORACLE_HOST",
        "DB_ORACLE_SERVICE",
        "DB_ORACLE_USER",
        "DB_ORACLE_PASSWORD",
        "DB_ORACLE_SCHEMA",
        "URL_PUBLICA_BASE",
      ]) {
        expect(mensagem).toContain(nome);
      }
    }
  });

  it("nunca coloca valores (nem senha) na mensagem de erro", () => {
    try {
      lerConfig({ ...base, URL_PUBLICA_BASE: "isto-nao-e-url", DB_ORACLE_PASSWORD: "segredo-123" });
      throw new Error("deveria falhar");
    } catch (erro) {
      const mensagem = (erro as Error).message;
      expect(mensagem).toContain("URL_PUBLICA_BASE");
      expect(mensagem).not.toContain("segredo-123");
      expect(mensagem).not.toContain("isto-nao-e-url");
    }
  });

  it("recusa URL pública sem http(s) e schema que não é nome de schema", () => {
    expect(() => lerConfig({ ...base, URL_PUBLICA_BASE: "ftp://x.com" })).toThrow(/URL_PUBLICA_BASE/);
    expect(() => lerConfig({ ...base, DB_ORACLE_SCHEMA: "INOVA; DROP USER x" })).toThrow(/DB_ORACLE_SCHEMA/);
    expect(() => lerConfig({ ...base, NFE_LINHAS_LIMITE: "-3" })).toThrow(/NFE_LINHAS_LIMITE/);
  });
});
