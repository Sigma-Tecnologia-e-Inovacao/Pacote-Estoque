import { XMLParser, XMLValidator } from 'fast-xml-parser';
import {
  AvisoDaNota,
  LinhaDaNota,
  NfeInvalidaError,
  NotaFiscalLida,
  OpcoesDaLeitura,
} from './nota-fiscal';

const LIMITE_KB_PADRAO = 1024;
const LIMITE_LINHAS_PADRAO = 500;
/** `cStat` of an authorized NF-e: 100 (authorized) and 150 (authorized after the deadline). */
const CSTAT_AUTORIZADA = ['100', '150'];

/** The shape the parser gives (everything is text; groups can be objects, lists or missing). */
type No = Record<string, unknown>;

/**
 * Reads the XML of a NF-e (`nfeProc` with the protocol, or a bare `NFe`) into the domain. Pure:
 * no database, no Nest. Refuses with `NfeInvalidaError` what the system does not accept (not a
 * NF-e, model other than 55, homologation, bad key, no items, DOCTYPE, too big...) and reports as
 * warnings what only needs the user's attention. Groups it does not know (`imposto`, `IBSCBS`,
 * `Signature`...) are ignored.
 *
 * Every value is read as TEXT and converted here (the parser must not turn `0012` into 12 or the
 * CNPJ `02463394000301` into a number).
 */
export function lerNfe(
  xml: string,
  opcoes: OpcoesDaLeitura = {},
): NotaFiscalLida {
  const limiteKb = opcoes.limiteKb ?? LIMITE_KB_PADRAO;
  const limiteLinhas = opcoes.limiteLinhas ?? LIMITE_LINHAS_PADRAO;

  if (typeof xml !== 'string' || xml.trim() === '') {
    throw new NfeInvalidaError('O arquivo está vazio.');
  }
  if (Buffer.byteLength(xml, 'utf8') > limiteKb * 1024) {
    throw new NfeInvalidaError(`O arquivo passa de ${limiteKb} KB.`);
  }
  // A DOCTYPE (or an ENTITY) is how XML bombs and external entities get in: never accepted.
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(xml)) {
    throw new NfeInvalidaError('XML com DOCTYPE ou entidades não é aceito.');
  }
  if (XMLValidator.validate(xml) !== true) {
    throw new NfeInvalidaError('O arquivo não é um XML válido.');
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    parseTagValue: false,
    parseAttributeValue: false,
    processEntities: false,
    trimValues: true,
    isArray: nome => nome === 'det',
  });
  let documento: No;
  try {
    documento = parser.parse(xml) as No;
  } catch {
    throw new NfeInvalidaError('O arquivo não é um XML válido.');
  }

  const proc = no(documento.nfeProc);
  const nfe = no(proc?.NFe) ?? no(documento.NFe);
  const infNFe = no(nfe?.infNFe);
  if (!infNFe) {
    throw new NfeInvalidaError('O arquivo não é uma NF-e.');
  }

  const ide = no(infNFe.ide) ?? {};
  if (texto(ide.mod) !== '55') {
    throw new NfeInvalidaError('Só NF-e modelo 55 é aceita.');
  }
  if (texto(ide.tpAmb) === '2') {
    throw new NfeInvalidaError('Nota de homologação (teste) não é aceita.');
  }

  const protocolo = no(no(proc?.protNFe)?.infProt);
  const chave = lerChave(infNFe, protocolo);

  const avisos: AvisoDaNota[] = [];
  const autorizada = avaliarProtocolo(protocolo, avisos);

  const emit = no(infNFe.emit) ?? {};
  const emitenteCnpj = soDigitos(texto(emit.CNPJ) ?? texto(emit.CPF));
  const emitenteNome = texto(emit.xNome);
  if (!emitenteCnpj || !emitenteNome) {
    throw new NfeInvalidaError('A nota não identifica o emitente.');
  }

  const dest = no(infNFe.dest);
  const destinatarioCnpj =
    soDigitos(texto(dest?.CNPJ) ?? texto(dest?.CPF)) || null;
  const empresas = (opcoes.cnpjsEmpresa ?? [])
    .map(cnpj => soDigitos(cnpj))
    .filter(Boolean);
  if (
    empresas.length > 0 &&
    (!destinatarioCnpj || !empresas.includes(destinatarioCnpj))
  ) {
    avisos.push({
      codigo: 'DESTINATARIO_FORA_DA_EMPRESA',
      mensagem:
        'O destinatário da nota não é um CNPJ da empresa. Confira se a nota é mesmo para vocês.',
    });
  }

  const dets = (infNFe.det as unknown[] | undefined) ?? [];
  if (dets.length === 0) {
    throw new NfeInvalidaError('A nota não tem itens.');
  }
  if (dets.length > limiteLinhas) {
    throw new NfeInvalidaError(`A nota passa de ${limiteLinhas} itens.`);
  }
  const linhas = dets.map((det, indice) => lerLinha(no(det), indice, avisos));

  const total = no(no(infNFe.total)?.ICMSTot);
  const valorTotal =
    decimal(texto(total?.vNF), 2, 'o valor total da nota') ??
    arredonda2(linhas.reduce((soma, l) => soma + (l.valorTotal ?? 0), 0));

  return {
    chave,
    numero: obrigatorio(texto(ide.nNF), 'o número da nota'),
    serie: texto(ide.serie) ?? '',
    emitidaEm: lerEmissao(ide),
    emitente: { cnpj: emitenteCnpj, nome: emitenteNome },
    destinatarioCnpj,
    valorTotal,
    autorizada,
    linhas,
    avisos,
  };
}

// ------------------------------------------------------------------ helpers

/** The node as an object, or `undefined` when it is missing or plain text. */
function no(valor: unknown): No | undefined {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor)
    ? (valor as No)
    : undefined;
}

/** The text of a leaf (a leaf with attributes comes as `{ '#text': ... }`), trimmed; `undefined` if empty. */
function texto(valor: unknown): string | undefined {
  const bruto =
    typeof valor === 'string'
      ? valor
      : typeof valor === 'object' && valor !== null && '#text' in valor
      ? String((valor as No)['#text'])
      : undefined;
  const aparado = bruto?.trim();
  return aparado ? aparado : undefined;
}

const soDigitos = (valor: string | undefined): string =>
  (valor ?? '').replace(/\D/g, '');

function obrigatorio(valor: string | undefined, oQue: string): string {
  if (!valor) {
    throw new NfeInvalidaError(`A nota não informa ${oQue}.`);
  }
  return valor;
}

/**
 * Takes the 44-digit key from `protNFe` and from `infNFe@Id`; if both exist they must be the same;
 * the check digit (módulo 11) must be right.
 */
function lerChave(infNFe: No, protocolo: No | undefined): string {
  const doId = texto(infNFe['@_Id'])?.replace(/^NFe/i, '');
  const doProtocolo = texto(protocolo?.chNFe);
  if (doId && doProtocolo && doId !== doProtocolo) {
    throw new NfeInvalidaError(
      'A chave do protocolo não confere com a da nota.',
    );
  }
  const chave = doProtocolo ?? doId;
  if (!chave || !/^\d{44}$/.test(chave) || !digitoVerificadorConfere(chave)) {
    throw new NfeInvalidaError('Chave de acesso inválida.');
  }
  return chave;
}

/** Módulo 11 with weights 2..9 from the right, over the first 43 digits. */
export function digitoVerificadorConfere(chave: string): boolean {
  let peso = 2;
  let soma = 0;
  for (let i = 42; i >= 0; i -= 1) {
    soma += Number(chave[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const esperado = resto < 2 ? 0 : 11 - resto;
  return esperado === Number(chave[43]);
}

/** Without protocol or with a `cStat` other than 100/150 the note is read, with a warning. */
function avaliarProtocolo(
  protocolo: No | undefined,
  avisos: AvisoDaNota[],
): boolean {
  if (!protocolo) {
    avisos.push({
      codigo: 'SEM_PROTOCOLO',
      mensagem:
        'Nota sem protocolo de autorização: confirme na SEFAZ que ela foi autorizada.',
    });
    return false;
  }
  const cStat = texto(protocolo.cStat);
  if (cStat && CSTAT_AUTORIZADA.includes(cStat)) {
    return true;
  }
  const motivo = texto(protocolo.xMotivo);
  avisos.push({
    codigo: 'NAO_AUTORIZADA',
    mensagem: `A nota não consta como autorizada (situação ${
      cStat ?? 'desconhecida'
    }${motivo ? `: ${motivo}` : ''}).`,
  });
  return false;
}

function lerEmissao(ide: No): Date {
  const bruto = texto(ide.dhEmi) ?? texto(ide.dEmi);
  const data = bruto ? new Date(bruto) : undefined;
  if (!data || Number.isNaN(data.getTime())) {
    throw new NfeInvalidaError('A nota não tem data de emissão válida.');
  }
  return data;
}

function lerLinha(
  det: No | undefined,
  indice: number,
  avisos: AvisoDaNota[],
): LinhaDaNota {
  const prod = no(det?.prod);
  const nItem = Number(texto(det?.['@_nItem']) ?? indice + 1);
  if (!prod || !Number.isInteger(nItem) || nItem < 1) {
    throw new NfeInvalidaError(`O item ${indice + 1} da nota é inválido.`);
  }
  const rotulo = `o item ${nItem}`;
  const quantidadeOriginal = obrigatorio(
    texto(prod.qCom),
    `a quantidade d${rotulo}`,
  );
  const quantidade =
    decimal(quantidadeOriginal, 3, `a quantidade d${rotulo}`) ?? 0;
  if (quantidade <= 0) {
    throw new NfeInvalidaError(
      `A quantidade d${rotulo} deve ser maior que zero.`,
    );
  }
  const quantidadeInteira = !temFracao(quantidadeOriginal);
  if (!quantidadeInteira) {
    avisos.push({
      codigo: 'QUANTIDADE_FRACIONADA',
      mensagem: `A quantidade d${rotulo} (${quantidadeOriginal}) é fracionada.`,
      nItem,
    });
  }
  if (temMaisCasasQue(quantidadeOriginal, 3)) {
    avisos.push({
      codigo: 'QUANTIDADE_ARREDONDADA',
      mensagem: `A quantidade d${rotulo} (${quantidadeOriginal}) tem mais de 3 casas e foi arredondada para ${quantidade}.`,
      nItem,
    });
  }
  const ean = texto(prod.cEAN);

  return {
    nItem,
    codigoFornecedor: obrigatorio(texto(prod.cProd), `o código d${rotulo}`),
    descricao: obrigatorio(texto(prod.xProd), `a descrição d${rotulo}`),
    ean: !ean || /^SEM GTIN$/i.test(ean) ? null : ean,
    ncm: texto(prod.NCM) ?? null,
    cfop: texto(prod.CFOP) ?? null,
    unidade: obrigatorio(texto(prod.uCom), `a unidade d${rotulo}`),
    quantidade,
    quantidadeOriginal,
    quantidadeInteira,
    valorUnitario:
      decimal(texto(prod.vUnCom), 2, `o valor unitário d${rotulo}`) ?? 0,
    valorTotal: decimal(texto(prod.vProd), 2, `o valor d${rotulo}`) ?? null,
    pedido: texto(prod.xPed) ?? null,
  };
}

const arredonda2 = (valor: number): number => Math.round(valor * 100) / 100;

const FORMATO_DECIMAL = /^\d+(\.\d+)?$/;

/** `true` when the decimal text has a nonzero digit after the point ("2.5000", not "1.0000"). */
function temFracao(valor: string): boolean {
  const fracao = valor.split('.')[1] ?? '';
  return /[1-9]/.test(fracao);
}

function temMaisCasasQue(valor: string, casas: number): boolean {
  const fracao = valor.split('.')[1] ?? '';
  return /[1-9]/.test(fracao.slice(casas));
}

/**
 * Decimal TEXT ("2513.1300000000") to a number with `casas` decimals, rounding half up, by integer
 * arithmetic on the digits (a float would carry error). `undefined` when the text is absent; a
 * text that is not a plain decimal is refused.
 */
function decimal(
  valor: string | undefined,
  casas: number,
  oQue: string,
): number | undefined {
  if (valor === undefined) {
    return undefined;
  }
  if (!FORMATO_DECIMAL.test(valor)) {
    throw new NfeInvalidaError(`Valor inválido para ${oQue}: "${valor}".`);
  }
  const [inteira, fracao = ''] = valor.split('.');
  const mantidos = fracao.padEnd(casas, '0').slice(0, casas);
  let unidades = BigInt(inteira + mantidos);
  if (fracao.length > casas && Number(fracao[casas]) >= 5) {
    unidades += BigInt(1);
  }
  return Number(unidades) / 10 ** casas;
}
