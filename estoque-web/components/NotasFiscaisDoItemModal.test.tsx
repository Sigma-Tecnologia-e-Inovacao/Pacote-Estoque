import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeItem } from '../test/fixtures';
import { renderWithProviders } from '../test/render';
import { NotasFiscaisDoItemModal } from './NotasFiscaisDoItemModal';

const nota = (
  id: number,
  numero: string,
  cnpj: string,
  nome: string,
  dia: string,
) => ({
  id,
  numero,
  serie: '1',
  chave: '35260912345678000195550010001234561123456785',
  emitenteCnpj: cnpj,
  emitenteNome: nome,
  vinculadaEm: new Date(`${dia}T12:00:00`),
});

describe('NotasFiscaisDoItemModal', () => {
  it('says "1 nota de 1 fornecedor" in the singular and groups the chave in fours', () => {
    const item = makeItem({
      codigo: 'BOR-3AND',
      descricao: 'Borne',
      notasFiscais: [
        nota(1, '8830', '45678912000133', 'AUTOMACAO LTDA', '2026-10-05'),
      ],
    });
    renderWithProviders(
      <NotasFiscaisDoItemModal item={item} onFechar={vi.fn()} />,
    );

    const modal = screen.getByRole('dialog', {
      name: 'Notas fiscais de BOR-3AND',
    });
    expect(
      within(modal).getByText('1 nota de 1 fornecedor'),
    ).toBeInTheDocument();
    expect(
      within(modal).getByText(
        '3526 0912 3456 7800 0195 5500 1000 1234 5611 2345 6785',
      ),
    ).toBeInTheDocument();
    expect(within(modal).getByText('05/10/2026')).toBeInTheDocument();
  });

  it('closes with the button', async () => {
    const user = userEvent.setup();
    const onFechar = vi.fn();
    const item = makeItem({
      notasFiscais: [
        nota(1, '1', '45678912000133', 'AUTOMACAO LTDA', '2026-10-05'),
      ],
    });
    renderWithProviders(
      <NotasFiscaisDoItemModal item={item} onFechar={onFechar} />,
    );

    await user.click(screen.getByRole('button', { name: 'Fechar' }));

    expect(onFechar).toHaveBeenCalled();
  });
});
