import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/render';
import { recusaDoArquivo } from './conferencia';
import { ImportarNfeDropzone } from './ImportarNfeDropzone';

vi.mock('../../api/client', () => ({}));

/** The conference screen is not under test here: it only shows what arrived in the router state. */
function Chegou() {
  const { state } = useLocation();
  return <span>chegou: {(state as { xml?: string } | null)?.xml}</span>;
}

const renderCartao = () =>
  renderWithProviders(
    <Routes>
      <Route path="/entrada" element={<ImportarNfeDropzone />} />
      <Route path="/entrada/nota-fiscal" element={<Chegou />} />
    </Routes>,
    { route: '/entrada' },
  );

const xml = (nome = 'nota.xml', conteudo = '<nfeProc/>', tipo = 'text/xml') =>
  new File([conteudo], nome, { type: tipo });

describe('Entrada: área de arrastar o XML da NF-e', () => {
  beforeEach(() => vi.clearAllMocks());

  it('mostra o cartão com o botão "Escolher XML" (arrastar nunca é o único caminho)', () => {
    renderCartao();

    expect(screen.getByText('Importar NF-e (XML)')).toBeInTheDocument();
    expect(screen.getByText('Arraste o XML da nota aqui')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Escolher XML' })).toBeEnabled();
  });

  it('escolher o arquivo lê o XML e abre a conferência com ele', async () => {
    const user = userEvent.setup();
    renderCartao();

    await user.upload(
      screen.getByLabelText('Arquivo XML da NF-e'),
      xml('nota.xml', '<nfeProc>conteudo</nfeProc>'),
    );

    expect(
      await screen.findByText('chegou: <nfeProc>conteudo</nfeProc>'),
    ).toBeInTheDocument();
  });

  it('soltar o arquivo no cartão também o lê', async () => {
    renderCartao();
    const cartao = screen
      .getByText('Arraste o XML da nota aqui')
      .closest('.app-nfe-drop') as HTMLElement;

    fireEvent.drop(cartao, {
      dataTransfer: { files: [xml('nota.xml', '<x/>')] },
    });

    expect(await screen.findByText('chegou: <x/>')).toBeInTheDocument();
  });

  it('muda de aparência e de texto enquanto o arquivo está por cima, e volta ao sair', () => {
    renderCartao();
    const cartao = screen
      .getByText('Arraste o XML da nota aqui')
      .closest('.app-nfe-drop') as HTMLElement;

    fireEvent.dragEnter(cartao);
    expect(screen.getByText('Solte para ler')).toBeInTheDocument();
    expect(cartao).toHaveClass('app-nfe-drop--sobre');

    fireEvent.dragLeave(cartao, { relatedTarget: document.body });
    expect(screen.getByText('Arraste o XML da nota aqui')).toBeInTheDocument();
    expect(cartao).not.toHaveClass('app-nfe-drop--sobre');
  });

  describe('recusa antes de ler', () => {
    it.each([
      [
        'uma extensão que não é .xml',
        xml('nota.pdf', 'x', 'application/pdf'),
        /não é um arquivo \.xml/,
      ],
      ['um arquivo vazio', xml('vazio.xml', ''), /está vazio/],
    ])('%s', async (_nome, arquivo, mensagem) => {
      renderCartao();

      fireEvent.drop(
        screen
          .getByText('Arraste o XML da nota aqui')
          .closest('.app-nfe-drop') as HTMLElement,
        { dataTransfer: { files: [arquivo] } },
      );

      expect(await screen.findByText(mensagem)).toBeInTheDocument();
      expect(screen.queryByText(/chegou:/)).not.toBeInTheDocument();
      // The card is back to rest: the user can try again.
      expect(
        screen.getByText('Arraste o XML da nota aqui'),
      ).toBeInTheDocument();
    });

    it('um arquivo acima do limite de tamanho', async () => {
      renderCartao();
      const grande = xml('grande.xml', 'x'.repeat(1025 * 1024));

      fireEvent.drop(
        screen
          .getByText('Arraste o XML da nota aqui')
          .closest('.app-nfe-drop') as HTMLElement,
        { dataTransfer: { files: [grande] } },
      );

      expect(await screen.findByText(/passa de 1024 KB/)).toBeInTheDocument();
      expect(screen.queryByText(/chegou:/)).not.toBeInTheDocument();
    });
  });

  it('soltar um arquivo FORA do cartão não deixa o navegador abrir o XML', () => {
    renderCartao();
    const fora = new Event('drop', { cancelable: true, bubbles: true });

    document.body.dispatchEvent(fora);

    expect(fora.defaultPrevented).toBe(true);
  });

  it('o mesmo arquivo pode ser escolhido de novo depois de uma recusa', async () => {
    const user = userEvent.setup();
    renderCartao();
    const campo = screen.getByLabelText('Arquivo XML da NF-e');

    await user.upload(campo, xml('nota.xml', ''));
    await screen.findByText(/está vazio/);
    await user.upload(campo, xml('nota.xml', '<a/>'));

    await waitFor(() =>
      expect(screen.getByText('chegou: <a/>')).toBeInTheDocument(),
    );
  });
});

describe('recusaDoArquivo', () => {
  it('aceita um .xml dentro do limite, sem diferenciar maiúsculas', () => {
    expect(recusaDoArquivo({ name: 'NOTA.XML', size: 100 }, 1024)).toBeNull();
  });
  it('recusa por extensão, vazio e tamanho, com o nome do arquivo na mensagem', () => {
    expect(recusaDoArquivo({ name: 'a.txt', size: 100 }, 1024)).toMatch(
      /a\.txt/,
    );
    expect(recusaDoArquivo({ name: 'a.xml', size: 0 }, 1024)).toMatch(/vazio/);
    expect(recusaDoArquivo({ name: 'a.xml', size: 2048 }, 1)).toMatch(/1 KB/);
  });
});
