import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, computePopoverPosition } from 'br-inova-design-system';
import { describe, expect, it, vi } from 'vitest';

/**
 * Tests of the two generic additions to the design system used by the item
 * list: the positioning rule of the AnchoredPopover and the row click of the
 * DataTable. The design system package has no test setup of its own.
 */
describe('computePopoverPosition', () => {
  const viewport = { width: 1000, height: 700 };
  const size = { width: 300, height: 200 };
  const anchorRect = { left: 100, right: 900, top: 300, bottom: 360 };

  it('opens below the anchor, aligned to the click', () => {
    const pos = computePopoverPosition({
      anchorRect,
      anchorX: 250,
      ...size,
      viewport,
    });

    expect(pos.placement).toBe('bottom');
    expect(pos.top).toBe(360 + 6);
    expect(pos.left).toBe(250);
  });

  it('flips above when it does not fit below and there is more room above', () => {
    const baixo = { left: 100, right: 900, top: 560, bottom: 620 };

    const pos = computePopoverPosition({
      anchorRect: baixo,
      anchorX: 250,
      ...size,
      viewport,
    });

    expect(pos.placement).toBe('top');
    expect(pos.top).toBe(560 - 6 - 200);
  });

  it('is pushed left near the right edge, never crossing it', () => {
    const pos = computePopoverPosition({
      anchorRect,
      anchorX: 980,
      ...size,
      viewport,
    });

    expect(pos.left + size.width).toBeLessThanOrEqual(viewport.width - 8);
    expect(pos.left).toBe(viewport.width - size.width - 8);
  });

  it('never crosses the left edge', () => {
    const pos = computePopoverPosition({
      anchorRect,
      anchorX: -50,
      ...size,
      viewport,
    });

    expect(pos.left).toBe(8);
  });

  it('stays inside the viewport when it fits neither above nor below, and limits its height', () => {
    const alto = { width: 300, height: 900 };
    const pos = computePopoverPosition({
      anchorRect,
      anchorX: 250,
      ...alto,
      viewport,
    });

    expect(pos.top).toBeGreaterThanOrEqual(8);
    expect(pos.top + Math.min(alto.height, pos.maxHeight)).toBeLessThanOrEqual(
      viewport.height - 8,
    );
    expect(pos.maxHeight).toBe(viewport.height - 16);
  });

  it('keeps a panel wider than the screen inside it', () => {
    const pos = computePopoverPosition({
      anchorRect,
      anchorX: 50,
      width: 2000,
      height: 100,
      viewport,
    });

    expect(pos.left).toBe(8);
  });
});

describe('DataTable onRowClick', () => {
  const columns = [
    { key: 'codigo', header: 'Código' },
    {
      key: 'acao',
      header: 'Ação',
      render: () => <button type="button">Abrir</button>,
    },
  ];
  const rows = [{ id: 'a', codigo: 'RES-10K' }];

  it('makes the row clickable and reports the row', async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey="id"
        onRowClick={onRowClick}
      />,
    );

    await userEvent.click(screen.getByText('RES-10K'));

    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onRowClick.mock.calls[0][0]).toEqual(rows[0]);
  });

  it('does not fire for a click on a control inside the row', async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey="id"
        onRowClick={onRowClick}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));

    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('is reachable by keyboard: Enter on the focused row', async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey="id"
        onRowClick={onRowClick}
      />,
    );
    const row = screen.getByText('RES-10K').closest('tr') as HTMLElement;

    row.focus();
    await userEvent.keyboard('{Enter}');

    expect(onRowClick).toHaveBeenCalledTimes(1);
  });

  it('without onRowClick the row is not focusable or clickable', () => {
    render(<DataTable columns={columns} rows={rows} rowKey="id" />);

    expect(screen.getByText('RES-10K').closest('tr')).not.toHaveAttribute(
      'tabindex',
    );
  });
});
