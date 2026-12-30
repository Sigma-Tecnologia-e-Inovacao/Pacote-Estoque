import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Segmented, Tabs, Toggle } from 'br-inova-design-system';
import { describe, expect, it, vi } from 'vitest';

/**
 * Controles que não são "enviar" (Segmented, Toggle, Tabs) não podem enviar o
 * formulário em que estão: o `<button>` sem `type` dentro de um `<form>` é
 * "submit" por padrão.
 */
describe('controles do design system dentro de um formulário', () => {
  const enviar = vi.fn((event: { preventDefault: () => void }) =>
    event.preventDefault(),
  );

  it('Segmented não envia o formulário ao escolher uma opção', async () => {
    enviar.mockClear();
    render(
      <form onSubmit={enviar}>
        <Segmented
          ariaLabel="Motivo"
          value="a"
          onChange={() => undefined}
          options={[
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ]}
        />
      </form>,
    );

    await userEvent.setup().click(screen.getByRole('radio', { name: 'B' }));

    expect(enviar).not.toHaveBeenCalled();
  });

  it('Toggle não envia o formulário ao ligar e desligar', async () => {
    enviar.mockClear();
    render(
      <form onSubmit={enviar}>
        <Toggle label="Ativo" checked={false} onChange={() => undefined} />
      </form>,
    );

    await userEvent.setup().click(screen.getByRole('switch'));

    expect(enviar).not.toHaveBeenCalled();
  });

  it('Tabs não envia o formulário ao trocar de aba', async () => {
    enviar.mockClear();
    render(
      <form onSubmit={enviar}>
        <Tabs
          ariaLabel="Abas"
          defaultTab="a"
          tabs={[
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
          ]}
          renderPanel={() => null}
        />
      </form>,
    );

    await userEvent.setup().click(screen.getByRole('tab', { name: 'B' }));

    expect(enviar).not.toHaveBeenCalled();
  });
});
