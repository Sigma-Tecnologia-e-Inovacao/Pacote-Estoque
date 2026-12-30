import { useState } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test/render';
import { DialogoModal } from './DialogoModal';

function Aninhado({ fecharFora }: { fecharFora: () => void }) {
  const [dentro, setDentro] = useState(true);
  return (
    <DialogoModal titulo="Editar a linha 1" onFechar={fecharFora}>
      {dentro && (
        <DialogoModal titulo="Escolher localização" onFechar={() => setDentro(false)}>
          <p>árvore</p>
        </DialogoModal>
      )}
    </DialogoModal>
  );
}

describe('DialogoModal', () => {
  it('Esc (cancel) na janela de dentro fecha só ela, não a de fora (L-03)', () => {
    const fecharFora = vi.fn();
    renderWithProviders(<Aninhado fecharFora={fecharFora} />);
    const interno = screen.getByRole('dialog', { name: 'Escolher localização' });

    fireEvent(interno, new Event('cancel', { cancelable: true }));

    expect(screen.queryByRole('dialog', { name: 'Escolher localização' })).not.toBeInTheDocument();
    expect(fecharFora).not.toHaveBeenCalled();
  });

  it('Esc na janela de fora continua fechando', () => {
    const fecharFora = vi.fn();
    renderWithProviders(<Aninhado fecharFora={fecharFora} />);

    fireEvent(screen.getByRole('dialog', { name: 'Editar a linha 1' }), new Event('cancel', { cancelable: true }));

    expect(fecharFora).toHaveBeenCalledTimes(1);
  });
});
