import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  InlineBanner,
  Input,
  SectionHeading,
  Spinner,
  Textarea,
} from 'br-inova-design-system';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { ItemPicker } from '../../components/ItemPicker';
import { LocalSelect } from '../../components/LocalSelect';
import { PageLayout } from '../../components/PageLayout';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { transferenciasApi } from '../../api/client';
import { enderecosDoItemQuery, itemQuery, itensKey, movimentacoesKey } from '../../api/queries';
import { StatusItem } from '../../api/generated';
import type { ItemResponseDto } from '../../api/generated';
import { useAvisos } from '../../hooks/useAvisos';
import { useVoltar } from '../../hooks/useVoltar';
import { focarMensagem, focarPrimeiroInvalido } from '../../lib/foco';
import { formatNumber, formatQuantity, parseDecimal } from '../../lib/format';
import { idDoTexto } from '../../lib/ids';
import { STATUS_LABEL, STATUS_VARIANT } from '../../lib/labels';
import { filtrarNumero, selecionarAoFocar, validarNumero } from '../../lib/numerico';
import { falhaIncerta } from '../../lib/leituraQr';
import { novoUuid } from '../../lib/uuid';

interface Valores {
  quantidade: string;
  volume: string;
  observacao: string;
}

const VAZIO: Valores = { quantidade: '', volume: '', observacao: '' };

/**
 * Transferência de saldo entre endereços: o item continua com a mesma quantidade, só muda de lugar. A tela move
 * UM item por vez (a API aceita vários, da mesma origem para o mesmo destino). Nada é calculado aqui: o servidor
 * confere saldo, destino e fração; esta tela só ajuda a não errar (disponível na origem, destino diferente).
 */
export function Transferencia() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { avisar } = useAvisos();
  const voltar = useVoltar();
  const formRef = useRef<HTMLFormElement>(null);
  const erroRef = useRef<HTMLDivElement>(null);
  // Mesma ideia do lançamento: dois cliques no mesmo instante enviam UMA transferência, e a chave só muda
  // depois de um sucesso ou de uma recusa definitiva (4xx), nunca enquanto o resultado do envio é incerto.
  const envioEmCurso = useRef(false);
  const chaveIdempotencia = useRef(novoUuid());

  const [itemId, setItemId] = useState<number | null>(idDoTexto(searchParams.get('itemId')));
  const [origemId, setOrigemId] = useState<number | null>(idDoTexto(searchParams.get('origemId')));
  const [destinoId, setDestinoId] = useState<number | null>(null);
  const [valores, setValores] = useState<Valores>(VAZIO);
  const [enviado, setEnviado] = useState(false);
  const [tentativasInvalidas, setTentativasInvalidas] = useState(0);

  const itemQ = useQuery({ ...itemQuery(itemId ?? 0), enabled: !!itemId });
  const item = itemQ.data;
  const enderecosQ = useQuery({ ...enderecosDoItemQuery(itemId ?? 0), enabled: !!itemId });
  const enderecos = enderecosQ.data?.itens ?? [];
  const origem = enderecos.find(e => e.localizacaoId === origemId);

  // Com um endereço só não há o que escolher: a origem é ele.
  useEffect(() => {
    if (enderecos.length === 1 && origemId === null) setOrigemId(enderecos[0].localizacaoId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enderecos.length, itemId]);

  const mutation = useMutation({
    mutationFn: (corpo: { quantidade: number; volume?: number; observacao?: string }) =>
      callApi(() =>
        transferenciasApi.transferenciasControllerCriar({
          createTransferenciaDto: {
            origemId: origemId as number,
            destinoId: destinoId as number,
            observacao: corpo.observacao,
            itens: [{ itemId: itemId as number, quantidade: corpo.quantidade, volume: corpo.volume }],
          },
          idempotencyKey: chaveIdempotencia.current,
        }),
      ),
    onSuccess: async resposta => {
      chaveIdempotencia.current = novoUuid();
      const feita = resposta.movimentacoes[0];
      avisar({
        tom: 'success',
        texto: `Transferência registrada: ${formatQuantity(feita.quantidade, feita.item.unidade)} de ${feita.item.codigo}.`,
        acao: {
          rotulo: 'Ver histórico',
          aoClicar: () => navigate(`/itens/${feita.itemId}/historico`),
        },
      });
      setEnviado(false);
      setValores(VAZIO);
      setDestinoId(null);
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
    },
    onSettled: () => {
      envioEmCurso.current = false;
    },
    onError: async erro => {
      // Só uma recusa DEFINITIVA (nada foi gravado) troca a chave. Rede, 5xx e 409 CHAVE_IDEMPOTENCIA_REUTILIZADA são
      // incertos: algo pode ter sido salvo, e uma chave nova duplicaria a transferência no clique seguinte.
      if (!falhaIncerta(erro)) chaveIdempotencia.current = novoUuid();
      // O saldo na tela pode estar velho (outra pessoa mexeu no item): atualiza para a mensagem e o campo concordarem.
      if (erro instanceof ApiError && erro.status === 409) {
        await queryClient.invalidateQueries({ queryKey: itensKey });
      }
    },
  });

  const unidadeFracionavel = !!item?.unidadeFracionavel;
  const quantidade = parseDecimal(valores.quantidade);
  const volume = parseDecimal(valores.volume);
  const erros: { item?: string; origem?: string; destino?: string; quantidade?: string; volume?: string } = {};

  if (!item) erros.item = 'Escolha um item.';
  if (item && !origem) erros.origem = 'Escolha o endereço de onde o saldo sai.';
  if (destinoId === null) erros.destino = 'Escolha o endereço de destino.';
  else if (destinoId === origemId) erros.destino = 'O destino precisa ser diferente da origem.';
  const formatoQuantidade = validarNumero(valores.quantidade, { inteiro: !unidadeFracionavel });
  const formatoVolume = validarNumero(valores.volume, { inteiro: true });
  if (formatoQuantidade) erros.quantidade = formatoQuantidade;
  else if (quantidade === null || Number.isNaN(quantidade) || quantidade <= 0) erros.quantidade = 'Informe uma quantidade maior que zero.';
  else if (origem && quantidade > origem.quantidade) {
    erros.quantidade = `Saldo insuficiente neste endereço: disponível ${formatQuantity(origem.quantidade, item?.unidade ?? '')}.`;
  }
  if (formatoVolume) erros.volume = formatoVolume;
  else if (volume !== null && origem && volume > origem.volume) {
    erros.volume = `Volume insuficiente neste endereço: disponível ${formatNumber(origem.volume)}.`;
  }

  const baixado = item?.status === StatusItem.Baixado;
  const bloqueado = !item || baixado || mutation.isPending;
  const temErro = Object.keys(erros).length > 0;

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    if (envioEmCurso.current) return;
    setEnviado(true);
    if (temErro || !item) {
      setTentativasInvalidas(n => n + 1);
      return;
    }
    envioEmCurso.current = true;
    mutation.mutate({
      quantidade: quantidade as number,
      volume: volume ?? undefined,
      observacao: valores.observacao.trim() || undefined,
    });
  };

  useEffect(() => {
    if (tentativasInvalidas > 0) focarPrimeiroInvalido(formRef.current);
  }, [tentativasInvalidas]);

  useEffect(() => {
    if (mutation.isError) focarMensagem(erroRef.current);
  }, [mutation.isError, mutation.submittedAt]);

  const escolherItem = (escolhido: ItemResponseDto) => {
    setItemId(escolhido.id);
    setOrigemId(null);
    setDestinoId(null);
    setValores(VAZIO);
    mutation.reset();
  };

  const definir = (campo: keyof Valores) => (valor: string) => setValores(anterior => ({ ...anterior, [campo]: valor }));

  return (
    <PageLayout backToItems>
      <CabecalhoPagina title="Transferir" description="Mova o saldo de um item de um endereço para outro. O saldo total do item não muda." />

      <Card padding="md">
        <form ref={formRef} className="app-section app-form--folgado" onSubmit={enviar} noValidate>
          <SectionHeading>Item</SectionHeading>
          {itemQ.isError && <InlineBanner tone="warning">Item não encontrado. Escolha outro item.</InlineBanner>}
          {!item && !itemQ.isLoading && (
            <>
              <ItemPicker onSelect={escolherItem} error={enviado ? erros.item : undefined} />
              <span className="app-hint">Digite parte do código, do NP ou da descrição para buscar.</span>
            </>
          )}
          {itemQ.isLoading && <Spinner label="Carregando item…" />}
          {item && (
            <div className="app-row">
              <span className="app-strong">{item.codigo}</span>
              <span className="app-descricao">{item.descricao}</span>
              <Badge variant={STATUS_VARIANT[item.status]}>{STATUS_LABEL[item.status]}</Badge>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setItemId(null);
                  setOrigemId(null);
                  mutation.reset();
                }}
              >
                Trocar item
              </Button>
            </div>
          )}
          {baixado && <InlineBanner tone="warning">Este item está baixado e não aceita movimentação.</InlineBanner>}
          {item && !enderecosQ.isLoading && enderecos.length === 0 && (
            <InlineBanner tone="warning">Este item não tem saldo em nenhum endereço: não há o que transferir.</InlineBanner>
          )}

          <SectionHeading>Transferência</SectionHeading>
          {!item && <span className="app-hint">Escolha um item para continuar.</span>}

          <div className="app-form-grid">
            <LocalSelect
              label="De"
              required
              somenteComSaldo
              saldos={enderecos}
              unidade={item?.unidade}
              placeholder="Escolha o endereço de origem"
              valueId={origemId}
              onChangeId={setOrigemId}
              disabled={bloqueado || enderecos.length === 0}
              error={enviado ? erros.origem : undefined}
            />
            <LocalSelect
              label="Para"
              required
              saldos={enderecos}
              unidade={item?.unidade}
              placeholder="Escolha o endereço de destino"
              valueId={destinoId}
              onChangeId={setDestinoId}
              disabled={bloqueado}
              error={enviado ? erros.destino : undefined}
            />
            <Input
              label="Quantidade"
              inputMode={unidadeFracionavel ? 'decimal' : 'numeric'}
              value={valores.quantidade}
              onFocus={selecionarAoFocar}
              onChange={evento => definir('quantidade')(filtrarNumero(evento.target.value, { sinal: true }))}
              disabled={bloqueado}
              error={formatoQuantidade ?? (valores.quantidade || enviado ? erros.quantidade : undefined)}
              hint={item?.np ? 'Item com patrimônio: só se transfere inteiro.' : undefined}
              required
            />
            <Input
              label="Volume"
              inputMode="numeric"
              value={valores.volume}
              onFocus={selecionarAoFocar}
              onChange={evento => definir('volume')(filtrarNumero(evento.target.value))}
              disabled={bloqueado}
              error={formatoVolume ?? (valores.volume || enviado ? erros.volume : undefined)}
              hint="Caixas ou embalagens (opcional). Vazio: a parte proporcional da origem."
            />
            <div className="app-form-wide">
              <Textarea
                label="Observação"
                value={valores.observacao}
                onChange={evento => definir('observacao')(evento.target.value)}
                disabled={bloqueado}
                rows={2}
              />
            </div>
          </div>

          <div ref={erroRef} tabIndex={-1} aria-live="assertive" className="app-error-anchor">
            {mutation.isError && (
              <InlineBanner tone="danger">
                {falhaIncerta(mutation.error)
                  ? `${errorMessage(mutation.error)} Confira o histórico do item antes de repetir a transferência; para enviar uma transferência diferente, recarregue a página.`
                  : errorMessage(mutation.error)}
              </InlineBanner>
            )}
          </div>

          <div className="app-actions">
            <Button type="button" variant="ghost" onClick={voltar} disabled={mutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={mutation.isPending} disabled={bloqueado || enderecos.length === 0}>
              Transferir
            </Button>
          </div>
        </form>
      </Card>
    </PageLayout>
  );
}
