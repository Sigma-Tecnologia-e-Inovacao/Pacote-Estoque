import type { ProjetoVinculado } from "@/lib/server/auditoria/item";

/** Falhas do repositório de itens que o caso de uso transforma em resposta HTTP (sem tipo de driver). */

export class ItemJaVinculadoError extends Error {
  constructor(readonly codigo: string) {
    super("Item já vinculado a este projeto");
    this.name = "ItemJaVinculadoError";
  }
}

/** O local pedido para o item não serve (não existe, é ambíguo, inativo, de sistema ou tem locais dentro). */
export class LocalizacaoDoItemInvalidaError extends Error {
  constructor(
    readonly codigo: "LOCALIZACAO_INVALIDA" | "LOCALIZACAO_INEXISTENTE" | "LOCALIZACAO_AMBIGUA",
    readonly mensagem: string,
  ) {
    super(mensagem);
    this.name = "LocalizacaoDoItemInvalidaError";
  }
}

export class ItemInexistenteError extends Error {
  constructor(readonly itemId: number) {
    super("Item não encontrado");
    this.name = "ItemInexistenteError";
  }
}

export class ItemNaoVinculadoError extends Error {
  constructor() {
    super("Item não vinculado a este projeto");
    this.name = "ItemNaoVinculadoError";
  }
}

/** O item ainda tem quantidade num projeto que se quer desvincular. */
export class QuantidadeNoProjetoError extends Error {
  constructor(
    readonly quantidade: number,
    readonly unidade: string,
    readonly projetoCodigo?: string,
  ) {
    super("Item com quantidade no projeto");
    this.name = "QuantidadeNoProjetoError";
  }
}

/** A exclusão do item é bloqueada por projeto (o do item, ou um projeto ainda ativo das movimentações). */
export class ItemVinculadoAProjetoError extends Error {
  constructor(readonly projetos: ProjetoVinculado[]) {
    super("Item vinculado a projeto");
    this.name = "ItemVinculadoAProjetoError";
  }
}
