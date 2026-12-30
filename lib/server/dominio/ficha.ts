/**
 * Regras da ficha de equipamento do catálogo (porte de `catalogo/domain/equipamento.ts` da
 * mesclagem anterior): os campos obrigatórios são os do formulário do catálogo antigo e valem
 * quando um item é marcado para o catálogo.
 */
export const REGRAS_DA_FICHA = {
  nomeMax: 120,
  marcaMax: 80,
  modeloMax: 80,
  descricaoCurtaMin: 10,
  descricaoCurtaMax: 300,
  descricaoCompletaMin: 20,
} as const;

/** Prefixo do `codigo` gerado para um item criado como equipamento (`EQP-0001`). */
export const PREFIXO_CODIGO = "EQP-";

/** `EQP-0001`: pelo menos quatro dígitos (mais quando a sequência passa de 9999). */
export const codigoDoEquipamento = (numero: number): string => `${PREFIXO_CODIGO}${String(numero).padStart(4, "0")}`;

export type UsoDeCategoria = "ITEM" | "EQUIPAMENTO" | "AMBOS";

export const categoriaServeEquipamento = (uso: UsoDeCategoria): boolean => uso === "EQUIPAMENTO" || uso === "AMBOS";

/** Texto digitado num formulário: aparado, e vazio significa "não informado" (o Oracle guarda '' como NULL de qualquer jeito). */
export const textoOuNulo = (valor: string | null | undefined): string | null => {
  const aparado = valor?.trim();
  return aparado ? aparado : null;
};

/** O ano de lançamento: de 1900 até o ano que vem (um produto anunciado para o ano seguinte). */
export function anoValido(ano: number, hoje: Date = new Date()): boolean {
  return Number.isInteger(ano) && ano >= 1900 && ano <= hoje.getFullYear() + 1;
}

export interface DadosObrigatoriosDaFicha {
  descricao: string;
  fabricante: string | null;
  modelo: string | null;
  anoLancamento: number | null;
  descricaoCurta: string | null;
  descricaoCompleta: string | null;
}

/** Campo -> mensagem (em português, para o usuário) de cada regra que os dados quebram; vazio = tudo certo. */
export function problemasDaFicha(d: DadosObrigatoriosDaFicha, hoje: Date = new Date()): Record<string, string> {
  const r = REGRAS_DA_FICHA;
  const p: Record<string, string> = {};

  const descricao = d.descricao.trim();
  if (descricao.length < 2) p.descricao = "A descrição deve ter pelo menos 2 caracteres.";
  else if (descricao.length > r.nomeMax) p.descricao = `Para o catálogo, a descrição deve ter no máximo ${r.nomeMax} caracteres.`;

  const marca = d.fabricante?.trim() ?? "";
  if (!marca) p.fabricante = "Para o catálogo, informe o fornecedor (marca).";
  else if (marca.length > r.marcaMax) p.fabricante = `Para o catálogo, o fornecedor deve ter no máximo ${r.marcaMax} caracteres.`;

  const modelo = d.modelo?.trim() ?? "";
  if (!modelo) p.modelo = "Para o catálogo, informe o modelo.";
  else if (modelo.length > r.modeloMax) p.modelo = `Para o catálogo, o modelo deve ter no máximo ${r.modeloMax} caracteres.`;

  if (d.anoLancamento === null) p.anoLancamento = "Para o catálogo, informe o ano de lançamento.";
  else if (!anoValido(d.anoLancamento, hoje)) p.anoLancamento = "Ano de lançamento inválido (de 1900 até o próximo ano).";

  const curta = d.descricaoCurta?.trim() ?? "";
  if (curta.length < r.descricaoCurtaMin) {
    p.descricaoCurta = `Para o catálogo, a descrição curta deve ter pelo menos ${r.descricaoCurtaMin} caracteres.`;
  } else if (curta.length > r.descricaoCurtaMax) {
    p.descricaoCurta = `A descrição curta deve ter no máximo ${r.descricaoCurtaMax} caracteres.`;
  }

  const completa = d.descricaoCompleta?.trim() ?? "";
  if (completa.length < r.descricaoCompletaMin) {
    p.descricaoCompleta = `Para o catálogo, a descrição completa deve ter pelo menos ${r.descricaoCompletaMin} caracteres.`;
  }
  return p;
}
