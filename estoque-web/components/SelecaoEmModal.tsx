import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Input } from 'br-inova-design-system';
import { norm } from '../lib/text';
import { DialogoModal, ondeDesenharOPopup } from './DialogoModal';

export interface OpcaoDeSelecao {
  value: number;
  label: string;
}

interface SelecaoEmModalProps {
  /** Texto do botão que abre a janela (ex.: "Escolha os projetos"). */
  rotulo: string;
  /** Nome da janela, também lido por quem usa leitor de tela. */
  titulo: string;
  options: OpcaoDeSelecao[];
  selected: number[];
  onChange: (ids: number[]) => void;
  buscarPlaceholder?: string;
  vazio?: string;
}

/**
 * Escolha de vários itens numa janelinha (mini modal), em vez de uma lista que se abre embaixo do campo.
 * Dentro de outro modal, a lista aberta no lugar esticava o modal (rolagem vertical e horizontal); aqui
 * o campo é só um botão com a contagem, e a lista fica numa janela própria, desenhada dentro do modal de
 * fora (um modal aberto fica acima de tudo que está no `<body>`). A escolha vale na hora; "Concluir" fecha.
 */
export function SelecaoEmModal({
  rotulo,
  titulo,
  options,
  selected,
  onChange,
  buscarPlaceholder = 'Buscar',
  vazio = 'Nenhuma opção.',
}: SelecaoEmModalProps) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [botao, setBotao] = useState<HTMLButtonElement | null>(null);
  const idBase = useId();

  const termo = norm(busca);
  const visiveis = termo
    ? options.filter(o => norm(o.label).includes(termo))
    : options;

  const fechar = () => {
    setAberto(false);
    setBusca('');
  };
  const alternar = (id: number) =>
    onChange(
      selected.includes(id) ? selected.filter(v => v !== id) : [...selected, id],
    );

  return (
    <>
      <button
        ref={setBotao}
        type="button"
        aria-haspopup="dialog"
        aria-label={titulo}
        onClick={() => setAberto(true)}
        className={[
          'brds-popover__trigger',
          selected.length > 0 ? 'brds-popover__trigger--on' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <span>{rotulo}</span>
        {selected.length > 0 && (
          <span className="app-multi-contagem" aria-hidden="true">
            {selected.length}
          </span>
        )}
      </button>
      {aberto &&
        createPortal(
          <DialogoModal titulo={titulo} onFechar={fechar} estreita>
            <div
              className="app-dialog__body"
              // O modal é desenhado fora do formulário, mas o React ainda propaga o evento por ele.
              onSubmit={event => event.stopPropagation()}
            >
              <h3 className="app-h3">{titulo}</h3>
              <Input
                label={buscarPlaceholder}
                type="search"
                value={busca}
                onChange={event => setBusca(event.target.value)}
              />
              {visiveis.length === 0 ? (
                <span className="app-hint">{vazio}</span>
              ) : (
                <ul className="app-multi-lista" role="list">
                  {visiveis.map(opcao => {
                    const id = `${idBase}-${opcao.value}`;
                    return (
                      <li key={opcao.value}>
                        <label className="app-choice" htmlFor={id}>
                          <input
                            id={id}
                            type="checkbox"
                            checked={selected.includes(opcao.value)}
                            onChange={() => alternar(opcao.value)}
                          />
                          <span>{opcao.label}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="app-actions">
                {selected.length > 0 && (
                  <Button type="button" variant="ghost" onClick={() => onChange([])}>
                    Limpar
                  </Button>
                )}
                <Button type="button" onClick={fechar}>
                  Concluir
                </Button>
              </div>
            </div>
          </DialogoModal>,
          ondeDesenharOPopup(botao),
        )}
    </>
  );
}
