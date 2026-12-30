import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  Icon,
  InlineBanner,
  Input,
  Segmented,
  SectionHeading,
  Spinner,
  StatCard,
  Textarea,
} from 'br-inova-design-system';
import { CabecalhoPagina } from './CabecalhoPagina';
import { ApiError, callApi, errorMessage } from '../api/apiError';
import { movimentacoesApi, projetosApi } from '../api/client';
import {
  enderecosDoItemQuery,
  itemQuery,
  itensKey,
  movimentacoesKey,
  projetoItensQuery,
  projetosKey,
  projetosQuery,
} from '../api/queries';
import { StatusItem } from '../api/generated';
import type {
  CreateEntradaDto,
  CreateSaidaDto,
  ItemResponseDto,
  MotivoSaidaProjeto,
  MotivoEntrada,
  MotivoMovimentacao,
  MotivoSaida,
} from '../api/generated';
import { formatNumber, formatQuantity, parseDecimal } from '../lib/format';
import { novoUuid } from '../lib/uuid';
import {
  MOTIVO_LABEL,
  MOTIVOS_ENTRADA,
  MOTIVOS_SAIDA,
  STATUS_LABEL,
  STATUS_VARIANT,
} from '../lib/labels';
import { useSessao } from '../auth/session';
import { useAvisos } from '../hooks/useAvisos';
import { useVoltar } from '../hooks/useVoltar';
import { focarMensagem, focarPrimeiroInvalido } from '../lib/foco';
import {
  filtrarNumero,
  validarNumero,
  selecionarAoFocar,
} from '../lib/numerico';
import { ItemPicker } from './ItemPicker';
import { LocalSelect } from './LocalSelect';
import { PageLayout, TextLink } from './PageLayout';
import { idDoTexto } from '../lib/ids';
import { ProjetoSelect, ResponsavelSelect } from './selects';

type Tipo = 'ENTRADA' | 'SAIDA';

interface FormValues {
  motivo: string;
  quantidade: string;
  volume: string;
  projetoId: number | null;
  responsavel: string;
  documento: string;
  destino: string;
  observacao: string;
}

const EMPTY: Omit<FormValues, 'motivo'> = {
  quantidade: '',
  volume: '',
  projetoId: null,
  responsavel: '',
  documento: '',
  destino: '',
  observacao: '',
};

/**
 * What the quantity field says when the unit takes only whole numbers: besides the rule, where to
 * change it (ADR 0014). The other messages are kept.
 */
function mensagemDaQuantidade(
  mensagem: string | null | undefined,
  unidade: string | undefined,
  fracionavel: boolean,
): string | undefined {
  if (!mensagem || fracionavel || !unidade || !mensagem.includes('inteiro')) {
    return mensagem ?? undefined;
  }
  return `${mensagem} A unidade ${unidade} só aceita números inteiros: para usar decimais, marque “Permite quantidade fracionada” em Gerenciamento > Unidades.`;
}

const COPY = {
  ENTRADA: {
    title: 'Lançar entrada',
    description: 'Registre a chegada de material de um item do estoque.',
    submit: 'Registrar entrada',
    success: 'Entrada registrada.',
    motivos: MOTIVOS_ENTRADA as string[],
    defaultMotivo: 'COMPRA',
    ariaMotivo: 'Motivo da entrada',
  },
  SAIDA: {
    title: 'Lançar saída',
    description: 'Registre a saída de material e veja quanto resta no estoque.',
    submit: 'Registrar saída',
    success: 'Saída registrada.',
    motivos: MOTIVOS_SAIDA as string[],
    defaultMotivo: 'CONSUMO',
    ariaMotivo: 'Motivo da saída',
  },
} as const;

/**
 * The form opened from a projeto (inside a popup): the item and the projeto come
 * fixed, the form closes itself when the movement is saved or cancelled, and a
 * saída cannot take more than the item has IN that projeto. Without it the form is
 * the usual page, with the item picker and the projeto field editable.
 */
export interface LancamentoIncorporado {
  itemId: number;
  projeto: { id: number; codigo: string; nome: string };
  /** Quantity of the item in the projeto, as the API derives it from the movements. */
  quantidadeNoProjeto: number;
  onConcluir: () => void;
  onCancelar: () => void;
}

interface LancamentoFormProps {
  tipo: Tipo;
  incorporado?: LancamentoIncorporado;
  /** Something to show between the page header and the form (the NF-e import card of the Entrada). */
  acima?: ReactNode;
}

/**
 * Shared screen of the entrada and saida. They behave the same for the
 * user (choose the item, fill the movement, register); only the motivos and
 * the saldo checks differ. All server state goes through the generated
 * client; the balance is never computed here — after a movement the item is
 * refetched, and the saldo shown is the one the API returns.
 */
export function LancamentoForm({
  tipo,
  incorporado,
  acima,
}: LancamentoFormProps) {
  const copy = COPY[tipo];
  // From a projeto (its stock is apart from the main one): the entrada allocates from the
  // main stock; the saída may give the quantity back to it or let it leave for good.
  // O ajuste de saldo é só do Admin: o Editor não vê nem seleciona a opção (o servidor também recusa).
  const { ehAdmin } = useSessao();
  const motivos: string[] = (
    incorporado
      ? tipo === 'ENTRADA'
        ? ['ALOCACAO']
        : [...MOTIVOS_SAIDA, 'DEVOLUCAO_AO_ESTOQUE']
      : [...copy.motivos]
  ).filter(motivo => ehAdmin || motivo !== 'AJUSTE');
  const motivoPadrao =
    incorporado && tipo === 'ENTRADA' ? 'ALOCACAO' : copy.defaultMotivo;
  const tituloDoForm = incorporado
    ? tipo === 'ENTRADA'
      ? 'Entrada no projeto'
      : 'Saída do projeto'
    : copy.title;
  const rotuloEnviar =
    incorporado && tipo === 'ENTRADA' ? 'Alocar ao projeto' : copy.submit;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [itemId, setItemId] = useState<number | null>(
    incorporado?.itemId ?? idDoTexto(searchParams.get('itemId')),
  );
  const [values, setValues] = useState<FormValues>({
    ...EMPTY,
    projetoId: incorporado?.projeto.id ?? null,
    motivo: motivoPadrao,
  });
  // With a projeto chosen (on the ordinary screen) the movement is the projeto's own, like in its
  // popup: an entrada ALLOCATES (leaves the main stock, goes to the projeto) and a saída takes from
  // the PROJETO's stock, whose quantity is the limit.
  const comProjeto = !incorporado && !!values.projetoId;
  const saidaComProjeto = comProjeto && tipo === 'SAIDA';
  const entradaComProjeto = comProjeto && tipo === 'ENTRADA';
  // What goes to a projeto must exist in the main stock.
  const alocando = !!incorporado || comProjeto;
  // Text typed in the Projeto field that is no existing projeto (blocks the save).
  const [projetoInvalido, setProjetoInvalido] = useState<string | null>(null);
  // Text typed in the Responsável field that matches no active usuário (blocks the save).
  const { avisar } = useAvisos();
  const { usuario: usuarioLogado } = useSessao();
  const voltar = useVoltar();
  const formRef = useRef<HTMLFormElement>(null);
  const erroRef = useRef<HTMLDivElement>(null);
  // Set at the very first click and released only when the request ends: two clicks in the
  // same instant (before React can disable the button) must send ONE movement.
  const envioEmCurso = useRef(false);
  // Idempotency-Key of the movement being registered. It stays the same while the outcome of a
  // send is unknown (network failure, 5xx), so a resend can never create a second movement; it
  // changes after a success or a definite refusal (4xx), when nothing was saved.
  const chaveIdempotencia = useRef(novoUuid());
  // Counts the submits that failed local validation: the focus goes to the first invalid field.
  const [tentativasInvalidas, setTentativasInvalidas] = useState(0);
  const [responsavelInvalido, setResponsavelInvalido] = useState<string | null>(
    null,
  );
  const [submitted, setSubmitted] = useState(false);
  // O endereço de onde o saldo sai ou em que entra (ver `sentidoDoEndereco`); vazio: o servidor decide.
  const [enderecoId, setEnderecoId] = useState<number | null>(null);

  const itemQ = useQuery({ ...itemQuery(itemId ?? 0), enabled: !!itemId });
  const item = itemQ.data;
  const projetosQ = useQuery({ ...projetosQuery, enabled: comProjeto });
  const projetoItensQ = useQuery({
    ...projetoItensQuery(values.projetoId ?? 0),
    enabled: comProjeto,
  });
  const codigoDoProjeto = projetosQ.data?.find(
    projeto => projeto.id === values.projetoId,
  )?.codigo;
  const linhaNoProjeto =
    comProjeto && item
      ? projetoItensQ.data?.find(linha => linha.item.id === item.id)
      : undefined;
  // The item is not linked to the projeto chosen (known only once the projeto's items arrived).
  const foraDoProjeto =
    comProjeto && !!item && !!projetoItensQ.data && !linhaNoProjeto;
  // What the item has in the projeto: from the popup, or from the projeto chosen on the page.
  const quantidadeNoProjeto =
    incorporado?.quantidadeNoProjeto ?? linhaNoProjeto?.quantidadeNoProjeto;
  const itemHasNp = !!item?.np;

  // Endereço: o saldo SAI de um endereço na saída e na alocação ao projeto, e ENTRA em um na entrada e na
  // devolução ao estoque. A saída do projeto (que não volta ao estoque) não mexe em endereço.
  const sentidoDoEndereco: 'sai' | 'entra' | null =
    incorporado || comProjeto
      ? tipo === 'ENTRADA'
        ? 'sai'
        : values.motivo === 'DEVOLUCAO_AO_ESTOQUE'
          ? 'entra'
          : null
      : tipo === 'ENTRADA'
        ? 'entra'
        : 'sai';
  const enderecosQ = useQuery({
    ...enderecosDoItemQuery(itemId ?? 0),
    enabled: !!itemId && sentidoDoEndereco !== null,
  });
  const enderecos = enderecosQ.data?.itens ?? [];
  // Com saldo em mais de um endereço, quem lança diz de qual deles o saldo sai.
  const escolherDeOndeSai = sentidoDoEndereco === 'sai' && enderecos.length > 1;
  const enderecoDeSaida = escolherDeOndeSai
    ? enderecos.find(e => e.localizacaoId === enderecoId)
    : undefined;
  const enderecoPadraoDaEntrada = [...enderecos].sort(
    (a, b) => b.quantidade - a.quantidade,
  )[0];
  // Trocar o item ou o sentido (motivo) descarta o endereço escolhido.
  useEffect(() => {
    setEnderecoId(null);
  }, [itemId, sentidoDoEndereco]);

  // An item with NP is a single unit: suggest the only possible quantity,
  // whether the item came from the picker or from the `?itemId=` link.
  useEffect(() => {
    if (itemHasNp) {
      setValues(previous =>
        previous.quantidade === ''
          ? { ...previous, quantidade: '1' }
          : previous,
      );
    }
  }, [itemHasNp, itemId]);

  const mutation = useMutation({
    // `tipo` is fixed for the lifetime of this screen, so the payload is
    // always the one of its own endpoint.
    mutationFn: (dto: CreateEntradaDto | CreateSaidaDto) =>
      callApi(() => {
        // From the popup, or a saída with a projeto chosen on the page: the projeto's own
        // endpoints (their rules are the ones of the domain: the stock of the projeto apart).
        const projetoId = incorporado
          ? incorporado.projeto.id
          : tipo === 'SAIDA'
            ? dto.projetoId
            : undefined;
        if (projetoId) {
          const itemDoLancamento = incorporado?.itemId ?? dto.itemId;
          // The item and the projeto come from the path, not from the body.
          const corpo = {
            quantidade: dto.quantidade,
            volume: dto.volume,
            responsavel: dto.responsavel,
            observacao: dto.observacao,
            localizacaoId: dto.localizacaoId,
          };
          return tipo === 'ENTRADA'
            ? projetosApi.projetoMovimentacoesControllerEntrada({
                projetoId,
                itemId: itemDoLancamento,
                entradaNoProjetoDto: {
                  ...corpo,
                  documento: (dto as CreateEntradaDto).documento,
                },
                idempotencyKey: chaveIdempotencia.current,
              })
            : projetosApi.projetoMovimentacoesControllerSaida({
                projetoId,
                itemId: itemDoLancamento,
                saidaDoProjetoDto: {
                  ...corpo,
                  motivo: (dto as CreateSaidaDto)
                    .motivo as string as MotivoSaidaProjeto,
                  destino: (dto as CreateSaidaDto).destino,
                },
                idempotencyKey: chaveIdempotencia.current,
              });
        }
        return tipo === 'ENTRADA'
          ? movimentacoesApi.movimentacoesControllerEntrada({
              createEntradaDto: dto as CreateEntradaDto,
              idempotencyKey: chaveIdempotencia.current,
            })
          : movimentacoesApi.movimentacoesControllerSaida({
              createSaidaDto: dto as CreateSaidaDto,
              idempotencyKey: chaveIdempotencia.current,
            });
      }),
    onSuccess: async mov => {
      chaveIdempotencia.current = novoUuid();
      const sucesso =
        !incorporado && !comProjeto
          ? copy.success
          : tipo === 'ENTRADA'
            ? 'Quantidade alocada ao projeto.'
            : values.motivo === 'DEVOLUCAO_AO_ESTOQUE'
              ? 'Quantidade devolvida ao estoque.'
              : 'Saída do projeto registrada.';
      avisar({
        tom: 'success',
        texto: `${sucesso} ${incorporado || comProjeto ? 'Estoque principal' : 'Saldo'} de ${mov.item.codigo}: ${formatNumber(
          mov.saldoAposQuantidade ?? 0,
        )}${item ? ` ${item.unidade}` : ''}.`,
        acao: {
          rotulo: 'Ver histórico',
          aoClicar: () => navigate(`/itens/${mov.itemId}/historico`),
        },
      });
      setSubmitted(false);
      // Clear the form for the next movement; an item with NP keeps the
      // single-unit suggestion (see the effect above).
      setValues({
        ...EMPTY,
        quantidade: itemHasNp ? '1' : '',
        motivo: motivoPadrao,
      });
      setEnderecoId(null);
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
      // The "Em uso" count of the projetos (items and movements) changed too.
      await queryClient.invalidateQueries({ queryKey: projetosKey });
      incorporado?.onConcluir();
    },
    onSettled: () => {
      envioEmCurso.current = false;
    },
    onError: async error => {
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        chaveIdempotencia.current = novoUuid();
      }
      // The saldo on screen may be stale (someone else moved the item):
      // refresh it so the message and the card agree.
      if (error instanceof ApiError && error.status === 409) {
        await queryClient.invalidateQueries({ queryKey: itensKey });
      }
    },
  });

  const set = (field: keyof FormValues) => (value: string) =>
    setValues(previous => ({ ...previous, [field]: value }));

  // ---- Field validation (the API stays the authority; this only helps) ----
  const quantidade = parseDecimal(values.quantidade);
  const volume = parseDecimal(values.volume);
  const errors: Partial<Record<keyof FormValues | 'item' | 'endereco', string>> = {};

  if (!item) {
    errors.item = 'Escolha um item.';
  }
  // What the field cannot take is refused with a message, never rewritten (F-01).
  // Whole numbers unless the unit of the item takes fractions (ADR 0014); the volume is always whole.
  const unidadeFracionavel = !!item?.unidadeFracionavel;
  const formatoQuantidade = mensagemDaQuantidade(
    validarNumero(values.quantidade, { inteiro: !unidadeFracionavel }),
    item?.unidade,
    unidadeFracionavel,
  );
  const formatoVolume = validarNumero(values.volume, { inteiro: true });
  if (formatoQuantidade) {
    errors.quantidade = formatoQuantidade;
  } else if (
    quantidade === null ||
    Number.isNaN(quantidade) ||
    quantidade <= 0
  ) {
    errors.quantidade = 'Informe uma quantidade maior que zero.';
  }
  if (formatoVolume) {
    errors.volume = formatoVolume;
  } else if (volume !== null && (Number.isNaN(volume) || volume < 0)) {
    errors.volume = 'O volume não pode ser negativo.';
  }
  if (projetoInvalido) {
    errors.projetoId = `“${projetoInvalido}” não é um projeto cadastrado. Escolha um projeto da lista.`;
  }
  if (escolherDeOndeSai && enderecoId === null) {
    errors.endereco = 'Escolha de qual endereço o saldo sai.';
  }
  if (responsavelInvalido) {
    errors.responsavel = `O usuário “${responsavelInvalido}” não existe ou está inativo. Escolha um usuário da lista.`;
  }

  let saldoBlock: string | undefined;
  if ((incorporado || entradaComProjeto) && item) {
    // The projeto's stock is apart from the main one: an entrada allocates from the main
    // stock (it must have it); a saída is limited by what the item has IN the projeto.
    if (quantidade !== null && !Number.isNaN(quantidade)) {
      if (tipo === 'ENTRADA' && quantidade > item.quantidade) {
        saldoBlock = `Estoque principal insuficiente para alocar: disponível ${formatQuantity(item.quantidade, item.unidade)}.`;
      } else if (
        tipo === 'SAIDA' &&
        incorporado &&
        quantidade > incorporado.quantidadeNoProjeto
      ) {
        saldoBlock = `Quantidade maior que a do item neste projeto: disponível ${formatQuantity(incorporado.quantidadeNoProjeto, item.unidade)}.`;
      }
    }
    if (
      !saldoBlock &&
      tipo === 'ENTRADA' &&
      volume !== null &&
      !Number.isNaN(volume) &&
      volume > item.volume
    ) {
      saldoBlock = `Volume insuficiente no estoque principal: disponível ${formatNumber(item.volume)}.`;
    }
  } else if (saidaComProjeto && item) {
    // The projeto's stock is apart from the main one: the limit is what the item has THERE.
    if (
      linhaNoProjeto &&
      quantidade !== null &&
      !Number.isNaN(quantidade) &&
      quantidade > linhaNoProjeto.quantidadeNoProjeto
    ) {
      saldoBlock = `Saldo insuficiente no projeto ${codigoDoProjeto ?? 'escolhido'}: disponível ${formatQuantity(linhaNoProjeto.quantidadeNoProjeto, item.unidade)}.`;
    }
  } else if (tipo === 'SAIDA' && item) {
    if (
      quantidade !== null &&
      !Number.isNaN(quantidade) &&
      quantidade > item.quantidade
    ) {
      saldoBlock = `Saldo insuficiente: disponível ${formatQuantity(item.quantidade, item.unidade)}.`;
    } else if (
      volume !== null &&
      !Number.isNaN(volume) &&
      volume > item.volume
    ) {
      saldoBlock = `Volume insuficiente: disponível ${formatNumber(item.volume)}.`;
    }
  }

  // A quantidade não passa do que o endereço escolhido tem (o servidor confere de novo).
  if (
    !saldoBlock &&
    item &&
    enderecoDeSaida &&
    quantidade !== null &&
    !Number.isNaN(quantidade) &&
    quantidade > enderecoDeSaida.quantidade
  ) {
    saldoBlock = `Saldo insuficiente neste endereço: disponível ${formatQuantity(enderecoDeSaida.quantidade, item.unidade)}.`;
  }

  const baixado = item?.status === StatusItem.Baixado;
  // The main stock must have something to give: a saída (ordinary) takes from it and an
  // allocation to a projeto too. A saída from a projeto depends on the projeto instead.
  const semSaldo =
    (alocando ? tipo === 'ENTRADA' : tipo === 'SAIDA') &&
    !!item &&
    !baixado &&
    item.quantidade <= 0;
  const hasLocalErrors =
    Object.keys(errors).length > 0 || !!saldoBlock || foraDoProjeto;
  const formDisabled = !item || baixado || mutation.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (envioEmCurso.current) return;
    setSubmitted(true);
    if (hasLocalErrors || !item) {
      setTentativasInvalidas(n => n + 1);
      return;
    }
    envioEmCurso.current = true;
    const base = {
      itemId: item.id,
      quantidade: quantidade as number,
      volume: volume ?? undefined,
      projetoId: values.projetoId ?? undefined,
      responsavel: values.responsavel.trim() || undefined,
      observacao: values.observacao.trim() || undefined,
      localizacaoId: enderecoId ?? undefined,
    };
    // The motivo is a plain string in the form; the Segmented only offers the
    // motivos of this screen's tipo, so the narrowing below is safe.
    mutation.mutate(
      tipo === 'ENTRADA'
        ? {
            ...base,
            motivo: values.motivo as MotivoEntrada,
            documento: values.documento.trim() || undefined,
          }
        : {
            ...base,
            motivo: values.motivo as MotivoSaida,
            destino: values.destino.trim() || undefined,
          },
    );
  };

  useEffect(() => {
    if (tentativasInvalidas > 0) focarPrimeiroInvalido(formRef.current);
  }, [tentativasInvalidas]);

  // A refusal from the server shows next to the button, and the page scrolls to it.
  useEffect(() => {
    if (mutation.isError) focarMensagem(erroRef.current);
  }, [mutation.isError, mutation.submittedAt]);

  // Giving back to the main stock only makes sense from a projeto.
  const motivosDoForm = saidaComProjeto
    ? [...motivos, 'DEVOLUCAO_AO_ESTOQUE']
    : motivos;

  const chooseItem = (chosen: ItemResponseDto) => {
    setItemId(chosen.id);
    mutation.reset();
  };

  const conflict =
    mutation.error instanceof ApiError && mutation.error.status === 409
      ? mutation.error
      : null;

  const formulario = (
    <form ref={formRef} className="app-section" onSubmit={submit} noValidate>
      <SectionHeading>Item</SectionHeading>
      {itemQ.isError && (
        <InlineBanner tone="warning">
          Item não encontrado. Escolha outro item.
        </InlineBanner>
      )}
      {!item && !itemQ.isLoading && (
        <>
          <ItemPicker
            onSelect={chooseItem}
            error={submitted ? errors.item : undefined}
          />
          <span className="app-hint">
            {tipo === 'ENTRADA' ? (
              <>
                Item não cadastrado?{' '}
                <TextLink to="/itens/novo?retornarPara=entrada">
                  Cadastrar item
                </TextLink>
              </>
            ) : (
              'Digite parte do código, do NP ou da descrição para buscar.'
            )}
          </span>
        </>
      )}
      {itemQ.isLoading && <Spinner label="Carregando item…" />}
      {item && (
        <ItemSelecionado
          item={item}
          tipo={tipo}
          noProjeto={quantidadeNoProjeto}
          onChange={
            incorporado
              ? undefined
              : () => {
                  setItemId(null);
                  mutation.reset();
                }
          }
        />
      )}
      {baixado && (
        <InlineBanner tone="warning">
          Este item está baixado e não aceita movimentação.
        </InlineBanner>
      )}
      {foraDoProjeto && (
        <InlineBanner tone="warning">
          O item não está vinculado ao projeto {codigoDoProjeto ?? 'escolhido'}.
          Vincule-o em Gerenciamento &gt; Projetos antes de lançar.
        </InlineBanner>
      )}
      {semSaldo && (
        <InlineBanner
          tone="warning"
          action={
            alocando ? undefined : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => navigate(`/entrada?itemId=${itemId}`)}
              >
                Lançar entrada deste item
              </Button>
            )
          }
        >
          {alocando
            ? 'O estoque principal deste item está sem saldo: não há o que alocar ao projeto.'
            : 'Este item está sem saldo. Lance uma entrada antes de registrar a saída.'}
        </InlineBanner>
      )}

      <SectionHeading>Lançamento</SectionHeading>
      {!item && (
        <span className="app-hint">Escolha um item para continuar.</span>
      )}

      {alocando && (
        <InlineBanner tone="info">
          {tipo === 'ENTRADA'
            ? 'A quantidade sai do estoque principal do item e passa para este projeto.'
            : 'Com “Devolver ao estoque” a quantidade volta ao estoque principal; com os outros motivos ela sai do projeto de vez.'}
        </InlineBanner>
      )}

      <Segmented
        // In the projeto popup there are more motivos (the return to the stock): they wrap
        // onto another line instead of scrolling sideways inside the box.
        className={
          incorporado || saidaComProjeto ? 'app-seg--quebra' : undefined
        }
        ariaLabel={copy.ariaMotivo}
        value={values.motivo}
        onChange={set('motivo')}
        options={motivosDoForm.map(motivo => ({
          value: motivo,
          label: MOTIVO_LABEL[motivo as MotivoMovimentacao],
        }))}
      />

      <div className="app-form-grid">
        <Input
          label="Quantidade"
          inputMode={unidadeFracionavel ? 'decimal' : 'numeric'}
          value={values.quantidade}
          onFocus={selecionarAoFocar}
          onChange={event =>
            set('quantidade')(
              filtrarNumero(event.target.value, { sinal: true }),
            )
          }
          disabled={formDisabled}
          error={
            formatoQuantidade ??
            (saldoBlock && values.quantidade
              ? saldoBlock
              : submitted
                ? errors.quantidade
                : undefined)
          }
          hint={
            quantidadeNoProjeto !== undefined && item
              ? `Neste projeto: ${formatQuantity(quantidadeNoProjeto, item.unidade)}.${item.np ? ' Item com patrimônio: unidade única.' : ''}`
              : item?.np
                ? 'Item com patrimônio: unidade única.'
                : undefined
          }
          required
        />
        <Input
          label="Volume"
          inputMode="numeric"
          value={values.volume}
          onFocus={selecionarAoFocar}
          onChange={event => set('volume')(filtrarNumero(event.target.value))}
          disabled={formDisabled}
          error={formatoVolume ?? (submitted ? errors.volume : undefined)}
          hint="Caixas ou embalagens (opcional)."
        />
        {incorporado ? (
          // Fixed: the movement belongs to the projeto it was opened from.
          <Input
            label="Projeto"
            value={`${incorporado.projeto.codigo} — ${incorporado.projeto.nome}`}
            readOnly
            disabled
          />
        ) : (
          <ProjetoSelect
            placeholder="Sem projeto"
            value={values.projetoId}
            onChange={valor =>
              setValues(previous => ({
                ...previous,
                projetoId: valor,
                // "Devolver ao estoque" exists only with a projeto chosen.
                motivo:
                  !valor && previous.motivo === 'DEVOLUCAO_AO_ESTOQUE'
                    ? motivoPadrao
                    : previous.motivo,
              }))
            }
            onTextoInvalido={setProjetoInvalido}
            disabled={formDisabled}
          />
        )}
        {escolherDeOndeSai && item && (
          <LocalSelect
            label="Retirar de"
            required
            somenteComSaldo
            saldos={enderecos}
            unidade={item.unidade}
            placeholder="Escolha o endereço"
            valueId={enderecoId}
            onChangeId={setEnderecoId}
            disabled={formDisabled}
            error={submitted ? errors.endereco : undefined}
          />
        )}
        {sentidoDoEndereco === 'entra' && item && (
          <LocalSelect
            label="Guardar em"
            valueId={enderecoId}
            onChangeId={setEnderecoId}
            saldos={enderecos}
            unidade={item.unidade}
            placeholder={
              enderecoPadraoDaEntrada ? 'Mesmo endereço do item' : 'Sem endereço'
            }
            disabled={formDisabled}
            hint={
              enderecoPadraoDaEntrada
                ? `Sem escolher, entra em ${enderecoPadraoDaEntrada.caminho}.`
                : 'O item ainda não tem endereço: sem escolher, fica em “Sem endereço”.'
            }
          />
        )}
        <ResponsavelSelect
          placeholder="Escolha ou digite o responsável"
          value={values.responsavel || null}
          onChange={valor => set('responsavel')(valor ?? '')}
          onTextoInvalido={setResponsavelInvalido}
          disabled={formDisabled}
          hint={`${
            tipo === 'ENTRADA'
              ? 'Quem entregou o material'
              : 'Quem retirou o material'
          } (usuário cadastrado).${
            usuarioLogado ? ` Vazio: será ${usuarioLogado.nome}.` : ''
          }`}
        />
        {tipo === 'ENTRADA' ? (
          <Input
            label="Documento"
            value={values.documento}
            onChange={event => set('documento')(event.target.value)}
            disabled={formDisabled}
            maxLength={80}
            hint="Pedido, NF ou chamado (opcional)."
          />
        ) : (
          <Input
            label="Destino"
            value={values.destino}
            onChange={event => set('destino')(event.target.value)}
            disabled={formDisabled}
            maxLength={200}
            hint="Para onde o material foi (opcional)."
          />
        )}
        <div className="app-form-wide">
          <Textarea
            label="Observação"
            value={values.observacao}
            onChange={event => set('observacao')(event.target.value)}
            disabled={formDisabled}
            rows={2}
          />
        </div>
      </div>

      <div
        ref={erroRef}
        tabIndex={-1}
        aria-live="assertive"
        className="app-error-anchor"
      >
        {conflict && (
          <ConflictBanner error={conflict} unidade={item?.unidade} />
        )}
        {mutation.isError && !conflict && (
          <InlineBanner tone="danger">
            {mutation.error instanceof ApiError && mutation.error.status === 0
              ? `${errorMessage(mutation.error)} Confira o histórico antes de repetir o lançamento.`
              : errorMessage(mutation.error)}
          </InlineBanner>
        )}
      </div>

      <div className="app-actions">
        <Button
          type="button"
          variant="ghost"
          onClick={incorporado ? incorporado.onCancelar : voltar}
          disabled={mutation.isPending}
        >
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={mutation.isPending}
          disabled={formDisabled || !!saldoBlock || semSaldo || foraDoProjeto}
        >
          {rotuloEnviar}
        </Button>
      </div>
    </form>
  );

  // Opened from a projeto: the popup brings the frame, only the form is drawn here.
  if (incorporado) {
    return (
      <div className="app-dialog__body">
        <h3 className="app-h3">{tituloDoForm}</h3>
        {formulario}
      </div>
    );
  }

  return (
    <PageLayout backToItems>
      <CabecalhoPagina title={copy.title} description={copy.description} />

      {acima}

      <Card padding="md">{formulario}</Card>
    </PageLayout>
  );
}

function ItemSelecionado({
  item,
  tipo,
  noProjeto,
  onChange,
}: {
  item: ItemResponseDto;
  tipo: Tipo;
  /** Quantity of the item in the projeto (only when the form was opened from a projeto). */
  noProjeto?: number;
  /** Without it the item is fixed (the form was opened from a projeto). */
  onChange?: () => void;
}) {
  return (
    <Card padding="md">
      <div className="app-section">
        <div className="app-row">
          <span className="app-strong">{item.codigo}</span>
          <span className="app-descricao">{item.descricao}</span>
          <Badge variant={STATUS_VARIANT[item.status]}>
            {STATUS_LABEL[item.status]}
          </Badge>
          {item.abaixoDoMinimo && (
            <Badge variant="danger">
              <Icon name="exclamation-triangle" size={14} title="Atenção" />{' '}
              Abaixo do mínimo
            </Badge>
          )}
          {/* type="button": inside the form a button with no type is a submit one, and Enter would click this one first. */}
          {onChange && (
            <Button type="button" variant="ghost" size="sm" onClick={onChange}>
              Trocar item
            </Button>
          )}
        </div>
        <span className="app-muted">{item.categoria.nome}</span>
        <div className="app-stats">
          <StatCard
            label={
              noProjeto === undefined ? 'Saldo atual' : 'Estoque principal'
            }
            value={formatQuantity(item.quantidade, item.unidade)}
            tone={
              tipo === 'SAIDA' &&
              noProjeto === undefined &&
              item.quantidade <= 0
                ? 'danger'
                : 'default'
            }
            ariaLabel={`${noProjeto === undefined ? 'Saldo atual' : 'Estoque principal'} de ${item.codigo}: ${formatQuantity(item.quantidade, item.unidade)}`}
          />
          {noProjeto !== undefined && (
            <StatCard
              label="No projeto"
              value={formatQuantity(noProjeto, item.unidade)}
              ariaLabel={`No projeto, ${item.codigo}: ${formatQuantity(noProjeto, item.unidade)}`}
            />
          )}
          <StatCard
            label="Volume"
            value={formatNumber(item.volume)}
            ariaLabel={`Volume atual de ${item.codigo}: ${formatNumber(item.volume)}`}
          />
        </div>
      </div>
    </Card>
  );
}

function ConflictBanner({
  error,
  unidade,
}: {
  error: ApiError;
  unidade?: string;
}) {
  const body = error.body ?? {};
  const saldo = body.saldoAtualQuantidade;
  const pedido = body.quantidadeSolicitada;

  if (error.code === 'SALDO_INSUFICIENTE' && typeof saldo === 'number') {
    return (
      <InlineBanner tone="danger">
        <span aria-live="assertive">
          Saldo insuficiente. O saldo atual é{' '}
          {formatQuantity(saldo, unidade ?? '')}
          {typeof pedido === 'number'
            ? `; você pediu ${formatNumber(pedido)}`
            : ''}
          . Ajuste a quantidade.
        </span>
      </InlineBanner>
    );
  }
  if (error.code === 'ITEM_BAIXADO') {
    return (
      <InlineBanner tone="danger">
        Este item está baixado e não aceita movimentação.
      </InlineBanner>
    );
  }
  if (error.code === 'ITEM_UNIDADE_UNICA') {
    return (
      <InlineBanner tone="danger">
        Item com patrimônio é unidade única: o saldo não pode passar de 1.
      </InlineBanner>
    );
  }
  return <InlineBanner tone="danger">{error.message}</InlineBanner>;
}
