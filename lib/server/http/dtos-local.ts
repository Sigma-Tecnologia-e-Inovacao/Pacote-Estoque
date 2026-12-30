import type { NoDeLocal, VisaoDeLocal } from "@/lib/server/dominio/local-arvore";
import type { TipoDeLocalComUsos } from "@/lib/server/repositorios/locais";

/**
 * Respostas da árvore de locais (contrato em `lib/api/openapi.json`, `LocalizacaoResponseDto`):
 * os campos de hoje (`id`, `nome`, `ativo`, `usos`) não mudam; os novos vêm em seguida.
 */

export const dtoDeLocal = (l: VisaoDeLocal) => ({
  id: l.id,
  nome: l.nome,
  ativo: l.ativo,
  usos: l.usos,
  codigo: l.codigo,
  descricao: l.descricao,
  sistema: l.sistema,
  paiId: l.paiId,
  tipoId: l.localTipoId,
  tipoNome: l.tipoNome,
  caminho: l.caminho,
  temFilhosAtivos: l.temFilhosAtivos,
});

export type DtoDeNoDeLocal = ReturnType<typeof dtoDeLocal> & { filhos: DtoDeNoDeLocal[] };

export const dtoDeNoDeLocal = (n: NoDeLocal): DtoDeNoDeLocal => ({ ...dtoDeLocal(n), filhos: n.filhos.map(dtoDeNoDeLocal) });

export const dtoDeTipoDeLocal = (t: TipoDeLocalComUsos) => ({
  id: t.id,
  nome: t.nome,
  sigla: t.sigla,
  ativo: t.ativo,
  usos: t.usos,
});
