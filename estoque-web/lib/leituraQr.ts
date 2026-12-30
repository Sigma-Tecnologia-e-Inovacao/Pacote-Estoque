import { ApiError } from '../api/apiError';
import type {
  CreateEntradaDto,
  CreateSaidaDto,
  ItemEnderecoResponseDto,
  ItemResponseDto,
  LocalizacaoNoDto,
} from '../api/generated';
import { formatQuantity, parseDecimal } from './format';
import { validarNumero } from './numerico';

/** O que um texto lido (leitor USB ou câmera) quer dizer: etiqueta de local, de item ou outra coisa. */
export type LeituraQr =
  | { tipo: 'local'; codigo: string }
  | { tipo: 'item'; id: number }
  | { tipo: 'desconhecido'; texto: string };

/**
 * Lê o texto das etiquetas da etapa 4: `END:<código>` (local) e `ITM:<id>` (item). Aceita minúsculas (Caps Lock do
 * leitor), espaços em volta e 'Ç', 'ç' ou ';' no lugar do ':' (leitor configurado como teclado US num Windows ABNT2);
 * qualquer outra coisa (URL, código de barras de NF-e) é "desconhecido".
 */
export function interpretarQr(texto: string): LeituraQr {
  const limpo = texto.trim();
  const local = /^END[:;Çç](\S+)$/i.exec(limpo);
  if (local) return { tipo: 'local', codigo: local[1].toUpperCase() };
  const item = /^ITM[:;Çç](\d{1,10})$/i.exec(limpo);
  if (item && Number(item[1]) > 0) return { tipo: 'item', id: Number(item[1]) };
  return { tipo: 'desconhecido', texto: limpo };
}

export type Operacao = 'ENTRADA' | 'SAIDA' | 'TRANSFERENCIA';

/** Todos os nós da árvore, em ordem (pai antes dos filhos). */
export function achatarLocais(nos: LocalizacaoNoDto[]): LocalizacaoNoDto[] {
  return nos.flatMap((n) => [n, ...achatarLocais(n.filhos)]);
}

/** O local do QR: só vale o do fim da árvore (sem locais ativos dentro) e ativo. A recusa diz o porquê. */
export function localDoCodigo(
  raizes: LocalizacaoNoDto[],
  codigo: string,
): { local: LocalizacaoNoDto } | { erro: string } {
  const alvo = codigo.toUpperCase();
  const local = achatarLocais(raizes).find((l) => l.codigo.toUpperCase() === alvo);
  if (!local) return { erro: `Local não encontrado: ${codigo}.` };
  if (!local.ativo) return { erro: `${local.nome} está inativo.` };
  if (local.filhos.some((f) => f.ativo)) {
    return {
      erro: `${local.nome} tem outros locais dentro: leia o QR do local do fim da árvore.`,
    };
  }
  return { local };
}

/** Uma linha do lote: o item lido, a quantidade (texto, como se digita) e onde está o saldo dele. */
export interface LinhaLida {
  chave: string;
  item: ItemResponseDto;
  quantidade: string;
  enderecos: ItemEnderecoResponseDto[];
  /** Escolha explícita do endereço (Saída pendente resolvida pela pessoa); `null`: vale o contexto. */
  localizacaoId: number | null;
  /** Chave de idempotência da linha (Entrada e Saída): se mantém enquanto o resultado do envio é incerto. */
  chaveIdempotencia: string;
  /** Recusa do servidor no último envio. */
  erroServidor?: string;
  /**
   * O último envio falhou sem dizer se gravou (rede, 5xx ou chave já usada): o pedido fica congelado (mesma chave,
   * mesmo corpo) até a pessoa remover a linha ou confirmar de novo (o servidor devolve o que já gravou, sem duplicar).
   */
  envioIncerto?: EnvioCongelado;
}

/** O pedido exato do envio incerto de uma linha (Entrada ou Saída). */
export type EnvioCongelado =
  | { tipo: 'ENTRADA'; dto: CreateEntradaDto }
  | { tipo: 'SAIDA'; dto: CreateSaidaDto };

/**
 * A falha deixa dúvida se o lançamento foi gravado? Rede (status 0), 5xx e 409 `CHAVE_IDEMPOTENCIA_REUTILIZADA` (a
 * chave JÁ gravou um lançamento) mantêm a chave; só a recusa definitiva (os outros 4xx) garante que nada foi salvo.
 */
export function falhaIncerta(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  if (e.status === 0 || e.status >= 500) return true;
  return e.status === 409 && e.code === 'CHAVE_IDEMPOTENCIA_REUTILIZADA';
}

/** O que a tela mostra na linha (ou no lote) com envio incerto. */
export const MENSAGEM_DE_ENVIO_INCERTO =
  'Envio incerto: o lançamento pode ter sido registrado. Confira o histórico do item; confirmar de novo não duplica (ou remova a linha).';

const NUMERO = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');

/**
 * Coloca a leitura no lote: item novo entra com a quantidade que veio na linha; o mesmo item lido de novo soma 1
 * (item com patrimônio é unidade única e não soma).
 */
export function somarLeitura(
  linhas: LinhaLida[],
  nova: LinhaLida,
): { linhas: LinhaLida[]; aviso?: string } {
  const existente = linhas.find((l) => l.item.id === nova.item.id);
  if (!existente) return { linhas: [...linhas, nova] };
  if (existente.envioIncerto) {
    return {
      linhas,
      aviso: `${nova.item.codigo} tem um envio incerto no lote: confira o histórico do item e confirme de novo (ou remova a linha) antes de ler mais.`,
    };
  }
  if (existente.item.np) {
    return {
      linhas,
      aviso: `${nova.item.codigo} tem patrimônio (NP): é unidade única e já está no lote.`,
    };
  }
  const atual = parseDecimal(existente.quantidade);
  const soma = (atual === null || Number.isNaN(atual) ? 0 : atual) + 1;
  return {
    linhas: linhas.map((l) =>
      l === existente ? { ...l, quantidade: NUMERO(soma), erroServidor: undefined } : l,
    ),
  };
}

/** A quantidade da linha como número, ou o que está errado nela (mesmas regras do lançamento). */
export function quantidadeDaLinha(l: LinhaLida): { valor?: number; erro?: string } {
  if (l.item.np) {
    return l.quantidade.trim() === '1'
      ? { valor: 1 }
      : { erro: 'Item com patrimônio é unidade única: a quantidade é 1.' };
  }
  const formato = validarNumero(l.quantidade, {
    inteiro: !l.item.unidadeFracionavel,
  });
  if (formato) return { erro: formato };
  const valor = parseDecimal(l.quantidade);
  if (valor === null || Number.isNaN(valor) || valor <= 0) {
    return { erro: 'Informe uma quantidade maior que zero.' };
  }
  return { valor };
}

export interface Situacao {
  /** O endereço que a chamada leva (`null`: o servidor decide). */
  localizacaoId: number | null;
  /** Saída em vários endereços sem saber de qual: não confirma até a pessoa escolher. */
  pendente: boolean;
  /** Quanto o endereço tem (só quando se sabe qual é). */
  disponivel?: number;
  erro?: string;
  aviso?: string;
}

/** Contexto da tela: o local lido na Entrada/Saída, ou a origem da Transferência. */
export interface ContextoDaLeitura {
  contextoId: number | null;
  origemId: number | null;
}

/** Onde cada linha mexe e o que impede de confirmá-la, de acordo com a operação e o local lido. */
export function situacaoDaLinha(
  operacao: Operacao,
  l: LinhaLida,
  contexto: ContextoDaLeitura,
): Situacao {
  const q = quantidadeDaLinha(l);
  const unidade = l.item.unidade;
  const comSaldo = (id: number) => l.enderecos.find((e) => e.localizacaoId === id);

  if (operacao === 'ENTRADA') {
    const aviso =
      contexto.contextoId === null && l.enderecos.length === 0
        ? 'Sem local lido e sem endereço: o saldo entra em “Sem endereço”.'
        : undefined;
    return { localizacaoId: contexto.contextoId, pendente: false, erro: q.erro, aviso };
  }

  let escolhido: number | null = null;
  if (operacao === 'TRANSFERENCIA') {
    if (contexto.origemId !== null) {
      if (!comSaldo(contexto.origemId)) {
        return {
          localizacaoId: contexto.origemId,
          pendente: false,
          erro: 'O item não tem saldo na origem escolhida.',
        };
      }
      escolhido = contexto.origemId;
    } else {
      // Sem origem, quem resolve é o campo De (o impedimento do lote avisa), não a linha.
      return { localizacaoId: null, pendente: false, erro: q.erro };
    }
  } else if (l.localizacaoId !== null && comSaldo(l.localizacaoId)) {
    escolhido = l.localizacaoId;
  } else if (contexto.contextoId !== null && comSaldo(contexto.contextoId)) {
    escolhido = contexto.contextoId;
  } else if (l.enderecos.length === 1) {
    escolhido = l.enderecos[0].localizacaoId;
  } else if (l.enderecos.length === 0) {
    return {
      localizacaoId: null,
      pendente: false,
      erro: 'Este item está sem saldo em qualquer endereço.',
    };
  }

  if (escolhido === null) return { localizacaoId: null, pendente: true, erro: q.erro };

  const disponivel = comSaldo(escolhido)?.quantidade ?? 0;
  let erro = q.erro;
  if (!erro && q.valor !== undefined && q.valor > disponivel) {
    erro = `Saldo insuficiente neste endereço: disponível ${formatQuantity(disponivel, unidade)}.`;
  }
  return { localizacaoId: escolhido, pendente: false, disponivel, erro };
}
