import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Perfil } from '../../api/generated';
import { httpError, makeLogado } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { LocaisPanel } from './LocaisPanel';

const api = vi.hoisted(() => ({
  localizacoesApi: {
    localizacoesControllerArvore: vi.fn(),
    localizacoesControllerCreate: vi.fn(),
    localizacoesControllerUpdate: vi.fn(),
    localizacoesControllerMover: vi.fn(),
    localizacoesControllerRemove: vi.fn(),
  },
  localTiposApi: {
    localTiposControllerFindAll: vi.fn(),
    localTiposControllerCreate: vi.fn(),
    localTiposControllerUpdate: vi.fn(),
  },
}));
vi.mock('../../api/client', () => api);

const SEM_USO = { itens: 0, movimentacoes: 0 };

const no = (
  id: number,
  nome: string,
  extra: Record<string, unknown> = {},
  filhos: unknown[] = [],
) => ({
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
  temFilhosAtivos: filhos.length > 0,
  filhos,
  ...extra,
});

const ARVORE = {
  itens: [
    no(1, 'Armário A', { tipoId: 1, tipoNome: 'Armário', codigo: 'ARM-0001' }, [
      no(2, 'Gaveta 3', {
        paiId: 1,
        caminho: 'Armário A > Gaveta 3',
        usos: { itens: 2, movimentacoes: 4 },
      }),
    ]),
    no(3, 'Sala 7'),
    no(9, 'Recebimento', { sistema: true }),
  ],
};

const TIPOS = {
  itens: [
    { id: 1, nome: 'Armário', sigla: 'ARM', ativo: true, usos: 1 },
    { id: 2, nome: 'Portaria', sigla: 'PRT', ativo: true, usos: 0 },
    { id: 3, nome: 'Sem sigla', sigla: null, ativo: true, usos: 0 },
  ],
};

function renderPainel(perfil: Perfil = Perfil.Admin) {
  return renderWithProviders(<LocaisPanel />, {
    usuario: makeLogado({ perfil }),
  });
}

const botao = (nome: string | RegExp) =>
  screen.getByRole('button', { name: nome });
const semBotao = (nome: string | RegExp) =>
  expect(screen.queryByRole('button', { name: nome })).not.toBeInTheDocument();

describe('LocaisPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.localizacoesApi.localizacoesControllerArvore.mockResolvedValue(ARVORE);
    api.localTiposApi.localTiposControllerFindAll.mockResolvedValue(TIPOS);
  });

  it('começa com tudo recolhido: só os locais de cima, até a pessoa expandir', async () => {
    const user = userEvent.setup();
    renderPainel();

    expect(await screen.findByText('Armário A')).toBeInTheDocument();
    expect(screen.queryByText('Gaveta 3')).not.toBeInTheDocument();
    expect(botao('Expandir Armário A')).toHaveAttribute('aria-expanded', 'false');

    await user.click(botao('Expandir Armário A'));
    expect(screen.getByText('Gaveta 3')).toBeInTheDocument();
  });

  it('mostra a árvore com os filhos aninhados, o código e o tipo', async () => {
    const user = userEvent.setup();
    renderPainel();

    expect(await screen.findByText('Armário A')).toBeInTheDocument();
    await user.click(botao('Expandir Armário A'));
    const filho = screen.getByText('Gaveta 3');
    // O filho está dentro do item do pai.
    expect(filho.closest('ul')?.closest('li')).toHaveTextContent('Armário A');
    expect(screen.getByText('ARM-0001')).toBeInTheDocument();
    expect(
      screen.getByText('Armário', { selector: '.app-arvore__tipo' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Local do sistema')).toBeInTheDocument();
  });

  it('recolhe e expande os filhos de um local', async () => {
    const user = userEvent.setup();
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Expandir Armário A'));
    expect(screen.getByText('Gaveta 3')).toBeInTheDocument();

    await user.click(botao('Recolher Armário A'));
    expect(screen.queryByText('Gaveta 3')).not.toBeInTheDocument();
  });

  it('o Visualizador não vê nenhum botão de escrita', async () => {
    renderPainel(Perfil.Visualizador);
    await screen.findByText('Armário A');

    semBotao('Novo local');
    semBotao(/^Editar /);
    semBotao(/^Mover /);
    semBotao(/^Inativar /);
    semBotao(/^Excluir /);
    semBotao(/^Adicionar local dentro de /);
    semBotao('Tipos de local');
  });

  it('o Editor edita, adiciona e exclui, mas não move nem inativa', async () => {
    renderPainel(Perfil.Editor);
    await screen.findByText('Armário A');

    botao('Novo local');
    botao('Editar Armário A');
    botao('Excluir Armário A');
    botao('Adicionar local dentro de Armário A');
    semBotao(/^Mover /);
    semBotao(/^Inativar /);
  });

  it('o Admin também move e inativa; local de sistema não tem ações', async () => {
    const user = userEvent.setup();
    renderPainel(Perfil.Admin);
    await screen.findByText('Armário A');
    await user.click(botao('Expandir Armário A'));

    botao('Mover Gaveta 3');
    botao('Inativar Gaveta 3');
    semBotao('Editar Recebimento');
    semBotao('Mover Recebimento');
    semBotao('Inativar Recebimento');
    semBotao('Excluir Recebimento');
  });

  it('ao escolher um tipo com sigla mostra só o prefixo e que o número é gerado ao salvar', async () => {
    const user = userEvent.setup();
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Novo local'));
    const dialogo = await screen.findByRole('dialog', { name: 'Novo local' });
    await user.selectOptions(
      within(dialogo).getByLabelText('Tipo'),
      'Portaria',
    );

    expect(within(dialogo).getByText('PRT-')).toBeInTheDocument();
    expect(
      within(dialogo).getByText(/número é gerado ao salvar/),
    ).toBeInTheDocument();
  });

  it('cria um local com tipo e local pai', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerCreate.mockResolvedValue(
      no(10, 'Gaveta 4', { paiId: 1 }),
    );
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Novo local'));
    const dialogo = await screen.findByRole('dialog', { name: 'Novo local' });
    await user.type(within(dialogo).getByLabelText(/Nome/), 'Gaveta 4');
    await user.selectOptions(within(dialogo).getByLabelText('Tipo'), 'Armário');
    await user.selectOptions(
      within(dialogo).getByLabelText('Local pai'),
      'Armário A',
    );
    await user.click(
      within(dialogo).getByRole('button', { name: 'Cadastrar' }),
    );

    expect(
      api.localizacoesApi.localizacoesControllerCreate,
    ).toHaveBeenCalledWith({
      createLocalizacaoDto: { nome: 'Gaveta 4', paiId: 1, tipoId: 1 },
    });
  });

  it('"Adicionar local dentro de" já traz o local pai escolhido', async () => {
    const user = userEvent.setup();
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Adicionar local dentro de Armário A'));

    const dialogo = await screen.findByRole('dialog', { name: 'Novo local' });
    expect(within(dialogo).getByLabelText('Local pai')).toHaveValue('1');
  });

  it('mostra a mensagem da API quando o nome já existe no mesmo nível da árvore', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerCreate.mockRejectedValue(
      httpError(409, {
        error: 'LOCALIZACAO_DUPLICADA',
        message:
          'Já existe um local com este nome no mesmo nível da árvore.',
      }),
    );
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Novo local'));
    const dialogo = await screen.findByRole('dialog', { name: 'Novo local' });
    await user.type(within(dialogo).getByLabelText(/Nome/), 'Gaveta 3');
    await user.click(
      within(dialogo).getByRole('button', { name: 'Cadastrar' }),
    );

    expect(
      await within(dialogo).findByText(/no mesmo nível da árvore/),
    ).toBeInTheDocument();
  });

  it('edita nome, tipo e descrição; o código aparece só para leitura', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerUpdate.mockResolvedValue(
      no(3, 'Sala 8'),
    );
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Editar Sala 7'));
    const dialogo = await screen.findByRole('dialog', { name: 'Editar local' });
    expect(within(dialogo).getByText('END-0003')).toBeInTheDocument();
    expect(within(dialogo).queryByLabelText(/Código/)).not.toBeInTheDocument();
    const nome = within(dialogo).getByLabelText(/Nome/);
    await user.clear(nome);
    await user.type(nome, 'Sala 8');
    await user.click(
      within(dialogo).getByRole('button', { name: 'Salvar alterações' }),
    );

    expect(
      api.localizacoesApi.localizacoesControllerUpdate,
    ).toHaveBeenCalledWith({
      id: 3,
      updateLocalizacaoDto: { nome: 'Sala 8', descricao: '', tipoId: null },
    });
  });

  it('move um local para outro pai (só Admin) e não oferece o próprio local nem os de dentro', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerMover.mockResolvedValue(
      no(2, 'Gaveta 3', { paiId: 3 }),
    );
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Mover Armário A'));
    const dialogo = await screen.findByRole('dialog', { name: 'Mover local' });
    const pai = within(dialogo).getByLabelText('Novo local pai');
    const rotulos = within(pai)
      .getAllByRole('option')
      .map(o => o.textContent);
    expect(rotulos).toEqual(['Raiz (sem local pai)', 'Sala 7']);
    await user.selectOptions(pai, 'Sala 7');
    await user.click(within(dialogo).getByRole('button', { name: 'Mover' }));

    expect(
      api.localizacoesApi.localizacoesControllerMover,
    ).toHaveBeenCalledWith({
      id: 1,
      moverLocalizacaoDto: { paiId: 3 },
    });
  });

  it('mostra a mensagem da API quando o movimento faria um ciclo', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerMover.mockRejectedValue(
      httpError(422, {
        error: 'PAI_E_DESCENDENTE',
        message:
          'Não é possível mover um local para dentro de um local que está nele.',
      }),
    );
    renderPainel();
    await screen.findByText('Armário A');
    await user.click(botao('Expandir Armário A'));

    await user.click(botao('Mover Gaveta 3'));
    const dialogo = await screen.findByRole('dialog', { name: 'Mover local' });
    await user.selectOptions(
      within(dialogo).getByLabelText('Novo local pai'),
      'Sala 7',
    );
    await user.click(within(dialogo).getByRole('button', { name: 'Mover' }));

    expect(
      await within(dialogo).findByText(/para dentro de um local que está nele/),
    ).toBeInTheDocument();
  });

  it('inativa um local depois de confirmar (só Admin)', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerUpdate.mockResolvedValue(
      no(3, 'Sala 7', { ativo: false }),
    );
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Inativar Sala 7'));
    const dialogo = await screen.findByRole('dialog', {
      name: 'Inativar local',
    });
    await user.click(within(dialogo).getByRole('button', { name: 'Inativar' }));

    expect(
      api.localizacoesApi.localizacoesControllerUpdate,
    ).toHaveBeenCalledWith({
      id: 3,
      updateLocalizacaoDto: { ativo: false },
    });
  });

  it('avisa, com a mensagem da API, que não exclui um local com locais dentro', async () => {
    const user = userEvent.setup();
    api.localizacoesApi.localizacoesControllerRemove.mockRejectedValue(
      httpError(409, {
        error: 'LOCAL_COM_FILHOS',
        message: 'A localização tem locais dentro dela.',
      }),
    );
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Excluir Armário A'));
    const dialogo = await screen.findByRole('dialog', {
      name: 'Excluir local',
    });
    await user.click(within(dialogo).getByRole('button', { name: 'Excluir' }));

    expect(
      await screen.findByText('A localização tem locais dentro dela.'),
    ).toBeInTheDocument();
  });

  it('cadastra um tipo de local com sigla', async () => {
    const user = userEvent.setup();
    api.localTiposApi.localTiposControllerCreate.mockResolvedValue({
      id: 4,
      nome: 'Caixa',
      sigla: 'CXA',
      ativo: true,
      usos: 0,
    });
    renderPainel();
    await screen.findByText('Armário A');

    await user.click(botao('Tipos de local'));
    const dialogo = await screen.findByRole('dialog', {
      name: 'Tipos de local',
    });
    expect(within(dialogo).getByText('Portaria')).toBeInTheDocument();
    await user.type(within(dialogo).getByLabelText(/Nome/), 'Caixa');
    await user.type(within(dialogo).getByLabelText(/Sigla/), 'cxa');
    await user.click(
      within(dialogo).getByRole('button', { name: 'Cadastrar tipo' }),
    );

    expect(api.localTiposApi.localTiposControllerCreate).toHaveBeenCalledWith({
      createLocalTipoDto: { nome: 'Caixa', sigla: 'CXA' },
    });
  });

  it('mostra erro de carregamento da árvore', async () => {
    api.localizacoesApi.localizacoesControllerArvore.mockRejectedValue(
      httpError(500, { message: 'Falhou.' }),
    );
    renderPainel();

    expect(await screen.findByText('Falhou.')).toBeInTheDocument();
  });
});
