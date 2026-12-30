/**
 * Freio contra adivinhação de senha (porte de `LoginThrottle` da develop): depois de 5 falhas do
 * mesmo e-mail vindas do mesmo endereço em 15 minutos, novas tentativas são recusadas até a janela
 * passar. Fica EM MEMÓRIA do processo, o que basta para UMA réplica (combinado com o DevOps);
 * com duas réplicas cada uma teria o seu contador e seria preciso um armazenamento compartilhado.
 */

export const MAX_FALHAS = 5;
export const JANELA_MS = 15 * 60 * 1000;

interface Registro {
  falhas: number;
  desde: number;
}

export class LimitadorDeLogin {
  private readonly registros = new Map<string, Registro>();

  private chave(email: string, ip: string): string {
    return `${ip}|${email.toLowerCase()}`;
  }

  bloqueado(email: string, ip: string, agora = Date.now()): boolean {
    const registro = this.registros.get(this.chave(email, ip));
    if (!registro) return false;
    if (agora - registro.desde > JANELA_MS) {
      this.registros.delete(this.chave(email, ip));
      return false;
    }
    return registro.falhas >= MAX_FALHAS;
  }

  /** Segundos até a janela do bloqueio acabar (para o Retry-After). */
  segundosAteLiberar(email: string, ip: string, agora = Date.now()): number {
    const registro = this.registros.get(this.chave(email, ip));
    return registro ? Math.max(1, Math.ceil((registro.desde + JANELA_MS - agora) / 1000)) : 0;
  }

  falhou(email: string, ip: string, agora = Date.now()): void {
    const chave = this.chave(email, ip);
    const atual = this.registros.get(chave);
    if (!atual || agora - atual.desde > JANELA_MS) {
      this.registros.set(chave, { falhas: 1, desde: agora });
    } else {
      atual.falhas += 1;
    }
    this.varrer(agora);
  }

  limpar(email: string, ip: string): void {
    this.registros.delete(this.chave(email, ip));
  }

  /** Esquece o que já passou da janela, para o mapa não crescer sem limite. */
  private varrer(agora: number): void {
    if (this.registros.size < 1000) return;
    for (const [chave, registro] of this.registros) {
      if (agora - registro.desde > JANELA_MS) this.registros.delete(chave);
    }
  }
}

const global_ = globalThis as typeof globalThis & { __limitadorDeLogin?: LimitadorDeLogin };

/** Um só limitador por processo (sobrevive ao hot reload do Next em desenvolvimento). */
export const limitadorDeLogin = (): LimitadorDeLogin => (global_.__limitadorDeLogin ??= new LimitadorDeLogin());
