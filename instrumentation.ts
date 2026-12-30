/**
 * instrumentation.ts
 * Roda uma vez quando o servidor SOBE (não no build). Valida a configuração para a
 * aplicação falhar logo, com mensagem clara, em vez de na primeira requisição.
 * Só os nomes das variáveis com problema vão para o log, nunca os valores.
 * Sem o process.exit o Next só registra "Failed to prepare server" e continua de pé,
 * respondendo erro; encerrar faz o orquestrador ver a falha na hora.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { obterConfig } = await import("@/lib/server/config");
  try {
    obterConfig();
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : "Configuração inválida.");
    process.exit(1);
  }
}
