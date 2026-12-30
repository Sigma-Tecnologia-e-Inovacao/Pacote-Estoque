import { screen, waitFor } from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TipoSugestaoLinha } from '../../api/generated';
import type { PreviaNotaFiscalResponseDto } from '../../api/generated';
import { renderWithProviders } from '../../test/render';
import { ConferenciaNfe } from './ConferenciaNfe';

const api = vi.hoisted(() => ({
  notasFiscaisApi: {
    notasFiscaisControllerPrevia: vi.fn(),
    notasFiscaisControllerImportar: vi.fn(),
  },
  itensApi: { itensControllerFindById: vi.fn(), itensControllerList: vi.fn() },
  categoriasApi: { categoriasControllerFindAll: vi.fn() },
  projetosApi: { projetosControllerFindAll: vi.fn() },
  unidadesApi: { unidadesControllerFindAll: vi.fn() },
  fabricantesApi: { fabricantesControllerFindAll: vi.fn() },
  localizacoesApi: { localizacoesControllerFindAll: vi.fn() },
}));
vi.mock('../../api/client', () => api);

const previa: PreviaNotaFiscalResponseDto = {
  nota: {
    chave: '35261013743249000139550010001992121828639625',
    numero: '199212',
    serie: '1',
    emitidaEm: new Date('2026-10-14T17:33:00Z'),
    emitente: { cnpj: '13743249000139', nome: 'KEYENCE BRASIL' },
    destinatarioCnpj: '88379771000182',
    valorTotal: 10,
    autorizada: true,
  },
  jaImportada: null,
  avisos: [],
  linhas: [
    {
      nItem: 1,
      codigoFornecedor: 'COD-1',
      descricao: 'Produto 1',
      ean: null,
      ncm: '70099200',
      cfop: '6106',
      unidade: 'UN',
      quantidade: 1,
      quantidadeOriginal: '1.0000',
      quantidadeInteira: true,
      valorUnitario: 10,
      valorTotal: 10,
      pedido: null,
      sugestao: {
        tipo: TipoSugestaoLinha.Nenhuma,
        itemNovo: { codigo: 'COD-1', descricao: 'Produto 1', unidade: 'UN', unidadeFracionavel: false, valorUnitario: 10 },
      },
      impedimentos: [],
      marcadaPorPadrao: true,
    },
  ],
};

/** Opens the conference screen the way the app does: with the XML in the router state. */
function Abrir() {
  const navigate = useNavigate();
  useEffect(() => {
    navigate('/entrada/nota-fiscal', { state: { xml: '<nfeProc>nota</nfeProc>' } });
  }, [navigate]);
  return null;
}

/**
 * Regressão: no desenvolvimento o Next liga o React Strict Mode, que roda cada efeito duas vezes. A tela
 * pedia a prévia com uma trava "já iniciei" que pulava a segunda execução; a resposta da primeira chamada
 * ficava sem ouvinte e a tela ficava em "Lendo a nota…" para sempre (em produção não acontecia).
 */
describe('Conferência da NF-e em Strict Mode (desenvolvimento)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    const vazio = { itens: 0, movimentacoes: 0 };
    api.categoriasApi.categoriasControllerFindAll.mockResolvedValue([{ id: 1, nome: 'Eletrônica', ativo: true, usos: vazio }]);
    api.projetosApi.projetosControllerFindAll.mockResolvedValue([]);
    api.unidadesApi.unidadesControllerFindAll.mockResolvedValue([{ id: 1, nome: 'UN', ativo: true, fracionavel: false, usos: vazio }]);
    api.fabricantesApi.fabricantesControllerFindAll.mockResolvedValue([]);
    api.localizacoesApi.localizacoesControllerFindAll.mockResolvedValue([]);
    api.itensApi.itensControllerList.mockResolvedValue({ items: [], meta: { page: 1, pageSize: 8, totalItems: 0, totalPages: 0 } });
    api.notasFiscaisApi.notasFiscaisControllerPrevia.mockResolvedValue(previa);
  });

  it('mostra os itens da nota e tira o "Lendo a nota…" mesmo com os efeitos duplicados', async () => {
    renderWithProviders(
      <StrictMode>
        <Routes>
          <Route path="/abrir" element={<Abrir />} />
          <Route path="/entrada/nota-fiscal" element={<ConferenciaNfe />} />
        </Routes>
      </StrictMode>,
      { route: '/abrir' },
    );

    expect(await screen.findByRole('switch', { name: 'Importar COD-1' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Lendo a nota…')).toBeNull());
  });
});
