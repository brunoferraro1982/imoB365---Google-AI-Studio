// Rebaixamento automático para o plano gratuito por pagamento em atraso/cancelado.
//
// Regra: plano pago com payment_status 'paused' (atraso) ou 'cancelled' há MAIS de
// DIAS_GRACA_INADIMPLENCIA dias é rebaixado para o plano Free. O marco de início é
// tenants.pagamento_pendencia_desde (mantido pela trigger tg_marca_pendencia_pagamento).
//
// Idempotência: o rebaixamento é um UPDATE condicionado ao plano/status ainda
// vigentes. Depois de rebaixado, o tenant já está no Free e deixa de ser candidato,
// então rodar o cron de novo não rebaixa nem envia e-mail outra vez.

/** Dias de graça após o início da pendência de pagamento. Constante única do sistema. */
export const DIAS_GRACA_INADIMPLENCIA = 7;

export const PLANO_GRATUITO_SLUG = "free";

/** payment_status (espelho de preapproval do Mercado Pago) que contam como pendência. */
export const STATUS_PAGAMENTO_EM_ATRASO = ["paused", "cancelled"] as const;

const MS_POR_DIA = 24 * 60 * 60 * 1000;

export type TenantInadimplente = {
  id: string;
  planoSlug: string | null;
  paymentStatus: string | null;
  pendenciaDesde: string | null;
};

/**
 * true quando o tenant deve ser rebaixado agora.
 * Exige plano pago, status em atraso e marco de início conhecido; mais de N dias.
 */
export function deveRebaixarPorInadimplencia(
  tenant: Pick<TenantInadimplente, "planoSlug" | "paymentStatus" | "pendenciaDesde">,
  agora: Date,
  diasGraca: number = DIAS_GRACA_INADIMPLENCIA,
): boolean {
  if (!tenant.planoSlug || tenant.planoSlug === PLANO_GRATUITO_SLUG) return false;
  if (!tenant.paymentStatus) return false;
  if (!(STATUS_PAGAMENTO_EM_ATRASO as readonly string[]).includes(tenant.paymentStatus)) {
    return false;
  }
  if (!tenant.pendenciaDesde) return false;
  const desde = Date.parse(tenant.pendenciaDesde);
  if (Number.isNaN(desde)) return false;
  return agora.getTime() - desde > diasGraca * MS_POR_DIA;
}

export type ResultadoRebaixamento = {
  candidatos: number;
  rebaixados: number;
  jaProcessados: number;
  emailsEnviados: number;
  falhas: number;
};

export type DepsRebaixamento = {
  /** Aplica o rebaixamento condicionado. Devolve true só se alterou a linha. */
  aplicarRebaixamento: (t: TenantInadimplente) => Promise<boolean>;
  /** Registra o evento de auditoria do rebaixamento. */
  registrarAuditoria: (t: TenantInadimplente) => Promise<void>;
  /** Avisa o(s) admin(s) do tenant. Devolve quantos e-mails foram enfileirados. */
  notificarAdmins: (t: TenantInadimplente) => Promise<number>;
};

/**
 * Percorre os candidatos, rebaixa os elegíveis e notifica. Erros por tenant são
 * contados (não interrompem o lote). Sem efeito para quem não é elegível.
 */
export async function executarRebaixamentos(
  candidatos: TenantInadimplente[],
  agora: Date,
  deps: DepsRebaixamento,
): Promise<ResultadoRebaixamento> {
  const resultado: ResultadoRebaixamento = {
    candidatos: candidatos.length,
    rebaixados: 0,
    jaProcessados: 0,
    emailsEnviados: 0,
    falhas: 0,
  };

  for (const t of candidatos) {
    if (!deveRebaixarPorInadimplencia(t, agora)) {
      resultado.jaProcessados++;
      continue;
    }
    try {
      const aplicado = await deps.aplicarRebaixamento(t);
      if (!aplicado) {
        // Outro processo já rebaixou (ou o tenant mudou): nada a fazer.
        resultado.jaProcessados++;
        continue;
      }
      resultado.rebaixados++;
      await deps.registrarAuditoria(t);
      resultado.emailsEnviados += await deps.notificarAdmins(t);
    } catch {
      resultado.falhas++;
    }
  }

  return resultado;
}
