#!/usr/bin/env node
/**
 * Confere (SOMENTE LEITURA) se o usuário de aplicação enxerga e pode usar tudo que a aplicação
 * precisa no schema configurado. Lista o que FALTA e sai com código 1; nunca tenta conceder nada,
 * nem criar, nem alterar: quem cria e dá permissão é o DBA.
 *
 *   npm run banco:verificar        (ou: node scripts/verificar-banco.mjs, dentro do contêiner)
 *
 * Usa as mesmas variáveis da aplicação (DB_ORACLE_*, DB_ORACLE_SCHEMA, DB_ORACLE_CLIENT_LIB).
 * Confere: as tabelas LAB_EST_*; SELECT, INSERT, UPDATE e DELETE em cada uma (direto, por PUBLIC ou
 * por papel ativo); as colunas do catálogo (SLUG e USO da categoria, NO_CATALOGO etc. do item);
 * as colunas do endereçamento (árvore de locais: LAB_EST_LOCAL_TIPO e as colunas novas de
 * LAB_EST_LOCALIZACAO) e a sequência SEQ_LOC_CODIGO; o saldo por endereço (LAB_EST_ITEM_ENDERECO), os locais de
 * sistema RECEB e SEM-END e os índices de nome do local (UK_LOC_NOME_PAI presente, UK_LOC_NOME_LOWER ausente);
 * a movimentação com endereço (etapa 3: colunas, checks com TRANSFERENCIA e índices; etapa 6: gatilho do endereço padrão e check das linhas novas); EXECUTE em PCK_ESTOQUE_CTX; e que NENHUM gatilho dessas tabelas esteja
 * desativado (a aplicação nunca desativa gatilho: a auditoria depende deles).
 *
 * Saída: só nomes de objetos e privilégios; nenhuma senha nem valor de configuração.
 */
import oracledb from "oracledb";

const TABELAS = [
  "LAB_EST_AUDITORIA",
  "LAB_EST_CATEGORIA",
  "LAB_EST_FABRICANTE",
  "LAB_EST_ITEM",
  "LAB_EST_ITEM_COD_FORNEC",
  "LAB_EST_ITEM_ENDERECO",
  "LAB_EST_ITEM_PROJETO",
  "LAB_EST_LOCAL_TIPO",
  "LAB_EST_LOCALIZACAO",
  "LAB_EST_MOVIMENTACAO",
  "LAB_EST_NF_IMPORTADA",
  "LAB_EST_PROJETO",
  "LAB_EST_SESSAO",
  "LAB_EST_UNIDADE",
  "LAB_EST_USUARIO",
];
/**
 * Colunas que a aplicação usa além das da develop (as do catálogo, criadas na mesclagem anterior).
 * Sem elas o INSERT de categoria falha (SLUG e USO são NOT NULL) e a ficha do catálogo não existe.
 */
const COLUNAS_DO_CATALOGO = {
  LAB_EST_CATEGORIA: ["SLUG", "USO"],
  LAB_EST_ITEM: ["NO_CATALOGO", "SLUG", "DESCRICAO_CURTA", "DESCRICAO_COMPLETA", "ANO_LANCAMENTO", "MODELO3D_ARQUIVO", "MODELO3D_NOME", "CATALOGO_ATIVO", "DESTAQUE", "ORDEM_DESTAQUE"],
};
/**
 * Colunas do endereçamento: etapa 1 (árvore de locais), DDL
 * `docs/entrega/ddl-etapa1-arvore-locais.sql`, e etapa 2 (saldo por endereço), DDL
 * `docs/entrega/ddl-etapa2-saldo-endereco.sql`. Sem elas a árvore, o código, os tipos de
 * local e o saldo por endereço não funcionam (o cadastro antigo, só com nome, continua funcionando).
 */
const COLUNAS_DO_ENDERECAMENTO = {
  LAB_EST_LOCALIZACAO: ["CODIGO", "LOCAL_TIPO_ID", "LOCALIZACAO_PAI_ID", "DESCRICAO", "SISTEMA"],
  LAB_EST_LOCAL_TIPO: ["ID", "NOME", "SIGLA", "ATIVO"],
  LAB_EST_ITEM_ENDERECO: ["ID", "ITEM_ID", "LOCALIZACAO_ID", "QUANTIDADE", "VOLUME"],
  // Etapa 3: endereço na movimentação e transferência (DDL docs/entrega/ddl-etapa3-mov-endereco.sql).
  LAB_EST_MOVIMENTACAO: ["LOCALIZACAO_ID", "LOCALIZACAO_DESTINO_ID"],
};
/**
 * Constraints do endereçamento, por tabela e etapa: precisam existir e estar ENABLED (constraint desativada deixa
 * passar dado errado sem nenhum erro) e VALIDATED, menos CK_MOV_LOCALIZACAO_OBRIG, que é ENABLE NOVALIDATE de propósito
 * (o histórico antigo não tem endereço).
 */
const CONSTRAINTS_DO_ENDERECAMENTO = [
  ["LAB_EST_LOCALIZACAO", 1, ["UK_LOC_CODIGO", "CK_LOC_PAI_PROPRIO", "CK_LOC_CODIGO", "CK_LOC_SISTEMA", "CK_LOC_SISTEMA_RAIZ", "FK_LAB_EST_LOCALIZACAO_TIPO", "FK_LAB_EST_LOCALIZACAO_PAI"]],
  ["LAB_EST_LOCAL_TIPO", 1, ["PK_LAB_EST_LOCAL_TIPO", "UK_LTP_SIGLA", "CK_LTP_ATIVO", "CK_LTP_SIGLA"]],
  ["LAB_EST_ITEM_ENDERECO", 2, ["PK_LAB_EST_ITEM_ENDERECO", "UK_IEN_ITEM_LOCAL", "CK_IEN_QUANTIDADE", "CK_IEN_VOLUME", "FK_LAB_EST_IEN_ITEM", "FK_LAB_EST_IEN_LOCAL"]],
  ["LAB_EST_MOVIMENTACAO", 3, ["CK_MOV_TIPO", "CK_MOV_TIPO_MOTIVO", "CK_MOV_LOCALIZACAO", "FK_LAB_EST_MOVIMENTACAO_LOC", "FK_LAB_EST_MOVIMENTACAO_LOD"]],
  ["LAB_EST_MOVIMENTACAO", 6, ["CK_MOV_LOCALIZACAO_OBRIG"]],
];
const CONSTRAINTS_NOVALIDATE = new Set(["CK_MOV_LOCALIZACAO_OBRIG"]);
/** Gatilhos do endereçamento que precisam existir (o estado ENABLED de todos os LAB_EST_* é conferido adiante). */
const GATILHOS_DO_ENDERECAMENTO = [
  ["TRG_BIU_LOC_CODIGO", 1, "código do local gerado pela sequência e imutável"],
  ["TRG_BIU_LTP_TRANSACAO", 1, "auditoria dos tipos de local"],
  ["TRG_BIU_IEN_TRANSACAO", 2, "auditoria do saldo por endereço"],
  ["TRG_BI_MOV_ENDERECO", 6, "endereço padrão da movimentação"],
];
/** Índices do endereçamento (além dos das UK/PK): precisam existir e estar VALID. */
const INDICES_DO_ENDERECAMENTO = [
  ["LAB_EST_LOCAL_TIPO", 1, "UK_LTP_NOME_LOWER"],
  ["LAB_EST_LOCALIZACAO", 1, "IDX_LOC_PAI"],
  ["LAB_EST_LOCALIZACAO", 1, "IDX_LOC_TIPO"],
  ["LAB_EST_ITEM_ENDERECO", 2, "IDX_IEN_LOCALIZACAO"],
  ["LAB_EST_MOVIMENTACAO", 3, "IDX_MOV_LOCALIZACAO"],
  ["LAB_EST_MOVIMENTACAO", 3, "IDX_MOV_LOCALIZACAO_DESTINO"],
];
/** Locais criados pelo DDL da etapa 2: o saldo sem endereço e o recebimento moram neles (SISTEMA = 1). */
const LOCAIS_DE_SISTEMA = ["RECEB", "SEM-END"];
/** Nome único por pai (entre ativos) entrou na etapa 2; o índice global do nome saiu. */
const INDICES_QUE_DEVEM_EXISTIR = ["UK_LOC_NOME_PAI"];
const INDICES_QUE_NAO_DEVEM_EXISTIR = ["UK_LOC_NOME_LOWER"];
/** Sequência do número do código do local (a aplicação lê NEXTVAL; o gatilho usa a mesma). */
const SEQUENCIAS = ["SEQ_LOC_CODIGO"];
/** A auditoria e a exclusão de item só gravam; nenhuma delas precisa de UPDATE/DELETE em AUDITORIA. */
const PRIVILEGIOS = ["SELECT", "INSERT", "UPDATE", "DELETE"];
const PRIVILEGIOS_AUDITORIA = ["SELECT", "INSERT"];
const PACOTE = "PCK_ESTOQUE_CTX";

function exigirVariavel(nome) {
  const valor = process.env[nome]?.trim();
  if (!valor) throw new Error(`Variável ${nome} não definida.`);
  return valor;
}

async function consultar(conexao, sql, binds = {}) {
  const r = await conexao.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  return r.rows ?? [];
}

async function principal() {
  const schema = exigirVariavel("DB_ORACLE_SCHEMA").toUpperCase();
  if (!/^[A-Z][A-Z0-9_$#]{0,127}$/.test(schema)) throw new Error("DB_ORACLE_SCHEMA inválido.");
  const libDir = process.env.DB_ORACLE_CLIENT_LIB?.trim();
  if (libDir) oracledb.initOracleClient({ libDir });

  const conexao = await oracledb.getConnection({
    user: exigirVariavel("DB_ORACLE_USER"),
    password: exigirVariavel("DB_ORACLE_PASSWORD"),
    connectString: `${exigirVariavel("DB_ORACLE_HOST")}:${process.env.DB_ORACLE_PORT?.trim() || "1521"}/${exigirVariavel("DB_ORACLE_SERVICE")}`,
  });
  const faltas = [];
  const avisos = [];
  try {
    await conexao.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${schema}`);
    const [{ U: usuario }] = await consultar(conexao, `SELECT USER AS U FROM DUAL`);
    const [{ C: charset }] = await consultar(conexao, `SELECT VALUE AS C FROM NLS_DATABASE_PARAMETERS WHERE PARAMETER = 'NLS_CHARACTERSET'`);
    const donoDoSchema = usuario.toUpperCase() === schema;
    console.log(`Conectado como usuário de aplicação; schema dos objetos: ${schema}${donoDoSchema ? " (o próprio dono)" : ""}.`);
    console.log(`Charset do banco: ${charset}${charset === "WE8ISO8859P1" ? "" : "  <-- a aplicação sanitiza texto para ISO-8859-1 (WE8ISO8859P1)"}`);
    if (charset !== "WE8ISO8859P1") avisos.push(`Charset do banco é ${charset}, não WE8ISO8859P1.`);

    const papeis = (await consultar(conexao, `SELECT ROLE FROM SESSION_ROLES`)).map((l) => l.ROLE);
    const concedidos = await consultar(
      conexao,
      `SELECT TABLE_NAME, PRIVILEGE, GRANTEE FROM ALL_TAB_PRIVS WHERE TABLE_SCHEMA = :schema`,
      { schema },
    );
    const quemVale = new Set([usuario.toUpperCase(), "PUBLIC", ...papeis.map((p) => p.toUpperCase())]);
    // Privilégios de sistema "<PRIV> ANY TABLE|SEQUENCE" (conta pessoal de desenvolvimento) também dão acesso;
    // vale como presente, mas vira AVISO: o usuário de aplicação de produção precisa do GRANT no objeto.
    const privsDeSistema = new Set((await consultar(conexao, `SELECT PRIVILEGE FROM SESSION_PRIVS`)).map((l) => l.PRIVILEGE));
    const soPorAny = new Map();
    const tem = (objeto, privilegio) => {
      if (donoDoSchema) return true;
      if (concedidos.some((c) => c.TABLE_NAME === objeto && c.PRIVILEGE === privilegio && quemVale.has(String(c.GRANTEE).toUpperCase()))) return true;
      const any = `${privilegio} ANY ${objeto.startsWith("SEQ_") ? "SEQUENCE" : objeto === PACOTE ? "PROCEDURE" : "TABLE"}`;
      if (!privsDeSistema.has(any)) return false;
      (soPorAny.get(objeto) ?? soPorAny.set(objeto, []).get(objeto)).push(privilegio);
      return true;
    };

    const existentes = new Set(
      (await consultar(conexao, `SELECT TABLE_NAME FROM ALL_TABLES WHERE OWNER = :schema`, { schema })).map((l) => l.TABLE_NAME),
    );
    for (const tabela of TABELAS) {
      if (!existentes.has(tabela)) {
        faltas.push(`Tabela ${schema}.${tabela} não existe (ou não é visível para o usuário de aplicação).`);
        continue;
      }
      const exigidos = tabela === "LAB_EST_AUDITORIA" ? PRIVILEGIOS_AUDITORIA : PRIVILEGIOS;
      const sem = exigidos.filter((p) => !tem(tabela, p));
      if (sem.length) faltas.push(`Falta ${sem.join(", ")} em ${schema}.${tabela}.`);
    }

    const colunas = await consultar(conexao, `SELECT TABLE_NAME, COLUMN_NAME FROM ALL_TAB_COLUMNS WHERE OWNER = :schema`, { schema });
    const existentesPorTabela = new Map();
    for (const c of colunas) (existentesPorTabela.get(c.TABLE_NAME) ?? existentesPorTabela.set(c.TABLE_NAME, new Set()).get(c.TABLE_NAME)).add(c.COLUMN_NAME);
    const grupos = [
      ["do catálogo", COLUNAS_DO_CATALOGO],
      ["do endereçamento", COLUNAS_DO_ENDERECAMENTO],
    ];
    for (const [rotulo, porTabela] of grupos) {
      for (const [tabela, cols] of Object.entries(porTabela)) {
        const faltam = cols.filter((c) => !existentesPorTabela.get(tabela)?.has(c));
        if (faltam.length) faltas.push(`Faltam em ${schema}.${tabela} as colunas ${rotulo}: ${faltam.join(", ")}.`);
      }
    }

    const sequencias = new Set(
      (await consultar(conexao, `SELECT SEQUENCE_NAME FROM ALL_SEQUENCES WHERE SEQUENCE_OWNER = :schema`, { schema })).map((l) => l.SEQUENCE_NAME),
    );
    for (const seq of SEQUENCIAS) {
      if (!sequencias.has(seq)) faltas.push(`Sequência ${schema}.${seq} não existe (ou não é visível).`);
      else if (!tem(seq, "SELECT")) faltas.push(`Falta SELECT em ${schema}.${seq}.`);
    }

    const locaisDeSistema = await consultar(
      conexao,
      `SELECT CODIGO, SISTEMA, ATIVO FROM ${schema}.LAB_EST_LOCALIZACAO WHERE CODIGO IN (${LOCAIS_DE_SISTEMA.map((_, i) => `:c${i}`).join(", ")})`,
      Object.fromEntries(LOCAIS_DE_SISTEMA.map((c, i) => [`c${i}`, c])),
    ).catch(() => []);
    for (const codigo of LOCAIS_DE_SISTEMA) {
      const l = locaisDeSistema.find((x) => x.CODIGO === codigo);
      if (!l) faltas.push(`O local de sistema ${codigo} não existe em ${schema}.LAB_EST_LOCALIZACAO (DDL da etapa 2 do endereçamento).`);
      else if (Number(l.SISTEMA) !== 1 || Number(l.ATIVO) !== 1) faltas.push(`O local ${codigo} existe, mas não está ativo e marcado como de sistema (SISTEMA = 1).`);
    }

    const indices = new Set(
      (await consultar(conexao, `SELECT INDEX_NAME FROM ALL_INDEXES WHERE OWNER = :schema AND TABLE_NAME = 'LAB_EST_LOCALIZACAO'`, { schema })).map((l) => l.INDEX_NAME),
    );
    for (const nome of INDICES_QUE_DEVEM_EXISTIR) if (!indices.has(nome)) faltas.push(`O índice ${schema}.${nome} (nome do local único por pai) não existe: falta a virada da etapa 2.`);
    for (const nome of INDICES_QUE_NAO_DEVEM_EXISTIR) if (indices.has(nome)) faltas.push(`O índice ${schema}.${nome} (nome do local único na tabela inteira) ainda existe: a virada da etapa 2 não foi aplicada.`);

    const constraints = await consultar(
      conexao,
      `SELECT TABLE_NAME, CONSTRAINT_NAME, STATUS, VALIDATED, SEARCH_CONDITION_VC FROM ALL_CONSTRAINTS
        WHERE OWNER = :schema AND TABLE_NAME IN ('LAB_EST_LOCALIZACAO', 'LAB_EST_LOCAL_TIPO', 'LAB_EST_ITEM_ENDERECO', 'LAB_EST_MOVIMENTACAO')`,
      { schema },
    ).catch(() => []);
    for (const [tabela, etapa, nomes] of CONSTRAINTS_DO_ENDERECAMENTO) {
      for (const nome of nomes) {
        const c = constraints.find((x) => x.TABLE_NAME === tabela && x.CONSTRAINT_NAME === nome);
        if (!c) faltas.push(`A constraint ${schema}.${nome} (${tabela}) não existe: falta o DDL da etapa ${etapa} do endereçamento.`);
        else if (c.STATUS !== "ENABLED") faltas.push(`A constraint ${schema}.${nome} (${tabela}) está ${c.STATUS}: reative-a (alter table ... enable constraint ${nome}).`);
        else if (!CONSTRAINTS_NOVALIDATE.has(nome) && c.VALIDATED !== "VALIDATED") faltas.push(`A constraint ${schema}.${nome} (${tabela}) está ${c.VALIDATED}: os dados antigos não foram conferidos por ela.`);
      }
    }
    for (const nome of ["CK_MOV_TIPO", "CK_MOV_TIPO_MOTIVO"]) {
      const c = constraints.find((x) => x.TABLE_NAME === "LAB_EST_MOVIMENTACAO" && x.CONSTRAINT_NAME === nome);
      if (c && !String(c.SEARCH_CONDITION_VC).includes("TRANSFERENCIA")) faltas.push(`O check ${schema}.${nome} não aceita TRANSFERENCIA: falta o DDL da etapa 3.`);
    }
    const [tipoMov] = await consultar(conexao, `SELECT CHAR_LENGTH FROM ALL_TAB_COLUMNS WHERE OWNER = :schema AND TABLE_NAME = 'LAB_EST_MOVIMENTACAO' AND COLUMN_NAME = 'TIPO'`, { schema }).catch(() => []);
    if (tipoMov && Number(tipoMov.CHAR_LENGTH) < 13) faltas.push(`A coluna ${schema}.LAB_EST_MOVIMENTACAO.TIPO tem ${tipoMov.CHAR_LENGTH} caracteres e TRANSFERENCIA precisa de 13: falta o DDL da etapa 3.`);
    const indicesEnd = await consultar(
      conexao,
      `SELECT TABLE_NAME, INDEX_NAME, STATUS FROM ALL_INDEXES
        WHERE OWNER = :schema AND TABLE_NAME IN ('LAB_EST_LOCALIZACAO', 'LAB_EST_LOCAL_TIPO', 'LAB_EST_ITEM_ENDERECO', 'LAB_EST_MOVIMENTACAO')`,
      { schema },
    );
    for (const [tabela, etapa, nome] of INDICES_DO_ENDERECAMENTO) {
      const i = indicesEnd.find((x) => x.TABLE_NAME === tabela && x.INDEX_NAME === nome);
      if (!i) faltas.push(`O índice ${schema}.${nome} (${tabela}) não existe: falta o DDL da etapa ${etapa} do endereçamento.`);
      else if (i.STATUS !== "VALID") faltas.push(`O índice ${schema}.${nome} (${tabela}) está ${i.STATUS}: reconstrua-o (alter index ... rebuild).`);
    }

    const pacote = await consultar(
      conexao,
      `SELECT OBJECT_NAME, STATUS FROM ALL_OBJECTS WHERE OWNER = :schema AND OBJECT_TYPE = 'PACKAGE' AND OBJECT_NAME = :pacote`,
      { schema, pacote: PACOTE },
    );
    if (pacote.length === 0) faltas.push(`Pacote ${schema}.${PACOTE} não existe (ou não é visível).`);
    else {
      if (pacote[0].STATUS !== "VALID") faltas.push(`Pacote ${schema}.${PACOTE} está ${pacote[0].STATUS} (precisa estar VALID).`);
      if (!tem(PACOTE, "EXECUTE")) faltas.push(`Falta EXECUTE em ${schema}.${PACOTE}.`);
    }

    const gatilhos = await consultar(
      conexao,
      `SELECT TRIGGER_NAME, TABLE_NAME, STATUS FROM ALL_TRIGGERS WHERE OWNER = :schema AND TABLE_NAME LIKE 'LAB_EST_%'`,
      { schema },
    );
    const desativados = gatilhos.filter((g) => g.STATUS !== "ENABLED");
    for (const [nome, etapa, papel] of GATILHOS_DO_ENDERECAMENTO) {
      if (!gatilhos.some((g) => g.TRIGGER_NAME === nome)) faltas.push(`O gatilho ${schema}.${nome} (${papel}) não existe: falta o DDL da etapa ${etapa} do endereçamento.`);
    }
    for (const g of desativados) faltas.push(`Gatilho ${schema}.${g.TRIGGER_NAME} (tabela ${g.TABLE_NAME}) está DESATIVADO. A aplicação nunca desativa gatilho: reative-o.`);
    const comGatilho = new Set(gatilhos.map((g) => g.TABLE_NAME));
    for (const tabela of TABELAS.filter((t) => existentes.has(t) && t !== "LAB_EST_ITEM_COD_FORNEC" && !comGatilho.has(t))) {
      avisos.push(`A tabela ${tabela} não tem nenhum gatilho de auditoria visível.`);
    }
    console.log(`Gatilhos LAB_EST_* visíveis: ${gatilhos.length} (desativados: ${desativados.length}).`);
    for (const [objeto, privs] of soPorAny) {
      avisos.push(`${privs.join(", ")} em ${schema}.${objeto} só por privilégio de sistema ANY (sem GRANT no objeto): o usuário de aplicação de produção precisa do GRANT.`);
    }
  } finally {
    await conexao.close();
  }

  for (const a of avisos) console.log(`AVISO: ${a}`);
  if (faltas.length) {
    console.log(`\nO QUE FALTA (${faltas.length}) — peça ao DBA, este script nunca concede nada:`);
    for (const f of faltas) console.log(` - ${f}`);
    process.exit(1);
  }
  console.log("\nTudo que a aplicação precisa está visível e permitido para este usuário.");
}

principal().catch((erro) => {
  // Só a mensagem: nunca o objeto inteiro (pode carregar parâmetros de conexão).
  console.error(`Erro: ${erro.message}`);
  process.exit(1);
});
