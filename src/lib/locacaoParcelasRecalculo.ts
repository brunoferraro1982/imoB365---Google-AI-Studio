// Recálculo das parcelas de locação e regras de encargos na renovação.
//
// Módulo puro (sem I/O), usado pelo wizard (edição do aluguel/encargos), pela
// renovação e pelos testes. Valores em reais na entrada; toda soma é feita em
// centavos inteiros (ver locacaoEncargos.ts, regra de arredondamento).
//
// Decisões do dono:
//   - Edição do aluguel: recalcula só as parcelas PENDENTES e a vencer (vencimento
//     hoje ou depois). Parcelas pagas, atrasadas ou vencidas nunca mudam.
//   - Parcela com boleto já emitido no Asaas: a mudança só acontece após confirmação
//     explícita (ver exigeConfirmacao) e, no Asaas, o boleto pendente é cancelado e
//     outro é emitido com o novo valor (feito no servidor, cobranca-locacao.functions.ts).
//   - Renovação: o usuário escolhe, sem padrão, como tratar os encargos incluídos:
//     repassar sem reajuste, reajustar com o índice, ou zerar e informar de novo.

import { calcularCobranca, type EncargoItem } from "@/lib/locacaoEncargos";

export type ParcelaParaRecalculo = {
  id: string;
  numero: number;
  data_vencimento: string;
  status: string;
  valor: number;
  valor_base: number | null;
  encargos_incluidos: number | null;
  asaas_payment_id: string | null;
};

export type ItemRecalculo = {
  id: string;
  numero: number;
  data_vencimento: string;
  valor_antigo: number;
  valor_novo: number;
  valor_base_novo: number;
  encargos_incluidos_novo: number;
  encargos_detalhe_novo: EncargoItem[];
  // true = já há boleto emitido no Asaas (exige cancelar e regerar).
  boleto: boolean;
};

const centavos = (v: number | null | undefined) => Math.round(Number(v ?? 0) * 100);

// Parcelas que podem ser recalculadas: pendentes e com vencimento a partir de hoje.
export function elegiveisRecalculo<T extends ParcelaParaRecalculo>(
  parcelas: T[],
  hojeIso: string,
): T[] {
  return parcelas.filter((p) => p.status === "pendente" && p.data_vencimento >= hojeIso);
}

// Plano de recálculo: só as parcelas elegíveis cujo valor, base ou encargos mudam.
export function planejarRecalculo(
  parcelas: ParcelaParaRecalculo[],
  novo: { valor_base: number; encargos: EncargoItem[] },
  hojeIso: string,
): ItemRecalculo[] {
  const itens: ItemRecalculo[] = [];
  for (const p of elegiveisRecalculo(parcelas, hojeIso)) {
    // Parcela legada (valor_base nulo): o aluguel é o próprio valor gravado.
    const baseAtual = p.valor_base ?? p.valor;
    const composicao = calcularCobranca(novo.valor_base, novo.encargos);
    const mudou =
      centavos(baseAtual) !== centavos(composicao.valor_base) ||
      centavos(p.encargos_incluidos) !== centavos(composicao.encargos_incluidos) ||
      centavos(p.valor) !== centavos(composicao.valor_cobrado);
    if (!mudou) continue;
    itens.push({
      id: p.id,
      numero: p.numero,
      data_vencimento: p.data_vencimento,
      valor_antigo: Number(p.valor),
      valor_novo: composicao.valor_cobrado,
      valor_base_novo: composicao.valor_base,
      encargos_incluidos_novo: composicao.encargos_incluidos,
      encargos_detalhe_novo: composicao.detalhe,
      boleto: !!p.asaas_payment_id,
    });
  }
  return itens;
}

// Quantas parcelas do plano já têm boleto emitido (exigem cancelar e regerar no Asaas).
export function quantidadeComBoleto(itens: ItemRecalculo[]): number {
  return itens.filter((i) => i.boleto).length;
}

// Qualquer mudança no plano exige confirmação explícita do usuário antes de salvar.
export function exigeConfirmacao(itens: ItemRecalculo[]): boolean {
  return itens.length > 0;
}

// ---------- Renovação: tratamento dos encargos ----------

export type OpcaoEncargosRenovacao = "repassar" | "reajustar" | "informar";

export const OPCOES_ENCARGOS_RENOVACAO: { valor: OpcaoEncargosRenovacao; rotulo: string }[] = [
  { valor: "repassar", rotulo: "Repassar os encargos marcados, sem reajuste" },
  { valor: "reajustar", rotulo: "Reajustar também os encargos marcados, com o índice informado" },
  { valor: "informar", rotulo: "Zerar os encargos marcados e informar de novo" },
];

export type EncargosContratoRenovacao = {
  valor_iptu: number | null;
  valor_condominio: number | null;
  valor_seguro: number | null;
  encargos_na_cobranca: Partial<
    Record<"valor_iptu" | "valor_condominio" | "valor_seguro", boolean>
  >;
  taxas_adicionais: { descricao?: string; valor?: number; incluir_na_cobranca?: boolean }[] | null;
};

export type ResultadoEncargosRenovacao = {
  // Encargos incluídos nas novas parcelas.
  encargosParcela: EncargoItem[];
  // Patch do contrato. null = o contrato não muda nos encargos (opção "repassar").
  contratoPatch: {
    valor_iptu: number | null;
    valor_condominio: number | null;
    valor_seguro: number | null;
    encargos_na_cobranca: Record<string, boolean>;
    taxas_adicionais: { descricao: string; valor: number; incluir_na_cobranca: boolean }[] | null;
  } | null;
};

const ROTULO_FIXO: Record<"valor_iptu" | "valor_condominio" | "valor_seguro", string> = {
  valor_iptu: "IPTU",
  valor_condominio: "Condomínio",
  valor_seguro: "Seguro",
};

const reajustar = (valor: number, percentual: number) =>
  Math.round(centavos(valor) * (1 + percentual / 100)) / 100;

// Calcula os encargos das novas parcelas e o ajuste do contrato para a renovação.
//   repassar : encargos da última parcela, sem reajuste; contrato não muda.
//   reajustar: encargos da última parcela e os marcados no contrato são reajustados.
//   informar : encargos incluídos zerados; os valores informados (>0) passam a ser cobrados.
//              Encargo não informado deixa de ser cobrado (fica só informativo).
export function calcularEncargosRenovacao(params: {
  opcao: OpcaoEncargosRenovacao;
  percentual: number;
  encargosParcelaAtual: EncargoItem[];
  contrato: EncargosContratoRenovacao;
  informados?: {
    valor_iptu?: number | null;
    valor_condominio?: number | null;
    valor_seguro?: number | null;
  };
}): ResultadoEncargosRenovacao {
  const { opcao, percentual, encargosParcelaAtual, contrato, informados } = params;

  if (opcao === "repassar") {
    return { encargosParcela: encargosParcelaAtual.map((e) => ({ ...e })), contratoPatch: null };
  }

  if (opcao === "reajustar") {
    const encargosParcela = encargosParcelaAtual.map((e) => ({
      rotulo: e.rotulo,
      valor: reajustar(e.valor, percentual),
    }));
    const encargos_na_cobranca: Record<string, boolean> = {};
    for (const k of ["valor_iptu", "valor_condominio", "valor_seguro"] as const) {
      encargos_na_cobranca[k] = contrato.encargos_na_cobranca[k] === true;
    }
    const campo = (k: "valor_iptu" | "valor_condominio" | "valor_seguro") => {
      const v = contrato[k];
      return contrato.encargos_na_cobranca[k] === true && v != null && v > 0
        ? reajustar(v, percentual)
        : v;
    };
    const taxas = Array.isArray(contrato.taxas_adicionais)
      ? contrato.taxas_adicionais
          .filter((t) => t && typeof t === "object")
          .map((t) => {
            const incluir = t.incluir_na_cobranca === true;
            const valor = Number(t.valor ?? 0);
            return {
              descricao: String(t.descricao ?? ""),
              valor: incluir && valor > 0 ? reajustar(valor, percentual) : valor,
              incluir_na_cobranca: incluir,
            };
          })
      : null;
    return {
      encargosParcela,
      contratoPatch: {
        valor_iptu: campo("valor_iptu"),
        valor_condominio: campo("valor_condominio"),
        valor_seguro: campo("valor_seguro"),
        encargos_na_cobranca,
        taxas_adicionais: taxas,
      },
    };
  }

  // informar
  const encargosParcela: EncargoItem[] = [];
  const encargos_na_cobranca: Record<string, boolean> = {};
  const valores: Record<string, number | null> = {};
  for (const k of ["valor_iptu", "valor_condominio", "valor_seguro"] as const) {
    const v = informados?.[k];
    const informado = v != null && Number(v) > 0 ? Number(v) : null;
    encargos_na_cobranca[k] = informado != null;
    valores[k] = informado ?? contrato[k];
    if (informado != null) encargosParcela.push({ rotulo: ROTULO_FIXO[k], valor: informado });
  }
  const taxas = Array.isArray(contrato.taxas_adicionais)
    ? contrato.taxas_adicionais
        .filter((t) => t && typeof t === "object")
        .map((t) => ({
          descricao: String(t.descricao ?? ""),
          valor: Number(t.valor ?? 0),
          incluir_na_cobranca: false,
        }))
    : null;
  return {
    encargosParcela,
    contratoPatch: {
      valor_iptu: valores.valor_iptu ?? null,
      valor_condominio: valores.valor_condominio ?? null,
      valor_seguro: valores.valor_seguro ?? null,
      encargos_na_cobranca,
      taxas_adicionais: taxas,
    },
  };
}

// ---------- Renovação: aluguel base e novas parcelas ----------

// Reajuste do aluguel base (contratos.valor). Sempre incide, em qualquer opção de encargos.
export function reajustarAluguel(aluguelAtual: number, percentual: number): number {
  return Math.round(centavos(aluguelAtual) * (1 + percentual / 100)) / 100;
}

export type LinhaParcelaRenovacao = {
  contrato_id: string;
  tenant_id: string;
  numero: number;
  data_vencimento: string;
  valor: number;
  valor_base: number;
  encargos_incluidos: number;
  encargos_detalhe: EncargoItem[];
  tipo: "parcela";
  status: "pendente";
  observacoes: string;
};

// Valores de uma renovação: aluguel base reajustado + encargos (pela opção) + patch do contrato.
// O patch de contratos.valor é sempre gravado; o de encargos só quando a opção os altera.
export function planejarRenovacaoValores(params: {
  aluguelAtual: number;
  percentual: number;
  opcao: OpcaoEncargosRenovacao;
  encargosParcelaAtual: EncargoItem[];
  contrato: EncargosContratoRenovacao;
  informados?: {
    valor_iptu?: number | null;
    valor_condominio?: number | null;
    valor_seguro?: number | null;
  };
}): {
  novoAluguel: number;
  encargosParcela: EncargoItem[];
  contratoPatch: { valor: number } & Partial<
    NonNullable<ResultadoEncargosRenovacao["contratoPatch"]>
  >;
} {
  const novoAluguel = reajustarAluguel(params.aluguelAtual, params.percentual);
  const encargos = calcularEncargosRenovacao(params);
  return {
    novoAluguel,
    encargosParcela: encargos.encargosParcela,
    contratoPatch: { valor: novoAluguel, ...(encargos.contratoPatch ?? {}) },
  };
}

// Parcelas novas da renovação: a numeração continua a partir da última existente e o valor
// parte do aluguel já reajustado (valorBaseNovo). Nunca altera parcelas existentes.
export function montarParcelasRenovacao(params: {
  contratoId: string;
  tenantId: string;
  ultimaParcela: { numero: number; data_vencimento: string };
  meses: number;
  valorBaseNovo: number;
  encargos: EncargoItem[];
  indice: string;
  percentual: number;
  addMesesFn: (iso: string, meses: number) => string;
}): LinhaParcelaRenovacao[] {
  const { contratoId, tenantId, ultimaParcela, meses, valorBaseNovo, encargos } = params;
  const composicao = calcularCobranca(valorBaseNovo, encargos);
  return Array.from({ length: meses }, (_, i) => ({
    contrato_id: contratoId,
    tenant_id: tenantId,
    numero: ultimaParcela.numero + i + 1,
    data_vencimento: params.addMesesFn(ultimaParcela.data_vencimento, i + 1),
    valor: composicao.valor_cobrado,
    valor_base: composicao.valor_base,
    encargos_incluidos: composicao.encargos_incluidos,
    encargos_detalhe: composicao.detalhe,
    tipo: "parcela" as const,
    status: "pendente" as const,
    observacoes: `Renovação (${params.indice} ${params.percentual}%)`,
  }));
}
