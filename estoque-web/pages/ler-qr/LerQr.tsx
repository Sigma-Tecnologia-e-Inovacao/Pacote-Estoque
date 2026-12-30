import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Badge,
  Button,
  Card,
  InlineBanner,
  Input,
  Segmented,
  SectionHeading,
  Textarea,
} from 'br-inova-design-system';
import { ApiError, callApi, errorMessage } from '../../api/apiError';
import { movimentacoesApi, transferenciasApi } from '../../api/client';
import {
  arvoreDeLocaisQuery,
  enderecosDoItemQuery,
  itemQuery,
  itensKey,
  movimentacoesKey,
} from '../../api/queries';
import { StatusItem } from '../../api/generated';
import type { CreateTransferenciaDto, MotivoEntrada, MotivoSaida } from '../../api/generated';
import { useSessao } from '../../auth/session';
import { CabecalhoPagina } from '../../components/CabecalhoPagina';
import { LeitorDeCamera } from '../../components/LeitorDeCamera';
import { LocalSelect } from '../../components/LocalSelect';
import { PageLayout } from '../../components/PageLayout';
import { ResponsavelSelect } from '../../components/selects';
import { useAvisos } from '../../hooks/useAvisos';
import { useLeitorUsb } from '../../hooks/useLeitorUsb';
import { formatQuantity } from '../../lib/format';
import { MOTIVO_LABEL, MOTIVOS_ENTRADA, MOTIVOS_SAIDA } from '../../lib/labels';
import {
  achatarLocais,
  falhaIncerta,
  interpretarQr,
  MENSAGEM_DE_ENVIO_INCERTO,
  localDoCodigo,
  quantidadeDaLinha,
  situacaoDaLinha,
  somarLeitura,
} from '../../lib/leituraQr';
import type { EnvioCongelado, LinhaLida, Operacao } from '../../lib/leituraQr';
import { filtrarNumero, selecionarAoFocar } from '../../lib/numerico';
import { novoUuid } from '../../lib/uuid';

const OPERACOES = [
  { value: 'ENTRADA', label: 'Entrada' },
  { value: 'SAIDA', label: 'Saída' },
  { value: 'TRANSFERENCIA', label: 'Transferência' },
];

const MOTIVO_PADRAO = { ENTRADA: 'COMPRA', SAIDA: 'CONSUMO' } as const;

interface AvisoDeLeitura {
  tom: 'success' | 'warning' | 'danger';
  texto: string;
}

interface Resultado {
  feitas: number;
  falharam: number;
  /** Linhas cujo envio falhou sem saber se gravou (ficam congeladas). */
  incertas: number;
}

/**
 * Entrada, Saída e Transferência em lote lendo as etiquetas QR (`END:<código>` do local, `ITM:<id>` do item), por
 * leitor USB (que digita como teclado) ou pela câmera. Fluxo: escolhe a operação, lê o local (contexto; na
 * Transferência, origem e depois destino) e lê os itens, que viram linhas do lote; um botão confirma tudo. Nada é
 * calculado aqui além de ajudar a não errar: o servidor confere saldo, endereço e fração.
 */
export function LerQr() {
  const queryClient = useQueryClient();
  const { avisar } = useAvisos();
  const { ehAdmin, usuario: usuarioLogado } = useSessao();

  const [operacao, setOperacao] = useState<Operacao>('ENTRADA');
  const [motivo, setMotivo] = useState<string>(MOTIVO_PADRAO.ENTRADA);
  const [responsavel, setResponsavel] = useState('');
  const [responsavelInvalido, setResponsavelInvalido] = useState<string | null>(null);
  const [destinoTexto, setDestinoTexto] = useState('');
  const [observacao, setObservacao] = useState('');
  const [contextoId, setContextoId] = useState<number | null>(null);
  const [origemId, setOrigemId] = useState<number | null>(null);
  const [destinoId, setDestinoId] = useState<number | null>(null);
  const [linhas, setLinhas] = useState<LinhaLida[]>([]);
  const [aviso, setAviso] = useState<AvisoDeLeitura | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erroDoLote, setErroDoLote] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [camera, setCamera] = useState(false);
  const [tentouConfirmar, setTentouConfirmar] = useState(false);

  // Leituras seguidas chegam antes de o React renderizar de novo: o que a leitura decide lê daqui.
  const estado = useRef({ operacao, contextoId, origemId, destinoId });
  estado.current = { operacao, contextoId, origemId, destinoId };
  const linhasRef = useRef<LinhaLida[]>([]);
  const envioEmCurso = useRef(false);
  // Chave do lote da Transferência: a mesma enquanto o resultado do envio é incerto.
  const chaveDoLote = useRef(novoUuid());
  // Transferência com envio incerto: o pedido exato (mesma chave) até a pessoa confirmar de novo ou limpar o lote.
  const [loteIncerto, setLoteIncerto] = useState<CreateTransferenciaDto | null>(null);
  const loteIncertoRef = useRef<CreateTransferenciaDto | null>(null);
  const congelarLote = (dto: CreateTransferenciaDto | null) => {
    loteIncertoRef.current = dto;
    setLoteIncerto(dto);
  };

  const arvoreQ = useQuery(arvoreDeLocaisQuery(true));
  const caminhoDe = useMemo(
    () => new Map(achatarLocais(arvoreQ.data?.itens ?? []).map((l) => [l.id, l.caminho])),
    [arvoreQ.data],
  );

  const trocarLinhas = (proximas: LinhaLida[]) => {
    linhasRef.current = proximas;
    setLinhas(proximas);
  };
  const mudarLinha = (chave: string, mudanca: Partial<LinhaLida>) =>
    trocarLinhas(
      linhasRef.current.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)),
    );
  const definir = {
    contexto: (id: number | null) => {
      estado.current.contextoId = id;
      setContextoId(id);
    },
    origem: (id: number | null) => {
      estado.current.origemId = id;
      setOrigemId(id);
    },
    destino: (id: number | null) => {
      estado.current.destinoId = id;
      setDestinoId(id);
    },
  };

  const trocarOperacao = (valor: string) => {
    const nova = valor as Operacao;
    if (loteIncertoRef.current || linhasRef.current.some((l) => l.envioIncerto)) {
      setAviso({
        tom: 'warning',
        texto: 'Há envio incerto no lote: confirme de novo ou remova as linhas antes de trocar a operação.',
      });
      return;
    }
    setOperacao(nova);
    estado.current.operacao = nova;
    if (nova !== 'TRANSFERENCIA') setMotivo(MOTIVO_PADRAO[nova]);
    setErroDoLote(null);
    setResultado(null);
    setTentouConfirmar(false);
    trocarLinhas(linhasRef.current.map((l) => ({ ...l, erroServidor: undefined })));
  };

  const dizer = (tom: AvisoDeLeitura['tom'], texto: string) => setAviso({ tom, texto });

  /** Uma leitura (leitor USB ou câmera): a regra é a mesma. */
  const aceitarLeitura = async (texto: string) => {
    // Durante o envio a leitura não muda o lote nem o endereço das linhas que ainda vão sair.
    const recusarAgora = () => {
      if (envioEmCurso.current) {
        dizer('warning', 'Aguarde o envio terminar e leia de novo.');
        return true;
      }
      if (loteIncertoRef.current) {
        dizer(
          'warning',
          'Aguarde: o lote tem um envio incerto. Confira o histórico e confirme de novo (ou limpe o lote) antes de ler mais.',
        );
        return true;
      }
      return false;
    };
    if (recusarAgora()) return;
    setResultado(null);
    const lida = interpretarQr(texto);
    if (lida.tipo === 'desconhecido') {
      const mostrado = lida.texto.length > 40 ? `${lida.texto.slice(0, 40)}…` : lida.texto;
      dizer('danger', `“${mostrado}” não é uma etiqueta deste estoque (ela começa com END: ou ITM:).`);
      return;
    }

    if (lida.tipo === 'local') {
      let raizes = arvoreQ.data?.itens;
      if (!raizes) {
        try {
          raizes = (await queryClient.fetchQuery({ ...arvoreDeLocaisQuery(true), staleTime: 60_000 })).itens;
        } catch (e) {
          dizer('danger', errorMessage(e));
          return;
        }
      }
      if (recusarAgora()) return;
      const achado = localDoCodigo(raizes, lida.codigo);
      if ('erro' in achado) {
        dizer('danger', achado.erro);
        return;
      }
      const { id, caminho } = achado.local;
      const atual = estado.current;
      if (atual.operacao !== 'TRANSFERENCIA') {
        definir.contexto(id);
        dizer('success', `Local lido: ${caminho}.`);
      } else if (atual.origemId === null) {
        definir.origem(id);
        dizer('success', `Origem lida: ${caminho}. Leia o destino.`);
      } else if (id === atual.origemId) {
        dizer('warning', `${caminho} já é a origem: leia o QR do destino.`);
      } else {
        definir.destino(id);
        dizer('success', `Destino lido: ${caminho}.`);
      }
      return;
    }

    // Item
    try {
      const item = await queryClient.fetchQuery(itemQuery(lida.id));
      if (item.status === StatusItem.Baixado) {
        dizer('danger', `${item.codigo} está baixado e não aceita movimentação.`);
        return;
      }
      const { itens: enderecos } = await queryClient.fetchQuery(enderecosDoItemQuery(lida.id));
      const atual = estado.current;
      if (atual.operacao !== 'ENTRADA' && enderecos.length === 0) {
        dizer('danger', `${item.codigo} não tem saldo em nenhum endereço.`);
        return;
      }
      if (
        atual.operacao === 'TRANSFERENCIA' &&
        atual.origemId !== null &&
        !enderecos.some((e) => e.localizacaoId === atual.origemId)
      ) {
        dizer('danger', `${item.codigo} não tem saldo na origem (${caminhoDe.get(atual.origemId) ?? 'escolhida'}).`);
        return;
      }
      if (recusarAgora()) return;
      const nova: LinhaLida = {
        chave: `item-${item.id}`,
        item,
        quantidade: '1',
        enderecos,
        localizacaoId: null,
        chaveIdempotencia: novoUuid(),
      };
      const somada = somarLeitura(linhasRef.current, nova);
      trocarLinhas(somada.linhas);
      if (somada.aviso) dizer('warning', somada.aviso);
      else dizer('success', `Item lido: ${item.codigo} — ${item.descricao}.`);
    } catch (e) {
      dizer(
        'danger',
        e instanceof ApiError && e.status === 404
          ? `Item não encontrado (ITM:${lida.id}).`
          : errorMessage(e),
      );
    }
  };

  useLeitorUsb((texto) => void aceitarLeitura(texto), !camera);

  // O lote só existe enquanto a tela está aberta: o aviso de leitura some sozinho depois de um tempo.
  useEffect(() => {
    if (!aviso || aviso.tom === 'danger') return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const contexto = { contextoId, origemId };
  const situacoes = linhas.map((l) => situacaoDaLinha(operacao, l, contexto));
  const pendentes = situacoes.filter((s, i) => s.pendente && !linhas[i].envioIncerto).length;
  const comErro = situacoes.filter((s, i) => s.erro && !linhas[i].envioIncerto).length;

  const motivos: string[] = (operacao === 'ENTRADA' ? [...MOTIVOS_ENTRADA] : [...MOTIVOS_SAIDA]).filter(
    (m) => ehAdmin || m !== 'AJUSTE',
  );

  let impedimento: string | null = null;
  if (linhas.length === 0) impedimento = 'Leia ao menos um item.';
  else if (loteIncerto) impedimento = null;
  else if (operacao === 'TRANSFERENCIA' && (origemId === null || destinoId === null)) {
    impedimento = 'Leia ou escolha a origem e o destino.';
  } else if (operacao === 'TRANSFERENCIA' && origemId === destinoId) {
    impedimento = 'O destino precisa ser diferente da origem.';
  } else if (pendentes > 0) {
    impedimento = 'Escolha de onde sai o saldo nas linhas marcadas.';
  } else if (comErro > 0) {
    impedimento = 'Corrija as linhas com erro.';
  } else if (responsavelInvalido) {
    impedimento = `O usuário “${responsavelInvalido}” não existe ou está inativo.`;
  }

  const confirmar = async () => {
    setTentouConfirmar(true);
    if (envioEmCurso.current || impedimento) return;
    envioEmCurso.current = true;
    setEnviando(true);
    setErroDoLote(null);
    setResultado(null);
    const obs = observacao.trim() || undefined;
    try {
      if (operacao === 'TRANSFERENCIA') {
        const dto: CreateTransferenciaDto = loteIncertoRef.current ?? {
          origemId: origemId as number,
          destinoId: destinoId as number,
          observacao: obs,
          itens: linhasRef.current.map((l) => ({
            itemId: l.item.id,
            quantidade: quantidadeDaLinha(l).valor as number,
          })),
        };
        try {
          await callApi(() =>
            transferenciasApi.transferenciasControllerCriar({
              createTransferenciaDto: dto,
              idempotencyKey: chaveDoLote.current,
            }),
          );
          chaveDoLote.current = novoUuid();
          congelarLote(null);
          // Só sai do lote o que foi enviado (nada entra durante o envio, mas a regra não depende disso).
          const enviados = new Set(dto.itens.map((i) => i.itemId));
          trocarLinhas(linhasRef.current.filter((l) => !enviados.has(l.item.id)));
          if (estado.current.destinoId === dto.destinoId) definir.destino(null);
          setObservacao('');
          setTentouConfirmar(false);
          setResultado({ feitas: dto.itens.length, falharam: 0, incertas: 0 });
          avisar({
            tom: 'success',
            texto: `Transferência registrada: ${dto.itens.length} ${dto.itens.length === 1 ? 'item' : 'itens'}.`,
          });
        } catch (e) {
          if (falhaIncerta(e)) {
            // Pode ter gravado: o lote fica congelado (mesma chave, mesmo pedido) até confirmar de novo ou limpar.
            congelarLote(dto);
            setErroDoLote(
              `${errorMessage(e)} Envio incerto: a transferência pode ter sido registrada. Confira o histórico dos itens; confirmar de novo não duplica (ou limpe o lote para descartar).`,
            );
          } else {
            chaveDoLote.current = novoUuid();
            setErroDoLote(errorMessage(e));
          }
        }
      } else {
        // Uma chamada por linha, em sequência; uma recusa não trava as outras (cada linha é independente).
        let feitas = 0;
        let falharam = 0;
        let incertas = 0;
        // O contexto do início vale para o lote todo (nada muda durante o envio, mas a regra não depende disso).
        const contextoDoEnvio = { ...estado.current };
        for (const linha of [...linhasRef.current]) {
          let envio: EnvioCongelado;
          if (linha.envioIncerto) {
            // Tentar de novo: o MESMO pedido com a MESMA chave (o servidor devolve o que já gravou, sem duplicar).
            envio = linha.envioIncerto;
          } else {
            const s = situacaoDaLinha(operacao, linha, contextoDoEnvio);
            const base = {
              itemId: linha.item.id,
              quantidade: quantidadeDaLinha(linha).valor as number,
              responsavel: responsavel.trim() || undefined,
              observacao: obs,
              localizacaoId: s.localizacaoId ?? undefined,
            };
            envio =
              operacao === 'ENTRADA'
                ? { tipo: 'ENTRADA', dto: { ...base, motivo: motivo as MotivoEntrada } }
                : {
                    tipo: 'SAIDA',
                    dto: { ...base, motivo: motivo as MotivoSaida, destino: destinoTexto.trim() || undefined },
                  };
          }
          const pedido = envio;
          try {
            await callApi(() =>
              pedido.tipo === 'ENTRADA'
                ? movimentacoesApi.movimentacoesControllerEntrada({
                    createEntradaDto: pedido.dto,
                    idempotencyKey: linha.chaveIdempotencia,
                  })
                : movimentacoesApi.movimentacoesControllerSaida({
                    createSaidaDto: pedido.dto,
                    idempotencyKey: linha.chaveIdempotencia,
                  }),
            );
            feitas += 1;
            trocarLinhas(linhasRef.current.filter((l) => l.chave !== linha.chave));
          } catch (e) {
            if (falhaIncerta(e)) {
              // Pode ter gravado: mantém a chave e congela o pedido (quantidade e endereço não mudam mais).
              incertas += 1;
              mudarLinha(linha.chave, {
                erroServidor: `${errorMessage(e)} ${MENSAGEM_DE_ENVIO_INCERTO}`,
                envioIncerto: pedido,
              });
            } else {
              // Recusa definitiva: nada foi salvo, a próxima tentativa é um pedido novo.
              falharam += 1;
              mudarLinha(linha.chave, {
                erroServidor: errorMessage(e),
                chaveIdempotencia: novoUuid(),
                envioIncerto: undefined,
              });
            }
          }
        }
        setResultado({ feitas, falharam, incertas });
        // O impedimento "Leia ao menos um item" é de antes do envio: depois dele, o lote vazio é o resultado esperado.
        setTentouConfirmar(false);
        if (feitas > 0) {
          avisar({
            tom: falharam + incertas > 0 ? 'warning' : 'success',
            texto: `${operacao === 'ENTRADA' ? 'Entrada' : 'Saída'} registrada: ${feitas} ${feitas === 1 ? 'item' : 'itens'}${
              falharam + incertas > 0 ? `; ${falharam + incertas} com erro` : ''
            }.`,
          });
        }
      }
    } finally {
      await queryClient.invalidateQueries({ queryKey: itensKey });
      await queryClient.invalidateQueries({ queryKey: movimentacoesKey });
      envioEmCurso.current = false;
      setEnviando(false);
    }
  };

  const rotuloConfirmar =
    operacao === 'TRANSFERENCIA' ? 'Confirmar transferência' : operacao === 'ENTRADA' ? 'Confirmar entradas' : 'Confirmar saídas';

  return (
    <PageLayout backToItems>
      <CabecalhoPagina
        title="Ler QR"
        description="Lance entradas, saídas e transferências lendo as etiquetas: o local e depois cada item."
      />

      <Card padding="md">
        <div className="app-section app-form--folgado">
          <Segmented ariaLabel="Operação" options={OPERACOES} value={operacao} onChange={trocarOperacao} />

          <div className="app-leitura__faixa">
            <span className="app-leitura__dica">
              Passe o leitor nas etiquetas (ele funciona em qualquer ponto da tela e no campo Quantidade, mas não nos campos de texto) ou use a câmera.
            </span>
            <Button type="button" variant="secondary" onClick={() => setCamera(true)}>
              Usar a câmera
            </Button>
          </div>
          <div aria-live="polite" className="app-leitura__aviso">
            {aviso && <InlineBanner tone={aviso.tom}>{aviso.texto}</InlineBanner>}
          </div>

          <SectionHeading>{operacao === 'TRANSFERENCIA' ? 'Origem e destino' : 'Local'}</SectionHeading>
          {operacao === 'TRANSFERENCIA' ? (
            <div className="app-form-grid">
              <LocalSelect
                label="De"
                placeholder="Leia o QR da origem ou escolha"
                valueId={origemId}
                onChangeId={definir.origem}
                disabled={enviando || !!loteIncerto}
              />
              <LocalSelect
                label="Para"
                placeholder="Leia o QR do destino ou escolha"
                valueId={destinoId}
                onChangeId={definir.destino}
                disabled={enviando || !!loteIncerto}
                error={origemId !== null && origemId === destinoId ? 'O destino precisa ser diferente da origem.' : undefined}
              />
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={enviando || !!loteIncerto || (origemId === null && destinoId === null)}
                  onClick={() => {
                    const o = estado.current.origemId;
                    definir.origem(estado.current.destinoId);
                    definir.destino(o);
                  }}
                >
                  Trocar origem e destino
                </Button>
              </div>
            </div>
          ) : (
            <div className="app-form-grid">
              <LocalSelect
                label={operacao === 'ENTRADA' ? 'Guardar em' : 'Retirar de'}
                placeholder="Leia o QR do local ou escolha"
                valueId={contextoId}
                onChangeId={definir.contexto}
                disabled={enviando}
                hint={
                  operacao === 'ENTRADA'
                    ? 'Vazio: o saldo entra no endereço do item.'
                    : 'Vazio: sai do endereço do item (com vários, a linha pede qual).'
                }
              />
            </div>
          )}

          {operacao !== 'TRANSFERENCIA' && (
            <>
              <SectionHeading>Dados do lote</SectionHeading>
              <Segmented
                className="app-seg--quebra"
                ariaLabel={operacao === 'ENTRADA' ? 'Motivo da entrada' : 'Motivo da saída'}
                options={motivos.map((m) => ({ value: m, label: MOTIVO_LABEL[m as keyof typeof MOTIVO_LABEL] }))}
                value={motivo}
                onChange={setMotivo}
              />
              <div className="app-form-grid">
                <ResponsavelSelect
                  placeholder="Escolha ou digite o responsável"
                  value={responsavel || null}
                  onChange={(valor) => setResponsavel(valor ?? '')}
                  onTextoInvalido={setResponsavelInvalido}
                  disabled={enviando}
                  hint={`Vale para todas as linhas (usuário cadastrado).${usuarioLogado ? ` Vazio: será ${usuarioLogado.nome}.` : ''}`}
                />
                {operacao === 'SAIDA' && (
                  <Input
                    label="Destino"
                    value={destinoTexto}
                    maxLength={200}
                    onChange={(event) => setDestinoTexto(event.target.value)}
                    disabled={enviando}
                    hint="Para onde o material foi (opcional)."
                  />
                )}
              </div>
            </>
          )}
          <Textarea
            label="Observação"
            value={observacao}
            rows={2}
            onChange={(event) => setObservacao(event.target.value)}
            disabled={enviando}
            hint="Opcional; vale para todas as linhas."
          />

          <SectionHeading>Itens lidos ({linhas.length})</SectionHeading>
          {linhas.length === 0 ? (
            <p className="app-hint">Nenhum item lido ainda. Leia a etiqueta de um item para começar.</p>
          ) : (
            <ul className="app-leitura__linhas" aria-label="Itens do lote">
              {linhas.map((linha, i) => {
                const s = situacoes[i];
                const q = quantidadeDaLinha(linha);
                const caminho = s.localizacaoId !== null ? caminhoDe.get(s.localizacaoId) : undefined;
                return (
                  <li
                    key={linha.chave}
                    className={
                      'app-leitura__linha' + (s.pendente || linha.envioIncerto ? ' app-leitura__linha--pendente' : '')
                    }
                  >
                    <div className="app-leitura__item">
                      <span className="app-strong">{linha.item.codigo}</span>
                      <span className="app-descricao">{linha.item.descricao}</span>
                      {linha.item.np && <Badge variant="default">NP {linha.item.np}</Badge>}
                    </div>
                    <div className="app-leitura__onde">
                      {s.pendente ? (
                        <LocalSelect
                          label={`Retirar ${linha.item.codigo} de`}
                          placeholder="Escolha de onde sai"
                          somenteComSaldo
                          saldos={linha.enderecos}
                          unidade={linha.item.unidade}
                          valueId={linha.localizacaoId}
                          onChangeId={(id) => mudarLinha(linha.chave, { localizacaoId: id })}
                          disabled={enviando}
                          hint="Este item está em mais de um endereço e o local lido não é um deles."
                        />
                      ) : (
                        <span className="app-hint">
                          {operacao === 'ENTRADA' ? 'Entra em: ' : operacao === 'SAIDA' ? 'Sai de: ' : 'Sai de: '}
                          {caminho ?? (operacao === 'ENTRADA' ? 'endereço do item' : '—')}
                          {s.disponivel !== undefined && ` · disponível ${formatQuantity(s.disponivel, linha.item.unidade)}`}
                        </span>
                      )}
                      {s.aviso && <span className="app-hint">{s.aviso}</span>}
                    </div>
                    <Input
                      label={`Quantidade de ${linha.item.codigo}`}
                      className="app-leitura__qtd"
                      data-leitor="sim"
                      inputMode={linha.item.unidadeFracionavel ? 'decimal' : 'numeric'}
                      value={linha.quantidade}
                      onFocus={selecionarAoFocar}
                      onChange={(event) =>
                        mudarLinha(linha.chave, {
                          quantidade: filtrarNumero(event.target.value),
                          erroServidor: undefined,
                        })
                      }
                      disabled={enviando || !!linha.item.np || !!linha.envioIncerto || !!loteIncerto}
                      error={linha.envioIncerto ? undefined : (s.erro ?? q.erro ?? linha.erroServidor)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remover ${linha.item.codigo} do lote`}
                      disabled={enviando || !!loteIncerto}
                      onClick={() => trocarLinhas(linhasRef.current.filter((l) => l.chave !== linha.chave))}
                    >
                      Remover
                    </Button>
                    {linha.erroServidor && (!s.erro || linha.envioIncerto) && (
                      <span className="app-leitura__recusa" role="alert">
                        {linha.erroServidor}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div aria-live="polite" className="app-error-anchor">
            {erroDoLote && <InlineBanner tone="danger">{erroDoLote}</InlineBanner>}
            {resultado && (
              <InlineBanner tone={resultado.falharam + resultado.incertas > 0 ? 'warning' : 'success'}>
                {resultado.feitas > 0 &&
                  `${resultado.feitas} ${resultado.feitas === 1 ? 'linha registrada' : 'linhas registradas'}.`}
                {resultado.falharam > 0 &&
                  ` ${resultado.falharam} ${resultado.falharam === 1 ? 'linha continua' : 'linhas continuam'} no lote com o motivo da recusa: corrija e confirme de novo.`}
                {resultado.incertas > 0 &&
                  ` ${resultado.incertas} ${resultado.incertas === 1 ? 'linha ficou' : 'linhas ficaram'} com envio incerto: confira o histórico do item; confirmar de novo não duplica.`}
              </InlineBanner>
            )}
            {tentouConfirmar && impedimento && !enviando && <InlineBanner tone="warning">{impedimento}</InlineBanner>}
          </div>

          <div className="app-actions">
            <Button
              type="button"
              variant="ghost"
              disabled={enviando || linhas.length === 0}
              onClick={() => {
                trocarLinhas([]);
                if (loteIncertoRef.current) {
                  // Descartar o envio incerto: a próxima transferência é um pedido novo.
                  congelarLote(null);
                  chaveDoLote.current = novoUuid();
                }
                setResultado(null);
                setErroDoLote(null);
              }}
            >
              Limpar lote
            </Button>
            <Button type="button" variant="primary" loading={enviando} disabled={linhas.length === 0} onClick={() => void confirmar()}>
              {rotuloConfirmar}
            </Button>
          </div>
        </div>
      </Card>

      {camera && (
        <LeitorDeCamera
          aoLer={(texto) => void aceitarLeitura(texto)}
          onFechar={() => setCamera(false)}
          aviso={aviso}
          resumo={linhas.length === 1 ? '1 item no lote' : `${linhas.length} itens no lote`}
        />
      )}
    </PageLayout>
  );
}
