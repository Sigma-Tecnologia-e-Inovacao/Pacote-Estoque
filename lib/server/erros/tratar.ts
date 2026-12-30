import {
  CodigoImutavelError,
  DuplicidadeError,
  RecursoOcupadoError,
  ReferenciaInvalidaError,
  TextoLongoDemaisError,
  ValorForaDoLimiteError,
  ViolacaoCheckError,
} from "@/lib/server/db/erros-oracle";
import {
  EnderecoNaoAceitaSaldoError,
  EnderecoObrigatorioError,
  EnderecoSemSaldoError,
  ItemComVariosEnderecosError,
  SaldoInsuficienteNoEnderecoError,
  SaldoPorEnderecoDivergenteError,
} from "@/lib/server/dominio/endereco";
import { ErroHttp, montarCorpoDeErro } from "./http";

/**
 * lib/server/erros/tratar.ts
 * `tratar(handler)` embrulha TODO Route Handler (substitui o `HttpExceptionFilter` do Nest):
 *  - `ErroHttp` vira a resposta que ele descreve;
 *  - falha de persistência que ninguém tratou vira uma resposta genérica em português (rede de
 *    segurança: os casos de uso dão a resposta específica antes de chegar aqui);
 *  - qualquer outro erro é uma falha do servidor: o cliente recebe um 500 sem detalhe e a causa
 *    vai para o log (stdout), sem cookie nem credencial.
 */

type Handler<Contexto> = (req: Request, contexto: Contexto) => Response | Promise<Response>;

/** Mapa de uma falha de persistência não tratada para a resposta genérica. */
export function erroDePersistenciaParaHttp(erro: unknown): ErroHttp | null {
  if (erro instanceof CodigoImutavelError) {
    return new ErroHttp(422, { error: "CODIGO_IMUTAVEL", message: "O código da localização não pode ser alterado." });
  }
  if (erro instanceof EnderecoObrigatorioError) return new ErroHttp(422, { error: "ENDERECO_OBRIGATORIO", message: erro.message });
  if (erro instanceof EnderecoNaoAceitaSaldoError) return new ErroHttp(422, { error: "ENDERECO_INVALIDO", message: erro.message });
  if (erro instanceof ItemComVariosEnderecosError) return new ErroHttp(422, { error: "ITEM_COM_VARIOS_ENDERECOS", message: erro.message });
  if (erro instanceof EnderecoSemSaldoError) return new ErroHttp(409, { error: "ENDERECO_SEM_SALDO", message: erro.message });
  if (erro instanceof SaldoInsuficienteNoEnderecoError) {
    return new ErroHttp(409, {
      error: "SALDO_INSUFICIENTE_NO_ENDERECO",
      message: erro.message,
      saldoNoEnderecoQuantidade: erro.detalhes.quantidadeNoEndereco,
      saldoNoEnderecoVolume: erro.detalhes.volumeNoEndereco,
    });
  }
  if (erro instanceof SaldoPorEnderecoDivergenteError) {
    return new ErroHttp(409, {
      error: "SALDO_POR_ENDERECO_DIVERGENTE",
      message: "O saldo por endereço deste item não confere com a quantidade. Avise o administrador antes de lançar.",
    });
  }
  if (erro instanceof RecursoOcupadoError) {
    return new ErroHttp(409, { error: "RECURSO_OCUPADO", message: "O estoque está sendo alterado por outra pessoa; tente de novo." });
  }
  if (erro instanceof DuplicidadeError) {
    return new ErroHttp(409, { error: "DUPLICIDADE", message: "Já existe um registro com este valor." });
  }
  if (erro instanceof ReferenciaInvalidaError) {
    return erro.tipo === "FILHO_EXISTENTE"
      ? new ErroHttp(409, { error: "REGISTRO_EM_USO", message: "O registro está em uso e não pode ser removido." })
      : new ErroHttp(422, { error: "REFERENCIA_INEXISTENTE", message: "Um dos registros informados não existe." });
  }
  if (erro instanceof ViolacaoCheckError) {
    return new ErroHttp(409, { error: "REGRA_DO_BANCO", message: "A gravação viola uma regra do banco de dados." });
  }
  if (erro instanceof ValorForaDoLimiteError) {
    return new ErroHttp(422, {
      error: "VALOR_FORA_DO_LIMITE",
      message: "O valor informado ultrapassa o limite que o sistema comporta.",
    });
  }
  if (erro instanceof TextoLongoDemaisError) {
    return new ErroHttp(422, { error: "TEXTO_LONGO_DEMAIS", message: "Um dos textos informados é maior que o permitido." });
  }
  return null;
}

/** A resposta de erro de qualquer exceção (usada por `tratar` e testável sozinha). */
export function respostaDeErro(erro: unknown, req: Request): Response {
  const http = erro instanceof ErroHttp ? erro : erroDePersistenciaParaHttp(erro);
  const caminho = new URL(req.url).pathname + new URL(req.url).search;

  if (http) {
    return Response.json(montarCorpoDeErro(http.status, http.corpo, caminho), {
      status: http.status,
      headers: { "Cache-Control": "no-store", ...http.cabecalhos },
    });
  }

  // Falha do servidor: o cliente não vê o motivo; sem este log a causa não deixaria rastro.
  console.error(
    JSON.stringify({
      nivel: "erro",
      msg: `${req.method} ${new URL(req.url).pathname} -> 500`,
      erro: erro instanceof Error ? { nome: erro.name, mensagem: erro.message, pilha: erro.stack } : String(erro),
    }),
  );
  return Response.json(montarCorpoDeErro(500, "Internal server error", caminho), {
    status: 500,
    headers: { "Cache-Control": "no-store" },
  });
}

export function tratar<Contexto = unknown>(handler: Handler<Contexto>): (req: Request, contexto: Contexto) => Promise<Response> {
  return async (req, contexto) => {
    try {
      return await handler(req, contexto);
    } catch (erro) {
      return respostaDeErro(erro, req);
    }
  };
}
