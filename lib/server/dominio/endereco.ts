import { arredonda3 } from "./movimentacao";

/**
 * Saldo do item por endereço (etapa 2 do endereçamento). Funções puras, sem I/O.
 * Invariante: a soma das linhas de endereço do item é a QUANTIDADE e o VOLUME dele. O saldo por endereço é o
 * DISPONÍVEL (o que está alocado a projeto sai do endereço). Desde a etapa 3 o item pode ter várias linhas.
 */

export interface LinhaDeEndereco {
  id: number;
  localizacaoId: number;
  quantidade: number;
  volume: number;
}

/** Um local pode receber saldo se está ativo e não tem locais ativos dentro (o de sistema é folha ativa, então pode). */
export const localAceitaSaldo = (local: { ativo: boolean; temFilhosAtivos: boolean }): boolean => local.ativo && !local.temFilhosAtivos;

/**
 * O local onde mora o saldo do item: o da linha atual, ou o "Sem endereço" quando o item não tem linha ou quando o
 * local da linha deixou de aceitar saldo (foi inativado ou ganhou locais dentro depois de o item morar ali).
 * `aceitaSaldo` ausente vale verdadeiro.
 */
export function resolverDestino(args: {
  enderecoAtual: (Pick<LinhaDeEndereco, "localizacaoId"> & { aceitaSaldo?: boolean }) | null;
  semEnderecoId: number;
}): number {
  const atual = args.enderecoAtual;
  return atual && (atual.aceitaSaldo ?? true) ? atual.localizacaoId : args.semEnderecoId;
}

/**
 * O saldo do endereço não comporta a movimentação: só acontece se a quantidade do item foi mudada fora desta
 * aplicação (o sistema antigo não conhece os endereços). Traduzido em 409 por `erros/tratar.ts`; nada é gravado.
 */
export class SaldoPorEnderecoDivergenteError extends Error {
  constructor(readonly detalhes: { quantidadeNoEndereco: number; volumeNoEndereco: number }) {
    super("O saldo por endereço do item não comporta a movimentação.");
    this.name = "SaldoPorEnderecoDivergenteError";
  }
}

/** O item tem saldo em mais de um endereço e o lançamento não disse de qual (422 ENDERECO_OBRIGATORIO). */
export class EnderecoObrigatorioError extends Error {
  constructor() {
    super("O item está em mais de um endereço: informe de qual endereço o saldo deve sair.");
    this.name = "EnderecoObrigatorioError";
  }
}

/** O item não tem saldo no endereço de onde se quer tirar (409 ENDERECO_SEM_SALDO). */
export class EnderecoSemSaldoError extends Error {
  constructor() {
    super("O item não tem saldo neste endereço.");
    this.name = "EnderecoSemSaldoError";
  }
}

/** O endereço tem menos do que o lançamento pede, mesmo havendo saldo total (409 SALDO_INSUFICIENTE_NO_ENDERECO). */
export class SaldoInsuficienteNoEnderecoError extends Error {
  constructor(readonly detalhes: { quantidadeNoEndereco: number; volumeNoEndereco: number }) {
    super("O endereço não tem saldo suficiente para este lançamento.");
    this.name = "SaldoInsuficienteNoEnderecoError";
  }
}

/** O local escolhido não existe ou não pode receber saldo: inativo, com locais dentro ou fora do uso (422 ENDERECO_INVALIDO). */
export class EnderecoNaoAceitaSaldoError extends Error {
  constructor() {
    super("O endereço escolhido não existe ou não pode receber saldo (inativo ou com locais dentro dele).");
    this.name = "EnderecoNaoAceitaSaldoError";
  }
}

/** O item tem saldo em mais de um endereço, então o local dele não se muda por edição (422 ITEM_COM_VARIOS_ENDERECOS). */
export class ItemComVariosEnderecosError extends Error {
  constructor() {
    super("O item está em mais de um endereço. Use a transferência para mover saldo entre endereços.");
    this.name = "ItemComVariosEnderecosError";
  }
}

export type ResultadoDoDelta =
  | { ok: true; quantidade: number; volume: number }
  | { ok: false; codigo: "SALDO_POR_ENDERECO_DIVERGENTE"; quantidadeNoEndereco: number; volumeNoEndereco: number };

/**
 * Novo saldo do endereço depois de aplicar o delta (positivo = entra, negativo = sai), em 3 casas. Recusa quando
 * o resultado ficaria negativo: isso só acontece se a quantidade do item foi alterada fora desta aplicação
 * (por exemplo, pelo sistema antigo), e nesse caso nada é gravado. `null` equivale a saldo zero.
 */
export function aplicarDelta(
  linha: Pick<LinhaDeEndereco, "quantidade" | "volume"> | null,
  delta: { quantidade: number; volume: number },
): ResultadoDoDelta {
  const quantidadeAtual = linha?.quantidade ?? 0;
  const volumeAtual = linha?.volume ?? 0;
  const quantidade = arredonda3(quantidadeAtual + delta.quantidade);
  const volume = arredonda3(volumeAtual + delta.volume);
  if (quantidade < 0 || volume < 0) {
    return { ok: false, codigo: "SALDO_POR_ENDERECO_DIVERGENTE", quantidadeNoEndereco: quantidadeAtual, volumeNoEndereco: volumeAtual };
  }
  return { ok: true, quantidade, volume };
}

/** A invariante: as linhas somam a quantidade e o volume do item (3 casas). */
export function somaBate(
  item: { quantidade: number; volume: number },
  linhas: Array<Pick<LinhaDeEndereco, "quantidade" | "volume">>,
): boolean {
  const quantidade = arredonda3(linhas.reduce((s, l) => s + l.quantidade, 0));
  const volume = arredonda3(linhas.reduce((s, l) => s + l.volume, 0));
  return quantidade === arredonda3(item.quantidade) && volume === arredonda3(item.volume);
}

/** Tamanho da coluna LAB_EST_ITEM.LOCALIZACAO. */
export const TEXTO_MAX_LOCALIZACAO = 120;

/** Marca de corte: o banco é Latin1 e não grava o caractere de reticências, então são 3 pontos. */
const PREFIXO_DE_CORTE = "... > ";

/**
 * Texto de exibição do local no item (`LAB_EST_ITEM.LOCALIZACAO`): o caminho "A > B > C"; `null` no Sem endereço.
 * Passando de 120 caracteres, corta do começo e inicia com "... > ", terminando sempre no nome do próprio local.
 */
export function textoDeExibicao(caminho: string[], ehSemEndereco: boolean): string | null {
  if (ehSemEndereco) return null;
  const texto = caminho.join(" > ");
  if (texto.length <= TEXTO_MAX_LOCALIZACAO) return texto;
  return PREFIXO_DE_CORTE + texto.slice(-(TEXTO_MAX_LOCALIZACAO - PREFIXO_DE_CORTE.length));
}

// ── vários endereços e transferência (etapa 3) ───────────────────────────────────────────────────

const temSaldo = (l: Pick<LinhaDeEndereco, "quantidade" | "volume">): boolean => l.quantidade > 0 || l.volume > 0;

/** As linhas com saldo, da maior quantidade para a menor; no empate, o menor id de local primeiro. */
export function enderecosComSaldo(linhas: LinhaDeEndereco[]): LinhaDeEndereco[] {
  return linhas.filter(temSaldo).sort((x, y) => y.quantidade - x.quantidade || x.localizacaoId - y.localizacaoId);
}

export type ResultadoDaEscolhaDeEndereco =
  | { ok: true; localizacaoId: number | null }
  | { ok: false; motivo: "ENDERECO_OBRIGATORIO" | "ENDERECO_SEM_SALDO" };

/**
 * O endereço que perde (saída) ou ganha (entrada) o saldo. `localizacaoId: null` no resultado quer dizer "o item
 * ainda não tem endereço": o repositório decide (Sem endereço, ou Recebimento na NF-e).
 * Saída: com endereço informado, o item precisa ter saldo nele; sem informar, só vale se há no máximo um endereço
 * com saldo (com mais de um, a escolha é do usuário e nunca é feita em silêncio).
 * Entrada: o endereço informado; sem informar, o de maior saldo (ou nenhum, se o item não tem).
 */
export function escolherEndereco(
  linhas: LinhaDeEndereco[],
  pedido: { localizacaoId?: number | null; sentido: "entrada" | "saida" },
): ResultadoDaEscolhaDeEndereco {
  const comSaldo = enderecosComSaldo(linhas);
  const informado = pedido.localizacaoId ?? null;
  if (pedido.sentido === "entrada") return { ok: true, localizacaoId: informado ?? comSaldo[0]?.localizacaoId ?? linhas[0]?.localizacaoId ?? null };
  if (informado !== null) {
    return comSaldo.some((l) => l.localizacaoId === informado) ? { ok: true, localizacaoId: informado } : { ok: false, motivo: "ENDERECO_SEM_SALDO" };
  }
  if (comSaldo.length > 1) return { ok: false, motivo: "ENDERECO_OBRIGATORIO" };
  return { ok: true, localizacaoId: comSaldo[0]?.localizacaoId ?? linhas[0]?.localizacaoId ?? null };
}

export type ResultadoDaTransferencia =
  | { ok: true }
  | { ok: false; motivo: "MESMO_ENDERECO" | "NP_INDIVISIVEL" }
  | { ok: false; motivo: "ORIGEM_SEM_SALDO"; quantidadeNaOrigem: number; volumeNaOrigem: number };

/**
 * A transferência cabe? Origem e destino diferem; a origem tem a quantidade e o volume pedidos (3 casas); o item com
 * patrimônio (unidade única) só se move inteiro.
 */
export function planejarTransferencia(
  linhas: LinhaDeEndereco[],
  t: { origemId: number; destinoId: number; quantidade: number; volume: number; possuiNp: boolean },
): ResultadoDaTransferencia {
  if (t.origemId === t.destinoId) return { ok: false, motivo: "MESMO_ENDERECO" };
  const origem = linhas.find((l) => l.localizacaoId === t.origemId) ?? null;
  const quantidadeNaOrigem = origem?.quantidade ?? 0;
  const volumeNaOrigem = origem?.volume ?? 0;
  if (t.possuiNp && (enderecosComSaldo(linhas).length > 1 || arredonda3(t.quantidade) !== arredonda3(quantidadeNaOrigem) || arredonda3(t.volume) !== arredonda3(volumeNaOrigem))) {
    return { ok: false, motivo: "NP_INDIVISIVEL" };
  }
  const resultado = aplicarDelta(origem, { quantidade: -t.quantidade, volume: -t.volume });
  if (!resultado.ok) return { ok: false, motivo: "ORIGEM_SEM_SALDO", quantidadeNaOrigem, volumeNaOrigem };
  return { ok: true };
}

/** Marca de corte do fim da lista de locais (Latin1 não grava as reticências). */
const SUFIXO_DE_CORTE = "...";

/**
 * Texto de exibição do local do item quando ele pode estar em vários endereços: todos os caminhos com saldo, na
 * ordem recebida (use `enderecosComSaldo`), separados por "; ". Um só endereço é o próprio caminho (corte do começo,
 * como `textoDeExibicao`); o Sem endereço sozinho não tem texto; entre outros, aparece como "Sem endereço". Passando
 * de 120 caracteres, corta o FIM (o primeiro, de maior saldo, fica inteiro) e termina em "...".
 */
export function textoDosEnderecos(enderecos: Array<{ caminho: string[]; semEndereco: boolean }>): string | null {
  if (enderecos.length === 0) return null;
  if (enderecos.length === 1) return textoDeExibicao(enderecos[0].caminho, enderecos[0].semEndereco);
  const texto = enderecos.map((e) => (e.semEndereco ? "Sem endereço" : e.caminho.join(" > "))).join("; ");
  if (texto.length <= TEXTO_MAX_LOCALIZACAO) return texto;
  return texto.slice(0, TEXTO_MAX_LOCALIZACAO - SUFIXO_DE_CORTE.length) + SUFIXO_DE_CORTE;
}

// ── que local o usuário quis dizer para o item ──────────────────────────────────────────────────

export interface LocalParaResolver {
  id: number;
  nome: string;
  paiId: number | null;
  ativo: boolean;
  sistema: boolean;
}

export type CodigoDeLocalDoItemInvalido = "LOCALIZACAO_INVALIDA" | "LOCALIZACAO_INEXISTENTE" | "LOCALIZACAO_AMBIGUA";

export type ResolucaoDoLocalDoItem =
  | { ok: true; informado: false }
  | { ok: true; informado: true; localizacaoId: number | null }
  | { ok: false; codigo: CodigoDeLocalDoItemInvalido; mensagem: string };

const chave = (texto: string): string => texto.normalize("NFC").trim().toLowerCase();

function caminhoDoLocal(locais: Map<number, LocalParaResolver>, local: LocalParaResolver): string {
  const nomes: string[] = [];
  const visitados = new Set<number>();
  let atual: LocalParaResolver | undefined = local;
  while (atual && !visitados.has(atual.id)) {
    visitados.add(atual.id);
    nomes.unshift(atual.nome);
    atual = atual.paiId === null ? undefined : locais.get(atual.paiId);
  }
  return nomes.join(" > ");
}

/** Por que o local não serve para guardar item; `null` quando serve (ativo, folha e que não é de sistema). */
function motivoDeNaoServir(local: LocalParaResolver, locais: LocalParaResolver[]): string | null {
  if (!local.ativo) return `O local "${local.nome}" está inativo.`;
  if (local.sistema) return `O local "${local.nome}" é do sistema e não pode ser escolhido para o item.`;
  if (locais.some((l) => l.paiId === local.id && l.ativo)) return `O local "${local.nome}" tem locais dentro dele; escolha o local mais específico.`;
  return null;
}

/**
 * O local do item a partir do que veio na requisição: `localizacaoId` (o certo) ou o texto legado `localizacao`
 * (o caminho completo "A > B > C", ou o nome quando ele é único). Vindo os dois, o id vence. Sem nenhum dos
 * dois, não há o que resolver (`informado: false`). Texto vazio ou id nulo limpam o local (o saldo vai para o
 * Sem endereço). Nunca grava local errado: ambíguo ou inexistente é recusado com mensagem.
 */
export function resolverLocalDoItem(entrada: { localizacaoId?: number | null; localizacao?: string | null }, locais: LocalParaResolver[]): ResolucaoDoLocalDoItem {
  const porId = new Map(locais.map((l) => [l.id, l]));

  if (entrada.localizacaoId !== undefined) {
    if (entrada.localizacaoId === null) return { ok: true, informado: true, localizacaoId: null };
    const local = porId.get(entrada.localizacaoId);
    if (!local) return { ok: false, codigo: "LOCALIZACAO_INVALIDA", mensagem: "O local informado não existe." };
    const motivo = motivoDeNaoServir(local, locais);
    if (motivo) return { ok: false, codigo: "LOCALIZACAO_INVALIDA", mensagem: motivo };
    return { ok: true, informado: true, localizacaoId: local.id };
  }

  if (entrada.localizacao === undefined) return { ok: true, informado: false };
  const texto = (entrada.localizacao ?? "").trim();
  if (texto === "") return { ok: true, informado: true, localizacaoId: null };

  const procurado = texto.includes(">") ? texto.split(">").map(chave).join(" > ") : chave(texto);
  const achados = locais.filter((l) => (texto.includes(">") ? chave(caminhoDoLocal(porId, l)).split(">").map((p) => p.trim()).join(" > ") : chave(l.nome)) === procurado);
  if (achados.length === 0) return { ok: false, codigo: "LOCALIZACAO_INEXISTENTE", mensagem: `O local "${texto}" não existe.` };

  const servem = achados.filter((l) => motivoDeNaoServir(l, locais) === null);
  if (servem.length === 1) return { ok: true, informado: true, localizacaoId: servem[0].id };
  if (servem.length > 1) {
    return {
      ok: false,
      codigo: "LOCALIZACAO_AMBIGUA",
      mensagem: `Há mais de um local chamado "${texto}". Informe o caminho completo (por exemplo, "Armário A > Gaveta 3") ou escolha pelo seletor.`,
    };
  }
  return { ok: false, codigo: "LOCALIZACAO_INVALIDA", mensagem: motivoDeNaoServir(achados[0], locais) as string };
}
