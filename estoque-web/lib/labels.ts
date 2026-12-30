import {
  AcaoLog,
  EntidadeLog,
  MotivoEntrada,
  MotivoMovimentacao,
  MotivoSaida,
  StatusItem,
  TipoMovimentacao,
} from '../api/generated';

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info';

export const STATUS_LABEL: Record<StatusItem, string> = {
  [StatusItem.Disponivel]: 'Disponível',
  [StatusItem.EmUso]: 'Em uso',
  [StatusItem.Manutencao]: 'Manutenção',
  [StatusItem.Baixado]: 'Baixado',
};

export const STATUS_VARIANT: Record<StatusItem, BadgeVariant> = {
  [StatusItem.Disponivel]: 'success',
  [StatusItem.EmUso]: 'info',
  [StatusItem.Manutencao]: 'warning',
  [StatusItem.Baixado]: 'default',
};

export const MOTIVO_LABEL: Record<MotivoMovimentacao, string> = {
  COMPRA: 'Compra',
  DEVOLUCAO: 'Devolução',
  AJUSTE: 'Ajuste de saldo',
  CONSUMO: 'Consumo',
  EMPRESTIMO: 'Empréstimo',
  ENVIO_FILIAL: 'Envio para filial',
  DESCARTE: 'Descarte',
  ALOCACAO: 'Alocar do estoque',
  DEVOLUCAO_AO_ESTOQUE: 'Devolver ao estoque',
  TRANSFERENCIA: 'Transferência',
};

export const MOTIVOS_ENTRADA: MotivoEntrada[] = [
  MotivoEntrada.Compra,
  MotivoEntrada.Devolucao,
  MotivoEntrada.Ajuste,
];

export const MOTIVOS_SAIDA: MotivoSaida[] = [
  MotivoSaida.Consumo,
  MotivoSaida.Emprestimo,
  MotivoSaida.EnvioFilial,
  MotivoSaida.Descarte,
  MotivoSaida.Ajuste,
];

/** What each kind of record of the activity log is called on screen. */
export const ACAO_LOG_LABEL: Record<AcaoLog, string> = {
  CRIACAO: 'Criação',
  EDICAO: 'Edição',
  EXCLUSAO: 'Exclusão',
  ENTRADA: 'Entrada',
  SAIDA: 'Saída',
  ARQUIVO_ENVIADO: 'Arquivo enviado',
  ARQUIVO_REMOVIDO: 'Arquivo removido',
  IMPORTACAO_NF: 'Importação de NF-e',
  TRANSFERENCIA: 'Transferência',
};

export const ACAO_LOG_VARIANT: Record<AcaoLog, BadgeVariant> = {
  CRIACAO: 'success',
  EDICAO: 'info',
  EXCLUSAO: 'danger',
  ENTRADA: 'success',
  SAIDA: 'warning',
  ARQUIVO_ENVIADO: 'default',
  ARQUIVO_REMOVIDO: 'default',
  IMPORTACAO_NF: 'success',
  TRANSFERENCIA: 'info',
};

/** The kind of the record an action affected (an entrada or saída affects its item). */
export const ENTIDADE_LOG_LABEL: Record<EntidadeLog, string> = {
  item: 'Item',
  categoria: 'Categoria',
  fabricante: 'Fornecedor',
  localizacao: 'Localização',
  unidade: 'Unidade',
  projeto: 'Projeto',
  usuario: 'Usuário',
  nota_fiscal: 'Nota fiscal',
  local_tipo: 'Tipo de local',
};

export const TIPO_LABEL: Record<TipoMovimentacao, string> = {
  ENTRADA: '▲ Entrada',
  SAIDA: '▼ Saída',
  TRANSFERENCIA: '⇄ Transferência',
};

export const TIPO_VARIANT: Record<TipoMovimentacao, BadgeVariant> = {
  ENTRADA: 'success',
  SAIDA: 'warning',
  TRANSFERENCIA: 'info',
};
