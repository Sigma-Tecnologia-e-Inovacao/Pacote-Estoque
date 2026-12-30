import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, InlineBanner, Input } from 'br-inova-design-system';
import { ApiError, callApi, errorMessage } from '../api/apiError';
import {
  categoriasApi,
  fabricantesApi,
  projetosApi,
  unidadesApi,
} from '../api/client';
import {
  categoriasQuery,
  fabricantesQuery,
  fornecedoresDasNotasQuery,
  projetosQuery,
  responsaveisQuery,
  saldosQuery,
  unidadesQuery,
} from '../api/queries';
import { idDoTexto } from '../lib/ids';
import { norm } from '../lib/text';
import { CreatableSelect } from './CreatableSelect';
import { LocalSelect } from './LocalSelect';
import type { CreateFormContext, SelectOption } from './CreatableSelect';

/**
 * The selection fields of the cadastros (localização, unidade, fabricante, categoria, projeto) and the
 * responsável. Each is fed by the records of the
 * management screen (active ones), accepts typing to filter, and — unless
 * `criar={false}` (the filters) — offers to create what does not exist yet.
 *
 * localização, unidade, fabricante and responsável are saved as TEXT in items and movements (their
 * `value` is the name);
 * categoria and projeto are linked by id.
 */
interface SelectBase {
  value: string | null;
  onChange: (value: string | null) => void;
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Offer "Criar …" for what does not exist. Default true; turn it off in filters. */
  criar?: boolean;
}

/**
 * A localização do item: delega ao seletor hierárquico (caminho "A > B", só folhas). Não cria local
 * ao digitar; `criar` fica só por compatibilidade com as telas que o passam.
 */
export function LocalizacaoSelect(props: SelectBase) {
  return <LocalSelect {...props} />;
}

export function UnidadeSelect({
  criar = true,
  label = 'Unidade',
  ...rest
}: SelectBase) {
  const queryClient = useQueryClient();
  const unidadesQ = useQuery(unidadesQuery);
  const options: SelectOption[] = (unidadesQ.data ?? []).map(registro => ({
    value: registro.nome,
    label: registro.nome,
  }));

  return (
    <CreatableSelect
      {...rest}
      label={label}
      options={options}
      loading={unidadesQ.isLoading}
      cadastro="Unidades"
      onCreate={
        criar
          ? async nome => {
              const nova = await callApi(() =>
                unidadesApi.unidadesControllerCreate({
                  createUnidadeDto: { nome },
                }),
              );
              await queryClient.invalidateQueries({
                queryKey: ['unidades'],
              });
              return { value: nova.nome, label: nova.nome };
            }
          : undefined
      }
    />
  );
}

export function FabricanteSelect({
  criar = true,
  label = 'Fornecedor',
  ...rest
}: SelectBase) {
  const queryClient = useQueryClient();
  const fabricantesQ = useQuery(fabricantesQuery);
  const options: SelectOption[] = (fabricantesQ.data ?? []).map(registro => ({
    value: registro.nome,
    label: registro.nome,
  }));

  return (
    <CreatableSelect
      {...rest}
      label={label}
      options={options}
      loading={fabricantesQ.isLoading}
      cadastro="Fornecedores"
      onCreate={
        criar
          ? async nome => {
              const nova = await callApi(() =>
                fabricantesApi.fabricantesControllerCreate({
                  createFabricanteDto: { nome },
                }),
              );
              await queryClient.invalidateQueries({
                queryKey: ['fabricantes'],
              });
              return { value: nova.nome, label: nova.nome };
            }
          : undefined
      }
    />
  );
}

/** The selects linked by id: the id is a number for the screens; the option value is its text. */
interface LinkedSelect extends Omit<SelectBase, 'value' | 'onChange'> {
  value: number | null;
  onChange: (value: number | null) => void;
  /** Name to show when the selected record is not among the active ones. */
  valueLabel?: string;
}

const textoDoId = (id: number | null) => (id === null ? null : String(id));

/**
 * Filter of the item list by the emitente of an imported NF-e. The person sees only the NAME of the emitente; the value
 * is its CNPJ (14 digits), which is what the API filters by (two emitentes with the same name stay apart). Only selects:
 * it never creates anything.
 */
export function FornecedorDaNotaSelect({
  label = 'Fornecedor',
  ...rest
}: Omit<SelectBase, 'criar'>) {
  const fornecedoresQ = useQuery(fornecedoresDasNotasQuery);
  const options: SelectOption[] = (fornecedoresQ.data ?? []).map(f => ({
    value: f.cnpj,
    label: f.nome,
  }));

  return (
    <CreatableSelect
      {...rest}
      label={label}
      options={options}
      loading={fornecedoresQ.isLoading}
      emptyText="Nenhum fornecedor com NF-e importada."
    />
  );
}

export function CategoriaSelect({
  criar = true,
  label = 'Categoria',
  value,
  onChange,
  ...rest
}: LinkedSelect) {
  const queryClient = useQueryClient();
  const categoriasQ = useQuery(categoriasQuery);
  const options: SelectOption[] = (categoriasQ.data ?? [])
    .map(c => ({
      value: String(c.id),
      label: c.nome,
    }));

  return (
    <CreatableSelect
      {...rest}
      label={label}
      value={textoDoId(value)}
      onChange={texto => onChange(idDoTexto(texto))}
      options={options}
      loading={categoriasQ.isLoading}
      cadastro="Categorias"
      onCreate={
        criar
          ? async nome => {
              const nova = await callApi(() =>
                categoriasApi.categoriasControllerCreate({
                  createCategoriaDto: { nome },
                }),
              );
              await queryClient.invalidateQueries({ queryKey: ['categorias'] });
              return { value: String(nova.id), label: nova.nome };
            }
          : undefined
      }
    />
  );
}

interface ProjetoSelectProps extends LinkedSelect {
  /**
   * The text typed and left (or confirmed with Enter) that is no existing projeto, or null when
   * there is nothing wrong. A screen that saves the projeto uses it to refuse the save instead of
   * saving with no projeto; the filters leave it out and keep their behaviour.
   */
  onTextoInvalido?: (texto: string | null) => void;
}

export function ProjetoSelect({
  criar = true,
  label = 'Projeto',
  onTextoInvalido,
  value,
  onChange,
  error,
  ...rest
}: ProjetoSelectProps) {
  const projetosQ = useQuery(projetosQuery);
  const options: SelectOption[] = (projetosQ.data ?? []).map(p => ({
    value: String(p.id),
    label: `${p.codigo} — ${p.nome}`,
    codigo: p.codigo,
  }));
  const [invalido, setInvalido] = useState<string | null>(null);

  const avisar = (texto: string | null) => {
    setInvalido(texto);
    onTextoInvalido?.(texto);
  };

  return (
    <CreatableSelect
      {...rest}
      label={label}
      value={textoDoId(value)}
      options={options}
      loading={projetosQ.isLoading}
      error={
        invalido
          ? `“${invalido}” não é um projeto cadastrado. Escolha um projeto da lista${
              criar ? ' ou crie-o com “Criar”' : ''
            }.`
          : error
      }
      onChange={escolhido => {
        avisar(null);
        onChange(idDoTexto(escolhido));
      }}
      onTextoAbandonado={
        onTextoInvalido
          ? texto => {
              if (texto === null) {
                avisar(null);
                return;
              }
              // The código typed in full and left with Tab is that projeto, not an error.
              const igual = options.find(
                o =>
                  norm(o.label) === norm(texto) ||
                  (!!o.codigo && norm(o.codigo) === norm(texto)),
              );
              if (igual) {
                avisar(null);
                onChange(idDoTexto(igual.value));
                return;
              }
              avisar(texto);
            }
          : undefined
      }
      cadastro="Projetos"
      // A projeto needs a código and a nome, so it has its own confirm form.
      renderCreateForm={
        criar ? contexto => <CriarProjeto {...contexto} /> : undefined
      }
    />
  );
}

/**
 * Confirm form for a new projeto: what was typed becomes the código (a short
 * identifier such as INOV067); the nome is required too.
 */
function CriarProjeto({ texto, concluir, cancelar }: CreateFormContext) {
  const queryClient = useQueryClient();
  const [codigo, setCodigo] = useState(texto);
  const [nome, setNome] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const codigoDuplicado = erro === 'DUPLICADO';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setEnviado(true);
    if (!codigo.trim() || !nome.trim()) {
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const novo = await callApi(() =>
        projetosApi.projetosControllerCreate({
          createProjetoDto: {
            codigo: codigo.trim(),
            nome: nome.trim(),
            responsavel: responsavel.trim() || undefined,
          },
        }),
      );
      await queryClient.invalidateQueries({ queryKey: ['projetos'] });
      concluir({
        value: String(novo.id),
        label: `${novo.codigo} — ${novo.nome}`,
      });
    } catch (error) {
      setErro(
        error instanceof ApiError && error.code === 'PROJETO_DUPLICADO'
          ? 'DUPLICADO'
          : errorMessage(error),
      );
      setEnviando(false);
    }
  };

  return (
    <form className="app-apop" onSubmit={submit} noValidate>
      <span>Criar projeto em Projetos?</span>
      <Input
        label="Código"
        required
        value={codigo}
        maxLength={40}
        onChange={event => setCodigo(event.target.value)}
        error={
          codigoDuplicado
            ? 'Já existe um projeto com este código.'
            : enviado && !codigo.trim()
              ? 'Informe o código.'
              : undefined
        }
      />
      <Input
        label="Nome"
        required
        value={nome}
        maxLength={200}
        onChange={event => setNome(event.target.value)}
        error={enviado && !nome.trim() ? 'Informe o nome.' : undefined}
      />
      <Input
        label="Responsável"
        value={responsavel}
        maxLength={120}
        onChange={event => setResponsavel(event.target.value)}
        hint="Opcional."
      />
      {erro && !codigoDuplicado && (
        <InlineBanner tone="danger">{erro}</InlineBanner>
      )}
      <div className="app-actions">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={cancelar}
          disabled={enviando}
        >
          Cancelar
        </Button>
        <Button type="submit" size="sm" loading={enviando}>
          Criar projeto
        </Button>
      </div>
    </form>
  );
}

interface ResponsavelSelectProps {
  /** Name of the chosen usuário, or null. */
  value: string | null;
  onChange: (value: string | null) => void;
  /**
   * The text typed and left that matches no active usuário (the field
   * cannot create people), or null when there is nothing wrong. The screen
   * uses it to refuse the save.
   */
  onTextoInvalido?: (texto: string | null) => void;
  label?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * The "Responsável" of an entrada or saída: a list of the ACTIVE usuários with
 * typing to filter, like the other selection fields — but it never offers to
 * create: usuários are created only in the user management (admin). Text that
 * matches nobody is reported (not silently dropped), so the form can refuse it.
 */
export function ResponsavelSelect({
  label = 'Responsável',
  value,
  onChange,
  onTextoInvalido,
  error,
  ...rest
}: ResponsavelSelectProps) {
  const responsaveisQ = useQuery(responsaveisQuery);
  const options: SelectOption[] = (responsaveisQ.data ?? []).map(usuario => ({
    value: usuario.nome,
    label: usuario.nome,
  }));
  const [invalido, setInvalido] = useState<string | null>(null);

  const avisar = (texto: string | null) => {
    setInvalido(texto);
    onTextoInvalido?.(texto);
  };

  return (
    <CreatableSelect
      {...rest}
      label={label}
      value={value}
      options={options}
      loading={responsaveisQ.isLoading}
      emptyText="Nenhum usuário com esse nome. Usuários são criados na gestão de usuários (somente admin)."
      error={
        invalido
          ? `O usuário “${invalido}” não existe ou está inativo. Escolha um usuário da lista.`
          : error
      }
      onChange={escolhido => {
        avisar(null);
        onChange(escolhido);
      }}
      onTextoAbandonado={texto => {
        if (texto === null) {
          avisar(null);
          return;
        }
        // Typed in full and left with Tab: it is that usuário, not an error.
        const igual = options.find(o => norm(o.label) === norm(texto));
        if (igual) {
          avisar(null);
          onChange(igual.value);
          return;
        }
        avisar(texto);
      }}
    />
  );
}

/**
 * The "Produto" filter of the report: the items (not baixados) with typing to
 * filter, like the other selection fields, but only to choose — it never
 * creates anything. `value` is the item id.
 */
export function ProdutoSelect({
  label = 'Produto',
  value,
  onChange,
  ...rest
}: Omit<LinkedSelect, 'criar' | 'valueLabel'>) {
  const produtosQ = useQuery(saldosQuery({}));
  const options: SelectOption[] = (produtosQ.data ?? [])
    .map(item => ({
      value: String(item.id),
      label: `${item.codigo} — ${item.descricao}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));

  return (
    <CreatableSelect
      {...rest}
      label={label}
      value={textoDoId(value)}
      onChange={texto => onChange(idDoTexto(texto))}
      options={options}
      loading={produtosQ.isLoading}
    />
  );
}
