import { StatusItem, TipoSugestaoLinha } from '../../api/generated';
import type {
  ImportarNotaFiscalDto,
  ItemResponseDto,
  LinhaDaPreviaDto,
  LinhaImportadaDto,
  PreviaNotaFiscalResponseDto,
  UnidadeResponseDto,
} from '../../api/generated';
import { formatMoney, formatNumber, parseDecimal } from '../../lib/format';
import { validarNumero } from '../../lib/numerico';

/** The item an "Item existente" line sends the entrada to (from the suggestion or the picker). */
export interface ItemDaLinha {
  id: number;
  codigo: string;
  descricao: string;
  unidade: string;
  unidadeFracionavel: boolean;
  status: string;
  possuiNp: boolean;
  quantidade: number;
}

/** What the user can edit of the item a "Criar novo" line creates (everything starts from the note). */
export interface NovoItemEstado {
  codigo: string;
  descricao: string;
  /** null: the category of the whole note. */
  categoriaId: number | null;
  unidade: string;
  fabricante: string;
  modelo: string;
  /** Empty: the localização of the whole note. */
  localizacao: string;
  valorUnitario: string;
}

export interface LinhaEstado {
  nItem: number;
  marcada: boolean;
  acao: 'CRIAR' | 'ENTRADA';
  quantidade: string;
  volume: string;
  item: ItemDaLinha | null;
  novoItem: NovoItemEstado;
  /** The projetos of this line; `null` = the ones of the whole note. */
  projetoIds: number[] | null;
  atualizarValorUnitario: boolean;
}

/** What is chosen once for the whole note and applies to every line that has no value of its own. */
export interface PadroesDaNota {
  categoriaId: number | null;
  projetoIds: number[];
  localizacao: string;
}

export type ErrosDaLinha = Partial<
  Record<
    | 'item'
    | 'quantidade'
    | 'volume'
    | 'codigo'
    | 'descricao'
    | 'categoria'
    | 'unidade'
    | 'valorUnitario',
    string
  >
>;

/** An item of the API (the picker) as the line keeps it. */
export const itemDaLinha = (item: ItemResponseDto): ItemDaLinha => ({
  id: item.id,
  codigo: item.codigo,
  descricao: item.descricao,
  unidade: item.unidade,
  unidadeFracionavel: item.unidadeFracionavel,
  status: item.status,
  possuiNp: !!item.np,
  quantidade: item.quantidade,
});

/** A quantity as the user would type it: comma, no thousands separator, up to 3 decimals. */
export const quantidadeDigitada = (valor: number): string =>
  formatNumber(valor).replace(/\./g, '');

const valorDigitado = (valor: number): string =>
  valor.toFixed(2).replace('.', ',');

/**
 * The first state of a line, from the preview: what the server suggested, marked unless it has an
 * impedimento. A new item starts with the note's issuer as its manufacturer.
 */
export function linhaInicial(
  linha: LinhaDaPreviaDto,
  emitente = '',
): LinhaEstado {
  const { sugestao } = linha;
  const existente =
    sugestao.tipo !== TipoSugestaoLinha.Nenhuma && sugestao.item;
  const novo = sugestao.itemNovo;
  return {
    nItem: linha.nItem,
    marcada: linha.marcadaPorPadrao,
    acao: existente ? 'ENTRADA' : 'CRIAR',
    // The quantity of the note, as is: a fraction in a whole unit stays visible and blocks the
    // confirmation until the user types a whole number.
    quantidade: quantidadeDigitada(linha.quantidade),
    volume: '',
    item: existente
      ? {
          id: existente.id,
          codigo: existente.codigo,
          descricao: existente.descricao,
          unidade: existente.unidade,
          unidadeFracionavel: existente.unidadeFracionavel,
          status: existente.status,
          possuiNp: existente.possuiNp,
          quantidade: existente.quantidade,
        }
      : null,
    novoItem: {
      codigo: novo?.codigo ?? linha.codigoFornecedor.slice(0, 40),
      descricao: novo?.descricao ?? linha.descricao.slice(0, 255),
      categoriaId: null,
      unidade: novo?.unidade ?? linha.unidade.slice(0, 20),
      fabricante: emitente.slice(0, 120),
      modelo: '',
      localizacao: '',
      valorUnitario: valorDigitado(novo?.valorUnitario ?? linha.valorUnitario),
    },
    projetoIds: null,
    atualizarValorUnitario: false,
  };
}

export const estadoInicial = (
  previa: PreviaNotaFiscalResponseDto,
): LinhaEstado[] =>
  previa.linhas.map(linha => linhaInicial(linha, previa.nota.emitente.nome));

/**
 * Does the unit of the line take fractions? An existing item says so itself; a new item's unit comes
 * from the catalog, or, while it is the unit the note suggested, from the server's answer.
 */
export function unidadeFracionavel(
  linha: LinhaEstado,
  daPrevia: LinhaDaPreviaDto,
  catalogo: UnidadeResponseDto[] | undefined,
): boolean {
  if (linha.acao === 'ENTRADA') {
    return linha.item?.unidadeFracionavel ?? false;
  }
  const nome = linha.novoItem.unidade.trim().toLowerCase();
  const doCatalogo = catalogo?.find(
    unidade => unidade.nome.trim().toLowerCase() === nome,
  );
  if (doCatalogo) {
    return doCatalogo.fracionavel;
  }
  const sugerido = daPrevia.sugestao.itemNovo;
  return !!sugerido && sugerido.unidade.trim().toLowerCase() === nome
    ? sugerido.unidadeFracionavel
    : false;
}

/** What is wrong with a MARKED line (the confirmation needs none); the messages are for the user. */
export function errosDaLinha(
  linha: LinhaEstado,
  fracionavel: boolean,
  padroes: PadroesDaNota,
): ErrosDaLinha {
  const erros: ErrosDaLinha = {};

  const formato = validarNumero(linha.quantidade, { inteiro: !fracionavel });
  const quantidade = parseDecimal(linha.quantidade);
  if (formato) {
    erros.quantidade = formato;
  } else if (
    quantidade === null ||
    Number.isNaN(quantidade) ||
    quantidade <= 0
  ) {
    erros.quantidade = 'Informe uma quantidade maior que zero.';
  } else if (quantidade > 999999999) {
    erros.quantidade = 'Informe uma quantidade de até 999.999.999.';
  }
  const formatoVolume = validarNumero(linha.volume, { inteiro: true });
  if (formatoVolume) {
    erros.volume = formatoVolume;
  }

  if (linha.acao === 'ENTRADA') {
    if (!linha.item) {
      erros.item = 'Escolha o item que recebe a entrada.';
    } else if (linha.item.status === StatusItem.Baixado) {
      erros.item = 'Este item está baixado e não aceita movimentação.';
    }
    return erros;
  }

  const novo = linha.novoItem;
  if (!novo.codigo.trim()) erros.codigo = 'Informe o código.';
  if (!novo.descricao.trim()) erros.descricao = 'Informe a descrição.';
  if (!novo.unidade.trim()) erros.unidade = 'Informe a unidade.';
  if (!novo.categoriaId && !padroes.categoriaId) {
    erros.categoria = 'Escolha a categoria (da linha ou da nota).';
  }
  const valor = parseDecimal(novo.valorUnitario);
  if (valor !== null && (Number.isNaN(valor) || valor < 0)) {
    erros.valorUnitario = 'Informe um valor em reais (ex.: 12,50).';
  }
  return erros;
}

/** The body of the import: only the marked lines, with the choices the user made (never data of the note). */
export function corpoDaImportacao(
  xml: string,
  linhas: LinhaEstado[],
  padroes: PadroesDaNota,
): ImportarNotaFiscalDto {
  const marcadas = linhas.filter(linha => linha.marcada);
  return {
    xml,
    categoriaIdPadrao: padroes.categoriaId ?? undefined,
    projetoIds: padroes.projetoIds.length > 0 ? padroes.projetoIds : undefined,
    localizacaoPadrao: padroes.localizacao.trim() || undefined,
    linhas: marcadas.map((linha): LinhaImportadaDto => {
      const base = {
        nItem: linha.nItem,
        quantidade: parseDecimal(linha.quantidade) as number,
        volume: linha.volume.trim() ? Number(linha.volume) : undefined,
        // Own projetos of the line only when the user changed them; otherwise the note's apply.
        projetoIds: linha.projetoIds ?? undefined,
      };
      if (linha.acao === 'ENTRADA') {
        return {
          ...base,
          acao: 'ENTRADA',
          itemId: linha.item?.id,
          atualizarValorUnitario: linha.atualizarValorUnitario || undefined,
        };
      }
      const novo = linha.novoItem;
      const valor = parseDecimal(novo.valorUnitario);
      return {
        ...base,
        acao: 'CRIAR',
        novoItem: {
          codigo: novo.codigo.trim(),
          descricao: novo.descricao.trim(),
          categoriaId: novo.categoriaId ?? undefined,
          unidade: novo.unidade.trim(),
          fabricante: novo.fabricante.trim() || undefined,
          modelo: novo.modelo.trim() || undefined,
          localizacao: novo.localizacao.trim() || undefined,
          valorUnitario: valor === null ? undefined : valor,
        },
      };
    }),
  };
}

/** "3 itens novos · 2 entradas · 1 ignorado · R$ 4.812,30": what Confirmar will do. */
export function resumoDaConferencia(
  linhas: LinhaEstado[],
  previa: PreviaNotaFiscalResponseDto,
  padroes: PadroesDaNota,
  nomesDosProjetos: Map<number, string>,
): string {
  const marcadas = linhas.filter(linha => linha.marcada);
  const novos = marcadas.filter(linha => linha.acao === 'CRIAR').length;
  const entradas = marcadas.length - novos;
  const ignoradas = linhas.length - marcadas.length;
  const total = marcadas.reduce((soma, linha) => {
    const daNota = previa.linhas.find(l => l.nItem === linha.nItem);
    const quantidade = parseDecimal(linha.quantidade);
    return (
      soma +
      (daNota && quantidade !== null && !Number.isNaN(quantidade)
        ? Math.round(quantidade * daNota.valorUnitario * 100) / 100
        : 0)
    );
  }, 0);
  const plural = (n: number, um: string, varios: string) =>
    `${n} ${n === 1 ? um : varios}`;
  const partes = [
    plural(novos, 'item novo', 'itens novos'),
    plural(
      entradas,
      'entrada em item existente',
      'entradas em itens existentes',
    ),
    plural(ignoradas, 'ignorado', 'ignorados'),
  ];
  const projetos = new Set<number>();
  for (const linha of marcadas) {
    const ids = linha.projetoIds ?? padroes.projetoIds;
    if (ids.length > 0) projetos.add(ids[0]);
  }
  if (projetos.size > 0) {
    partes.push(
      `alocação a ${[...projetos].map(id => nomesDosProjetos.get(id) ?? 'projeto').join(', ')}`,
    );
  }
  partes.push(formatMoney(total));
  return partes.join(' · ');
}

/**
 * Why a file cannot be read as a NF-e XML, before reading it (the server checks everything again):
 * not an `.xml`, empty, or bigger than the limit the API accepts.
 */
export function recusaDoArquivo(
  arquivo: { name: string; size: number },
  limiteKb: number,
): string | null {
  if (!/\.xml$/i.test(arquivo.name)) {
    return `“${arquivo.name}” não é um arquivo .xml. Escolha o XML da NF-e.`;
  }
  if (arquivo.size === 0) {
    return `“${arquivo.name}” está vazio.`;
  }
  if (arquivo.size > limiteKb * 1024) {
    return `“${arquivo.name}” passa de ${limiteKb} KB, o tamanho máximo de uma NF-e.`;
  }
  return null;
}
