// Cálculo dos valores do DIMOB a partir dos contratos de locação. Módulo puro, sem I/O.
//
// Fontes (validadas contra o schema):
// - Rendimento de cada mês = parcelas pagas (contrato_parcelas.status = pago) com
//   data_pagamento no mês. Só o aluguel: valor_base (ou valor - encargos_incluidos
//   quando valor_base está nulo, legado). IPTU/condomínio/seguro ficam de fora.
// - Comissão = taxa de administração retida (locacao_repasses.taxa_admin_valor) do mês de
//   referência do repasse.
// - Imposto retido (IRRF): não há dado real no sistema, então é 0 e isso vira aviso.
//
// Divisão entre co-locadores/co-locatários: percentual_participacao de contrato_partes,
// com rateio exato em centavos (BigInt, maior resto). Um R02 por combinação locador x
// locatário, cada uma com sua fração de cada mês.
//
// Escolha do declarante (por declaração, padrão "bruto"):
// - "bruto": rendimento = aluguel recebido do inquilino; comissão = taxa retida.
// - "comissao": rendimento = somente a comissão retida; campo de comissão zerado para não
//   haver dedução em duplicidade. Interpretação a confirmar com o contador.

import { percentualParaBps } from "@/lib/participacaoLocadores";

export type ModoRendimento = "bruto" | "comissao";

export type ParteDimob = {
  nome: string;
  documento: string | null;
  percentual: number | null;
};

export type ParcelaDimob = {
  data_pagamento: string | null;
  valor: number;
  valor_base: number | null;
  encargos_incluidos: number;
};

export type RepasseDimob = {
  mes_referencia: string;
  taxa_admin_valor: number;
};

export type ContratoDimob = {
  id: string;
  numero: string | null;
  data_inicio: string | null;
  imovel: {
    titulo: string;
    endereco: string;
    cep: string | null;
    cidade: string | null;
    uf: string | null;
  };
  locadores: ParteDimob[];
  locatarios: ParteDimob[];
  parcelas: ParcelaDimob[];
  repasses: RepasseDimob[];
};

export type CombinacaoR02 = {
  contratoId: string;
  locadorDoc: string;
  locadorNome: string;
  locatarioDoc: string;
  locatarioNome: string;
  /** Centavos por mês (índice 0 = janeiro). */
  rendimento: number[];
  comissao: number[];
  imposto: number[];
};

export type ResultadoCalculo = {
  combinacoes: CombinacaoR02[];
  erros: string[];
  avisos: string[];
};

const BPS_TOTAL = 10000n;

/** Rateia `total` (centavos) entre pesos inteiros, com resto somado ao maior peso. Soma exata. */
export function ratear(total: number, pesos: bigint[]): number[] {
  const W = pesos.reduce((s, w) => s + w, 0n);
  if (W === 0n || pesos.length === 0) return pesos.map(() => 0);
  const t = BigInt(total);
  const cotas = pesos.map((w) => (t * w) / W);
  const resto = t - cotas.reduce((s, c) => s + c, 0n);
  let idxMaior = 0;
  pesos.forEach((w, i) => {
    if (w > pesos[idxMaior]) idxMaior = i;
  });
  cotas[idxMaior] += resto;
  return cotas.map((c) => Number(c));
}

function paraCentavos(valor: number | null | undefined): number {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Pesos em bps de cada parte. Uma parte sozinha = 100%. Várias: precisam fechar 100%. */
export function pesosDasPartes(
  partes: ParteDimob[],
  rotulo: string,
  erros: string[],
): bigint[] | null {
  if (partes.length === 0) {
    erros.push(`${rotulo}: nenhum informado`);
    return null;
  }
  if (partes.length === 1) return [BPS_TOTAL];
  const bps = partes.map((p) => percentualParaBps(p.percentual));
  if (bps.some((b) => b === null)) {
    erros.push(`${rotulo}: informe o percentual de participação de cada parte`);
    return null;
  }
  const soma = (bps as number[]).reduce((s, b) => s + b, 0);
  if (soma !== Number(BPS_TOTAL)) {
    erros.push(`${rotulo}: percentuais somam ${soma / 100}%, devem somar 100%`);
    return null;
  }
  return (bps as number[]).map((b) => BigInt(b));
}

function mesDe(iso: string | null): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  return Number(iso.slice(5, 7)) - 1;
}

/** Valores mensais do contrato no ano (centavos). */
export function valoresMensais(contrato: ContratoDimob, ano: number, modo: ModoRendimento) {
  const rend = Array<number>(12).fill(0);
  const com = Array<number>(12).fill(0);
  const imp = Array<number>(12).fill(0);
  for (const p of contrato.parcelas) {
    if (!p.data_pagamento || !p.data_pagamento.startsWith(`${ano}-`)) continue;
    const m = mesDe(p.data_pagamento);
    if (m === null) continue;
    const base =
      p.valor_base !== null && p.valor_base !== undefined
        ? paraCentavos(p.valor_base)
        : paraCentavos(p.valor) - paraCentavos(p.encargos_incluidos);
    rend[m] += Math.max(0, base);
  }
  for (const r of contrato.repasses) {
    if (!r.mes_referencia.startsWith(`${ano}-`)) continue;
    const m = mesDe(r.mes_referencia);
    if (m === null) continue;
    com[m] += paraCentavos(r.taxa_admin_valor);
  }
  if (modo === "comissao") {
    for (let m = 0; m < 12; m++) {
      rend[m] = com[m];
      com[m] = 0;
    }
  }
  return { rend, com, imp };
}

/** Calcula as combinações R02 de todos os contratos com movimentação no ano. */
export function calcularDimob(
  contratos: ContratoDimob[],
  ano: number,
  modo: ModoRendimento,
): ResultadoCalculo {
  const erros: string[] = [];
  const avisos: string[] = [];
  const combinacoes: CombinacaoR02[] = [];

  for (const c of contratos) {
    const rotulo = `Contrato ${c.numero ?? c.id.slice(0, 8)}`;
    const v = valoresMensais(c, ano, modo);
    const temValor = [...v.rend, ...v.com].some((x) => x !== 0);
    if (!temValor) continue;

    const pesosL = pesosDasPartes(c.locadores, `${rotulo}: locadores`, erros);
    const pesosT = pesosDasPartes(c.locatarios, `${rotulo}: locatários`, erros);
    if (!pesosL || !pesosT) continue;

    // Peso de cada combinação locador x locatário = bps_locador * bps_locatario (ordem: locador-major).
    const pesosComb: bigint[] = [];
    for (const pl of pesosL) for (const pt of pesosT) pesosComb.push(pl * pt);
    const porMes = (valores: number[]) => valores.map((total) => ratear(total, pesosComb));

    const rendPorComb = porMes(v.rend);
    const comPorComb = porMes(v.com);
    const impPorComb = porMes(v.imp);

    let k = 0;
    for (const l of c.locadores) {
      for (const t of c.locatarios) {
        combinacoes.push({
          contratoId: c.id,
          locadorDoc: l.documento ?? "",
          locadorNome: l.nome,
          locatarioDoc: t.documento ?? "",
          locatarioNome: t.nome,
          rendimento: rendPorComb.map((arr) => arr[k]),
          comissao: comPorComb.map((arr) => arr[k]),
          imposto: impPorComb.map((arr) => arr[k]),
        });
        k++;
      }
    }
  }

  if (combinacoes.some((x) => x.imposto.every((z) => z === 0))) {
    avisos.push(
      "IRRF (imposto retido) não é informado pelo sistema: campo enviado como 0. Confira com o contador.",
    );
  }
  return { combinacoes, erros, avisos };
}

export type Totais = { rendimento: number; comissao: number };

export function somarTotais(combos: CombinacaoR02[]): Totais {
  let rendimento = 0;
  let comissao = 0;
  for (const c of combos) {
    for (let m = 0; m < 12; m++) {
      rendimento += c.rendimento[m];
      comissao += c.comissao[m];
    }
  }
  return { rendimento, comissao };
}
