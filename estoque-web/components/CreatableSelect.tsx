import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FormEvent, ReactNode } from 'react';
import {
  AnchoredPopover,
  Button,
  Combobox,
  InlineBanner,
} from 'br-inova-design-system';
import type { ComboboxOption } from 'br-inova-design-system';
import { errorMessage } from '../api/apiError';
import { norm } from '../lib/text';
import { DialogoModal, ondeDesenharOPopup } from './DialogoModal';

/** Value of the synthetic "Criar “texto”" option; never reaches `onChange`. */
const CRIAR = '__criar__';

export interface SelectOption {
  value: string;
  label: string;
  description?: ReactNode;
  /**
   * Short text that, typed in full, is this option (e.g. the código of a projeto, when the
   * label is "código — nome"): it counts as an exact match, so "Criar “texto”" does not
   * show up for it and it comes first.
   */
  codigo?: string;
  /** Visible but not selectable (e.g. a local that has other locais inside it). */
  disabled?: boolean;
}

/** What a custom "create" form receives. */
export interface CreateFormContext {
  /** What the user typed. */
  texto: string;
  /** Call with the created record's option: it gets selected and the form closes. */
  concluir: (opcao: SelectOption) => void;
  cancelar: () => void;
}

interface CreatableSelectProps {
  label: string;
  /** `value` of the selected option, or null. */
  value: string | null;
  onChange: (value: string | null) => void;
  options: SelectOption[];
  /**
   * Text to show when `value` is not among `options` — e.g. a record that was
   * inactivated after it was saved. A legacy value therefore stays visible and
   * selectable instead of silently disappearing.
   */
  valueLabel?: string;
  loading?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  placeholder?: string;
  disabled?: boolean;
  /**
   * Turns on "Criar “texto”" when what was typed does not exist. `cadastro` names
   * where it is saved ("Localizações"); `onCreate` saves it and resolves with
   * the option to select. Without these, the field only selects and filters.
   */
  cadastro?: string;
  onCreate?: (texto: string) => Promise<SelectOption>;
  /** Replaces the default confirm form when the record needs more than a name. */
  renderCreateForm?: (contexto: CreateFormContext) => ReactNode;
  /** What the list says when nothing matches what was typed. Default "Nada encontrado.". */
  emptyText?: string;
  /**
   * For fields that only accept what already exists. Called with the text the
   * person typed and LEFT without choosing anything (so the screen can say it
   * does not exist), and with `null` as soon as they choose, type again or erase.
   */
  onTextoAbandonado?: (texto: string | null) => void;
}

/**
 * A selection list you can also type in. Typing filters the options (accents
 * and case ignored); if what was typed does not exist, a "Criar “texto”"
 * option appears, and choosing it asks for confirmation before anything is
 * saved. The list comes from the design system `Combobox`, so it works with
 * the keyboard and always stays inside the screen.
 */
export function CreatableSelect({
  label,
  value,
  onChange,
  options,
  valueLabel,
  loading,
  required,
  error,
  hint,
  placeholder,
  disabled,
  cadastro,
  onCreate,
  renderCreateForm,
  emptyText,
  onTextoAbandonado,
}: CreatableSelectProps) {
  const [query, setQuery] = useState('');
  // Last text typed and whether a choice was made after it (see `onTextoAbandonado`).
  const digitado = useRef('');
  const escolheu = useRef(false);
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [pendente, setPendente] = useState<string | null>(null);
  const [criado, setCriado] = useState<SelectOption | null>(null);

  const podeCriar = !!(onCreate || renderCreateForm);

  const opcoes = useMemo<ComboboxOption[]>(() => {
    const termo = norm(query);
    const todas = [...options];
    // A selected value that is not in the list (legacy, or just created) stays selectable.
    if (value && !todas.some(o => o.value === value)) {
      const extra =
        criado?.value === value
          ? criado
          : { value, label: valueLabel ?? value };
      todas.unshift(extra);
    }
    const filtradas = termo
      ? todas.filter(o => norm(o.label).includes(termo))
      : todas;
    const exata = (o: SelectOption) =>
      norm(o.label) === termo || (!!o.codigo && norm(o.codigo) === termo);
    const existe = todas.some(exata);
    // What was typed in full comes first: it is the highlighted one, so Enter takes it.
    if (existe) filtradas.sort((a, b) => Number(exata(b)) - Number(exata(a)));
    if (podeCriar && termo && !existe) {
      filtradas.push({
        value: CRIAR,
        label: `Criar “${query.trim()}”`,
        description: cadastro ? `Novo cadastro em ${cadastro}` : undefined,
      });
    }
    return filtradas;
  }, [options, query, value, valueLabel, criado, podeCriar, cadastro]);

  const fechar = () => setPendente(null);

  const concluir = (opcao: SelectOption) => {
    setCriado(opcao);
    onChange(opcao.value);
    setQuery('');
    fechar();
  };

  const dentroDeModal = !!anchor?.closest('dialog');

  // The popover is a portal, but React still bubbles its events through the component tree: without
  // the stop, the submit of the confirm form reaches the form the field lives in ("Cadastrar item")
  // and saves it as a whole.
  const corpoDaCriacao =
    pendente === null ? null : (
      <div
        className="app-contents"
        onSubmit={event => event.stopPropagation()}
      >
        {renderCreateForm ? (
          renderCreateForm({ texto: pendente, concluir, cancelar: fechar })
        ) : (
          <ConfirmarCriacao
            texto={pendente}
            cadastro={cadastro ?? 'cadastro'}
            criar={async texto =>
              concluir(await (onCreate as NonNullable<typeof onCreate>)(texto))
            }
            cancelar={fechar}
          />
        )}
      </div>
    );

  return (
    <div
      ref={setAnchor}
      className="app-creatable"
      onKeyDown={event => {
        // The Combobox takes the Enter that applies the highlighted option. An Enter that got here
        // with text typed and nothing chosen must not send the form with that loose text: it is
        // reported (the screen says the text matches nothing) and the form stays as it is.
        if (
          event.key !== 'Enter' ||
          event.defaultPrevented ||
          !onTextoAbandonado ||
          !query.trim()
        ) {
          return;
        }
        event.preventDefault();
        onTextoAbandonado(query.trim());
      }}
    >
      <Combobox
        label={label}
        value={value}
        options={opcoes}
        loading={loading}
        required={required}
        error={error}
        hint={hint}
        placeholder={placeholder}
        disabled={disabled}
        emptyText={emptyText ?? 'Nada encontrado.'}
        onQueryChange={(texto, motivo) => {
          setQuery(texto);
          if (!onTextoAbandonado) return;
          if (texto !== '') {
            digitado.current = texto;
            escolheu.current = false;
            onTextoAbandonado(null);
            return;
          }
          // The choice (onChange) comes before the 'close' that clears the text.
          if (motivo === 'close' && digitado.current && !escolheu.current) {
            onTextoAbandonado(digitado.current);
          }
          digitado.current = '';
        }}
        onChange={escolhido => {
          escolheu.current = true;
          onTextoAbandonado?.(null);
          if (escolhido === CRIAR) {
            // Nothing is saved yet: ask first. `query` still holds the typed text.
            setPendente(query.trim());
            return;
          }
          onChange(escolhido);
        }}
      />
      {pendente !== null &&
        (dentroDeModal ? (
          // Dentro de um modal, o popover (desenhado no <body>) abriria ATRÁS dele: a confirmação vira um
          // mini modal, desenhado dentro do modal de fora (e fora do formulário dele).
          createPortal(
            <DialogoModal
              titulo={`Criar em ${cadastro ?? 'cadastro'}`}
              onFechar={fechar}
              estreita
            >
              <div className="app-dialog__body">{corpoDaCriacao}</div>
            </DialogoModal>,
            ondeDesenharOPopup(anchor),
          )
        ) : (
          <AnchoredPopover
            open
            anchor={anchor}
            onClose={fechar}
            ariaLabel={`Criar em ${cadastro ?? 'cadastro'}`}
          >
            {corpoDaCriacao}
          </AnchoredPopover>
        ))}
    </div>
  );
}

/** Default confirm step: one sentence, Criar / Cancelar, and the error if it fails. */
function ConfirmarCriacao({
  texto,
  cadastro,
  criar,
  cancelar,
}: {
  texto: string;
  cadastro: string;
  criar: (texto: string) => Promise<void>;
  cancelar: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      await criar(texto);
    } catch (error) {
      setErro(errorMessage(error));
      setEnviando(false);
    }
  };

  return (
    <form className="app-apop" onSubmit={submit}>
      <span>
        Criar <strong>“{texto}”</strong> em {cadastro}?
      </span>
      <span className="app-hint">
        O registro é salvo no cadastro e já fica selecionado.
      </span>
      {erro && <InlineBanner tone="danger">{erro}</InlineBanner>}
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
          Criar
        </Button>
      </div>
    </form>
  );
}
