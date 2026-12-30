import { consultar, type Sessao } from "@/lib/server/db/transacao";
import { type LinhaDeEndereco, type LocalParaResolver, ItemComVariosEnderecosError, enderecosComSaldo, localAceitaSaldo, resolverLocalDoItem, textoDosEnderecos } from "@/lib/server/dominio/endereco";
import { LocalizacaoDoItemInvalidaError } from "@/lib/server/dominio/item-erros";

/**
 * Saldo do item por endereço (`LAB_EST_ITEM_ENDERECO`), em SQL direto. Só lê e grava: as regras (soma que bate,
 * saldo suficiente) são do domínio (`dominio/endereco.ts`) e quem chama (`registrarNa`, o item, o local) decide
 * quando usar. As funções que recebem `Sessao` rodam na transação de quem chama. Ordem de travas do desenho:
 * ITEM por id crescente, depois LOCALIZACAO, depois estas linhas.
 */

export type Leitor = Pick<Sessao, "consultar">;

interface LinhaDoBanco {
  id: number;
  localizacao_id: number;
  quantidade: number;
  volume: number;
}

const paraDominio = (l: LinhaDoBanco): LinhaDeEndereco => ({
  id: Number(l.id),
  localizacaoId: Number(l.localizacao_id),
  quantidade: Number(l.quantidade),
  volume: Number(l.volume),
});

const SQL = {
  travar: `SELECT ID, LOCALIZACAO_ID, QUANTIDADE, VOLUME FROM LAB_EST_ITEM_ENDERECO WHERE ITEM_ID = :itemId ORDER BY LOCALIZACAO_ID FOR UPDATE`,
  somar: `UPDATE LAB_EST_ITEM_ENDERECO SET QUANTIDADE = QUANTIDADE + :deltaQuantidade, VOLUME = VOLUME + :deltaVolume
           WHERE ITEM_ID = :itemId AND LOCALIZACAO_ID = :localizacaoId`,
  inserir: `INSERT INTO LAB_EST_ITEM_ENDERECO (ITEM_ID, LOCALIZACAO_ID, QUANTIDADE, VOLUME) VALUES (:itemId, :localizacaoId, :quantidade, :volume)`,
  mudarLocal: `UPDATE LAB_EST_ITEM_ENDERECO SET LOCALIZACAO_ID = :localizacaoId WHERE ID = :id`,
  // Só apaga linha ZERADA (a condição de saldo é a última defesa: nunca some saldo por aqui).
  apagarZerada: `DELETE FROM LAB_EST_ITEM_ENDERECO WHERE ID = :id AND QUANTIDADE = 0 AND VOLUME = 0`,
  semEndereco: `SELECT LOCALIZACAO_ID FROM LAB_EST_LOCALIZACAO WHERE CODIGO = 'SEM-END'`,
  recebimento: `SELECT LOCALIZACAO_ID FROM LAB_EST_LOCALIZACAO WHERE CODIGO = 'RECEB'`,
  locais: `SELECT LOCALIZACAO_ID, NOME, LOCALIZACAO_PAI_ID, CODIGO, SISTEMA, ATIVO FROM LAB_EST_LOCALIZACAO`,
  aceitaSaldo: `SELECT L.ATIVO, (SELECT COUNT(*) FROM LAB_EST_LOCALIZACAO F WHERE F.LOCALIZACAO_PAI_ID = L.LOCALIZACAO_ID AND F.ATIVO = 1) AS FILHOS
                   FROM LAB_EST_LOCALIZACAO L WHERE L.LOCALIZACAO_ID = :id`,
  apagarTexto: `UPDATE LAB_EST_ITEM SET LOCALIZACAO = NULL WHERE ITEM_ID = :itemId AND LOCALIZACAO IS NOT NULL`,
  itensDoLocal: `SELECT DISTINCT ITEM_ID FROM LAB_EST_ITEM_ENDERECO WHERE LOCALIZACAO_ID = :localizacaoId`,
  linhasDoItem: `SELECT ID, LOCALIZACAO_ID, QUANTIDADE, VOLUME FROM LAB_EST_ITEM_ENDERECO WHERE ITEM_ID = :itemId ORDER BY LOCALIZACAO_ID`,
  atualizarTexto: `UPDATE LAB_EST_ITEM SET LOCALIZACAO = :texto WHERE ITEM_ID = :itemId AND DECODE(LOCALIZACAO, :texto, 1, 0) = 0`,
  doItem: `SELECT E.ID, E.LOCALIZACAO_ID, E.QUANTIDADE, E.VOLUME, L.CODIGO, L.NOME, L.SISTEMA
             FROM LAB_EST_ITEM_ENDERECO E JOIN LAB_EST_LOCALIZACAO L ON L.LOCALIZACAO_ID = E.LOCALIZACAO_ID
            WHERE E.ITEM_ID = :itemId AND (E.QUANTIDADE > 0 OR E.VOLUME > 0)`,
  localDoItem: `SELECT E.LOCALIZACAO_ID, L.SISTEMA
                  FROM LAB_EST_ITEM_ENDERECO E JOIN LAB_EST_LOCALIZACAO L ON L.LOCALIZACAO_ID = E.LOCALIZACAO_ID
                 WHERE E.ITEM_ID = :itemId ORDER BY E.QUANTIDADE DESC, E.LOCALIZACAO_ID FETCH FIRST 1 ROWS ONLY`,
} as const;

/** As linhas do item, travadas (`FOR UPDATE`), ordenadas por local. Vazio quando o item ainda não tem endereço. */
export async function travarEnderecosDoItem(sessao: Sessao, itemId: number): Promise<LinhaDeEndereco[]> {
  return (await sessao.consultar<LinhaDoBanco>(SQL.travar, { itemId })).map(paraDominio);
}

/**
 * Soma o delta (positivo entra, negativo sai) na linha do item naquele local, criando a linha se não existe.
 * Não valida: o domínio decide antes (e `CK_IEN_QUANTIDADE`/`CK_IEN_VOLUME` barram o negativo no banco).
 */
export async function aplicarNoEndereco(
  sessao: Sessao,
  args: { itemId: number; localizacaoId: number; deltaQuantidade: number; deltaVolume: number },
): Promise<void> {
  const { linhasAfetadas } = await sessao.executar(SQL.somar, args);
  if (linhasAfetadas > 0) return;
  await sessao.executar(SQL.inserir, {
    itemId: args.itemId,
    localizacaoId: args.localizacaoId,
    quantidade: args.deltaQuantidade,
    volume: args.deltaVolume,
  });
}

/**
 * Faz do local o endereço do item: a linha com saldo passa para ele (levando o saldo); sem saldo em lugar nenhum, fica
 * UMA linha em zero no local (o item "mora" ali). Só contam as linhas com saldo: as zeradas (sobra de transferência ou
 * saída) não são endereço e saem, para o item morar num lugar só e a chave única (item + local) não barrar a mudança.
 * Com saldo em mais de um endereço, é erro (a transferência é o caminho).
 */
export async function definirEnderecoDoItem(sessao: Sessao, args: { itemId: number; localizacaoId: number }): Promise<void> {
  const linhas = await travarEnderecosDoItem(sessao, args.itemId);
  const comSaldo = enderecosComSaldo(linhas);
  if (comSaldo.length > 1) throw new ItemComVariosEnderecosError();
  const fica = comSaldo[0] ?? linhas.find((l) => l.localizacaoId === args.localizacaoId) ?? linhas[0] ?? null;
  for (const l of linhas) if (l !== fica) await sessao.executar(SQL.apagarZerada, { id: l.id });
  if (!fica) {
    await sessao.executar(SQL.inserir, { itemId: args.itemId, localizacaoId: args.localizacaoId, quantidade: 0, volume: 0 });
    return;
  }
  if (fica.localizacaoId === args.localizacaoId) return;
  await sessao.executar(SQL.mudarLocal, { id: fica.id, localizacaoId: args.localizacaoId });
}

/** O local aceita receber saldo agora (ativo e sem locais ativos dentro)? Local que não existe mais não aceita. */
export async function localDoEnderecoAceitaSaldo(leitor: Leitor, localizacaoId: number): Promise<boolean> {
  const [linha] = await leitor.consultar<{ ativo: number; filhos: number }>(SQL.aceitaSaldo, { id: localizacaoId });
  return linha ? localAceitaSaldo({ ativo: Number(linha.ativo) === 1, temFilhosAtivos: Number(linha.filhos) > 0 }) : false;
}

/** O id do local de sistema "Sem endereço". Falta dele é erro de configuração do banco (DDL da etapa 2 não aplicado). */
export async function idDoSemEndereco(leitor: Leitor): Promise<number> {
  const [linha] = await leitor.consultar<{ localizacao_id: number }>(SQL.semEndereco);
  if (!linha) {
    throw new Error('O local de sistema "Sem endereço" (código SEM-END) não existe no banco: o DDL da etapa 2 do endereçamento não foi aplicado.');
  }
  return Number(linha.localizacao_id);
}

/** O id do local de sistema "Recebimento" (código RECEB), onde entra o que veio de NF-e sem endereço escolhido. */
export async function idDoRecebimento(leitor: Leitor): Promise<number> {
  const [linha] = await leitor.consultar<{ localizacao_id: number }>(SQL.recebimento);
  if (!linha) {
    throw new Error('O local de sistema "Recebimento" (código RECEB) não existe no banco: o DDL da etapa 2 do endereçamento não foi aplicado.');
  }
  return Number(linha.localizacao_id);
}

interface LocalParaCaminho {
  nome: string;
  paiId: number | null;
  codigo: string | null;
}

async function lerLocaisParaCaminho(leitor: Leitor): Promise<Map<number, LocalParaCaminho>> {
  const linhas = await leitor.consultar<{ localizacao_id: number; nome: string; localizacao_pai_id: number | null; codigo: string | null }>(SQL.locais);
  return new Map(
    linhas.map((l) => [Number(l.localizacao_id), { nome: l.nome, paiId: l.localizacao_pai_id === null ? null : Number(l.localizacao_pai_id), codigo: l.codigo }]),
  );
}

/** Os nomes da raiz até o local (protegido contra ciclo), para o texto e o caminho. */
function nomesDoCaminho(locais: Map<number, LocalParaCaminho>, id: number): string[] {
  const nomes: string[] = [];
  const visitados = new Set<number>();
  let atual = locais.get(id);
  let idAtual: number | null = id;
  while (atual && idAtual !== null && !visitados.has(idAtual)) {
    visitados.add(idAtual);
    nomes.unshift(atual.nome);
    idAtual = atual.paiId;
    atual = idAtual === null ? undefined : locais.get(idAtual);
  }
  return nomes;
}

/**
 * Reescreve o texto de exibição (`LAB_EST_ITEM.LOCALIZACAO`) de UM item: o caminho do endereço dele ou, com saldo em
 * vários, todos os caminhos (o de maior saldo primeiro). Item sem saldo em lugar nenhum mostra onde ele mora (as
 * linhas zeradas). O Sem endereço sozinho fica sem texto. Só grava se mudou. Roda na transação de quem chama.
 */
export async function recalcularTextoDoItem(sessao: Sessao, itemId: number, locaisJaLidos?: Map<number, LocalParaCaminho>): Promise<void> {
  const locais = locaisJaLidos ?? (await lerLocaisParaCaminho(sessao));
  const linhas = (await sessao.consultar<LinhaDoBanco>(SQL.linhasDoItem, { itemId })).map(paraDominio);
  const usadas = enderecosComSaldo(linhas);
  const enderecos = (usadas.length > 0 ? usadas : linhas).map((l) => ({
    caminho: nomesDoCaminho(locais, l.localizacaoId),
    semEndereco: locais.get(l.localizacaoId)?.codigo === "SEM-END",
  }));
  await sessao.executar(SQL.atualizarTexto, { texto: textoDosEnderecos(enderecos), itemId });
}

/**
 * Refaz o texto de exibição dos itens que têm linha de endereço em algum dos locais: chamada depois de renomear ou
 * mover um local (o chamador passa o local e seus descendentes) e depois de mudar o endereço de um item.
 */
export async function atualizarTextoDosItens(sessao: Sessao, localizacaoIds: number[]): Promise<void> {
  if (localizacaoIds.length === 0) return;
  const locais = await lerLocaisParaCaminho(sessao);
  const itens = new Set<number>();
  for (const id of new Set(localizacaoIds)) {
    if (!locais.has(id)) continue;
    for (const l of await sessao.consultar<{ item_id: number }>(SQL.itensDoLocal, { localizacaoId: id })) itens.add(Number(l.item_id));
  }
  for (const itemId of itens) await recalcularTextoDoItem(sessao, itemId, locais);
}

/** O caminho "A > B > C" de cada local pedido (os que não existem ficam de fora). */
export async function caminhosDosLocais(leitor: Leitor, ids: number[]): Promise<Map<number, string>> {
  const locais = await lerLocaisParaCaminho(leitor);
  return new Map(ids.filter((id) => locais.has(id)).map((id) => [id, nomesDoCaminho(locais, id).join(" > ")]));
}

/** O local e todos os que estão dentro dele (lê a árvore na sessão). */
async function idsDaSubarvore(leitor: Leitor, raizId: number): Promise<number[]> {
  const locais = await lerLocaisParaCaminho(leitor);
  const ids = [raizId];
  for (let i = 0; i < ids.length; i++) {
    for (const [id, l] of locais) if (l.paiId === ids[i] && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Refaz o texto de exibição dos itens do local e dos descendentes (depois de renomear ou mover o local). */
export async function atualizarTextoDaSubarvore(sessao: Sessao, raizId: number): Promise<void> {
  await atualizarTextoDosItens(sessao, await idsDaSubarvore(sessao, raizId));
}

export interface EnderecoDoItem extends LinhaDeEndereco {
  codigo: string;
  nome: string;
  caminho: string;
  sistema: boolean;
}

/** Os endereços do item COM saldo, com o caminho do local, ordenados por caminho (a tela "Onde está"). */
export async function listarEnderecosDoItem(itemId: number): Promise<EnderecoDoItem[]> {
  const leitor: Leitor = { consultar };
  const linhas = await leitor.consultar<LinhaDoBanco & { codigo: string; nome: string; sistema: number }>(SQL.doItem, { itemId });
  if (linhas.length === 0) return [];
  const locais = await lerLocaisParaCaminho(leitor);
  return linhas
    .map((l) => ({
      ...paraDominio(l),
      codigo: l.codigo,
      nome: l.nome,
      sistema: Number(l.sistema) === 1,
      caminho: nomesDoCaminho(locais, Number(l.localizacao_id)).join(" > "),
    }))
    .sort((a, b) => a.caminho.localeCompare(b.caminho, "pt-BR", { sensitivity: "base" }));
}

/**
 * Que local o item deve ter, a partir do que veio na requisição (`localizacaoId` ou o texto legado `localizacao`).
 * Lê os locais na mesma sessão e aplica a regra do domínio; local que não serve vira `LocalizacaoDoItemInvalidaError`.
 * `informado: false`: a requisição não falou de local, então nada muda.
 */
export async function resolverLocalDoItemNaSessao(
  leitor: Leitor,
  entrada: { localizacaoId?: number | null; localizacao?: string | null },
): Promise<{ informado: false } | { informado: true; localizacaoId: number | null }> {
  if (entrada.localizacaoId === undefined && entrada.localizacao === undefined) return { informado: false };
  const linhas = await leitor.consultar<{ localizacao_id: number; nome: string; localizacao_pai_id: number | null; ativo: number; sistema: number }>(SQL.locais);
  const locais: LocalParaResolver[] = linhas.map((l) => ({
    id: Number(l.localizacao_id),
    nome: l.nome,
    paiId: l.localizacao_pai_id === null ? null : Number(l.localizacao_pai_id),
    ativo: Number(l.ativo) === 1,
    sistema: Number(l.sistema) === 1,
  }));
  const r = resolverLocalDoItem(entrada, locais);
  if (!r.ok) throw new LocalizacaoDoItemInvalidaError(r.codigo, r.mensagem);
  return r.informado ? { informado: true, localizacaoId: r.localizacaoId } : { informado: false };
}

/**
 * Põe o item no local resolvido: o saldo (se houver) e a linha vão para ele, e o texto de exibição passa a ser o
 * caminho. `null` (sem local) devolve o saldo ao "Sem endereço" e apaga o texto; item sem linha só apaga o texto.
 * Roda na transação de quem chama, com o item já travado.
 */
export async function aplicarLocalDoItem(sessao: Sessao, itemId: number, localizacaoId: number | null): Promise<void> {
  if (localizacaoId !== null) {
    await definirEnderecoDoItem(sessao, { itemId, localizacaoId });
    await atualizarTextoDosItens(sessao, [localizacaoId]);
    return;
  }
  const linhas = await travarEnderecosDoItem(sessao, itemId);
  if (linhas.length === 0) {
    await sessao.executar(SQL.apagarTexto, { itemId });
    return;
  }
  const semEnd = await idDoSemEndereco(sessao);
  await definirEnderecoDoItem(sessao, { itemId, localizacaoId: semEnd });
  await atualizarTextoDosItens(sessao, [semEnd]);
}

/** O local da linha do item (a de maior saldo, se um dia houver mais de uma); `null` se o item não tem linha. */
export async function localDoItem(leitor: Leitor, itemId: number): Promise<{ localizacaoId: number; sistema: boolean } | null> {
  const [linha] = await leitor.consultar<{ localizacao_id: number; sistema: number }>(SQL.localDoItem, { itemId });
  return linha ? { localizacaoId: Number(linha.localizacao_id), sistema: Number(linha.sistema) === 1 } : null;
}
