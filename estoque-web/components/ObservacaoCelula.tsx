import { useState } from 'react';
import { AnchoredPopover, Button } from 'br-inova-design-system';

/**
 * An observation in a table cell: only a "ver" button, never the text itself
 * (it can be very long and pushed the columns around, F-04). The button opens a
 * popup with the whole text; it closes with Esc or a click outside and keeps the
 * line breaks. The text is always rendered as text (React escapes it), never as
 * HTML. The caller shows a dash when there is no observation.
 */
export function ObservacaoCelula({ texto }: { texto: string }) {
  const [ancora, setAncora] = useState<HTMLElement | null>(null);
  const [aberta, setAberta] = useState(false);

  return (
    <span className="app-observacao-celula">
      <Button
        variant="ghost"
        size="sm"
        aria-label="Ver a observação completa"
        aria-haspopup="dialog"
        aria-expanded={aberta}
        onClick={event => {
          setAncora(event.currentTarget);
          setAberta(valor => !valor);
        }}
      >
        ver
      </Button>
      <AnchoredPopover
        open={aberta}
        anchor={ancora}
        onClose={() => setAberta(false)}
        ariaLabel="Observação completa"
      >
        <p className="app-observacao-completa">{texto}</p>
      </AnchoredPopover>
    </span>
  );
}
