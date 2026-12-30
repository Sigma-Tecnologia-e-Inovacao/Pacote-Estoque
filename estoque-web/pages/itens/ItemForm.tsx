import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  ErrorState,
  InlineBanner,
  Input,
  MultiSelectPopover,
  SectionHeading,
  Select,
  Spinner,
  StatCard,
  Textarea,
} from 'br-inova-design-system';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { StatusItem } from '../../api/generated';
import type { ItemResponseDto } from '../../api/generated';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { urlImagem } from '../../api/arquivos';
import { itensApi } from '../../api/client';
import {
  enderecosDoItemQuery,
  itemQuery,
  itensKey,
  projetosKey,
  projetosQuery,
  unidadesQuery,
} from '../../api/queries';
import { useAvisos } from '../../hooks/useAvisos';
import { useVoltar } from '../../hooks/useVoltar';
import { focarPrimeiroInvalido } from '../../lib/foco';
import { idDoTexto, idsDaSelecao } from '../../lib/ids';
import {
  filtrarNumero,
  selecionarAoFocar,
  validarNumero,
} from '../../lib/numerico';
import { ArquivoField } from '../../components/ArquivoField';
import type { AcaoArquivo } from '../../components/ArquivoField';
import { PageLayout } from '../../components/PageLayout';
import {
  CategoriaSelect,
  FabricanteSelect,
  UnidadeSelect,
} from '../../components/selects';
import { LocalSelect } from '../../components/LocalSelect';
import {
  formatMoney,
  formatMoneyInput,
  formatNumber,
  formatQuantity,
  parseDecimal,
  parseMoney,
  temValor,
} from '../../lib/format';
import { STATUS_LABEL } from '../../lib/labels';

interface FormValues {
  codigo: string;
  descricao: string;
  categoriaId: number | null;
  unidade: string;
  np: string;
  numeroSerie: string;
  fabricante: string;
  modelo: string;
  estoqueMinimo: string;
  valorUnitario: string;
  /** O local pelo ID (não pelo texto do caminho: um caminho acima de 120 caracteres não cabe no texto do item). */
  localizacaoId: number | null;
  /** The projetos of the item (several allowed). */
  projetoIds: number[];
  status: StatusItem;
  observacao: string;
  notaFiscal: string;
}

const EMPTY: FormValues = {
  codigo: '',
  descricao: '',
  categoriaId: null,
  unidade: '',
  np: '',
  numeroSerie: '',
  fabricante: '',
  modelo: '',
  estoqueMinimo: '',
  valorUnitario: '',
  localizacaoId: null,
  projetoIds: [],
  status: StatusItem.Disponivel,
  observacao: '',
  notaFiscal: '',
};

const STATUS_OPTIONS = Object.values(StatusItem).map(value => ({
  value,
  label: STATUS_LABEL[value],
}));

const fromItem = (item: ItemResponseDto): FormValues => ({
  codigo: item.codigo,
  descricao: item.descricao,
  categoriaId: item.categoriaId,
  unidade: item.unidade,
  np: item.np ?? '',
  numeroSerie: item.numeroSerie ?? '',
  fabricante: item.fabricante ?? '',
  modelo: item.modelo ?? '',
  estoqueMinimo:
    item.estoqueMinimo === null
      ? ''
      : String(item.estoqueMinimo).replace('.', ','),
  valorUnitario: formatMoneyInput(item.valorUnitario),
  localizacaoId: item.localizacaoId ?? null,
  projetoIds: item.projetos.map(projeto => projeto.id),
  status: item.status,
  observacao: item.observacao ?? '',
  notaFiscal: item.notaFiscal ?? '',
});

type FieldErrors = Partial<Record<keyof FormValues, string>>;

/** Size limits of the API (the DTO), so the field says so instead of the server. */
const LIMITE_TEXTO: Partial<Record<keyof FormValues, number>> = {
  codigo: 40,
  descricao: 255,
  unidade: 20,
  np: 40,
  numeroSerie: 80,
  fabricante: 120,
  modelo: 120,
  notaFiscal: 60,
};
const MAX_ESTOQUE_MINIMO = 999_999_999;
const MAX_VALOR_UNITARIO = 9_999_999_999;

const aoMaximoCaracteres = (limite: number) =>
  `Use no máximo ${limite} caracteres.`;

/**
 * Last resort for a validation message of the API that the form did not catch
 * (it comes in English, from class-validator): turns it into a field error in
 * Portuguese. Only the rules this form knows; anything else stays as it came.
 */
function validacaoDoServidor(error: ApiError): FieldErrors {
  const mensagens = error.body?.message;
  if (error.status !== 400 || !Array.isArray(mensagens)) return {};
  const saida: FieldErrors = {};
  for (const texto of mensagens) {
    if (typeof texto !== 'string') continue;
    const campo = texto.split(' ')[0] as keyof FormValues;
    if (!(campo in EMPTY)) continue;
    const comprimento = texto.match(
      /shorter than or equal to (\d+) characters/,
    );
    const maior = texto.match(/must not be greater than (\d+)/);
    if (comprimento) saida[campo] = aoMaximoCaracteres(Number(comprimento[1]));
    else if (maior)
      saida[campo] =
        `Informe um valor de até ${Number(maior[1]).toLocaleString('pt-BR')}.`;
    else if (/must not be less than/.test(texto))
      saida[campo] = 'Informe um valor maior ou igual a zero.';
  }
  return saida;
}

/** Maps the business error codes of the API onto the field that caused them. */
function serverFieldError(error: unknown): FieldErrors {
  if (!(error instanceof ApiError)) {
    return {};
  }
  switch (error.code) {
    case 'CODIGO_DUPLICADO':
      return { codigo: 'Já existe um item com este código.' };
    case 'NP_DUPLICADO':
      return { np: 'Este número de patrimônio já está em uso.' };
    case 'CATEGORIA_INEXISTENTE':
      return { categoriaId: 'A categoria informada não existe.' };
    case 'PROJETO_INEXISTENTE':
      return { projetoIds: 'Um dos projetos informados não existe.' };
    case 'QUANTIDADE_NO_PROJETO':
      // The item still has quantity in a projeto that was taken out of the list.
      return { projetoIds: error.message };
    case 'ITEM_UNIDADE_UNICA':
      return {
        np: 'Item com saldo maior que 1 não pode ter patrimônio (NP).',
      };
    default:
      return validacaoDoServidor(error);
  }
}

/**
 * Cadastro (`/itens/novo`) and edição (`/itens/:id/editar`) of an item. The
 * balance (quantidade/volume) is shown read-only on edit and is never sent:
 * it only changes through an entrada or saída.
 */
/**
 * One instance per item: going from the register screen to the edit screen of
 * the item that was just created must start the form afresh (and read the
 * notice it was sent with), not reuse the state of the previous screen.
 */
export function ItemForm() {
  const { id } = useParams();
  return <ItemFormTela key={id ?? 'novo'} />;
}

function ItemFormTela() {
  const { id: idDaRota } = useParams();
  const editing = !!idDaRota;
  // An id that is not a number is an item that does not exist.
  const id = idDoTexto(idDaRota);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const voltar = useVoltar();
  const formRef = useRef<HTMLFormElement>(null);
  const [tentativasInvalidas, setTentativasInvalidas] = useState(0);
  const [searchParams] = useSearchParams();
  const retornarPara = searchParams.get('retornarPara');

  const [values, setValues] = useState<FormValues>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  // What to do with the image and the manual when the form is saved.
  const [imagem, setImagem] = useState<AcaoArquivo>(null);
  const [manual, setManual] = useState<AcaoArquivo>(null);
  const [loaded, setLoaded] = useState(!editing);

  const itemQ = useQuery({
    ...itemQuery(id ?? 0),
    enabled: editing && id !== null,
  });
  const projetosQ = useQuery(projetosQuery);
  // Com saldo em mais de um endereço, o local não se troca por aqui: a transferência é que move o saldo.
  const enderecosQ = useQuery({
    ...enderecosDoItemQuery(id ?? 0),
    enabled: editing && id !== null,
  });
  const emVariosEnderecos = (enderecosQ.data?.itens.length ?? 0) > 1;
  // Em edição, a Localização só libera depois de saber se o item está em mais de um endereço (L-17).
  const carregandoEnderecos = id !== null && enderecosQ.isLoading;

  useEffect(() => {
    if (editing && itemQ.data && !loaded) {
      setValues(fromItem(itemQ.data));
      setLoaded(true);
    }
  }, [editing, itemQ.data, loaded]);

  const estoqueMinimo = parseDecimal(values.estoqueMinimo);
  // The estoque mínimo is whole unless the unit chosen takes fractions (ADR 0014). An inactive
  // unit is not in the list: the item itself says whether its own unit takes them.
  const unidadesQ = useQuery(unidadesQuery);
  const nomeDaUnidade = values.unidade.trim().toLowerCase();
  const unidadeDoCatalogo = unidadesQ.data?.find(
    unidade => unidade.nome.trim().toLowerCase() === nomeDaUnidade,
  );
  const unidadeFracionavel = unidadeDoCatalogo
    ? unidadeDoCatalogo.fracionavel
    : !!itemQ.data &&
      itemQ.data.unidade.trim().toLowerCase() === nomeDaUnidade &&
      itemQ.data.unidadeFracionavel;
  const valorUnitario = parseMoney(values.valorUnitario);

  const errors: FieldErrors = {};
  if (!values.codigo.trim()) errors.codigo = 'Informe o código.';
  if (!values.descricao.trim()) errors.descricao = 'Informe a descrição.';
  if (!values.categoriaId) errors.categoriaId = 'Escolha a categoria.';
  if (!values.unidade.trim()) errors.unidade = 'Informe a unidade.';
  for (const [campo, limite] of Object.entries(LIMITE_TEXTO) as [
    keyof FormValues,
    number,
  ][]) {
    if (!errors[campo] && String(values[campo]).trim().length > limite) {
      errors[campo] = aoMaximoCaracteres(limite);
    }
  }
  const formatoEstoqueMinimoBruto = validarNumero(values.estoqueMinimo, {
    inteiro: !unidadeFracionavel,
  });
  const formatoEstoqueMinimo =
    formatoEstoqueMinimoBruto &&
    !unidadeFracionavel &&
    values.unidade.trim() &&
    formatoEstoqueMinimoBruto.includes('inteiro')
      ? `${formatoEstoqueMinimoBruto} A unidade ${values.unidade.trim()} só aceita números inteiros: para usar decimais, marque “Permite quantidade fracionada” em Gerenciamento > Unidades.`
      : formatoEstoqueMinimoBruto;
  if (formatoEstoqueMinimo) {
    errors.estoqueMinimo = formatoEstoqueMinimo;
  } else if (
    estoqueMinimo !== null &&
    (Number.isNaN(estoqueMinimo) || estoqueMinimo < 0)
  ) {
    errors.estoqueMinimo = 'Informe um número maior ou igual a zero.';
  } else if (estoqueMinimo !== null && estoqueMinimo > MAX_ESTOQUE_MINIMO) {
    errors.estoqueMinimo = `Informe um número de até ${MAX_ESTOQUE_MINIMO.toLocaleString('pt-BR')}.`;
  }
  if (valorUnitario !== null && Number.isNaN(valorUnitario)) {
    errors.valorUnitario =
      'Informe um valor em reais, sem negativo e com no máximo duas casas decimais (ex.: 12,50).';
  } else if (valorUnitario !== null && valorUnitario > MAX_VALOR_UNITARIO) {
    errors.valorUnitario = `Informe um valor de até R$ ${MAX_VALOR_UNITARIO.toLocaleString('pt-BR')},00.`;
  }

  const mutation = useMutation({
    mutationFn: async () => {
      const text = (value: string) => value.trim();
      const saved = await (async () => {
        if (editing) {
          // Empty optional fields are sent as null so they are cleared.
          const pedido = {
              id: id as number,
              updateItemDto: {
                codigo: text(values.codigo),
                descricao: text(values.descricao),
                categoriaId: values.categoriaId as number,
                unidade: text(values.unidade),
                np: text(values.np) || null,
                numeroSerie: text(values.numeroSerie) || null,
                fabricante: text(values.fabricante) || null,
                modelo: text(values.modelo) || null,
                estoqueMinimo,
                // Empty clears it; the total is always calculated by the server.
                valorUnitario,
                // Só manda o local quando a pessoa o mudou (por id: vale para qualquer tamanho de caminho).
                ...(values.localizacaoId !== (itemQ.data?.localizacaoId ?? null) ? { localizacaoId: values.localizacaoId } : {}),
                // The COMPLETE set of projetos the item must have.
                projetoIds: values.projetoIds,
                status: values.status,
                observacao: text(values.observacao) || null,
                notaFiscal: text(values.notaFiscal) || null,
              },
          };
          return callApi(() => itensApi.itensControllerUpdate(pedido));
        }
        const pedido = {
            createItemDto: {
              codigo: text(values.codigo),
              descricao: text(values.descricao),
              categoriaId: values.categoriaId as number,
              unidade: text(values.unidade),
              np: text(values.np) || undefined,
              numeroSerie: text(values.numeroSerie) || undefined,
              fabricante: text(values.fabricante) || undefined,
              modelo: text(values.modelo) || undefined,
              estoqueMinimo: estoqueMinimo ?? undefined,
              valorUnitario: valorUnitario ?? undefined,
              localizacaoId: values.localizacaoId ?? undefined,
              projetoIds: values.projetoIds,
              status: values.status,
              observacao: text(values.observacao) || undefined,
              notaFiscal: text(values.notaFiscal) || undefined,
            },
          };
        return callApi(() => itensApi.itensControllerCreate(pedido));
      })();

      // The files go after the item exists. If one fails the item is still
      // saved: say which one, and let the person try again on the edit screen.
      const falhas: string[] = [];
      const aplicar = async (
        acao: AcaoArquivo,
        nome: string,
        enviar: (arquivo: File) => Promise<unknown>,
        remover: () => Promise<unknown>,
      ) => {
        if (!acao) return;
        try {
          await (acao === 'remover' ? remover() : enviar(acao));
        } catch (error) {
          falhas.push(`${nome}: ${errorMessage(error)}`);
        }
      };
      await aplicar(
        imagem,
        'imagem',
        arquivo =>
          callApi(() =>
            itensApi.itensArquivosControllerEnviarImagem({
              id: saved.id,
              arquivo,
            }),
          ),
        () =>
          callApi(() =>
            itensApi.itensArquivosControllerRemoverImagem({ id: saved.id }),
          ),
      );
      await aplicar(
        manual,
        'manual',
        arquivo =>
          callApi(() =>
            itensApi.itensArquivosControllerEnviarManual({
              id: saved.id,
              arquivo,
            }),
          ),
        () =>
          callApi(() =>
            itensApi.itensArquivosControllerRemoverManual({ id: saved.id }),
          ),
      );
      return { saved, falhas };
    },
    onSuccess: async ({ saved, falhas }) => {
      await queryClient.invalidateQueries({ queryKey: itensKey });
      // The links of the item changed: so did the "Em uso" count of the projetos.
      await queryClient.invalidateQueries({ queryKey: projetosKey });
      if (falhas.length > 0) {
        // The item was saved but a file was not: the warning stays until closed.
        avisar({
          tom: 'warning',
          texto: `O item foi salvo, mas houve um problema com o arquivo — ${falhas.join(' · ')}`,
        });
        setImagem(null);
        setManual(null);
        if (!editing) {
          navigate(`/itens/${saved.id}/editar`);
        }
        return;
      }
      if (
        !editing &&
        (retornarPara === 'entrada' || retornarPara === 'saida')
      ) {
        navigate(`/${retornarPara}?itemId=${saved.id}`);
        return;
      }
      avisar({
        tom: 'success',
        texto: editing
          ? `Item ${saved.codigo} atualizado.`
          : `Item ${saved.codigo} cadastrado.`,
        acao: editing
          ? undefined
          : {
              rotulo: 'Lançar entrada',
              aoClicar: () => navigate(`/entrada?itemId=${saved.id}`),
            },
      });
      navigate('/itens');
    },
  });

  const serverErrors = serverFieldError(mutation.error);
  const shown = (field: keyof FieldErrors) =>
    serverErrors[field] ?? (submitted ? errors[field] : undefined);

  // The projetos the item can be linked to: the active ones, plus the ones it already has
  // (an inactivated projeto stays visible and can be taken out).
  const opcoesDeProjeto = [
    ...(projetosQ.data ?? []).map(projeto => ({
      value: projeto.id,
      label: projeto.codigo,
      hint: projeto.nome,
    })),
    ...(itemQ.data?.projetos ?? [])
      .filter(
        atual =>
          !(projetosQ.data ?? []).some(projeto => projeto.id === atual.id),
      )
      .map(atual => ({
        value: atual.id,
        label: atual.codigo,
        hint: atual.nome,
      })),
  ];

  const mudarProjetos = (escolhidos: Array<string | number>): void => {
    setValues(previous => ({
      ...previous,
      projetoIds: idsDaSelecao(escolhidos),
    }));
    if (mutation.isError) {
      mutation.reset();
    }
  };

  const set =
    (field: keyof FormValues) =>
    (value: string): void => {
      setValues(previous => ({ ...previous, [field]: value }));
      if (mutation.isError) {
        mutation.reset();
      }
    };

  useEffect(() => {
    if (tentativasInvalidas > 0) focarPrimeiroInvalido(formRef.current);
  }, [tentativasInvalidas]);

  // The server refused the code as a duplicate: besides the message under the
  // field, take the user to it (scroll + focus), as the client-side errors do.
  const erroDoSubmit = mutation.error;
  useEffect(() => {
    if (
      erroDoSubmit instanceof ApiError &&
      erroDoSubmit.code === 'CODIGO_DUPLICADO'
    ) {
      focarPrimeiroInvalido(formRef.current);
    }
  }, [erroDoSubmit]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length > 0) {
      setTentativasInvalidas(n => n + 1);
      return;
    }
    mutation.mutate();
  };

  const notFound =
    (editing && id === null) ||
    (itemQ.isError &&
      itemQ.error instanceof ApiError &&
      itemQ.error.status === 404);
  if (editing && notFound) {
    return (
      <PageLayout backToItems>
        <ErrorState
          title="Item não encontrado"
          message="O item que você tentou editar não existe ou foi removido."
          onRetry={() => navigate('/itens')}
        />
      </PageLayout>
    );
  }
  if (editing && itemQ.isError && !itemQ.data) {
    return (
      <PageLayout backToItems>
        <ErrorState
          message={errorMessage(itemQ.error)}
          onRetry={() => itemQ.refetch()}
        />
      </PageLayout>
    );
  }
  if (editing && !loaded) {
    return (
      <PageLayout backToItems>
        <Spinner size="lg" label="Carregando item…" />
      </PageLayout>
    );
  }

  const noFieldCode =
    mutation.error instanceof ApiError
      ? Object.keys(serverErrors).length === 0
      : false;
  const saving = mutation.isPending;
  const item = itemQ.data;

  return (
    <PageLayout backToItems>
      <CabecalhoPagina
        title={
          editing ? `Editar item · ${item?.codigo ?? ''}` : 'Cadastrar item'
        }
        description={
          editing
            ? 'Altere os dados de cadastro. O saldo muda só por entrada e saída.'
            : 'Registre um novo item do estoque do laboratório.'
        }
      />

      {mutation.isError && noFieldCode && (
        <InlineBanner tone="danger">
          {mutation.error instanceof ApiError && mutation.error.status === 0
            ? errorMessage(mutation.error)
            : `Não foi possível salvar o item. ${errorMessage(mutation.error)}`}
        </InlineBanner>
      )}

      <Card padding="md">
        <form
          ref={formRef}
          className="app-section"
          onSubmit={submit}
          noValidate
        >
          <SectionHeading>Identificação</SectionHeading>
          <div className="app-form-grid">
            <Input
              label="Código"
              required
              value={values.codigo}
              maxLength={40}
              onChange={event => set('codigo')(event.target.value)}
              disabled={saving}
              error={shown('codigo')}
            />
            <Input
              label="Descrição"
              required
              value={values.descricao}
              maxLength={255}
              onChange={event => set('descricao')(event.target.value)}
              disabled={saving}
              error={shown('descricao')}
            />
            <CategoriaSelect
              required
              placeholder="Escolha ou digite a categoria"
              value={values.categoriaId}
              valueLabel={item?.categoria.nome}
              onChange={valor =>
                setValues(previous => ({ ...previous, categoriaId: valor }))
              }
              disabled={saving}
              error={shown('categoriaId')}
            />
            <UnidadeSelect
              required
              placeholder="Escolha ou digite"
              value={values.unidade || null}
              onChange={valor => set('unidade')(valor ?? '')}
              disabled={saving}
              error={shown('unidade')}
              hint="Ex.: UN, CX, M, KG"
            />
          </div>

          <SectionHeading>Patrimônio e rastreio</SectionHeading>
          <div className="app-form-grid">
            <Input
              label="NP"
              value={values.np}
              maxLength={40}
              onChange={event => set('np')(event.target.value)}
              disabled={saving}
              error={shown('np')}
              hint="Número de patrimônio. Item com NP é unidade única."
            />
            <Input
              label="Nota fiscal"
              value={values.notaFiscal}
              maxLength={60}
              onChange={event => set('notaFiscal')(event.target.value)}
              disabled={saving}
              error={shown('notaFiscal')}
              hint="Nota fiscal de entrada do item (opcional)."
            />
            <Input
              label="Número de série"
              value={values.numeroSerie}
              maxLength={80}
              onChange={event => set('numeroSerie')(event.target.value)}
              disabled={saving}
              error={shown('numeroSerie')}
            />
            <FabricanteSelect
              placeholder="Escolha ou digite"
              value={values.fabricante || null}
              onChange={valor => set('fabricante')(valor ?? '')}
              disabled={saving}
              error={shown('fabricante')}
            />
            <Input
              label="Modelo"
              value={values.modelo}
              maxLength={120}
              onChange={event => set('modelo')(event.target.value)}
              disabled={saving}
              error={shown('modelo')}
            />
          </div>

          <SectionHeading>Controle</SectionHeading>
          <div className="app-form-grid">
            <Input
              label="Estoque mínimo"
              inputMode={unidadeFracionavel ? 'decimal' : 'numeric'}
              value={values.estoqueMinimo}
              onFocus={selecionarAoFocar}
              onChange={event =>
                set('estoqueMinimo')(filtrarNumero(event.target.value))
              }
              disabled={saving}
              error={shown('estoqueMinimo')}
              hint="Abaixo deste saldo o item é destacado na lista."
            />
            <Input
              label="Valor unitário (R$)"
              inputMode="decimal"
              placeholder="0,00"
              value={values.valorUnitario}
              onFocus={selecionarAoFocar}
              onChange={event =>
                set('valorUnitario')(filtrarNumero(event.target.value))
              }
              onBlur={() => {
                // Shows what will be saved: two decimal places, in reais.
                if (valorUnitario !== null && !Number.isNaN(valorUnitario)) {
                  set('valorUnitario')(formatMoneyInput(valorUnitario));
                }
              }}
              disabled={saving}
              error={shown('valorUnitario')}
              hint="Preço de uma unidade. O valor total é calculado: valor unitário × saldo."
            />
            <LocalSelect
              placeholder="Escolha a localização"
              valueId={values.localizacaoId}
              onChangeId={id => {
                setValues(previous => ({ ...previous, localizacaoId: id }));
                if (mutation.isError) mutation.reset();
              }}
              disabled={saving || emVariosEnderecos || carregandoEnderecos}
              error={shown('localizacaoId')}
              hint={emVariosEnderecos ? 'O item está em mais de um endereço. Use Transferir para mover o saldo.' : undefined}
            />
            <div className="brds-field app-multi-campo">
              <span className="brds-label">Projetos</span>
              <MultiSelectPopover
                label="Escolha os projetos"
                ariaLabel="Projetos do item"
                options={opcoesDeProjeto}
                selected={values.projetoIds}
                onChange={mudarProjetos}
                searchable
                searchPlaceholder="Buscar projeto"
                emptyText="Nenhum projeto cadastrado."
                disabled={saving}
              />
              {shown('projetoIds') && (
                <span className="brds-error" role="alert">
                  {shown('projetoIds')}
                </span>
              )}
            </div>
            <Select
              label="Status"
              value={values.status}
              onChange={event => set('status')(event.target.value)}
              disabled={saving}
              options={STATUS_OPTIONS}
              error={undefined}
            />
          </div>
          {values.status === StatusItem.Baixado && (
            <span className="app-hint">
              Item baixado não aceita entrada nem saída.
            </span>
          )}
          <Textarea
            label="Observação"
            value={values.observacao}
            onChange={event => set('observacao')(event.target.value)}
            disabled={saving}
            rows={3}
          />

          <SectionHeading>Imagem e manual</SectionHeading>
          <div className="app-form-grid">
            <ArquivoField
              tipo="imagem"
              atual={
                item?.temImagem
                  ? { url: urlImagem(item), nome: item.imagemNome ?? 'Imagem' }
                  : null
              }
              acao={imagem}
              onChange={setImagem}
              disabled={saving}
            />
            <ArquivoField
              tipo="manual"
              atual={
                item?.temManual
                  ? { url: '', nome: item.manualNome ?? 'Manual.pdf' }
                  : null
              }
              acao={manual}
              onChange={setManual}
              disabled={saving}
            />
          </div>

          <SectionHeading>Saldo</SectionHeading>
          {editing && item ? (
            <>
              <div className="app-stats">
                <StatCard
                  label="Quantidade"
                  value={formatQuantity(item.quantidade, item.unidade)}
                  ariaLabel={`Quantidade atual: ${formatQuantity(item.quantidade, item.unidade)}`}
                />
                <StatCard
                  label="Volume"
                  value={formatNumber(item.volume)}
                  ariaLabel={`Volume atual: ${formatNumber(item.volume)}`}
                />
                <StatCard
                  label="Valor total"
                  value={
                    temValor(item.valorTotal)
                      ? formatMoney(item.valorTotal)
                      : '—'
                  }
                  subLabel="Valor unitário × saldo"
                  ariaLabel={`Valor total em estoque: ${
                    temValor(item.valorTotal)
                      ? formatMoney(item.valorTotal)
                      : 'sem valor unitário'
                  }`}
                />
              </div>
              <InlineBanner tone="info">
                Para alterar o saldo, lance uma entrada ou uma saída.
              </InlineBanner>
            </>
          ) : (
            <InlineBanner tone="info">
              O saldo inicial é 0. Depois de salvar, lance uma entrada para
              registrar a quantidade.
            </InlineBanner>
          )}

          <div className="app-actions">
            <Button
              type="button"
              variant="ghost"
              onClick={voltar}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" loading={saving}>
              Salvar item
            </Button>
          </div>
        </form>
      </Card>
    </PageLayout>
  );
}
