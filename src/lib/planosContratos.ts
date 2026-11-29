// Regra de bloqueio de CRIAÇÃO de contrato por plano.
//
// Quando o tenant perde o módulo de contratos ('juridico' em tenant_modules) ou o
// trial expira, os contratos EXISTENTES continuam legíveis e editáveis; só a criação
// de contrato novo é bloqueada. Esta função é a fonte única da regra no código
// TypeScript (server function criarContrato, obterBloqueioCriacaoContrato e UI).
// A trigger tg_bloqueia_criacao_contrato_sem_modulo (migration 20261228120000) é a
// barreira do banco e aplica a mesma regra a qualquer INSERT em contratos.

export const MODULO_CONTRATOS = "juridico" as const;

export const MSG_CRIACAO_CONTRATO_BLOQUEADA =
  "Seu plano não inclui novos contratos. Faça upgrade para criar contratos.";

export type SituacaoCriacaoContrato = {
  /** tenants.status (ex.: 'active', 'trial', 'suspended'). */
  status: string | null;
  /** tenants.trial_ends_at, em ISO. */
  trialEndsAt: string | null;
  /** tenant_modules.enabled para o módulo de contratos. */
  moduloContratos: boolean;
};

/**
 * Devolve a mensagem de bloqueio, ou null quando a criação de contrato é permitida.
 * - Trial expirado (status 'trial' com trial_ends_at no passado) bloqueia.
 * - Sem o módulo de contratos habilitado bloqueia.
 */
export function motivoBloqueioCriacaoContrato(
  situacao: SituacaoCriacaoContrato,
  agora: Date = new Date(),
): string | null {
  if (situacao.status === "trial" && situacao.trialEndsAt) {
    const fimTrial = Date.parse(situacao.trialEndsAt);
    if (!Number.isNaN(fimTrial) && fimTrial < agora.getTime()) {
      return MSG_CRIACAO_CONTRATO_BLOQUEADA;
    }
  }
  if (!situacao.moduloContratos) return MSG_CRIACAO_CONTRATO_BLOQUEADA;
  return null;
}
