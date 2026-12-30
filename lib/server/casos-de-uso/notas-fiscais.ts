import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { eventoDeCriacaoDeItem, eventoDeEdicaoDeItem, eventoDeVinculoDeItem } from "@/lib/server/auditoria/item";
import { DuplicidadeError, ReferenciaInvalidaError } from "@/lib/server/db/erros-oracle";
import type { Item } from "@/lib/server/dominio/item";
import { ItemInexistenteError, LocalizacaoDoItemInvalidaError } from "@/lib/server/dominio/item-erros";
import { type Movimentacao, avaliarMovimentacao } from "@/lib/server/dominio/movimentacao";
import { lerNfe } from "@/lib/server/dominio/nfe/leitor";
import { type LinhaDaNota, type NotaFiscalLida, NfeInvalidaError } from "@/lib/server/dominio/nfe/nota-fiscal";
import type { ImpedimentoDaLinha, ItemSugerido, LinhaDaPrevia, PreviaDaNota } from "@/lib/server/dominio/nfe/previa";
import { ehFracionada, nomeDeMedidaContinua } from "@/lib/server/dominio/quantidade";
import { ErroHttp, conflito, naoProcessavel } from "@/lib/server/erros/http";
import {
  ImportacaoJaFeitaError,
  NotaFiscalJaImportadaError,
  type RepositorioDeNotasFiscais,
  type ResultadoDaImportacao,
  type TransacaoDeImportacao,
} from "@/lib/server/repositorios/notas-fiscais";
import { erroDaViolacao } from "./movimentacoes";

/**
 * Casos de uso da importação de NF-e (porte de `notas-fiscais.service` da develop). A prévia lê o XML e
 * responde o que a tela precisa para conferir a nota, SEM gravar nada (ADR 0013). A importação é UMA
 * transação, tudo ou nada: o servidor lê o XML de novo (a tela manda escolhas, nunca dados da nota).
 */

export interface DepsDeNotasFiscais {
  notas: RepositorioDeNotasFiscais;
  /** Limites e CNPJs da empresa, lidos da configuração em execução. */
  leitura: { limiteKb: number; limiteLinhas: number; cnpjsEmpresa: string[] };
}

/** Maior código, descrição e unidade de um item (o cadastro): o que é sugerido é cortado nisso. */
const CODIGO_MAX = 40;
const DESCRICAO_MAX = 255;
const UNIDADE_MAX = 20;

const norm = (texto: string): string => texto.trim().toLowerCase();
const arredonda3 = (valor: number): number => Math.round(valor * 1000) / 1000;

// ── o corpo da importação (já validado pelo zod) ────────────────────────────────────────────────

export interface NovoItemDaNota {
  codigo: string;
  descricao: string;
  categoriaId?: number;
  unidade: string;
  fabricante?: string;
  modelo?: string;
  localizacao?: string;
  valorUnitario?: number;
}

export interface LinhaImportada {
  nItem: number;
  acao: "CRIAR" | "ENTRADA";
  itemId?: number;
  quantidade: number;
  volume?: number;
  projetoIds?: number[];
  atualizarValorUnitario?: boolean;
  novoItem?: NovoItemDaNota;
}

export interface PedidoDeImportacao {
  xml: string;
  categoriaIdPadrao?: number;
  projetoIds?: number[];
  localizacaoPadrao?: string;
  linhas: LinhaImportada[];
}

type Unidades = Map<string, { nome: string; fracionavel: boolean }>;

/** Uma linha do pedido, resolvida contra a nota (padrões preenchidos), pronta para gravar. */
interface LinhaResolvida {
  nItem: number;
  nota: LinhaDaNota;
  acao: "CRIAR" | "ENTRADA";
  itemId?: number;
  quantidade: number;
  volume: number;
  /** Os projetos da linha (os dela ou os da nota); o primeiro recebe a alocação. */
  projetoIds: number[];
  atualizarValorUnitario: boolean;
  novoItem?: {
    codigo: string;
    descricao: string;
    categoriaId: number;
    unidade: string;
    fabricante: string | null;
    modelo: string | null;
    localizacao: string | null;
    valorUnitario: number;
  };
}

/** Um 422 para uma linha da nota: a mensagem diz qual, e `nItem` deixa a tela apontar para ela. */
const linhaInvalida = (nItem: number, mensagem: string, error = "LINHA_INVALIDA") =>
  naoProcessavel({ error, message: `Linha ${nItem}: ${mensagem}`, nItem });

/** A mesma recusa, agora dizendo a linha (uma exceção HTTP guarda o status e o corpo). */
function comLinha(erro: ErroHttp, nItem: number): ErroHttp {
  const corpo = typeof erro.corpo === "string" ? { message: erro.corpo } : erro.corpo;
  const mensagem = String(corpo.message ?? erro.message);
  return new ErroHttp(erro.status, { ...corpo, message: mensagem.startsWith("Linha ") ? mensagem : `Linha ${nItem}: ${mensagem}`, nItem }, erro.cabecalhos);
}

/** Lê o XML com os limites do ambiente; recusa do leitor é um 422 para o usuário. */
function ler(deps: DepsDeNotasFiscais, xml: string): NotaFiscalLida {
  try {
    return lerNfe(xml, deps.leitura);
  } catch (erro) {
    if (erro instanceof NfeInvalidaError) throw naoProcessavel({ error: "NFE_INVALIDA", message: erro.message });
    throw erro;
  }
}

/** Por que uma linha não entra como está (as mesmas regras que a importação aplica ao gravar). */
function impedimentos(linha: LinhaDaNota, item: ItemSugerido | undefined, unidadeFracionavel: boolean): ImpedimentoDaLinha[] {
  const lista: ImpedimentoDaLinha[] = [];
  if (item?.status === "BAIXADO") {
    lista.push({ codigo: "ITEM_BAIXADO", mensagem: `O item ${item.codigo} está baixado e não aceita movimentação.` });
  }
  // Item com NP é unidade única: o saldo não passa de 1.
  if (item?.possuiNp && arredonda3(item.quantidade + linha.quantidade) > 1) {
    lista.push({ codigo: "ITEM_NP_UNIDADE_UNICA", mensagem: `O item ${item.codigo} tem patrimônio (NP) e é unidade única: o saldo não pode passar de 1.` });
  }
  if (ehFracionada(linha.quantidade) && !unidadeFracionavel) {
    lista.push({
      codigo: "QUANTIDADE_FRACIONADA_EM_UNIDADE_INTEIRA",
      mensagem: `A quantidade ${linha.quantidadeOriginal} é fracionada e a unidade ${item?.unidade ?? linha.unidade} só aceita números inteiros. Ajuste a quantidade.`,
    });
  }
  return lista;
}

/**
 * Lê a nota e sugere, para cada linha, para onde ela vai: o item ligado ao código do fornecedor
 * (VINCULO), o item de mesmo código (CODIGO) ou um item novo (NENHUMA). Uma linha que não entra como
 * está vem com `impedimentos` e desmarcada.
 */
export async function previaDaNota(deps: DepsDeNotasFiscais, xml: string): Promise<PreviaDaNota> {
  const nota = ler(deps, xml);
  const itensNovos = nota.linhas.map((linha) => ({ linha, codigo: linha.codigoFornecedor.slice(0, CODIGO_MAX) }));
  const unidades = [...new Set(nota.linhas.map((l) => norm(l.unidade.slice(0, UNIDADE_MAX))))];
  const [jaImportada, vinculos, porCodigo, catalogo] = await Promise.all([
    deps.notas.buscarImportada(nota.chave),
    deps.notas.buscarVinculos(nota.emitente.cnpj, nota.linhas.map((l) => l.codigoFornecedor)),
    deps.notas.buscarItensPorCodigo(itensNovos.map(({ codigo }) => codigo)),
    deps.notas.buscarUnidades(unidades),
  ]);
  // Unidade que ainda não está no cadastro é criada pela importação: é fracionável quando é medida
  // contínua pelo nome (M, KG...), como o cadastro faz ao criar uma.
  const fracionavelDaUnidade = (nome: string): boolean => {
    const chave = norm(nome.slice(0, UNIDADE_MAX));
    return catalogo.has(chave) ? (catalogo.get(chave) as boolean) : nomeDeMedidaContinua(chave);
  };

  const linhas: LinhaDaPrevia[] = itensNovos.map(({ linha, codigo }) => {
    const doVinculo = vinculos.get(norm(linha.codigoFornecedor));
    const doCodigo = porCodigo.get(norm(codigo));
    const existente = doVinculo ?? doCodigo;
    const unidadeFracionavel = existente ? existente.unidadeFracionavel : fracionavelDaUnidade(linha.unidade);
    const lista = impedimentos(linha, existente, unidadeFracionavel);
    return {
      ...linha,
      sugestao: existente
        ? { tipo: doVinculo ? "VINCULO" : "CODIGO", item: existente }
        : {
            tipo: "NENHUMA",
            itemNovo: {
              codigo,
              descricao: linha.descricao.slice(0, DESCRICAO_MAX),
              unidade: linha.unidade.slice(0, UNIDADE_MAX),
              unidadeFracionavel,
              valorUnitario: linha.valorUnitario,
            },
          },
      impedimentos: lista,
      marcadaPorPadrao: lista.length === 0,
    };
  });

  return { ...nota, jaImportada, avisos: nota.avisos, linhas };
}

// ── importação ──────────────────────────────────────────────────────────────────────────────────

/** As unidades dos itens novos (cadastro ou, se faltar, pelo nome): cada uma aceita fração? */
async function unidadesDasLinhas(deps: DepsDeNotasFiscais, pedido: PedidoDeImportacao, nota: NotaFiscalLida): Promise<Unidades> {
  const nomes = new Map<string, string>();
  for (const linha of pedido.linhas) {
    if (linha.acao !== "CRIAR") continue;
    const daNota = nota.linhas.find((l) => l.nItem === linha.nItem);
    const nome = (linha.novoItem?.unidade ?? daNota?.unidade ?? "").slice(0, UNIDADE_MAX);
    if (nome) nomes.set(norm(nome), nome);
  }
  const catalogo = await deps.notas.buscarUnidades([...nomes.keys()]);
  return new Map([...nomes].map(([chave, nome]) => [chave, { nome, fracionavel: catalogo.has(chave) ? (catalogo.get(chave) as boolean) : nomeDeMedidaContinua(chave) }]));
}

/** Confere cada linha do pedido contra a nota e preenche os padrões (sem banco). */
function resolverLinhas(pedido: PedidoDeImportacao, nota: NotaFiscalLida, unidades: Unidades): LinhaResolvida[] {
  const daNota = new Map(nota.linhas.map((l) => [l.nItem, l]));
  const vistos = new Set<number>();
  const resolvidas: LinhaResolvida[] = [];

  for (const linha of pedido.linhas) {
    const n = linha.nItem;
    const doXml = daNota.get(n);
    if (!doXml) throw linhaInvalida(n, "este número de item não existe na nota.");
    if (vistos.has(n)) throw linhaInvalida(n, "o item aparece mais de uma vez no pedido.");
    vistos.add(n);

    if (linha.acao === "ENTRADA" && !linha.itemId) throw linhaInvalida(n, "escolha o item que recebe a entrada.");
    if (linha.acao === "CRIAR" && linha.itemId) throw linhaInvalida(n, "um item novo não leva itemId.");

    const projetoIds = [...new Set(linha.projetoIds ?? pedido.projetoIds ?? [])];
    const base: LinhaResolvida = {
      nItem: n,
      nota: doXml,
      acao: linha.acao,
      itemId: linha.itemId,
      quantidade: linha.quantidade,
      volume: linha.volume ?? 0,
      projetoIds,
      atualizarValorUnitario: linha.acao === "ENTRADA" && linha.atualizarValorUnitario === true,
    };
    if (linha.acao === "ENTRADA") {
      resolvidas.push(base);
      continue;
    }

    const novo = linha.novoItem;
    const categoriaId = novo?.categoriaId ?? pedido.categoriaIdPadrao;
    if (!categoriaId) throw linhaInvalida(n, "escolha a categoria do item novo.");
    const unidade = (novo?.unidade ?? doXml.unidade).slice(0, UNIDADE_MAX);
    const { fracionavel } = unidades.get(norm(unidade)) ?? { fracionavel: false };
    if (ehFracionada(linha.quantidade) && !fracionavel) {
      throw linhaInvalida(n, `a unidade ${unidade} só aceita quantidade inteira.`, "QUANTIDADE_FRACIONADA_NAO_PERMITIDA");
    }
    resolvidas.push({
      ...base,
      novoItem: {
        codigo: (novo?.codigo ?? doXml.codigoFornecedor).slice(0, CODIGO_MAX),
        descricao: (novo?.descricao ?? doXml.descricao).slice(0, DESCRICAO_MAX),
        categoriaId,
        unidade,
        fabricante: novo?.fabricante ?? null,
        modelo: novo?.modelo ?? null,
        localizacao: novo?.localizacao ?? pedido.localizacaoPadrao ?? null,
        valorUnitario: novo?.valorUnitario ?? doXml.valorUnitario,
      },
    });
  }
  return resolvidas.sort((a, b) => a.nItem - b.nItem);
}

/** As recusas do banco para um item (código em uso, categoria ou projeto inexistente) como a API as responde. */
function erroDeItem(erro: unknown, nItem: number): unknown {
  if (erro instanceof LocalizacaoDoItemInvalidaError) return linhaInvalida(nItem, erro.mensagem, erro.codigo);
  if (erro instanceof DuplicidadeError) {
    return erro.constraint === "UK_ITM_NP"
      ? linhaInvalida(nItem, "este número de patrimônio já está em uso.", "NP_DUPLICADO")
      : conflito({ error: "CODIGO_DE_ITEM_EM_USO", message: `Linha ${nItem}: já existe um item com este código.`, nItem });
  }
  if (erro instanceof ReferenciaInvalidaError) {
    const categoria = erro.constraint === "FK_LAB_EST_ITEM_CAT";
    return linhaInvalida(nItem, categoria ? "a categoria não existe." : "o projeto não existe.", categoria ? "CATEGORIA_INEXISTENTE" : "PROJETO_INEXISTENTE");
  }
  return erro;
}

/** Cria o item de uma linha CRIAR como o cadastro: mesmos dados, mesmos registros no log. */
async function criar(tx: TransacaoDeImportacao, linha: LinhaResolvida, nota: NotaFiscalLida): Promise<Item> {
  const novo = linha.novoItem as NonNullable<LinhaResolvida["novoItem"]>;
  let criado: Item;
  try {
    criado = await tx.criarItem({
      codigo: novo.codigo,
      descricao: novo.descricao,
      categoriaId: novo.categoriaId,
      np: null,
      numeroSerie: null,
      fabricante: novo.fabricante,
      modelo: novo.modelo,
      unidade: novo.unidade,
      estoqueMinimo: null,
      valorUnitario: novo.valorUnitario,
      localizacao: novo.localizacao,
      projetoId: null,
      projetoIds: linha.projetoIds,
      status: "DISPONIVEL",
      observacao: null,
      notaFiscal: nota.numero.slice(0, 60),
    });
  } catch (erro) {
    throw erroDeItem(erro, linha.nItem);
  }
  await tx.registrarLog(eventoDeCriacaoDeItem(criado));
  for (const projeto of criado.projetos) await tx.registrarLog(eventoDeVinculoDeItem(criado, projeto, true));
  return criado;
}

/** Uma linha ENTRADA: o item precisa existir; é ligado aos projetos a que ainda não está ligado. */
async function existente(tx: TransacaoDeImportacao, linha: LinhaResolvida): Promise<Item> {
  const item = await tx.buscarItem(linha.itemId as number);
  if (!item) throw linhaInvalida(linha.nItem, "o item escolhido não existe.");
  for (const projetoId of linha.projetoIds) {
    let vinculo;
    try {
      vinculo = await tx.vincularAoProjeto(item.id, projetoId);
    } catch (erro) {
      if (erro instanceof ItemInexistenteError) throw linhaInvalida(linha.nItem, "o item escolhido não existe.");
      throw erroDeItem(erro, linha.nItem);
    }
    if (!vinculo) throw linhaInvalida(linha.nItem, "o projeto não existe.", "PROJETO_INEXISTENTE");
    if (vinculo.vinculou) await tx.registrarLog(eventoDeVinculoDeItem(item, vinculo.projeto, true));
  }
  return item;
}

/** Uma movimentação, validada pela MESMA regra do lançamento avulso; a recusa diz a linha. */
async function mover(tx: TransacaoDeImportacao, linha: LinhaResolvida, nova: Parameters<TransacaoDeImportacao["registrarMovimentacao"]>[0]): Promise<Movimentacao> {
  const registrada = await tx.registrarMovimentacao(nova, (item) => {
    const violacao = avaliarMovimentacao(item, { tipo: nova.tipo, quantidade: nova.quantidade, volume: nova.volume, motivo: nova.motivo, deProjeto: nova.deProjeto });
    if (violacao) throw comLinha(erroDaViolacao(violacao, item, nova.itemId), linha.nItem);
  });
  if (!registrada) throw linhaInvalida(linha.nItem, "o item não existe mais.");
  return registrada;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O corpo da transação (ver `importarNota`). */
async function gravar(
  tx: TransacaoDeImportacao,
  ctx: { pedido: PedidoDeImportacao; nota: NotaFiscalLida; linhas: LinhaResolvida[]; unidades: Unidades; usuario: string; chaveIdempotencia: string | null },
): Promise<ResultadoDaImportacao> {
  const { pedido, nota, linhas, unidades, usuario } = ctx;
  const documento = `NF-e ${nota.numero} série ${nota.serie}`.slice(0, 80);

  // 1. a nota: a chave é única (a mesma nota nunca entra duas vezes, nem em duas requisições ao mesmo tempo)
  const notaId = await tx.inserirNota({
    chave: nota.chave,
    numero: nota.numero,
    serie: nota.serie,
    emitenteCnpj: nota.emitente.cnpj,
    emitenteNome: nota.emitente.nome,
    emitidaEm: nota.emitidaEm,
    valorTotal: nota.valorTotal,
    xml: pedido.xml,
    chaveIdempotencia: ctx.chaveIdempotencia,
    importadaPor: usuario,
  });

  // 2. as unidades que faltam
  await tx.garantirUnidades([...unidades.values()]);

  // 3. os itens novos (e, com eles, os vínculos aos projetos) e os vínculos dos existentes; todo vínculo vai ao log como "Vinculado".
  // Antes de vincular (que trava o item), os itens EXISTENTES são travados em ordem crescente de id: a ordem das linhas da
  // nota nunca decide a ordem das travas (sem deadlock com outra importação, transferência ou vínculo em lote).
  const existentes = [...new Set(linhas.filter((l) => l.acao === "ENTRADA" && l.itemId !== undefined).map((l) => l.itemId as number))];
  await tx.travarItens(existentes.sort((a, b) => a - b));
  const itemDaLinha = new Map<number, Item>();
  const criados: Item[] = [];
  for (const linha of linhas) {
    const item = linha.acao === "CRIAR" ? await criar(tx, linha, nota) : await existente(tx, linha);
    itemDaLinha.set(linha.nItem, item);
    if (linha.acao === "CRIAR") criados.push(item);
  }

  // 4. "código do fornecedor -> item", para as próximas notas (ordenado: sem deadlock entre duas importações)
  for (const linha of [...linhas].sort((a, b) => a.nota.codigoFornecedor.localeCompare(b.nota.codigoFornecedor))) {
    await tx.gravarDePara(nota.emitente.cnpj, linha.nota.codigoFornecedor, (itemDaLinha.get(linha.nItem) as Item).id);
  }

  // 5. todo item travado, em ordem crescente de id, antes da primeira movimentação
  await tx.travarItens([...itemDaLinha.values()].map((item) => item.id));

  const entradas: Movimentacao[] = [];
  let alocacoes = 0;
  for (const linha of linhas) {
    const item = itemDaLinha.get(linha.nItem) as Item;
    const base = {
      itemId: item.id,
      tipo: "ENTRADA" as const,
      quantidade: linha.quantidade,
      volume: linha.volume,
      responsavel: usuario,
      documento,
      destino: null,
      usuario,
      notaFiscalId: notaId,
      // Sem endereço escolhido, o que chega da NF-e fica no Recebimento até ser guardado.
      receberNoRecebimento: true,
      chaveIdempotencia: null,
    };
    const partes = (...itens: Array<string | null>) => itens.filter(Boolean).join(" · ");

    // a compra, no estoque principal (as mesmas regras de qualquer entrada)
    const compra = await mover(tx, linha, {
      ...base,
      motivo: "COMPRA",
      projetoId: null,
      observacao: partes(`Linha ${linha.nItem}`, linha.nota.ncm ? `NCM ${linha.nota.ncm}` : null, linha.nota.pedido ? `Pedido ${linha.nota.pedido}` : null),
      deProjeto: false,
    });
    entradas.push(compra);

    // com projeto: a alocação do que acabou de ser comprado (D10: ao primeiro). Ela sai do MESMO endereço em que a
    // compra entrou (o de maior saldo do item, o escolhido, o Recebimento ou o Sem endereço), dito explicitamente: com o
    // item em vários endereços, "sem endereço" seria recusado (ENDERECO_OBRIGATORIO), e esse endereço acabou de receber,
    // sob a mesma trava, ao menos a quantidade e o volume alocados. Faltando, `registrarNa` recusa (nunca escolhe outro).
    if (linha.projetoIds.length > 0) {
      entradas.push(
        await mover(tx, linha, {
          ...base,
          motivo: "ALOCACAO",
          projetoId: linha.projetoIds[0],
          localizacaoId: compra.localizacaoId,
          observacao: `Alocação da linha ${linha.nItem} da NF-e ${nota.numero}`,
          deProjeto: true,
        }),
      );
      alocacoes += 1;
    }

    if (linha.atualizarValorUnitario) {
      await tx.atualizarValorUnitario(item.id, linha.nota.valorUnitario);
      const depois = (await tx.buscarItem(item.id)) as Item;
      const evento = eventoDeEdicaoDeItem(item, depois);
      if (evento) await tx.registrarLog(evento);
    }
  }

  // 6. o registro da própria importação
  const resumo = [
    plural(criados.length, "item criado", "itens criados"),
    plural(linhas.length, "entrada", "entradas"),
    ...(alocacoes > 0 ? [plural(alocacoes, "alocação ao projeto", "alocações ao projeto")] : []),
  ].join(", ");
  const evento: NovoEventoAuditoria = {
    acao: "IMPORTACAO_NF",
    entidade: "nota_fiscal",
    entidadeId: notaId,
    rotulo: `NF-e ${nota.numero} — ${nota.emitente.nome}`,
    resumo: `${resumo}.`,
    detalhes: {
      chave: nota.chave,
      numero: nota.numero,
      serie: nota.serie,
      emitente: nota.emitente,
      valorTotal: nota.valorTotal,
      itensCriados: criados.length,
      entradas: linhas.length,
      alocacoes,
      linhas: linhas.map((l) => ({ nItem: l.nItem, acao: l.acao, itemId: (itemDaLinha.get(l.nItem) as Item).id, quantidade: l.quantidade })),
    },
  };
  await tx.registrarLog(evento);
  await tx.finalizarNota(notaId, criados.map((item) => item.id));

  return {
    notaFiscal: { id: notaId, chave: nota.chave, numero: nota.numero },
    itensCriados: await Promise.all(criados.map(async (item) => (await tx.buscarItem(item.id)) as Item)),
    entradas,
  };
}

function repeticao(feita: { chaveDaNota: string; resultado: ResultadoDaImportacao }, chaveDaNota: string): ResultadoDaImportacao {
  if (feita.chaveDaNota !== chaveDaNota) {
    throw conflito({
      error: "CHAVE_IDEMPOTENCIA_REUTILIZADA",
      message: "Esta chave de idempotência já foi usada para importar outra nota. Gere uma chave nova.",
    });
  }
  return feita.resultado;
}

/**
 * Importa a nota: UMA transação, tudo ou nada (ADR 0013). O servidor lê o XML de novo e aplica, nesta
 * ordem: a nota (a chave é única), as unidades que faltam, os itens novos, os vínculos aos projetos, os
 * vínculos de código do fornecedor, a trava de todos os itens (id crescente) e, para cada linha, a
 * compra no estoque principal e, se há projeto, a alocação a ele. Qualquer recusa desfaz tudo e diz a
 * linha (`nItem`).
 */
export async function importarNota(
  deps: DepsDeNotasFiscais,
  pedido: PedidoDeImportacao,
  usuario: string,
  chaveIdempotencia: string | null,
): Promise<ResultadoDaImportacao> {
  const nota = ler(deps, pedido.xml);
  const unidades = await unidadesDasLinhas(deps, pedido, nota);
  const linhas = resolverLinhas(pedido, nota, unidades);

  // A mesma Idempotency-Key do mesmo usuário responde o que foi gravado (ADR 0009).
  if (chaveIdempotencia) {
    const feita = await deps.notas.buscarImportacaoPorChave(usuario, chaveIdempotencia);
    if (feita) return repeticao(feita, nota.chave);
  }

  const atorDaRequisicao = AtorDaRequisicao.atual();
  const ator = atorDaRequisicao ? { id: atorDaRequisicao.id, nome: atorDaRequisicao.nome } : { id: 0, nome: usuario };
  try {
    return await deps.notas.executarImportacao(ator, (tx) => gravar(tx, { pedido, nota, linhas, unidades, usuario, chaveIdempotencia }));
  } catch (erro) {
    if (erro instanceof NotaFiscalJaImportadaError) {
      throw conflito({ error: "NOTA_FISCAL_JA_IMPORTADA", message: `Esta NF-e já foi importada por ${erro.por}.`, em: erro.em, por: erro.por });
    }
    if (erro instanceof ImportacaoJaFeitaError && chaveIdempotencia) {
      // A requisição gêmea chegou primeiro: o resultado dela é a resposta.
      const feita = await deps.notas.buscarImportacaoPorChave(usuario, chaveIdempotencia);
      if (feita) return repeticao(feita, nota.chave);
    }
    throw erro;
  }
}
