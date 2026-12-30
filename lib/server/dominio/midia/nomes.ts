/** O nome original só para exibir: sem caminho e sem caracteres de controle (o busboy já entrega em UTF-8). */
export function nomeParaExibir(original: string, padrao: string): string {
  const semCaminho = original.split(/[\\/]/).pop() ?? "";
  const limpo = semCaminho.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  return (limpo || padrao).slice(0, 255);
}

/** Título sugerido para um arquivo enviado sem título: o nome sem a extensão, cortado no limite do campo. */
export function tituloPadrao(nome: string, maximo: number, padrao = "Sem título"): string {
  const semExtensao = nome.replace(/\.[^./\\]{1,8}$/, "").trim();
  return (semExtensao || padrao).slice(0, maximo);
}
