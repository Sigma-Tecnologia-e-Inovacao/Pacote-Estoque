import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorMessage } from '../../api/apiError';
import { resumoQuery, saldosQuery } from '../../api/queries';
import { ExportarLista } from '../../components/ExportarLista';
import { PageLayout } from '../../components/PageLayout';
import { EstoqueAtual } from '../../components/report/EstoqueAtual';
import { IndicadoresRelatorio } from '../../components/report/IndicadoresRelatorio';
import { MovimentacoesReport } from '../../components/report/MovimentacoesReport';
import type { Quebra } from '../../components/report/OndeAcontecem';
import { COLUNAS_DO_ESTOQUE_EXPORTADAS } from '../../lib/estoqueExportar';
import { formatDateTime } from '../../lib/format';
import { FILTROS_PADRAO } from '../../lib/relatorioFiltros';
import type { FiltrosRelatorio as Filtros } from '../../lib/relatorioFiltros';
import {
  intervaloDoPeriodo,
  linhasDoEstoque,
  PERIODOS,
  resumoDoEstoque,
  totaisDaMedida,
  unidadePadrao,
  unidadesDoResumo,
  unidadesPorItens,
} from '../../lib/report';

const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
};

/** "12 meses", "todo o período": how the indicator names the period on screen. */
const nomeDoPeriodo = (periodo: Filtros['periodo']) =>
  periodo === 'tudo'
    ? 'todo o período'
    : (PERIODOS.find(opcao => opcao.value === periodo)?.label ?? periodo);

/** "Atualizado hoje, 28/10/2026 às 14:32". */
const textoDeAtualizacao = (momento: Date) => {
  const [data, hora] = formatDateTime(momento).split(' ');
  return `Atualizado hoje, ${data} às ${hora}`;
};

/**
 * The "Dashboard" page (home), top to bottom: header, indicators, current stock (a
 * table) and movements (monthly chart, where they happen, history by day).
 * Produto and categoria sit in the stock card and reach the stock and the
 * movements; period, projeto, localização and nota fiscal belong to the
 * movements. Open to every signed-in usuário, like the report always was (it
 * only reads).
 */
export function Relatorio() {
  const [filtros, setFiltros] = useState<Filtros>({ ...FILTROS_PADRAO });
  const [quebra, setQuebra] = useState<Quebra>('LOCALIZACAO');
  const [unidade, setUnidade] = useState('');

  const saldosQ = useQuery({
    ...saldosQuery({
      itemId: filtros.itemId ?? undefined,
      categoriaId: filtros.categoriaId ?? undefined,
    }),
    placeholderData: previous => previous,
  });
  const saldos = saldosQ.data;
  const linhas = useMemo(
    () => (saldos ? linhasDoEstoque(saldos) : []),
    [saldos],
  );
  const resumoEstoque = useMemo(
    () => (saldos ? resumoDoEstoque(linhas) : null),
    [saldos, linhas],
  );
  // The unit of the movements starts on the unit with the most items.
  const unidadesOrdenadas = useMemo(
    () => (saldos ? unidadesPorItens(saldos) : []),
    [saldos],
  );

  // One monthly summary feeds the indicator, the chart and "Onde acontecem".
  const { de } = useMemo(
    () => intervaloDoPeriodo(filtros.periodo),
    [filtros.periodo],
  );
  const fusoHorario = timeZone();
  const resumoQ = useQuery({
    ...resumoQuery({
      de,
      agrupar: 'MES',
      itemId: filtros.itemId ?? undefined,
      categoriaId: filtros.categoriaId ?? undefined,
      projetoId: filtros.projetoId ?? undefined,
      localizacaoId: filtros.localizacaoId ?? undefined,
      semEndereco: filtros.semEndereco || undefined,
      notaFiscal: filtros.notaFiscal.trim() || undefined,
      grupo: quebra,
      fusoHorario,
    }),
    placeholderData: previous => previous,
  });
  const resumo = resumoQ.data;
  const unidades = resumo ? unidadesDoResumo(resumo) : [];
  // Quantities are never mixed across units: one unit at a time.
  const unidadeAtiva = unidades.includes(unidade)
    ? unidade
    : unidadePadrao(unidades, unidadesOrdenadas);
  const totais = resumo
    ? totaisDaMedida(resumo, 'quantidade', unidadeAtiva)
    : { entradas: 0, saidas: 0 };

  const alterarFiltros = (parcial: Partial<Filtros>) =>
    setFiltros(atual => ({ ...atual, ...parcial }));

  return (
    <PageLayout>
      <div className="rel">
        <header className="rel-cabecalho">
          <div className="rel-titulo">
            <h1 className="rel-h1">Dashboard</h1>
            <p className="rel-sub">
              Situação do estoque agora e movimentações de entrada e saída.
            </p>
          </div>
          <div className="rel-cabecalho__acoes">
            <span className="rel-sub">
              {textoDeAtualizacao(
                new Date(saldosQ.dataUpdatedAt || Date.now()),
              )}
            </span>
            <ExportarLista
              colunas={COLUNAS_DO_ESTOQUE_EXPORTADAS}
              obterLinhas={() => linhas}
              arquivo="relatorio-estoque"
              planilha="Estoque atual"
              rotulo="Exportar relatório"
              size="md"
              disabled={linhas.length === 0}
            />
          </div>
        </header>

        <IndicadoresRelatorio
          estoque={resumoEstoque}
          saldo={{
            unidade: unidadeAtiva,
            entradas: totais.entradas,
            saidas: totais.saidas,
            periodo: nomeDoPeriodo(filtros.periodo),
            carregando: resumoQ.isLoading && !resumo,
          }}
        />

        <EstoqueAtual
          linhas={linhas}
          resumo={resumoEstoque}
          filtros={filtros}
          onAlterarFiltros={alterarFiltros}
          carregando={saldosQ.isLoading}
          erro={saldosQ.isError ? errorMessage(saldosQ.error) : undefined}
          onTentarDeNovo={() => saldosQ.refetch()}
        />

        <MovimentacoesReport
          filtros={filtros}
          onAlterarFiltros={alterarFiltros}
          resumo={resumo}
          carregando={resumoQ.isLoading}
          erro={resumoQ.isError ? errorMessage(resumoQ.error) : undefined}
          onTentarDeNovo={() => resumoQ.refetch()}
          quebra={quebra}
          onQuebra={setQuebra}
          unidades={unidades}
          unidadeAtiva={unidadeAtiva}
          onUnidade={setUnidade}
          de={de}
          fusoHorario={fusoHorario}
        />
      </div>
    </PageLayout>
  );
}
