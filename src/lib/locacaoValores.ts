// Valor mensal cobrado de uma locação. Única regra usada pelo Resumo do wizard e pela
// listagem de locações: aluguel + só os encargos marcados "Incluir na cobrança do aluguel"
// (IPTU, condomínio, seguro e taxas adicionais). Encargos não marcados ficam fora do total.
//
// Módulo puro (sem I/O). Ver locacaoEncargos.ts para a regra de arredondamento.

import {
  calcularCobranca,
  encargosIncluidosDoContrato,
  type ComposicaoCobranca,
} from "./locacaoEncargos";

export type EntradaValorMensal = {
  aluguel: number | null | undefined;
  valor_iptu?: number | null;
  valor_condominio?: number | null;
  valor_seguro?: number | null;
  /** Array de { descricao, valor, incluir_na_cobranca } (jsonb em contratos.taxas_adicionais). */
  taxas_adicionais?: unknown;
  /** Flags de contratos.encargos_na_cobranca (forma inválida = nada marcado). */
  encargos_na_cobranca?: unknown;
};

export function composicaoMensalCobrada(e: EntradaValorMensal): ComposicaoCobranca {
  const incluidos = encargosIncluidosDoContrato({
    valor_iptu: e.valor_iptu ?? null,
    valor_condominio: e.valor_condominio ?? null,
    valor_seguro: e.valor_seguro ?? null,
    taxas_adicionais: e.taxas_adicionais,
    encargos_na_cobranca: e.encargos_na_cobranca,
  });
  return calcularCobranca(Number(e.aluguel ?? 0) || 0, incluidos);
}

export function valorMensalCobrado(e: EntradaValorMensal): number {
  return composicaoMensalCobrada(e).valor_cobrado;
}
