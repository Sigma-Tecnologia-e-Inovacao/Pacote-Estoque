/**
 * Single place where the generated OpenAPI client is configured and
 * instantiated. Pages/hooks must import the API instances from here —
 * never construct `new Configuration(...)` or `new XyzApi(...)` elsewhere,
 * and never call `fetch` directly.
 *
 * The generated code lives in `src/api/generated/` (see that folder's
 * files — regenerate with `npm run generate:client`, never edit by hand).
 */
import {
  AuditoriaApi,
  AuthApi,
  CategoriasApi,
  Configuration,
  FabricantesApi,
  HealthApi,
  ItensApi,
  LocalizacoesApi,
  LocalTiposApi,
  MovimentacoesApi,
  NotasFiscaisApi,
  ProjetosApi,
  TransferenciasApi,
  UnidadesApi,
  UsuariosApi,
} from './generated';
import { env } from '../config/env';

const configuration = new Configuration({
  basePath: env.apiUrl,
  // The session is an HttpOnly cookie: the browser must send it to the API.
  credentials: 'include',
});

export const authApi = new AuthApi(configuration);
export const auditoriaApi = new AuditoriaApi(configuration);
export const healthApi = new HealthApi(configuration);
export const categoriasApi = new CategoriasApi(configuration);
export const projetosApi = new ProjetosApi(configuration);
export const itensApi = new ItensApi(configuration);
export const movimentacoesApi = new MovimentacoesApi(configuration);
export const transferenciasApi = new TransferenciasApi(configuration);
export const usuariosApi = new UsuariosApi(configuration);
export const localizacoesApi = new LocalizacoesApi(configuration);
export const localTiposApi = new LocalTiposApi(configuration);
export const unidadesApi = new UnidadesApi(configuration);
export const fabricantesApi = new FabricantesApi(configuration);
export const notasFiscaisApi = new NotasFiscaisApi(configuration);
