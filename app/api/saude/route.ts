/**
 * GET /api/saude: o processo está de pé. Não consulta banco nem API de propósito: é a
 * sonda de vida do chart e do HEALTHCHECK da imagem, e uma queda do Oracle não pode
 * reiniciar o pod em cascata. A checagem do banco está em /api/saude/banco.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
