import { rota } from "@/lib/server/auth/rota";
import { fimExclusivoDoPeriodo } from "@/lib/server/dominio/periodo";
import { listarEventosDeAuditoria } from "@/lib/server/repositorios/auditoria";
import { esquemaDeListaDeAuditoria } from "@/lib/server/validacao/auditoria";
import { queryComoObjeto, validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /v1/auditoria: log de atividades (só admin): quem fez o quê e quando, mais recentes primeiro.
 * Só lê: não existe rota para criar, alterar ou apagar registro (eles nascem nos casos de uso que
 * fazem as coisas registradas, e o banco recusa UPDATE e DELETE).
 */
export const GET = rota({ perfil: "ADMIN" }, async ({ req }) => {
  const q = validar(esquemaDeListaDeAuditoria, queryComoObjeto(req.url));
  const pagina = await listarEventosDeAuditoria(
    {
      de: q.de ? new Date(q.de) : undefined,
      // `ate` é inclusivo para o usuário; o repositório recebe o limite exclusivo.
      ate: q.ate ? fimExclusivoDoPeriodo(q.ate) : undefined,
      usuarioId: q.usuarioId,
      acao: q.acao,
      entidade: q.entidade,
      busca: q.busca,
    },
    { page: q.page, pageSize: q.pageSize },
  );
  return Response.json(pagina, { headers: { "Cache-Control": "no-store" } });
});
