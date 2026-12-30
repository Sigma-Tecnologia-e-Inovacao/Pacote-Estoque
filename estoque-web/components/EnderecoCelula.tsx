import { useState } from 'react';
import { AnchoredPopover, Button } from 'br-inova-design-system';

interface EnderecoCelulaProps {
  /** O endereço do lançamento (na transferência, a origem). */
  de: string | null;
  /** Só na transferência: o endereço que recebeu o saldo. */
  para?: string | null;
}

/**
 * O endereço de um lançamento numa célula de tabela: só um botão "ver", como a Observação (o caminho pode ser longo e
 * empurrar as colunas). O conteúdo aparece ao passar o mouse e fica fixo ao clicar, tocar ou apertar Enter/Espaço no botão
 * (o celular e o teclado não têm mouse); fecha com Esc, com um clique fora ou ao tirar o mouse, se não estiver fixo. O texto
 * sai sempre como texto. Quem chama mostra o traço quando não há endereço.
 */
export function EnderecoCelula({ de, para = null }: EnderecoCelulaProps) {
  const [ancora, setAncora] = useState<HTMLElement | null>(null);
  const [sobre, setSobre] = useState(false);
  const [fixo, setFixo] = useState(false);
  const aberto = sobre || fixo;

  return (
    <span className="app-observacao-celula">
      <Button
        variant="ghost"
        size="sm"
        aria-label="Ver o endereço completo"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onMouseEnter={event => {
          setAncora(event.currentTarget);
          setSobre(true);
        }}
        onMouseLeave={() => setSobre(false)}
        onClick={event => {
          setAncora(event.currentTarget);
          setFixo(valor => !valor);
        }}
      >
        ver
      </Button>
      <AnchoredPopover
        open={aberto}
        anchor={ancora}
        onClose={() => {
          setSobre(false);
          setFixo(false);
        }}
        ariaLabel="Endereço completo"
      >
        {para !== null ? (
          <div className="app-observacao-completa">
            <p>
              <span className="app-strong">De:</span> {de ?? '—'}
            </p>
            <p>
              <span className="app-strong">Para:</span> {para || '—'}
            </p>
          </div>
        ) : (
          <p className="app-observacao-completa">{de}</p>
        )}
      </AnchoredPopover>
    </span>
  );
}
