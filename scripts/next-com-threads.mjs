#!/usr/bin/env node
/**
 * Inicia o Next (`dev` ou `start`) já com UV_THREADPOOL_SIZE definido.
 *
 * Por quê: cada chamada ao Oracle ocupa uma thread do libuv (padrão: 4) e o pool de conexões tem até 10.
 * Com só 4 threads, várias consultas ao mesmo tempo (a prévia da NF-e faz 4 em paralelo) podem travar a
 * aplicação inteira: a tela fica "carregando" para sempre. O Node lê UV_THREADPOOL_SIZE só quando sobe, então
 * não adianta defini-la depois, dentro do processo (por isso `lib/server/db/pool.ts` não resolve no desenvolvimento
 * nem no `npm start` local). Na imagem Docker o Dockerfile já define o valor.
 *
 * Uso (é o que `npm run dev` e `npm start` chamam; os argumentos seguem para o Next):
 *   node scripts/next-com-threads.mjs dev -p 3100
 *   node scripts/next-com-threads.mjs start
 *
 * Se UV_THREADPOOL_SIZE já estiver definida no ambiente, o valor dela é respeitado.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const POOL_MAX = 10; // teto de DB_ORACLE_POOL_MAX (lib/server/config.ts); o valor das threads precisa ser maior que ele
const requisitar = createRequire(import.meta.url);
const next = requisitar.resolve("next/dist/bin/next");

const [comando, ...resto] = process.argv.slice(2);
if (!comando) {
  console.error("Uso: node scripts/next-com-threads.mjs <dev|start|...> [opções do next]");
  process.exit(2);
}

const env = { ...process.env };
env.UV_THREADPOOL_SIZE ||= String(POOL_MAX + 6);
console.log(`[next] UV_THREADPOOL_SIZE=${env.UV_THREADPOOL_SIZE}`);

const filho = spawn(process.execPath, [next, comando, ...resto], { stdio: "inherit", env });
for (const sinal of ["SIGINT", "SIGTERM"]) process.on(sinal, () => filho.kill(sinal));
filho.on("exit", (codigo, sinal) => process.exit(codigo ?? (sinal ? 1 : 0)));
