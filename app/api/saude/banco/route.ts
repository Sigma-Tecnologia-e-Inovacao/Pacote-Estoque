import { verificarBanco } from "@/lib/server/db/pool";

/**
 * GET /api/saude/banco: prontidão com o Oracle (`SELECT 1 FROM DUAL`). Resposta sem
 * detalhes para o público (só ok ou indisponível); o motivo vai para o log (stdout),
 * sem credencial.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const cabecalhos = { "Cache-Control": "no-store" };
  try {
    await verificarBanco();
    return Response.json({ status: "ok" }, { headers: cabecalhos });
  } catch (erro) {
    const codigo = erro instanceof Error ? erro.message.split(":")[0].slice(0, 40) : "erro";
    console.error(JSON.stringify({ nivel: "erro", msg: "saude/banco falhou", codigo }));
    return Response.json({ status: "indisponivel" }, { status: 503, headers: cabecalhos });
  }
}
