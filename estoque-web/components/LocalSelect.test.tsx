import { useState } from 'react';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test/render';
import { LocalSelect } from './LocalSelect';

const api = vi.hoisted(() => ({
  localizacoesApi: { localizacoesControllerFindAll: vi.fn(), localizacoesControllerArvore: vi.fn() },
}));
vi.mock('../api/client', () => api);

const SEM_USO = { itens: 0, movimentacoes: 0 };
const local = (id: number, nome: string, extra: Record<string, unknown> = {}) => ({
  id,
  nome,
  ativo: true,
  usos: SEM_USO,
  codigo: `END-${String(id).padStart(4, '0')}`,
  descricao: null,
  sistema: false,
  paiId: null,
  tipoId: null,
  tipoNome: null,
  caminho: nome,
  temFilhosAtivos: false,
  ...extra,
});

/**
 * Árvore: Armário A (1) > Gaveta 3 (2) e Caixa (5) > Divisória 1 (6);  Armário B (3) > Gaveta 3 (4);
 * Recebimento (7, sistema); Sala 7 (8, sem nada dentro); Depósito velho (9, inativo).
 */
const ARVORE = [
  local(1, 'Armário A', { temFilhosAtivos: true }),
  local(2, 'Gaveta 3', { paiId: 1, caminho: 'Armário A > Gaveta 3' }),
  local(5, 'Caixa', { paiId: 1, caminho: 'Armário A > Caixa', temFilhosAtivos: true }),
  local(6, 'Divisória 1', { paiId: 5, caminho: 'Armário A > Caixa > Divisória 1' }),
  local(3, 'Armário B', { temFilhosAtivos: true }),
  local(4, 'Gaveta 3', { paiId: 3, caminho: 'Armário B > Gaveta 3' }),
  local(7, 'Recebimento', { sistema: true }),
  local(8, 'Sala 7'),
  local(9, 'Depósito velho', { ativo: false }),
];

/** A mesma lista como a árvore de GET /v1/localizacoes/arvore (com os filhos dentro de cada nó). */
type Local = ReturnType<typeof local>;
const aninhar = (lista: Local[], pai: number | null = null): Array<Local & { filhos: unknown[] }> =>
  lista.filter(l => (l.paiId ?? null) === pai).map(l => ({ ...l, filhos: aninhar(lista, l.id as number) }));

function PorCaminho({ inicial = null, required }: { inicial?: string | null; required?: boolean }) {
  const [value, setValue] = useState<string | null>(inicial);
  return (
    <>
      <LocalSelect label="Localização" value={value} onChange={setValue} required={required} />
      <output aria-label="valor">{value ?? ''}</output>
    </>
  );
}

function PorId({ inicial = null, paraFiltro = false }: { inicial?: number | null; paraFiltro?: boolean }) {
  const [id, setId] = useState<number | null>(inicial);
  return (
    <>
      <LocalSelect label="Localização" valueId={id} onChangeId={setId} paraFiltro={paraFiltro} />
      <output aria-label="id">{id === null ? '' : String(id)}</output>
    </>
  );
}

const valor = () => screen.getByLabelText('valor').textContent;
const idEscolhido = () => screen.getByLabelText('id').textContent;
const campo = () => screen.getByRole('combobox', { name: /^Localização/ });
/** As linhas da árvore à vista, com o nome de cada uma. */
const nomesVisiveis = () => screen.queryAllByRole('treeitem').map(el => el.querySelector('.app-arvore__nome')?.textContent);
const linha = (nome: string) => {
  const achada = screen.getAllByRole('treeitem').find(el => el.querySelector('.app-arvore__nome')?.textContent === nome);
  if (!achada) throw new Error(`Sem linha "${nome}" na árvore`);
  return achada;
};
const abrir = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(campo());
  return screen.findByRole('tree');
};

describe('LocalSelect (campo que abre a árvore de locais num modal)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue(ARVORE);
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue({ itens: aninhar(ARVORE) });
  });

  describe('por caminho (cadastro do item, NF-e)', () => {
    it('o campo começa vazio, mostra o texto de apoio e não mostra a árvore até clicar', async () => {
      renderWithProviders(<PorCaminho />);

      await vi.waitFor(() => expect(campo()).toBeEnabled());
      expect(campo()).toHaveValue('');
      expect(campo()).toHaveAttribute('placeholder', 'Escolha a localização');
      expect(screen.queryByRole('tree')).not.toBeInTheDocument();
    });

    it('clicar abre o modal com a árvore recolhida: só os locais de cima, sem sistema nem inativos', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());

      await abrir(user);

      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(nomesVisiveis()).toEqual(['Armário A', 'Armário B', 'Sala 7']);
    });

    it('a seta expande um local e mostra o que tem dentro; clicar num local que só guarda outros também expande, sem escolher', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      await user.click(screen.getByRole('button', { name: 'Expandir Armário A' }));
      expect(nomesVisiveis()).toEqual(['Armário A', 'Caixa', 'Gaveta 3', 'Armário B', 'Sala 7']);

      await user.click(linha('Armário B'));
      expect(nomesVisiveis()).toEqual(['Armário A', 'Caixa', 'Gaveta 3', 'Armário B', 'Gaveta 3', 'Sala 7']);
      expect(valor()).toBe('');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('a seta de um local aberto recolhe', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);
      await user.click(screen.getByRole('button', { name: 'Expandir Armário A' }));

      await user.click(screen.getByRole('button', { name: 'Recolher Armário A' }));

      expect(nomesVisiveis()).toEqual(['Armário A', 'Armário B', 'Sala 7']);
    });

    it('escolher um local sem nada dentro devolve o caminho inteiro, fecha o modal e o campo mostra o caminho', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);
      await user.click(screen.getByRole('button', { name: 'Expandir Armário A' }));

      await user.click(linha('Gaveta 3'));

      expect(valor()).toBe('Armário A > Gaveta 3');
      expect(campo()).toHaveValue('Armário A > Gaveta 3');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('segue por quantos níveis houver', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);
      await user.click(screen.getByRole('button', { name: 'Expandir Armário A' }));
      await user.click(screen.getByRole('button', { name: 'Expandir Caixa' }));

      await user.click(linha('Divisória 1'));

      expect(valor()).toBe('Armário A > Caixa > Divisória 1');
    });

    it('um local de cima sem nada dentro se escolhe direto', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      await user.click(linha('Sala 7'));

      expect(valor()).toBe('Sala 7');
    });

    it('com o mesmo nome em pais diferentes, cada um devolve o seu caminho', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);
      await user.click(screen.getByRole('button', { name: 'Expandir Armário B' }));

      await user.click(linha('Gaveta 3'));

      expect(valor()).toBe('Armário B > Gaveta 3');
    });

    it('um valor que já vem preenchido aparece no campo, e a árvore abre expandida até ele, com ele marcado', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho inicial="Armário A > Caixa > Divisória 1" />);
      await vi.waitFor(() => expect(campo()).toHaveValue('Armário A > Caixa > Divisória 1'));

      await abrir(user);

      expect(nomesVisiveis()).toEqual(['Armário A', 'Caixa', 'Divisória 1', 'Gaveta 3', 'Armário B', 'Sala 7']);
      expect(linha('Divisória 1')).toHaveAttribute('aria-selected', 'true');
      expect(linha('Sala 7')).toHaveAttribute('aria-selected', 'false');
    });

    it('um valor antigo que não está na árvore continua visível no campo (e dá para trocá-lo)', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho inicial="Prateleira antiga" />);

      await vi.waitFor(() => expect(campo()).toHaveValue('Prateleira antiga'));
      expect(valor()).toBe('Prateleira antiga');
      await abrir(user);
      await user.click(linha('Sala 7'));
      expect(valor()).toBe('Sala 7');
    });

    it('não oferece o local do sistema, o inativo nem criar local', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      expect(screen.queryByText('Recebimento')).not.toBeInTheDocument();
      expect(screen.queryByText('Depósito velho')).not.toBeInTheDocument();
      expect(screen.queryByText(/Criar/)).not.toBeInTheDocument();
    });

    it('"Limpar escolha" aparece quando há valor e o campo não é obrigatório, e esvazia o valor', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho inicial="Sala 7" />);
      await vi.waitFor(() => expect(campo()).toHaveValue('Sala 7'));
      await abrir(user);

      await user.click(screen.getByRole('button', { name: 'Limpar escolha' }));

      expect(valor()).toBe('');
      expect(campo()).toHaveValue('');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('campo obrigatório não oferece limpar; Cancelar fecha sem mudar nada', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho inicial="Sala 7" required />);
      await vi.waitFor(() => expect(campo()).toHaveValue('Sala 7'));
      await abrir(user);

      expect(screen.queryByRole('button', { name: 'Limpar escolha' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(valor()).toBe('Sala 7');
    });

    it('mostra o erro no campo', async () => {
      renderWithProviders(<LocalSelect label="Localização" value={null} onChange={() => undefined} error="Informe o local." />);

      expect(await screen.findByText('Informe o local.')).toBeInTheDocument();
    });

    it('mostra a dica quando não há erro', async () => {
      renderWithProviders(<LocalSelect label="Localização" value={null} onChange={() => undefined} hint="Escolha o local mais específico." />);

      expect(await screen.findByText('Escolha o local mais específico.')).toBeInTheDocument();
    });

    it('desabilitado, não abre a árvore', async () => {
      const user = userEvent.setup();
      renderWithProviders(<LocalSelect label="Localização" value="Sala 7" onChange={() => undefined} disabled />);

      await vi.waitFor(() => expect(campo()).toHaveValue('Sala 7'));
      expect(campo()).toBeDisabled();
      await user.click(campo());
      expect(screen.queryByRole('tree')).not.toBeInTheDocument();
    });
  });

  describe('pelo teclado', () => {
    it('Enter no campo abre a árvore sem enviar o formulário', async () => {
      const user = userEvent.setup();
      const aoEnviar = vi.fn((evento: { preventDefault: () => void }) => evento.preventDefault());
      renderWithProviders(
        <form onSubmit={aoEnviar}>
          <PorCaminho />
        </form>,
      );
      await vi.waitFor(() => expect(campo()).toBeEnabled());

      campo().focus();
      await user.keyboard('{Enter}');

      expect(await screen.findByRole('tree')).toBeInTheDocument();
      expect(aoEnviar).not.toHaveBeenCalled();
    });

    it('as setas percorrem, abrem e fecham os locais, e Enter escolhe', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      linha('Armário A').focus();
      await user.keyboard('{ArrowRight}');
      expect(nomesVisiveis()).toEqual(['Armário A', 'Caixa', 'Gaveta 3', 'Armário B', 'Sala 7']);
      await user.keyboard('{ArrowDown}');
      expect(linha('Caixa')).toHaveFocus();
      await user.keyboard('{ArrowLeft}');
      expect(linha('Armário A')).toHaveFocus();
      await user.keyboard('{ArrowLeft}');
      expect(nomesVisiveis()).toEqual(['Armário A', 'Armário B', 'Sala 7']);

      await user.keyboard('{End}{Enter}');
      expect(valor()).toBe('Sala 7');
    });

    it('Esc fecha o modal sem escolher', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorCaminho />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      // O navegador dispara o evento cancel quando se aperta Esc num dialog aberto como modal.
      fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(valor()).toBe('');
    });
  });

  describe('por id (endereço do lançamento)', () => {
    it('o local sem nada dentro devolve o id; o que tem locais dentro só abre', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorId />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      await user.click(linha('Armário A'));
      expect(idEscolhido()).toBe('');
      await user.click(linha('Gaveta 3'));

      expect(idEscolhido()).toBe('2');
    });

    it('com o mesmo nome em pais diferentes devolve o id certo', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorId />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);
      await user.click(screen.getByRole('button', { name: 'Expandir Armário B' }));

      await user.click(linha('Gaveta 3'));

      expect(idEscolhido()).toBe('4');
    });

    it('um id que já vem preenchido mostra o caminho no campo', async () => {
      renderWithProviders(<PorId inicial={6} />);

      await vi.waitFor(() => expect(campo()).toHaveValue('Armário A > Caixa > Divisória 1'));
    });
  });

  describe('como filtro (qualquer nível vale)', () => {
    it('escolher um local que tem locais dentro já devolve o id dele', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorId paraFiltro />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      await user.click(linha('Armário A'));

      expect(idEscolhido()).toBe('1');
      expect(campo()).toHaveValue('Armário A');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('a seta continua só expandindo, para escolher um local mais específico', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorId paraFiltro />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      await user.click(screen.getByRole('button', { name: 'Expandir Armário A' }));
      expect(idEscolhido()).toBe('');
      await user.click(linha('Gaveta 3'));

      expect(idEscolhido()).toBe('2');
    });

    it('a lista vem da árvore COM os inativos (a lista simples só traz os ativos) (L-01)', async () => {
      // Como o servidor: com ativo=true não vem o inativo.
      api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue(ARVORE.filter(l => l.ativo));
      const user = userEvent.setup();
      renderWithProviders(<PorId paraFiltro />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      expect(api.localizacoesApi.localizacoesControllerArvore).toHaveBeenCalledWith({ incluirInativos: true });
      expect(nomesVisiveis()).toContain('Depósito velho');
      await user.click(linha('Depósito velho'));
      expect(idEscolhido()).toBe('9');
      expect(campo()).toHaveValue('Depósito velho');
    });

    it('fora do filtro, o inativo continua fora mesmo que a árvore com inativos já esteja em cache (L-01)', async () => {
      api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue(ARVORE.filter(l => l.ativo));
      const user = userEvent.setup();
      renderWithProviders(
        <>
          <PorId paraFiltro />
          <PorCaminho />
        </>,
      );
      await vi.waitFor(() => expect(screen.getAllByRole('combobox')[1]).toBeEnabled());
      await user.click(screen.getAllByRole('combobox')[1]);
      await screen.findByRole('tree');
      expect(nomesVisiveis()).toEqual(['Armário A', 'Armário B', 'Sala 7']);
    });

    it('inclui o local de sistema e o inativo (têm histórico), com o aviso', async () => {
      const user = userEvent.setup();
      renderWithProviders(<PorId paraFiltro />);
      await vi.waitFor(() => expect(campo()).toBeEnabled());
      await abrir(user);

      expect(nomesVisiveis()).toEqual(['Armário A', 'Armário B', 'Depósito velho', 'Recebimento', 'Sala 7']);
      expect(within(linha('Recebimento')).getByText('Sistema')).toBeInTheDocument();
      expect(within(linha('Depósito velho')).getByText('Inativo')).toBeInTheDocument();
    });
  });

  describe('com o saldo do item em cada endereço', () => {
    const saldos = [
      { localizacaoId: 2, quantidade: 5 },
      { localizacaoId: 7, quantidade: 3 },
    ];

    function Origem() {
      const [id, setId] = useState<number | null>(null);
      return (
        <>
          <LocalSelect label="De" required somenteComSaldo saldos={saldos} unidade="UN" valueId={id} onChangeId={setId} />
          <output aria-label="id">{id === null ? '' : String(id)}</output>
        </>
      );
    }
    const campoDe = () => screen.getByRole('combobox', { name: /^De/ });

    it('na origem, a árvore abre expandida até os endereços com saldo, em destaque e com a quantidade ao lado', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Origem />);
      await vi.waitFor(() => expect(campoDe()).toBeEnabled());

      await user.click(campoDe());
      await screen.findByRole('tree');

      expect(nomesVisiveis()).toEqual(['Armário A', 'Caixa', 'Gaveta 3', 'Armário B', 'Depósito velho', 'Recebimento', 'Sala 7']);
      expect(within(linha('Gaveta 3')).getByText('5 UN')).toBeInTheDocument();
      expect(within(linha('Recebimento')).getByText('3 UN')).toBeInTheDocument();
      expect(linha('Gaveta 3').className).toContain('app-arvore__linha--destaque');
    });

    it('na origem só se escolhe um endereço com saldo; os outros não respondem ao clique', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Origem />);
      await vi.waitFor(() => expect(campoDe()).toBeEnabled());
      await user.click(campoDe());
      await screen.findByRole('tree');

      await user.click(linha('Sala 7'));
      expect(idEscolhido()).toBe('');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(linha('Sala 7')).toHaveAttribute('aria-disabled', 'true');

      await user.click(linha('Gaveta 3'));
      expect(idEscolhido()).toBe('2');
    });

    it('escolhida a origem, a quantidade disponível aparece abaixo do campo', async () => {
      const user = userEvent.setup();
      renderWithProviders(<Origem />);
      await vi.waitFor(() => expect(campoDe()).toBeEnabled());
      await user.click(campoDe());
      await screen.findByRole('tree');

      await user.click(linha('Gaveta 3'));

      expect(campoDe()).toHaveValue('Armário A > Gaveta 3');
      expect(screen.getByText('Disponível neste endereço: 5 UN.')).toBeInTheDocument();
    });

    it('no destino, os endereços que o item já ocupa mostram a quantidade ao lado, e os demais continuam escolhíveis', async () => {
      const user = userEvent.setup();
      function Destino() {
        const [id, setId] = useState<number | null>(null);
        return <LocalSelect label="Para" saldos={saldos} unidade="UN" valueId={id} onChangeId={setId} />;
      }
      renderWithProviders(<Destino />);
      const paraCampo = () => screen.getByRole('combobox', { name: /^Para/ });
      await vi.waitFor(() => expect(paraCampo()).toBeEnabled());
      await user.click(paraCampo());
      await screen.findByRole('tree');

      expect(within(linha('Gaveta 3')).getByText('5 UN')).toBeInTheDocument();
      await user.click(linha('Sala 7'));
      expect(paraCampo()).toHaveValue('Sala 7');
    });
  });
});
