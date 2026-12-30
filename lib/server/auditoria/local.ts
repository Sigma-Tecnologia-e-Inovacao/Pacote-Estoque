import type { VisaoDeLocal } from "@/lib/server/dominio/local-arvore";
import type { TipoDeLocalComUsos } from "@/lib/server/repositorios/locais";
import { eventoDeCriacaoDeCadastro, eventoDeEdicaoDeCadastro, eventoDeExclusaoDeCadastro } from "./cadastro";
import type { NovoEventoAuditoria } from "./evento";

/**
 * Eventos do log para a árvore de locais (entidade `localizacao`, a mesma do cadastro antigo, para o
 * histórico continuar junto) e para os tipos de local (`local_tipo`). Mover e inativar são EDICAO:
 * o resumo diz o pai anterior e o novo (pelo caminho) ou o ativo de/para.
 */

/** Os campos de um local que o log compara, com seus rótulos (na ordem do resumo). */
const CAMPOS_LOCAL: Record<string, string> = {
  nome: "Nome",
  descricao: "Descrição",
  tipo: "Tipo",
  pai: "Local pai",
  ativo: "Ativo",
};

const CAMPOS_TIPO: Record<string, string> = {
  nome: "Nome",
  sigla: "Sigla",
  ativo: "Ativo",
};

/** O local e o caminho do pai dele (null na raiz), como o log os compara. */
export interface LocalNoLog {
  local: VisaoDeLocal;
  pai: string | null;
}

const rotuloDoLocal = (l: VisaoDeLocal) => `${l.codigo} — ${l.nome}`;

const resumoDoLocal = ({ local, pai }: LocalNoLog) => ({
  nome: local.nome,
  descricao: local.descricao,
  tipo: local.tipoNome,
  pai,
  ativo: local.ativo,
});

export function eventoDeCriacaoDeLocal(local: VisaoDeLocal, pai: string | null): NovoEventoAuditoria {
  return eventoDeCriacaoDeCadastro("localizacao", local.id, rotuloDoLocal(local), {
    codigo: local.codigo,
    nome: local.nome,
    pai,
    tipo: local.tipoNome,
    descricao: local.descricao,
  });
}

/** Renomear, trocar descrição ou tipo, mover e inativar/reativar. `null` quando nada mudou. */
export function eventoDeEdicaoDeLocal(antes: LocalNoLog, depois: LocalNoLog): NovoEventoAuditoria | null {
  return eventoDeEdicaoDeCadastro(
    "localizacao",
    depois.local.id,
    rotuloDoLocal(depois.local),
    resumoDoLocal(antes),
    resumoDoLocal(depois),
    CAMPOS_LOCAL,
  );
}

export function eventoDeExclusaoDeLocal(local: VisaoDeLocal): NovoEventoAuditoria {
  return eventoDeExclusaoDeCadastro("localizacao", local.id, rotuloDoLocal(local));
}

const resumoDoTipo = (t: TipoDeLocalComUsos) => ({ nome: t.nome, sigla: t.sigla, ativo: t.ativo });

export function eventoDeCriacaoDeTipoDeLocal(tipo: TipoDeLocalComUsos): NovoEventoAuditoria {
  return eventoDeCriacaoDeCadastro("local_tipo", tipo.id, tipo.nome, resumoDoTipo(tipo));
}

export function eventoDeEdicaoDeTipoDeLocal(antes: TipoDeLocalComUsos, depois: TipoDeLocalComUsos): NovoEventoAuditoria | null {
  return eventoDeEdicaoDeCadastro("local_tipo", depois.id, depois.nome, resumoDoTipo(antes), resumoDoTipo(depois), CAMPOS_TIPO);
}
