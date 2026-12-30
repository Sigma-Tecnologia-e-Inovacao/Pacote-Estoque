import { describe, expect, it } from "vitest";
import { hashDaSenha, motivoDeSenhaFraca, senhaConfere } from "./senha";
import { LimitadorDeLogin, JANELA_MS } from "./limitador";

describe("hash de senha", () => {
  it("guarda só um hash scrypt com sal, nunca a senha, e um hash diferente para a mesma senha", async () => {
    const a = await hashDaSenha("Segredo123");
    const b = await hashDaSenha("Segredo123");
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(a).not.toContain("Segredo123");
    expect(a).not.toBe(b);
    expect(await senhaConfere("Segredo123", a)).toBe(true);
    expect(await senhaConfere("segredo123", a)).toBe(false);
  });
  it("recusa um hash em formato desconhecido", async () => {
    expect(await senhaConfere("x", "texto-puro")).toBe(false);
    expect(await senhaConfere("x", "bcrypt$a$b$c$d$e")).toBe(false);
  });
});

describe("motivoDeSenhaFraca", () => {
  it("aceita senha com 8+ caracteres, letra e número", () => {
    expect(motivoDeSenhaFraca("Segredo123", "a@b.com")).toBeNull();
  });
  it("recusa curta, longa, sem letra, sem número e igual ao e-mail", () => {
    expect(motivoDeSenhaFraca("curta1", "a@b.com")).toMatch(/de 8 a 128/);
    expect(motivoDeSenhaFraca("a1".repeat(65), "a@b.com")).toMatch(/de 8 a 128/);
    expect(motivoDeSenhaFraca("12345678", "a@b.com")).toMatch(/letra e um número/);
    expect(motivoDeSenhaFraca("somenteletras", "a@b.com")).toMatch(/letra e um número/);
    expect(motivoDeSenhaFraca("ana1@empresa.com", "Ana1@Empresa.com")).toMatch(/igual ao seu e-mail/);
  });
});

describe("LimitadorDeLogin", () => {
  it("bloqueia na 5ª falha, por e-mail+IP, e libera depois da janela", () => {
    const l = new LimitadorDeLogin();
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) l.falhou("a@x.com", "ip", t0);
    expect(l.bloqueado("a@x.com", "ip", t0)).toBe(false);
    l.falhou("a@x.com", "ip", t0);
    expect(l.bloqueado("a@x.com", "ip", t0)).toBe(true);
    expect(l.bloqueado("A@X.COM", "ip", t0)).toBe(true); // sem diferenciar caixa
    expect(l.bloqueado("a@x.com", "outro-ip", t0)).toBe(false);
    expect(l.bloqueado("b@x.com", "ip", t0)).toBe(false);
    expect(l.segundosAteLiberar("a@x.com", "ip", t0)).toBe(JANELA_MS / 1000);
    expect(l.bloqueado("a@x.com", "ip", t0 + JANELA_MS + 1)).toBe(false);
  });
  it("limpar zera a contagem", () => {
    const l = new LimitadorDeLogin();
    for (let i = 0; i < 5; i++) l.falhou("a@x.com", "ip");
    l.limpar("a@x.com", "ip");
    expect(l.bloqueado("a@x.com", "ip")).toBe(false);
  });
});
