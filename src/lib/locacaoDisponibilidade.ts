/**
 * Regra de ocupação de imóveis em locação.
 *
 * Um imóvel só fica OCUPADO quando existe outra locação (tipo `locacao`, de outro
 * contrato, mesmo tenant) com `status = 'ativo'` E `assinatura_status = 'assinado_total'`.
 * Rascunhos e contratos com assinatura pendente/parcial não ocupam o imóvel, então
 * continuam disponíveis para outras locações.
 */
export const CONTRATO_STATUS_OCUPA = "ativo";
export const ASSINATURA_STATUS_CONCLUIDA = "assinado_total";

export type ContratoParaOcupacao = {
  imovel_id: string | null;
  status: string;
  assinatura_status: string;
};

/** Conjunto de imovel_id ocupados a partir das locações de outros contratos. */
export function idsImoveisOcupados(contratos: ContratoParaOcupacao[]): Set<string> {
  return new Set(
    contratos
      .filter(
        (c) =>
          !!c.imovel_id &&
          c.status === CONTRATO_STATUS_OCUPA &&
          c.assinatura_status === ASSINATURA_STATUS_CONCLUIDA,
      )
      .map((c) => c.imovel_id as string),
  );
}
