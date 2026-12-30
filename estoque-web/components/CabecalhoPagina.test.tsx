import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AcaoCabecalho, CabecalhoPagina } from './CabecalhoPagina';

describe('CabecalhoPagina', () => {
  it('mostra título, descrição e ações', () => {
    render(
      <CabecalhoPagina title="Itens" description="Estoque do laboratório" actions={<button type="button">Ação</button>} />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Itens' })).toBeInTheDocument();
    expect(screen.getByText('Estoque do laboratório')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ação' })).toBeInTheDocument();
  });

  it('sem ações (usuário Visualizador) não deixa contêiner vazio', () => {
    const { container } = render(<CabecalhoPagina title="Itens" />);
    expect(container.querySelector('.app-ph__acoes')).toBeNull();
  });

  it('actions undefined e false também não geram contêiner', () => {
    const { container, rerender } = render(<CabecalhoPagina title="Itens" actions={undefined} />);
    expect(container.querySelector('.app-ph__acoes')).toBeNull();
    rerender(<CabecalhoPagina title="Itens" actions={false} />);
    expect(container.querySelector('.app-ph__acoes')).toBeNull();
  });
});

describe('AcaoCabecalho', () => {
  it('é um botão com o nome do rótulo e chama onClick', async () => {
    const aoClicar = vi.fn();
    render(<AcaoCabecalho icone="arrow-down-tray" rotulo="Lançar entrada" variante="secondary" onClick={aoClicar} />);
    const botao = screen.getByRole('button', { name: 'Lançar entrada' });
    await userEvent.click(botao);
    expect(aoClicar).toHaveBeenCalledTimes(1);
  });

  it('mostra o texto e a dica ao tocar (title), para o ícone ter explicação', () => {
    render(<AcaoCabecalho icone="plus" rotulo="Cadastrar item" variante="primary" onClick={() => {}} />);
    const botao = screen.getByRole('button', { name: 'Cadastrar item' });
    expect(botao).toHaveAttribute('title', 'Cadastrar item');
    expect(botao.querySelector('.app-acao__texto')).toHaveTextContent('Cadastrar item');
  });

  it('a variante secundária recebe a classe que esconde o texto no celular', () => {
    render(<AcaoCabecalho icone="arrow-up-tray" rotulo="Lançar saída" variante="secondary" onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Lançar saída' }).className).toContain('app-acao--secundaria');
  });
});
