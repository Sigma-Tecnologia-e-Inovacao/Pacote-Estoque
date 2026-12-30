-- Estoque: cria tudo, na ordem certa. Executar como INOVA (ou DBA) no BANCO NOVO, em SQL*Plus, SQLcl ou SQL Developer (F5).
-- Para no primeiro erro. Se as tabelas ja existirem, para antes de criar qualquer coisa.
SET DEFINE OFF
SET SQLBLANKLINES ON
WHENEVER SQLERROR EXIT FAILURE ROLLBACK
WHENEVER OSERROR EXIT FAILURE ROLLBACK

DECLARE
  v_total NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_total FROM ALL_OBJECTS
   WHERE OWNER = 'INOVA' AND (OBJECT_NAME LIKE 'LAB\_EST\_%' ESCAPE '\' OR OBJECT_NAME IN ('SEQ_LOC_CODIGO', 'PCK_ESTOQUE_CTX'));
  IF v_total > 0 THEN
    RAISE_APPLICATION_ERROR(-20000, 'O estoque ja existe neste banco. Confira se nao e o banco do laboratorio. Nada foi criado.');
  END IF;
END;
/

PROMPT 1. SEQUENCIA
@@sequence/R__create_seq_loc_codigo.sql

PROMPT 2. TABELAS (nesta ordem, por causa das FK)
@@tabela/R__create_est_categoria.sql
@@tabela/R__create_est_fabricante.sql
@@tabela/R__create_est_unidade.sql
@@tabela/R__create_est_projeto.sql
@@tabela/R__create_est_usuario.sql
@@tabela/R__create_est_local_tipo.sql
@@tabela/R__create_est_auditoria.sql
@@tabela/R__create_est_nf_importada.sql
@@tabela/R__create_est_localizacao.sql
@@tabela/R__create_est_sessao.sql
@@tabela/R__create_est_item.sql
@@tabela/R__create_est_item_projeto.sql
@@tabela/R__create_est_item_cod_for.sql
@@tabela/R__create_est_item_ender.sql
@@tabela/R__create_est_movimentacao.sql

PROMPT 3. INDICES
@@index/R__uk_cat_nome_lower.sql
@@index/R__uk_cat_slug_lower.sql
@@index/R__uk_fab_nome_lower.sql
@@index/R__uk_uni_nome_lower.sql
@@index/R__uk_prj_codigo_lower.sql
@@index/R__uk_prj_nome_lower.sql
@@index/R__uk_usu_nome_lower.sql
@@index/R__uk_usu_email_lower.sql
@@index/R__uk_ltp_nome_lower.sql
@@index/R__create_uk_loc_nome_pai.sql
@@index/R__create_idx_loc_pai.sql
@@index/R__create_idx_loc_tipo.sql
@@index/R__create_idx_ses_usuario.sql
@@index/R__create_idx_ses_expira.sql
@@index/R__uk_itm_codigo_lower.sql
@@index/R__uk_itm_slug_lower.sql
@@index/R__idx_itm_categoria.sql
@@index/R__create_idx_itm_projeto.sql
@@index/R__create_idx_itm_status.sql
@@index/R__create_idx_itp_projeto.sql
@@index/R__uk_icf_cnpj_codigo.sql
@@index/R__create_idx_icf_item.sql
@@index/R__idx_ien_localizacao.sql
@@index/R__uk_nfi_idempotencia.sql
@@index/R__create_idx_nfi_emitente.sql
@@index/R__create_uk_mov_idempot.sql
@@index/R__idx_mov_item_data.sql
@@index/R__create_idx_mov_data.sql
@@index/R__create_idx_mov_projeto.sql
@@index/R__create_idx_mov_nota.sql
@@index/R__create_idx_mov_local.sql
@@index/R__create_idx_mov_destino.sql
@@index/R__create_idx_aud_ocorrido.sql
@@index/R__create_idx_aud_usuario.sql
@@index/R__create_idx_aud_entidade.sql
@@index/R__create_idx_aud_acao.sql

PROMPT 4. PACOTE
@@package/R__pck_estoque_ctx_spc.sql
@@package/R__pck_estoque_ctx_bdy.sql

PROMPT 5. GATILHOS
@@trigger/R__trg_biu_cat_transacao.sql
@@trigger/R__trg_biu_fab_transacao.sql
@@trigger/R__trg_biu_uni_transacao.sql
@@trigger/R__trg_biu_prj_transacao.sql
@@trigger/R__trg_biu_usu_transacao.sql
@@trigger/R__trg_biu_ltp_transacao.sql
@@trigger/R__trg_biu_aud_transacao.sql
@@trigger/R__trg_biu_nfi_transacao.sql
@@trigger/R__trg_biu_loc_transacao.sql
@@trigger/R__trg_biu_ses_transacao.sql
@@trigger/R__trg_biu_itm_transacao.sql
@@trigger/R__trg_biu_itp_transacao.sql
@@trigger/R__trg_biu_icf_transacao.sql
@@trigger/R__trg_biu_ien_transacao.sql
@@trigger/R__trg_biu_mov_transacao.sql
@@trigger/R__trg_biu_loc_codigo.sql
@@trigger/R__trg_bi_mov_endereco.sql
@@trigger/R__trg_bud_mov_transacao.sql
@@trigger/R__trg_bud_aud_transacao.sql
@@trigger/R__trg_bi_aud_resumo.sql

PROMPT 6. DADOS INICIAIS
@@dml/R__insert_locais_sistema.sql

PROMPT 7. PERMISSOES
@@grant/R__grant_padrao_brio.sql

PROMPT CONFERENCIA (gatilho ou pacote com erro de compilacao)
DECLARE
  v_total NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_total FROM ALL_OBJECTS
   WHERE OWNER = 'INOVA' AND STATUS <> 'VALID'
     AND (OBJECT_NAME = 'PCK_ESTOQUE_CTX' OR (OBJECT_TYPE = 'TRIGGER' AND OBJECT_NAME IN (SELECT TRIGGER_NAME FROM ALL_TRIGGERS WHERE OWNER = 'INOVA' AND TABLE_NAME LIKE 'LAB\_EST\_%' ESCAPE '\')));
  IF v_total > 0 THEN
    RAISE_APPLICATION_ERROR(-20000, 'Ha ' || v_total || ' objeto(s) invalido(s). Ver ALL_ERRORS.');
  END IF;
END;
/
PROMPT ESTOQUE CRIADO. Proximo passo: npm run banco:verificar
