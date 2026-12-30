-- Estoque: os dois locais de sistema que a aplicacao exige. Executar DEPOIS dos gatilhos de LAB_EST_LOCALIZACAO.
-- UNISTR evita depender da codificacao do arquivo: \00E7 = c cedilha.
INSERT INTO INOVA.LAB_EST_LOCALIZACAO (NOME, ATIVO, CODIGO, SISTEMA) VALUES ('Recebimento', 1, 'RECEB', 1);
INSERT INTO INOVA.LAB_EST_LOCALIZACAO (NOME, ATIVO, CODIGO, SISTEMA) VALUES (TO_CHAR(UNISTR('Sem endere\00E7o')), 1, 'SEM-END', 1);
COMMIT;
