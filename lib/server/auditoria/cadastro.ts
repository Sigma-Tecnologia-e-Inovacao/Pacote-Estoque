import {
  EntidadeLog,
  mudancasDeCampos,
  NovoEventoAuditoria,
  resumoDeMudancas,
} from './evento';

/** The cadastros (everything but the item) the log describes the same way. */
export type CadastroLog = Exclude<EntidadeLog, 'item' | 'nota_fiscal' | 'equipamento' | 'tv' | 'video_demo' | 'apresentacao'>;

/** How each cadastro reads in a sentence ("Categoria cadastrada", "Projeto cadastrado"). */
const CADASTRO: Record<CadastroLog, { nome: string; feminino: boolean }> = {
  categoria: { nome: 'Categoria', feminino: true },
  fabricante: { nome: 'Fornecedor', feminino: false },
  localizacao: { nome: 'Localização', feminino: true },
  local_tipo: { nome: 'Tipo de local', feminino: false },
  unidade: { nome: 'Unidade', feminino: true },
  projeto: { nome: 'Projeto', feminino: false },
  usuario: { nome: 'Usuário', feminino: false },
};

const participio = (cadastro: CadastroLog, base: string): string =>
  CADASTRO[cadastro].feminino ? `${base}a` : `${base}o`;

/** Fields of the cadastros that only have a name and the active flag. */
export const CAMPOS_NOME_ATIVO: Record<string, string> = {
  nome: 'Nome',
  ativo: 'Ativo',
};

export function eventoDeCriacaoDeCadastro(
  cadastro: CadastroLog,
  id: number,
  rotulo: string,
  campos: Record<string, unknown> = {},
): NovoEventoAuditoria {
  return {
    acao: 'CRIACAO',
    entidade: cadastro,
    entidadeId: id,
    rotulo,
    resumo: `${CADASTRO[cadastro].nome} ${participio(cadastro, 'cadastrad')}.`,
    detalhes: { campos },
  };
}

/**
 * `antes` is `null` when the previous version could not be read: the record
 * then lists the new values of the fields that were sent. Returns `null` when
 * the save changed no field: there is nothing to record.
 */
export function eventoDeEdicaoDeCadastro(
  cadastro: CadastroLog,
  id: number,
  rotulo: string,
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown>,
  campos: Record<string, string>,
  ocultos: readonly string[] = [],
): NovoEventoAuditoria | null {
  const mudancas = mudancasDeCampos(antes, depois, campos, ocultos);
  if (mudancas.length === 0) return null;
  return {
    acao: 'EDICAO',
    entidade: cadastro,
    entidadeId: id,
    rotulo,
    resumo: resumoDeMudancas(mudancas),
    detalhes: { mudancas },
  };
}

export function eventoDeExclusaoDeCadastro(
  cadastro: CadastroLog,
  id: number,
  rotulo: string,
): NovoEventoAuditoria {
  return {
    acao: 'EXCLUSAO',
    entidade: cadastro,
    entidadeId: id,
    rotulo,
    resumo: `${CADASTRO[cadastro].nome} ${participio(cadastro, 'excluíd')}.`,
    detalhes: {},
  };
}
