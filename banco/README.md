# Banco do estoque: scripts de criação (Oracle)

Cria o estoque completo em um **banco novo**: 15 tabelas, sequência, pacote, gatilhos, índices, os dois locais de sistema e as permissões.

> **Não execute no banco do laboratório.** O `00_instalar.sql` para antes de criar qualquer coisa se encontrar o estoque.

**Origem:** estes scripts foram escritos a partir do código do app (`main`, commit `4101125`), no padrão dos scripts de produção. Não são cópia do DDL original. Peça a revisão do DBA antes de executar em produção.

## O que o DBA prepara antes

- Schema `INOVA` e tablespace `BRCAD_DATA`, com cota para o `INOVA`.
- Papel `PADRAO_BRIO`, concedido ao usuário da aplicação. Se o papel não existir, troque o nome em `grant/R__grant_padrao_brio.sql` pelo usuário da aplicação.
- Usuário da aplicação separado do dono das tabelas.
- Charset `WE8ISO8859P1`, como no laboratório. Os scripts foram testados no Oracle 21c, com charset `AL32UTF8`.

Com outro schema, troque `INOVA` em todos os arquivos e use o mesmo nome em `DB_ORACLE_SCHEMA`.

## Opção 1: tudo de uma vez

Na pasta `banco`, com SQL*Plus, SQLcl ou SQL Developer (F5), conectado como `INOVA`:

```
@00_instalar.sql
```

Ele para no primeiro erro. O Oracle não desfaz as tabelas já criadas: antes de tentar de novo, apague o que foi criado.

## Opção 2: por grupos (Jenkins)

Execute os grupos em sequência. Dentro de um grupo, os arquivos não dependem uns dos outros.

| Grupo | Arquivos |
|---|---|
| 1 | `sequence/R__create_seq_loc_codigo.sql`<br>`tabela/R__create_est_categoria.sql`<br>`tabela/R__create_est_fabricante.sql`<br>`tabela/R__create_est_unidade.sql`<br>`tabela/R__create_est_projeto.sql`<br>`tabela/R__create_est_usuario.sql`<br>`tabela/R__create_est_local_tipo.sql`<br>`tabela/R__create_est_auditoria.sql`<br>`tabela/R__create_est_nf_importada.sql` |
| 2 | `tabela/R__create_est_localizacao.sql`<br>`tabela/R__create_est_sessao.sql`<br>`tabela/R__create_est_item.sql` |
| 3 | `tabela/R__create_est_item_projeto.sql`<br>`tabela/R__create_est_item_cod_for.sql`<br>`tabela/R__create_est_item_ender.sql`<br>`tabela/R__create_est_movimentacao.sql` |
| 4 | `index/`: todos (36)<br>`package/R__pck_estoque_ctx_spc.sql` |
| 5 | `package/R__pck_estoque_ctx_bdy.sql` |
| 6 | `trigger/`: todos (20) |
| 7 | `dml/R__insert_locais_sistema.sql` |
| 8 | `grant/R__grant_padrao_brio.sql` |

## Depois de criar

1. Preencha o `.env` com o banco novo.
2. `npm run banco:verificar`: só lê e lista o que faltar.
3. `npm run admin:criar`: cria o primeiro administrador.
4. Na tela Gerenciamento, cadastre ao menos uma categoria e uma unidade. O banco nasce sem nenhuma.

## Pontos para o DBA revisar

- **Tamanhos e nomes:** tabelas, colunas e as restrições que o código cita têm o nome exato que ele espera. Não renomeie. Os demais índices e checks tiveram o nome definido aqui.
- **`CREATE` sem `OR REPLACE`** no pacote e nos gatilhos: se alguém errar o banco, dá erro em vez de trocar o objeto existente.
- **Usuário da auditoria:** os gatilhos usam `SYS_CONTEXT('APEX$SESSION', 'APP_USER')` no lugar de `V('APP_USER')`, para compilar também sem o APEX.
- **Colunas do catálogo** em `LAB_EST_ITEM` (`NO_CATALOGO`, `SLUG` e outras): ficam sem uso, mas o código as lê.
- **`CK_MOV_LOCALIZACAO_OBRIG`** está como `NOVALIDATE`, como no laboratório.
- **`TRG_BI_AUD_RESUMO`** corta o resumo do log em 4.000 bytes. Acima disso, a busca da tela de log daria erro.
