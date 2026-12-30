import { useMemo, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Segmented,
  Select,
  Spinner,
} from 'br-inova-design-system';
import type { ResumoMovimentacoesResponseDto } from '../../api/generated';
import { formatNumber, formatQuantity } from '../../lib/format';
import {
  contarFiltrosAvancados,
  FILTROS_PADRAO,
  filtrosAtivos,
} from '../../lib/relatorioFiltros';
import type { FiltrosRelatorio } from '../../lib/relatorioFiltros';
import {
  entradasSemGrupo,
  gruposDoGrafico,
  pontosDaSerie,
  PERIODOS,
  preencherPeriodos,
  semPeriodosVaziosNoInicio,
} from '../../lib/report';
import type { Periodo, PontoGrafico } from '../../lib/report';
import { AppIcon } from '../AppIcon';
import { InfoTip } from '../InfoTip';
import { Legend, SerieChart } from './EntradasSaidasCharts';
import { FiltrosDasMovimentacoes } from './FiltrosDasMovimentacoes';
import { MovimentacoesPorData } from './MovimentacoesPorData';
import { OndeAcontecem } from './OndeAcontecem';
import type { Quebra } from './OndeAcontecem';

interface Props {
  /** The filters of the page; this section uses all of them. */
  filtros: FiltrosRelatorio;
  onAlterarFiltros: (parcial: Partial<FiltrosRelatorio>) => void;
  /** The monthly summary of the page (already cut by `quebra`); the page also reads it for the indicator. */
  resumo?: ResumoMovimentacoesResponseDto;
  carregando: boolean;
  erro?: string;
  onTentarDeNovo: () => void;
  quebra: Quebra;
  onQuebra: (quebra: Quebra) => void;
  /** Units that appear in the summary, and the one on screen: units are never added or converted. */
  unidades: string[];
  unidadeAtiva?: string;
  onUnidade: (unidade: string) => void;
  /** Start of the period (`YYYY-MM-DD`); none means all time. */
  de?: string;
  fusoHorario?: string;
}

/**
 * The movement part of the report, in one card: the period and the extra
 * filters in the header, the monthly entradas × saídas chart beside "Onde
 * acontecem", and the history by day below. Everything comes from the real
 * movements (`GET /v1/movimentacoes/resumo`, computed by the database); with
 * none it shows an empty state.
 */
export function MovimentacoesReport({
  filtros,
  onAlterarFiltros,
  resumo,
  carregando,
  erro,
  onTentarDeNovo,
  quebra,
  onQuebra,
  unidades,
  unidadeAtiva,
  onUnidade,
  de,
  fusoHorario,
}: Props) {
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const avancados = contarFiltrosAvancados(filtros);

  const formatValor = (valor: number) =>
    unidadeAtiva ? formatQuantity(valor, unidadeAtiva) : formatNumber(valor);

  // The months with no movement at the start of the range are hidden; the
  // ones in the middle and at the end keep their zero, so the axis stays continuous.
  const pontos = useMemo<PontoGrafico[]>(
    () =>
      resumo
        ? semPeriodosVaziosNoInicio(
            preencherPeriodos(
              pontosDaSerie(resumo.serie, 'quantidade', unidadeAtiva),
              'MES',
              de,
            ),
          )
        : [],
    [resumo, unidadeAtiva, de],
  );

  const semMovimentos =
    !!resumo && resumo.lancamentos.entradas + resumo.lancamentos.saidas === 0;
  const outrosFiltros = filtrosAtivos(filtros).filter(
    chave => chave !== 'periodo',
  );

  const grupos = useMemo(
    () =>
      resumo && resumo.grupo === quebra
        ? gruposDoGrafico(resumo.porGrupo, 'quantidade', unidadeAtiva)
        : [],
    [resumo, quebra, unidadeAtiva],
  );
  const semGrupo = useMemo(
    () =>
      resumo && resumo.grupo === quebra
        ? entradasSemGrupo(resumo.porGrupo, unidadeAtiva)
        : { sem: 0, total: 0 },
    [resumo, quebra, unidadeAtiva],
  );

  return (
    <Card
      padding="none"
      className="rel-card rel-mov"
      aria-labelledby="relatorio-movimentacoes"
    >
      <div className="rel-card__cab">
        <div className="rel-card__topo">
          <div className="rel-titulo">
            <h2 id="relatorio-movimentacoes" className="rel-h2">
              Movimentações
            </h2>
            <p className="rel-sub">
              Entradas e saídas no período escolhido.
              <InfoTip
                rotulo="Sobre as movimentações"
                texto="Período, projeto, localização e nota fiscal só valem para as movimentações: não alteram a tabela de estoque. Produto e categoria, escolhidos no Estoque atual, valem aqui também."
              />
            </p>
          </div>
          <div className="rel-controles">
            <Segmented
              ariaLabel="Período do relatório"
              options={PERIODOS}
              value={filtros.periodo}
              onChange={periodo =>
                onAlterarFiltros({ periodo: periodo as Periodo })
              }
            />
            <Button
              variant="secondary"
              aria-expanded={filtrosAbertos}
              aria-controls="relatorio-filtros"
              onClick={() => setFiltrosAbertos(aberto => !aberto)}
            >
              <AppIcon name="funnel" size={16} /> Filtros
              <span className="rel-conta" aria-label={`${avancados} ativos`}>
                {avancados}
              </span>
            </Button>
          </div>
        </div>
        {filtrosAbertos && (
          <div id="relatorio-filtros">
            <FiltrosDasMovimentacoes
              valor={filtros}
              onChange={onAlterarFiltros}
            />
          </div>
        )}
      </div>

      <div className="rel-mov__corpo">
        {carregando && !resumo && (
          <Spinner size="lg" label="Carregando relatório…" />
        )}

        {erro && !resumo && (
          <ErrorState
            title="Não foi possível carregar o relatório"
            message={erro}
            onRetry={onTentarDeNovo}
          />
        )}

        {semMovimentos && (
          <EmptyState
            title="Sem movimentações no período"
            description={
              outrosFiltros.length > 0
                ? 'Não há entradas nem saídas com os filtros escolhidos, no período escolhido.'
                : 'Não há entradas nem saídas registradas no período escolhido.'
            }
            action={
              filtros.periodo !== 'tudo' ? (
                <Button
                  variant="secondary"
                  onClick={() => onAlterarFiltros({ periodo: 'tudo' })}
                >
                  Ver todo o período
                </Button>
              ) : outrosFiltros.length > 0 ? (
                <Button
                  variant="secondary"
                  onClick={() =>
                    onAlterarFiltros({ ...FILTROS_PADRAO, periodo: 'tudo' })
                  }
                >
                  Limpar filtros
                </Button>
              ) : undefined
            }
          />
        )}

        {resumo && !semMovimentos && (
          <>
            <div className="rel-grafico-e-quebra">
              <div className="rel-bloco rel-grafico">
                <div className="rel-bloco__cab">
                  <h3 className="rel-h3">
                    Entradas versus saídas por mês
                    {unidadeAtiva ? ` · quantidade (${unidadeAtiva})` : ''}
                    <InfoTip
                      rotulo="Sobre o gráfico mensal"
                      texto="Os meses sem movimento no começo do intervalo ficam ocultos; o gráfico mostra só o intervalo com movimento. Quantidades só se somam dentro da mesma unidade: elas não são convertidas."
                    />
                  </h3>
                  <Legend />
                </div>
                {unidades.length > 1 && (
                  <div className="rel-unidade">
                    <Select
                      label="Unidade"
                      value={unidadeAtiva ?? ''}
                      onChange={event => onUnidade(event.target.value)}
                      options={unidades.map(valor => ({
                        value: valor,
                        label: valor,
                      }))}
                    />
                  </div>
                )}
                <SerieChart
                  pontos={pontos}
                  agrupar="MES"
                  format={formatValor}
                  ariaLabel="Gráfico: entradas e saídas por mês"
                />
              </div>
              <OndeAcontecem
                quebra={quebra}
                onQuebra={onQuebra}
                grupos={grupos}
                semGrupo={semGrupo}
                unidade={unidadeAtiva}
              />
            </div>

            <MovimentacoesPorData
              filtros={filtros}
              de={de}
              fusoHorario={fusoHorario}
            />
          </>
        )}
      </div>
    </Card>
  );
}
