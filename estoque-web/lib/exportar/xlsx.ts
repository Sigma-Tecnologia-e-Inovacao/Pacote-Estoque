import type { ColunaExport, TipoColuna, ValorCelula } from './tipos';
import { criarZip } from './zip';

/**
 * Excel workbook (.xlsx) of a list, written by hand (a ZIP of XML files): one
 * sheet, bold header with a frozen first row and a filter, real numbers and
 * real dates (so the sheet can sort and sum them), no dependency.
 */

// Style index of each column type (see `ESTILOS` below).
const ESTILO: Record<TipoColuna, number> = {
  texto: 0,
  inteiro: 2,
  decimal: 3,
  moeda: 4,
  data: 5,
  dataHora: 6,
};

const ESTILO_CABECALHO = 1;

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy\\ hh:mm"/><numFmt numFmtId="167" formatCode="#,##0.###"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const escaparXml = (texto: string) =>
  texto
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** A1, B1, …, Z1, AA1 … */
function referencia(coluna: number, linha: number): string {
  let letras = '';
  let n = coluna + 1;
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return `${letras}${linha}`;
}

/** Excel stores a date as the days since 1899-12-30; the wall-clock fields are used, with no time zone. */
export function serialExcel(data: Date): number {
  const ms =
    Date.UTC(
      data.getFullYear(),
      data.getMonth(),
      data.getDate(),
      data.getHours(),
      data.getMinutes(),
      data.getSeconds(),
    ) - Date.UTC(1899, 11, 30);
  return ms / 86_400_000;
}

function celula(
  valor: ValorCelula,
  tipo: TipoColuna,
  ref: string,
): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    const serial = serialExcel(
      tipo === 'dataHora'
        ? valor
        : new Date(valor.getFullYear(), valor.getMonth(), valor.getDate()),
    );
    const estilo = tipo === 'dataHora' ? ESTILO.dataHora : ESTILO.data;
    return `<c r="${ref}" s="${estilo}"><v>${serial}</v></c>`;
  }
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return null;
    return `<c r="${ref}" s="${ESTILO[tipo]}"><v>${valor}</v></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(
    valor,
  )}</t></is></c>`;
}

/** The bytes of the .xlsx of a list. */
export function gerarXlsx<T>(
  colunas: readonly ColunaExport<T>[],
  linhas: readonly T[],
  nomePlanilha = 'Lista',
): Uint8Array {
  const larguras = colunas.map(c => c.header.length);
  const corpo: string[] = [];

  corpo.push(
    `<row r="1">${colunas
      .map(
        (c, i) =>
          `<c r="${referencia(i, 1)}" s="${ESTILO_CABECALHO}" t="inlineStr"><is><t>${escaparXml(
            c.header,
          )}</t></is></c>`,
      )
      .join('')}</row>`,
  );

  linhas.forEach((linha, indice) => {
    const numero = indice + 2;
    const celulas: string[] = [];
    colunas.forEach((coluna, i) => {
      const tipo = coluna.tipo ?? 'texto';
      const valor = coluna.valor(linha);
      const xml = celula(valor, tipo, referencia(i, numero));
      if (xml) {
        celulas.push(xml);
        const tamanho =
          typeof valor === 'string'
            ? valor.length
            : valor instanceof Date
              ? 16
              : String(valor).length + 3;
        larguras[i] = Math.max(larguras[i], Math.min(tamanho, 60));
      }
    });
    corpo.push(`<row r="${numero}">${celulas.join('')}</row>`);
  });

  const ultima = referencia(
    Math.max(colunas.length - 1, 0),
    Math.max(linhas.length + 1, 1),
  );
  const planilha = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:${ultima}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${larguras
    .map(
      (l, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${Math.max(l + 2, 8)}" customWidth="1"/>`,
    )
    .join('')}</cols>
<sheetData>${corpo.join('')}</sheetData>
<autoFilter ref="A1:${ultima}"/>
</worksheet>`;

  return criarZip([
    {
      nome: '[Content_Types].xml',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      nome: '_rels/.rels',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nome: 'xl/workbook.xml',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escaparXml(
        nomePlanilha.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '),
      )}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      nome: 'xl/_rels/workbook.xml.rels',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { nome: 'xl/styles.xml', conteudo: ESTILOS },
    { nome: 'xl/worksheets/sheet1.xml', conteudo: planilha },
  ]);
}
