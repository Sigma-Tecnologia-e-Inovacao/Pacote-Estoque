import { describe, expect, it } from "vitest";
import { senhaConfere } from "@/lib/server/auth/senha";
import { hashDaSenha } from "./criar-admin.mjs";

describe("scripts/criar-admin.mjs", () => {
  it("gera um hash que a aplicação (lib/server/auth/senha.ts) confere, e só esse", async () => {
    const hash: string = await hashDaSenha("SenhaDoAdmin1");
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(await senhaConfere("SenhaDoAdmin1", hash)).toBe(true);
    expect(await senhaConfere("outraSenha1", hash)).toBe(false);
    expect(hash).not.toContain("SenhaDoAdmin1");
  });
});
