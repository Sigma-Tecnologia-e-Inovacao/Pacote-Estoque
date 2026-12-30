#!/usr/bin/env node
/**
 * Cria o primeiro administrador (ou, com ADMIN_FORCAR=1, cria/recupera um quando os outros se
 * perderam). Não existe conta padrão nem senha no código: os dados vêm do ambiente ou são
 * digitados no prompt, e a senha NUNCA é impressa.
 *
 *   ADMIN_NOME="Ana Souza" ADMIN_EMAIL=ana@empresa.com.br node scripts/criar-admin.mjs
 *   (ou: npm run admin:criar)
 *
 * `ADMIN_SENHA` também vale, mas então a senha fica no histórico do shell; sem ela o script
 * pergunta com a digitação oculta.
 *
 * Roda com `node` puro (sem TypeScript), por isso vai na imagem de produção. Lê a conexão das
 * mesmas variáveis da aplicação (DB_ORACLE_*, inclusive DB_ORACLE_SCHEMA e DB_ORACLE_CLIENT_LIB).
 * Se já existe um usuário com o mesmo nome só como nome do histórico (sem e-mail), é ele que
 * recebe o acesso: o mesmo cadastro é reaproveitado e nada se duplica.
 *
 * O formato do hash (scrypt$N$r$p$sal$hash) é o de lib/server/auth/senha.ts; um teste garante
 * que os dois continuam compatíveis.
 */
import { randomBytes, scrypt } from "node:crypto";
import readline from "node:readline";
import oracledb from "oracledb";

const N = 16384;
const R = 8;
const P = 1;
const TAMANHO = 64;
const MAXMEM = 64 * 1024 * 1024;

export function hashDaSenha(senha) {
  const sal = randomBytes(16);
  return new Promise((resolver, rejeitar) => {
    scrypt(senha, sal, TAMANHO, { N, r: R, p: P, maxmem: MAXMEM }, (erro, chave) => {
      if (erro) return rejeitar(erro);
      resolver(`scrypt$${N}$${R}$${P}$${sal.toString("base64")}$${chave.toString("base64")}`);
    });
  });
}

function perguntar(texto, oculto = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (oculto) {
    rl._writeToOutput = (valor) => {
      if (valor.includes(texto)) process.stdout.write(valor);
    };
  }
  return new Promise((resolver) => {
    rl.question(texto, (resposta) => {
      rl.close();
      if (oculto) process.stdout.write("\n");
      resolver(resposta);
    });
  });
}

function exigirVariavel(nome) {
  const valor = process.env[nome]?.trim();
  if (!valor) throw new Error(`Variável ${nome} não definida.`);
  return valor;
}

async function conectar() {
  const schema = exigirVariavel("DB_ORACLE_SCHEMA");
  if (!/^[A-Za-z][A-Za-z0-9_$#]{0,127}$/.test(schema)) throw new Error("DB_ORACLE_SCHEMA inválido.");
  const libDir = process.env.DB_ORACLE_CLIENT_LIB?.trim();
  if (libDir) oracledb.initOracleClient({ libDir });
  const conexao = await oracledb.getConnection({
    user: exigirVariavel("DB_ORACLE_USER"),
    password: exigirVariavel("DB_ORACLE_PASSWORD"),
    connectString: `${exigirVariavel("DB_ORACLE_HOST")}:${process.env.DB_ORACLE_PORT?.trim() || "1521"}/${exigirVariavel("DB_ORACLE_SERVICE")}`,
  });
  await conexao.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${schema}`);
  // A auditoria do banco atribui a gravação a este identificador.
  conexao.clientId = "criar-admin";
  return conexao;
}

async function consultar(conexao, sql, binds = {}) {
  const r = await conexao.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  return r.rows ?? [];
}

async function principal() {
  const interativo = Boolean(process.stdin.isTTY);
  const nome = (process.env.ADMIN_NOME ?? (interativo ? await perguntar("Nome: ") : "")).trim();
  const email = (process.env.ADMIN_EMAIL ?? (interativo ? await perguntar("E-mail: ") : "")).trim().toLowerCase();
  const senha = process.env.ADMIN_SENHA ?? (interativo ? await perguntar("Senha (8 a 128 caracteres): ", true) : "");

  if (!nome || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error("Informe um nome e um e-mail válidos (ADMIN_NOME, ADMIN_EMAIL).");
  }
  if (senha.length < 8 || senha.length > 128) {
    throw new Error("A senha deve ter de 8 a 128 caracteres (ADMIN_SENHA).");
  }

  const conexao = await conectar();
  try {
    const hash = await hashDaSenha(senha);
    const [{ N: admins }] = await consultar(
      conexao,
      `SELECT COUNT(*) AS N FROM LAB_EST_USUARIO WHERE PERFIL = 'ADMIN' AND ATIVO = 1 AND EMAIL IS NOT NULL`,
    );
    if (admins > 0 && process.env.ADMIN_FORCAR !== "1") {
      throw new Error("Já existe um administrador ativo. Use a tela de Usuários, ou ADMIN_FORCAR=1 para recuperar o acesso.");
    }

    const porEmail = await consultar(conexao, `SELECT USUARIO_ID AS ID FROM LAB_EST_USUARIO WHERE LOWER(EMAIL) = :email`, { email });
    const porNome = await consultar(
      conexao,
      `SELECT USUARIO_ID AS ID, EMAIL FROM LAB_EST_USUARIO WHERE LOWER(NOME) = LOWER(:nome)`,
      { nome },
    );

    if (porEmail.length > 0) {
      await conexao.execute(
        `UPDATE LAB_EST_USUARIO SET SENHA_HASH = :hash, PERFIL = 'ADMIN', ATIVO = 1 WHERE USUARIO_ID = :id`,
        { id: porEmail[0].ID, hash },
      );
      console.log(`Acesso de ${email} redefinido como administrador.`);
    } else if (porNome.length > 0 && porNome[0].EMAIL === null) {
      await conexao.execute(
        `UPDATE LAB_EST_USUARIO SET EMAIL = :email, SENHA_HASH = :hash, PERFIL = 'ADMIN', ATIVO = 1 WHERE USUARIO_ID = :id`,
        { id: porNome[0].ID, email, hash },
      );
      console.log(`${nome} (já existente no histórico) agora é administrador.`);
    } else if (porNome.length > 0) {
      throw new Error("Já existe outro usuário com este nome e um e-mail diferente.");
    } else {
      await conexao.execute(
        `INSERT INTO LAB_EST_USUARIO (NOME, EMAIL, SENHA_HASH, PERFIL) VALUES (:nome, :email, :hash, 'ADMIN')`,
        { nome, email, hash },
      );
      console.log(`Administrador ${email} criado.`);
    }
    await conexao.commit();
  } finally {
    await conexao.close();
  }
}

// Só executa quando chamado como script (o teste importa `hashDaSenha` sem disparar nada).
if (import.meta.url === new URL(process.argv[1] ?? "", "file://").href || process.argv[1]?.endsWith("criar-admin.mjs")) {
  principal().catch((erro) => {
    // Só a mensagem: nunca o objeto inteiro (pode carregar parâmetros de conexão).
    console.error(`Erro: ${erro.message}`);
    process.exit(1);
  });
}
