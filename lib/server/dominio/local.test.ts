import { describe, expect, it } from "vitest";
import {
  CODIGOS_DE_SISTEMA,
  NOME_MAX_LOCAL,
  SIGLA_RESERVADA,
  type Local,
  avaliarCriacao,
  avaliarInativacao,
  avaliarMovimento,
  avaliarReativacao,
  avaliarRenomeacao,
  caminhoDe,
  chaveDoNome,
  codigoValido,
  descendentesDe,
  filhosAtivosDe,
  normalizarCodigo,
  normalizarSigla,
  podeReceberSaldo,
  siglaValida,
  sugerirCodigo,
  temCiclo,
  textoDoCaminho,
  validarCodigo,
} from "./local";

const local = (id: number, nome: string, paiId: number | null = null, extra: Partial<Local> = {}): Local => ({
  id,
  codigo: `LOC-${id}`,
  nome,
  paiId,
  ativo: true,
  sistema: false,
  localTipoId: null,
  descricao: null,
  ...extra,
});

// Árvore: 1 Laboratório > 2 Coluna 1 > 3 Prateleira 3 ; 1 > 4 Coluna 2 ; 5 Almoxarifado (outra raiz)
const arvore = (): Local[] => [
  local(1, "Laboratório"),
  local(2, "Coluna 1", 1),
  local(3, "Prateleira 3", 2),
  local(4, "Coluna 2", 1),
  local(5, "Almoxarifado"),
];

describe("código", () => {
  it("normaliza com trim e maiúsculas", () => {
    expect(normalizarCodigo("  lab-01 ")).toBe("LAB-01");
  });
  it("aceita 2 a 20 caracteres A-Z, 0-9 e hífen (não no início)", () => {
    expect(codigoValido("AB")).toBe(true);
    expect(codigoValido("A1")).toBe(true);
    expect(codigoValido("LAB-0001")).toBe(true);
    expect(codigoValido("A".repeat(20))).toBe(true);
  });
  it("recusa curto, longo, hífen no início e caractere inválido", () => {
    expect(codigoValido("A")).toBe(false);
    expect(codigoValido("A".repeat(21))).toBe(false);
    expect(codigoValido("-AB")).toBe(false);
    expect(codigoValido("AB_C")).toBe(false);
    expect(codigoValido("AB C")).toBe(false);
    expect(codigoValido("AÇ-1")).toBe(false);
    expect(codigoValido("")).toBe(false);
  });
  it("codigoValido não normaliza sozinho; validarCodigo sim (minúsculas passam)", () => {
    expect(codigoValido("lab-01")).toBe(false);
    expect(validarCodigo("lab-01")).toBeNull();
    expect(validarCodigo(" lab-01 ")).toBeNull();
    expect(validarCodigo("x")).toEqual({ codigo: "CODIGO_INVALIDO" });
    expect(validarCodigo("a_b")).toEqual({ codigo: "CODIGO_INVALIDO" });
  });
  it("códigos de sistema são fixos e válidos", () => {
    expect(CODIGOS_DE_SISTEMA).toEqual(["RECEB", "SEM-END"]);
    for (const c of CODIGOS_DE_SISTEMA) expect(codigoValido(c)).toBe(true);
  });
});

describe("sugerirCodigo", () => {
  it("usa a sigla e completa o número com zeros até 4 dígitos", () => {
    expect(sugerirCodigo("PRT", 1)).toBe("PRT-0001");
    expect(sugerirCodigo("AB", 42)).toBe("AB-0042");
  });
  it("sem sigla usa END", () => {
    expect(sugerirCodigo(null, 7)).toBe("END-0007");
  });
  it("normaliza a sigla para maiúsculas", () => {
    expect(sugerirCodigo("prt", 3)).toBe("PRT-0003");
  });
  it("não corta número com mais de 4 dígitos", () => {
    expect(sugerirCodigo("PRT", 12345)).toBe("PRT-12345");
    expect(sugerirCodigo(null, 10000)).toBe("END-10000");
  });
  it("sigla inválida cai em END", () => {
    expect(sugerirCodigo("A", 1)).toBe("END-0001");
    expect(sugerirCodigo("ABCDE", 1)).toBe("END-0001");
    expect(sugerirCodigo("A1", 1)).toBe("END-0001");
  });
  it("o resultado é um código válido", () => {
    expect(codigoValido(sugerirCodigo("ABCD", 99999))).toBe(true);
    expect(sugerirCodigo("PRT", 123456)).toBe("PRT-123456");
    expect(sugerirCodigo(" prt ", 1)).toBe("PRT-0001");
  });
  it("número da sequência inválido lança erro (0, negativo, fração, NaN, infinito)", () => {
    for (const n of [0, -1, -5, 1.5, NaN, Infinity]) {
      expect(() => sugerirCodigo(null, n)).toThrow("Localização: número da sequência inválido.");
    }
  });
  it("número que estoura os 20 caracteres lança erro em vez de devolver código inválido", () => {
    expect(() => sugerirCodigo("ABCD", 1e15)).toThrow();
    expect(() => sugerirCodigo("ABCD", Number.MAX_SAFE_INTEGER)).toThrow();
  });
});

describe("sigla do tipo de local", () => {
  it("normaliza com trim e maiúsculas", () => {
    expect(normalizarSigla("  prt ")).toBe("PRT");
  });
  it("aceita null e 2 a 4 letras", () => {
    expect(siglaValida(null)).toBe(true);
    expect(siglaValida("ab")).toBe(true);
    expect(siglaValida("ABCD")).toBe(true);
  });
  it("END é reservada (prefixo do gatilho do banco), em qualquer caixa", () => {
    expect(SIGLA_RESERVADA).toBe("END");
    expect(siglaValida("END")).toBe(false);
    expect(siglaValida(" end ")).toBe(false);
    expect(siglaValida("ENDS")).toBe(true);
  });
  it("recusa 1 letra, 5 letras, número, vazio e símbolo", () => {
    expect(siglaValida("A")).toBe(false);
    expect(siglaValida("ABCDE")).toBe(false);
    expect(siglaValida("A1")).toBe(false);
    expect(siglaValida("")).toBe(false);
    expect(siglaValida("A-B")).toBe(false);
  });
});

describe("chaveDoNome", () => {
  it("ignora caixa e espaços nas pontas", () => {
    expect(chaveDoNome("  Prateleira 3 ")).toBe(chaveDoNome("PRATELEIRA 3"));
    expect(chaveDoNome(" Ab ")).toBe("ab");
  });
  it("NFC e NFD do mesmo texto colidem", () => {
    const nfc = "Laboratório".normalize("NFC");
    const nfd = "Laboratório".normalize("NFD");
    expect(nfd).not.toBe(nfc);
    expect(chaveDoNome(nfd)).toBe(chaveDoNome(nfc));
    expect(avaliarCriacao({ paiId: null, pai: null, irmaosAtivos: [local(1, nfc)], nome: nfd, paiTemSaldo: false })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
  it("espaço interno continua diferenciando", () => {
    expect(chaveDoNome("A B")).not.toBe(chaveDoNome("AB"));
  });
});

describe("podeReceberSaldo", () => {
  it("só local ativo sem filhos ativos", () => {
    expect(podeReceberSaldo({ ativo: true, temFilhosAtivos: false })).toBe(true);
    expect(podeReceberSaldo({ ativo: true, temFilhosAtivos: true })).toBe(false);
    expect(podeReceberSaldo({ ativo: false, temFilhosAtivos: false })).toBe(false);
    expect(podeReceberSaldo({ ativo: false, temFilhosAtivos: true })).toBe(false);
  });
});

describe("utilitários da árvore", () => {
  it("descendentesDe devolve todos, em qualquer profundidade, sem o próprio", () => {
    expect(descendentesDe(arvore(), 1).sort()).toEqual([2, 3, 4]);
    expect(descendentesDe(arvore(), 2)).toEqual([3]);
    expect(descendentesDe(arvore(), 3)).toEqual([]);
    expect(descendentesDe(arvore(), 5)).toEqual([]);
  });
  it("descendentesDe de id inexistente é vazio", () => {
    expect(descendentesDe(arvore(), 99)).toEqual([]);
  });
  it("descendentesDe inclui inativos (a árvore é estrutural)", () => {
    const locais = [local(1, "A"), local(2, "B", 1, { ativo: false }), local(3, "C", 2)];
    expect(descendentesDe(locais, 1).sort()).toEqual([2, 3]);
  });
  it("descendentesDe não trava nem repete com ciclo quebrado", () => {
    const ciclo = [local(1, "A", 3), local(2, "B", 1), local(3, "C", 2)];
    const r = descendentesDe(ciclo, 1);
    expect(r.sort()).toEqual([2, 3]);
    expect(r).not.toContain(1);
  });
  it("descendentesDe com auto-referência não trava", () => {
    expect(descendentesDe([local(1, "A", 1)], 1)).toEqual([]);
  });
  it("caminhoDe devolve da raiz até o local", () => {
    expect(caminhoDe(arvore(), 3).map((l) => l.id)).toEqual([1, 2, 3]);
    expect(caminhoDe(arvore(), 1).map((l) => l.id)).toEqual([1]);
  });
  it("caminhoDe de id inexistente é vazio; pai ausente interrompe no que existe", () => {
    expect(caminhoDe(arvore(), 99)).toEqual([]);
    expect(caminhoDe([local(2, "Órfão", 77)], 2).map((l) => l.id)).toEqual([2]);
  });
  it("caminhoDe não trava com ciclo", () => {
    const ciclo = [local(1, "A", 2), local(2, "B", 1)];
    // Sobe de 1 para 2 e, ao voltar a 1 (já visitado), para: [1, 2] invertido = [2, 1].
    expect(caminhoDe(ciclo, 1).map((l) => l.id)).toEqual([2, 1]);
  });
  it("textoDoCaminho junta os nomes com o separador", () => {
    expect(textoDoCaminho(arvore(), 3)).toBe("Laboratório > Coluna 1 > Prateleira 3");
    expect(textoDoCaminho(arvore(), 3, " / ")).toBe("Laboratório / Coluna 1 / Prateleira 3");
    expect(textoDoCaminho(arvore(), 99)).toBe("");
  });
  it("temCiclo: árvore sã não tem; ciclo e auto-referência têm", () => {
    expect(temCiclo(arvore())).toBe(false);
    expect(temCiclo([])).toBe(false);
    expect(temCiclo([local(1, "A", 1)])).toBe(true);
    expect(temCiclo([local(1, "A", 3), local(2, "B", 1), local(3, "C", 2)])).toBe(true);
    // Ciclo que não inclui a raiz do percurso: 4 -> 1 -> 2 -> 1
    expect(temCiclo([local(1, "A", 2), local(2, "B", 1), local(4, "D", 1)])).toBe(true);
  });
  it("filhosAtivosDe só devolve filhos diretos ativos", () => {
    const locais = [...arvore(), local(6, "Coluna 3", 1, { ativo: false })];
    expect(filhosAtivosDe(locais, 1).map((l) => l.id)).toEqual([2, 4]);
    expect(filhosAtivosDe(locais, 3)).toEqual([]);
  });
  it("filhosAtivosDe não devolve o próprio local com auto-referência", () => {
    expect(filhosAtivosDe([local(1, "A", 1)], 1)).toEqual([]);
  });
  it("temCiclo com pai inexistente (órfão) não é ciclo", () => {
    expect(temCiclo([local(2, "Órfão", 77)])).toBe(false);
  });
});

describe("avaliarCriacao", () => {
  const pai = local(2, "Coluna 1", 1);
  const base = { paiId: 2, pai, irmaosAtivos: [] as Local[], nome: "Prateleira", paiTemSaldo: false };

  it("filho num pai bom e nome livre é permitido", () => {
    expect(avaliarCriacao(base)).toBeNull();
  });
  it("raiz só exige nome válido e livre entre as raízes ativas", () => {
    expect(avaliarCriacao({ paiId: null, pai: null, irmaosAtivos: [], nome: "Raiz", paiTemSaldo: false })).toBeNull();
    expect(avaliarCriacao({ paiId: null, pai: null, irmaosAtivos: [local(5, "Almoxarifado")], nome: " almoxarifado ", paiTemSaldo: false })).toEqual({
      codigo: "NOME_DUPLICADO_NO_PAI",
    });
  });
  it("pai informado mas não encontrado", () => {
    expect(avaliarCriacao({ ...base, pai: null })).toEqual({ codigo: "PAI_INEXISTENTE" });
  });
  it("pai inativo", () => {
    expect(avaliarCriacao({ ...base, pai: { ...pai, ativo: false } })).toEqual({ codigo: "PAI_INATIVO" });
  });
  it("pai de sistema nunca recebe filhos", () => {
    expect(avaliarCriacao({ ...base, pai: { ...pai, sistema: true, codigo: "RECEB" } })).toEqual({ codigo: "PAI_DE_SISTEMA" });
  });
  it("pai com saldo: transfira antes", () => {
    expect(avaliarCriacao({ ...base, paiTemSaldo: true })).toEqual({ codigo: "PAI_COM_SALDO" });
  });
  it("nome igual a irmão ativo no mesmo pai, ignorando caixa e espaços", () => {
    expect(avaliarCriacao({ ...base, irmaosAtivos: [local(9, "prateleira", 2)], nome: "  PRATELEIRA  " })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
  it("nome igual a irmão INATIVO é permitido", () => {
    expect(avaliarCriacao({ ...base, irmaosAtivos: [local(9, "Prateleira", 2, { ativo: false })] })).toBeNull();
  });
  it("mesmo nome em pais diferentes é permitido; no mesmo pai, não", () => {
    // O DOMÍNIO implementa a regra por pai. O banco ainda mantém a unicidade GLOBAL do nome nesta
    // etapa, e isso é checado pela camada de repositório, não aqui.
    const emOutroPai = local(50, "Prateleira", 4); // existe, mas fora dos irmãos do destino
    expect(emOutroPai.paiId).not.toBe(pai.id);
    expect(avaliarCriacao({ ...base, nome: "Prateleira", irmaosAtivos: [] })).toBeNull();
    expect(avaliarCriacao({ ...base, nome: "Prateleira", irmaosAtivos: [local(51, "Prateleira", 2)] })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
  it("raiz ignora paiTemSaldo", () => {
    expect(avaliarCriacao({ paiId: null, pai: null, irmaosAtivos: [], nome: "R", paiTemSaldo: true })).toBeNull();
  });
  it("pai com id diferente de paiId é PAI_INEXISTENTE", () => {
    expect(avaliarCriacao({ ...base, paiId: 3 })).toEqual({ codigo: "PAI_INEXISTENTE" });
  });
  it("CODIGO_RESERVADO: END-<dígitos> digitado é proibido (depois de CODIGO_INVALIDO)", () => {
    expect(avaliarCriacao({ ...base, codigo: "END-0001" })).toEqual({ codigo: "CODIGO_RESERVADO" });
    expect(avaliarCriacao({ ...base, codigo: "end-0007" })).toEqual({ codigo: "CODIGO_RESERVADO" });
    expect(avaliarCriacao({ ...base, codigo: " End-12345 " })).toEqual({ codigo: "CODIGO_RESERVADO" });
    expect(avaliarCriacao({ ...base, codigo: "END-1-" })).toBeNull();
    expect(avaliarCriacao({ ...base, codigo: "END-A1" })).toBeNull();
    expect(avaliarCriacao({ ...base, codigo: "ENDX-1" })).toBeNull();
    expect(avaliarCriacao({ ...base, codigo: "END_1" })).toEqual({ codigo: "CODIGO_INVALIDO" });
  });
  it("códigos END-0001 já gravados continuam válidos; RECEB e SEM-END também", () => {
    expect(codigoValido("END-0001")).toBe(true);
    expect(validarCodigo("end-0001")).toBeNull();
    expect(avaliarCriacao({ ...base, codigo: "RECEB" })).toBeNull();
    expect(avaliarCriacao({ ...base, codigo: "SEM-END" })).toBeNull();
  });
  it("nome vazio ou acima de 120 é inválido; 120 passa", () => {
    expect(avaliarCriacao({ ...base, nome: "   " })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarCriacao({ ...base, nome: "x".repeat(NOME_MAX_LOCAL + 1) })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarCriacao({ ...base, nome: "x".repeat(NOME_MAX_LOCAL) })).toBeNull();
    expect(NOME_MAX_LOCAL).toBe(120);
  });
  it("o nome não pode ter o caractere '>' (ele separa os níveis do caminho: Estante > Gaveta)", () => {
    expect(avaliarCriacao({ ...base, nome: "Estante > Gaveta" })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarCriacao({ ...base, nome: "A>B" })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarCriacao({ ...base, nome: "Gaveta 3 (A-B)" })).toBeNull();
  });
  it("código informado e inválido; código minúsculo é aceito (normalizado)", () => {
    expect(avaliarCriacao({ ...base, codigo: "a" })).toEqual({ codigo: "CODIGO_INVALIDO" });
    expect(avaliarCriacao({ ...base, codigo: "prt-01" })).toBeNull();
  });
  it("ordem: NOME_INVALIDO, CODIGO_INVALIDO, PAI_INEXISTENTE, PAI_INATIVO, PAI_DE_SISTEMA, PAI_COM_SALDO, NOME_DUPLICADO_NO_PAI", () => {
    const tudoErrado = {
      paiId: 2,
      pai: { ...pai, ativo: false, sistema: true },
      irmaosAtivos: [local(9, "Prateleira", 2)],
      nome: "Prateleira",
      codigo: "x",
      paiTemSaldo: true,
    };
    expect(avaliarCriacao({ ...tudoErrado, nome: "" })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarCriacao(tudoErrado)).toEqual({ codigo: "CODIGO_INVALIDO" });
    expect(avaliarCriacao({ ...tudoErrado, codigo: "OK" , pai: null })).toEqual({ codigo: "PAI_INEXISTENTE" });
    expect(avaliarCriacao({ ...tudoErrado, codigo: "OK" })).toEqual({ codigo: "PAI_INATIVO" });
    expect(avaliarCriacao({ ...tudoErrado, codigo: "OK", pai: { ...pai, sistema: true } })).toEqual({ codigo: "PAI_DE_SISTEMA" });
    expect(avaliarCriacao({ ...tudoErrado, codigo: "OK", pai })).toEqual({ codigo: "PAI_COM_SALDO" });
    expect(avaliarCriacao({ ...tudoErrado, codigo: "OK", pai, paiTemSaldo: false })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
});

describe("avaliarRenomeacao", () => {
  const alvo = local(3, "Prateleira 3", 2);
  it("renomear para nome livre é permitido", () => {
    expect(avaliarRenomeacao({ local: alvo, nome: "Prateleira 9", irmaosAtivos: [alvo] })).toBeNull();
  });
  it("local de sistema não renomeia", () => {
    expect(avaliarRenomeacao({ local: { ...alvo, sistema: true }, nome: "Outro", irmaosAtivos: [] })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
  });
  it("nome inválido", () => {
    expect(avaliarRenomeacao({ local: alvo, nome: " ", irmaosAtivos: [] })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarRenomeacao({ local: alvo, nome: "x".repeat(121), irmaosAtivos: [] })).toEqual({ codigo: "NOME_INVALIDO" });
  });
  it("colide com irmão ativo; o próprio local na lista não conta (mudar só a caixa passa)", () => {
    expect(avaliarRenomeacao({ local: alvo, nome: "prateleira 4", irmaosAtivos: [alvo, local(7, "Prateleira 4", 2)] })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
    expect(avaliarRenomeacao({ local: alvo, nome: "PRATELEIRA 3", irmaosAtivos: [alvo] })).toBeNull();
  });
  it("irmão inativo não colide", () => {
    expect(avaliarRenomeacao({ local: alvo, nome: "Prateleira 4", irmaosAtivos: [local(7, "Prateleira 4", 2, { ativo: false })] })).toBeNull();
  });
  it("ordem: LOCAL_DE_SISTEMA, NOME_INVALIDO, NOME_DUPLICADO_NO_PAI", () => {
    const sis = { ...alvo, sistema: true };
    const dup = [local(7, "Outro", 2)];
    expect(avaliarRenomeacao({ local: sis, nome: "", irmaosAtivos: dup })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
    expect(avaliarRenomeacao({ local: alvo, nome: "", irmaosAtivos: [local(7, "", 2)] })).toEqual({ codigo: "NOME_INVALIDO" });
    expect(avaliarRenomeacao({ local: alvo, nome: "outro", irmaosAtivos: dup })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
  it("local inativo pode renomear para nome de irmão ativo (a reativação confere); o ativo não", () => {
    const dup = [local(7, "x", 2)];
    expect(avaliarRenomeacao({ local: { ...alvo, ativo: false }, nome: "X", irmaosAtivos: dup })).toBeNull();
    expect(avaliarRenomeacao({ local: alvo, nome: "X", irmaosAtivos: dup })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
});

describe("avaliarMovimento", () => {
  // 1 > 2 > 3 > 4 (cadeia A->B->C->D) e 10 raiz livre, 11 raiz.
  const locais = [local(1, "A"), local(2, "B", 1), local(3, "C", 2), local(4, "D", 3), local(10, "Destino"), local(11, "Outra")];
  const porId = (id: number) => locais.find((l) => l.id === id) ?? null;
  const pedido = (id: number, novoPaiId: number | null, extra: Record<string, unknown> = {}) => ({
    local: porId(id)!,
    novoPaiId,
    novoPai: novoPaiId === null ? null : porId(novoPaiId),
    descendentesIds: descendentesDe(locais, id),
    irmaosAtivosDoDestino: [] as Local[],
    novoPaiTemSaldo: false,
    ...extra,
  });

  it("mover para outro pai bom é permitido", () => {
    expect(avaliarMovimento(pedido(2, 10))).toBeNull();
  });
  it("virar raiz é permitido", () => {
    expect(avaliarMovimento(pedido(2, null))).toBeNull();
  });
  it("local de sistema não move", () => {
    const p = pedido(10, 11);
    expect(avaliarMovimento({ ...p, local: { ...p.local, sistema: true } })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
  });
  it("mesmo pai: sem mudança (inclusive raiz para raiz)", () => {
    expect(avaliarMovimento(pedido(2, 1))).toEqual({ codigo: "SEM_MUDANCA" });
    expect(avaliarMovimento(pedido(10, null))).toEqual({ codigo: "SEM_MUDANCA" });
  });
  it("para si mesmo", () => {
    expect(avaliarMovimento(pedido(2, 2))).toEqual({ codigo: "PAI_E_O_PROPRIO" });
  });
  it("ciclo indireto: A para dentro de C (A->B->C)", () => {
    expect(avaliarMovimento(pedido(1, 3))).toEqual({ codigo: "PAI_E_DESCENDENTE" });
  });
  it("descendente profundo: A para dentro de D", () => {
    expect(avaliarMovimento(pedido(1, 4))).toEqual({ codigo: "PAI_E_DESCENDENTE" });
  });
  it("mover para o avô (não é descendente) é permitido", () => {
    expect(avaliarMovimento(pedido(4, 1))).toBeNull();
  });
  it("novo pai inexistente, inativo, de sistema, com saldo", () => {
    expect(avaliarMovimento({ ...pedido(2, 10), novoPai: null })).toEqual({ codigo: "PAI_INEXISTENTE" });
    expect(avaliarMovimento({ ...pedido(2, 10), novoPai: { ...porId(10)!, ativo: false } })).toEqual({ codigo: "PAI_INATIVO" });
    expect(avaliarMovimento({ ...pedido(2, 10), novoPai: { ...porId(10)!, sistema: true } })).toEqual({ codigo: "PAI_DE_SISTEMA" });
    expect(avaliarMovimento(pedido(2, 10, { novoPaiTemSaldo: true }))).toEqual({ codigo: "PAI_COM_SALDO" });
  });
  it("nome duplicado no destino, só entre ativos e sem contar o próprio", () => {
    const dup = local(20, "b", 10);
    expect(avaliarMovimento(pedido(2, 10, { irmaosAtivosDoDestino: [dup] }))).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
    expect(avaliarMovimento(pedido(2, 10, { irmaosAtivosDoDestino: [{ ...dup, ativo: false }] }))).toBeNull();
    expect(avaliarMovimento(pedido(2, 10, { irmaosAtivosDoDestino: [porId(2)!] }))).toBeNull();
  });
  it("virar raiz com nome igual a uma raiz ativa é duplicado", () => {
    expect(avaliarMovimento(pedido(2, null, { irmaosAtivosDoDestino: [local(30, "B")] }))).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
  it("local inativo pode mover para onde há nome igual de irmão ativo (a reativação confere); o ativo não", () => {
    const dup = [local(20, "b", 10)];
    const ina = { ...porId(2)!, ativo: false };
    expect(avaliarMovimento({ ...pedido(2, 10, { irmaosAtivosDoDestino: dup }), local: ina })).toBeNull();
    expect(avaliarMovimento(pedido(2, 10, { irmaosAtivosDoDestino: dup }))).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
  it("novoPai com id diferente de novoPaiId é PAI_INEXISTENTE", () => {
    expect(avaliarMovimento({ ...pedido(2, 10), novoPai: porId(11) })).toEqual({ codigo: "PAI_INEXISTENTE" });
  });
  it("PAI_E_O_PROPRIO vem antes de PAI_INEXISTENTE", () => {
    expect(avaliarMovimento({ ...pedido(2, 2), novoPai: null })).toEqual({ codigo: "PAI_E_O_PROPRIO" });
  });
  it("ordem: SISTEMA, SEM_MUDANCA, PAI_E_O_PROPRIO, PAI_E_DESCENDENTE, PAI_INEXISTENTE, PAI_INATIVO, PAI_DE_SISTEMA, PAI_COM_SALDO, NOME_DUPLICADO", () => {
    const sis = pedido(2, 1);
    expect(avaliarMovimento({ ...sis, local: { ...sis.local, sistema: true } })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
    // Mesmo pai e também "o próprio" é impossível; SEM_MUDANCA vem antes do resto.
    expect(avaliarMovimento({ ...pedido(2, 1), novoPai: { ...porId(1)!, ativo: false } })).toEqual({ codigo: "SEM_MUDANCA" });
    // Descendente que também está inativo/com saldo: ciclo vence.
    expect(avaliarMovimento({ ...pedido(1, 3), novoPai: { ...porId(3)!, ativo: false }, novoPaiTemSaldo: true })).toEqual({ codigo: "PAI_E_DESCENDENTE" });
    // Inativo + sistema + saldo + duplicado: inativo vence; depois sistema; depois saldo; depois nome.
    const ruim = { ...porId(10)!, ativo: false, sistema: true };
    const dup = [local(20, "B", 10)];
    expect(avaliarMovimento({ ...pedido(2, 10), novoPai: ruim, novoPaiTemSaldo: true, irmaosAtivosDoDestino: dup })).toEqual({ codigo: "PAI_INATIVO" });
    expect(avaliarMovimento({ ...pedido(2, 10), novoPai: { ...ruim, ativo: true }, novoPaiTemSaldo: true, irmaosAtivosDoDestino: dup })).toEqual({ codigo: "PAI_DE_SISTEMA" });
    expect(avaliarMovimento({ ...pedido(2, 10), novoPaiTemSaldo: true, irmaosAtivosDoDestino: dup })).toEqual({ codigo: "PAI_COM_SALDO" });
    expect(avaliarMovimento({ ...pedido(2, 10), irmaosAtivosDoDestino: dup })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
});

describe("avaliarInativacao", () => {
  const alvo = local(3, "Prateleira", 2);
  const livre = { local: alvo, temFilhosAtivos: false, temSaldo: false };
  it("local ativo, sem filhos ativos e sem saldo inativa", () => {
    expect(avaliarInativacao(livre)).toBeNull();
  });
  it("de sistema, já inativo, com filhos ativos, com saldo", () => {
    expect(avaliarInativacao({ ...livre, local: { ...alvo, sistema: true } })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
    expect(avaliarInativacao({ ...livre, local: { ...alvo, ativo: false } })).toEqual({ codigo: "JA_INATIVO" });
    expect(avaliarInativacao({ ...livre, temFilhosAtivos: true })).toEqual({ codigo: "TEM_FILHOS_ATIVOS" });
    expect(avaliarInativacao({ ...livre, temSaldo: true })).toEqual({ codigo: "TEM_SALDO" });
  });
  it("ordem: SISTEMA, JA_INATIVO, TEM_FILHOS_ATIVOS, TEM_SALDO", () => {
    const tudo = { local: { ...alvo, sistema: true, ativo: false }, temFilhosAtivos: true, temSaldo: true };
    expect(avaliarInativacao(tudo)).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
    expect(avaliarInativacao({ ...tudo, local: { ...alvo, ativo: false } })).toEqual({ codigo: "JA_INATIVO" });
    expect(avaliarInativacao({ ...tudo, local: alvo })).toEqual({ codigo: "TEM_FILHOS_ATIVOS" });
    expect(avaliarInativacao({ ...tudo, local: alvo, temFilhosAtivos: false })).toEqual({ codigo: "TEM_SALDO" });
  });
});

describe("avaliarReativacao", () => {
  const pai = local(2, "Coluna 1", 1);
  const alvo = local(3, "Prateleira", 2, { ativo: false });
  const base = { local: alvo, pai, irmaosAtivos: [] as Local[], paiTemSaldo: false };
  it("reativa quando o pai está ativo e o nome está livre", () => {
    expect(avaliarReativacao(base)).toBeNull();
  });
  it("raiz inativa reativa sem pai", () => {
    expect(avaliarReativacao({ local: { ...alvo, paiId: null }, pai: null, irmaosAtivos: [], paiTemSaldo: false })).toBeNull();
  });
  it("de sistema, já ativo, pai inativo, pai ausente", () => {
    expect(avaliarReativacao({ ...base, local: { ...alvo, sistema: true } })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
    expect(avaliarReativacao({ ...base, local: { ...alvo, ativo: true } })).toEqual({ codigo: "JA_ATIVO" });
    expect(avaliarReativacao({ ...base, pai: { ...pai, ativo: false } })).toEqual({ codigo: "PAI_INATIVO" });
    expect(avaliarReativacao({ ...base, pai: null })).toEqual({ codigo: "PAI_INEXISTENTE" });
  });
  it("o nome voltou a colidir entre ativos (e o próprio não conta)", () => {
    expect(avaliarReativacao({ ...base, irmaosAtivos: [local(8, " PRATELEIRA ", 2)] })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
    expect(avaliarReativacao({ ...base, irmaosAtivos: [alvo] })).toBeNull();
  });
  it("irmão INATIVO de mesmo nome não impede reativar", () => {
    expect(avaliarReativacao({ ...base, irmaosAtivos: [local(8, "Prateleira", 2, { ativo: false })] })).toBeNull();
  });
  it("pai com saldo: PAI_COM_SALDO (o pai deixaria de ser folha com itens guardados); raiz ignora", () => {
    expect(avaliarReativacao({ ...base, paiTemSaldo: true })).toEqual({ codigo: "PAI_COM_SALDO" });
    expect(avaliarReativacao({ ...base, local: { ...alvo, paiId: null }, pai: null, paiTemSaldo: true })).toBeNull();
  });
  it("ordem: LOCAL_DE_SISTEMA, JA_ATIVO, PAI_INEXISTENTE, PAI_INATIVO, PAI_COM_SALDO, NOME_DUPLICADO_NO_PAI", () => {
    const dup = [local(8, "Prateleira", 2)];
    expect(avaliarReativacao({ local: { ...alvo, sistema: true, ativo: true }, pai: { ...pai, ativo: false }, irmaosAtivos: dup, paiTemSaldo: true })).toEqual({ codigo: "LOCAL_DE_SISTEMA" });
    expect(avaliarReativacao({ local: { ...alvo, ativo: true }, pai: { ...pai, ativo: false }, irmaosAtivos: dup, paiTemSaldo: true })).toEqual({ codigo: "JA_ATIVO" });
    expect(avaliarReativacao({ local: alvo, pai: { ...pai, ativo: false }, irmaosAtivos: dup, paiTemSaldo: true })).toEqual({ codigo: "PAI_INATIVO" });
    expect(avaliarReativacao({ local: alvo, pai, irmaosAtivos: dup, paiTemSaldo: true })).toEqual({ codigo: "PAI_COM_SALDO" });
    expect(avaliarReativacao({ local: alvo, pai, irmaosAtivos: dup, paiTemSaldo: false })).toEqual({ codigo: "NOME_DUPLICADO_NO_PAI" });
  });
});
