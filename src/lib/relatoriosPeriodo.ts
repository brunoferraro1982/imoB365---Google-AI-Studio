/**
 * Utilidades de período dos relatórios (datas em "YYYY-MM-DD", fuso de São Paulo).
 * Módulo puro — usado tanto no cliente (atalhos) quanto nos testes.
 */

export type Periodo = { dataInicio: string; dataFim: string };

export type AtalhoPeriodo = "mes_atual" | "ultimos_3_meses" | "ano";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Data local (navegador) no formato YYYY-MM-DD. */
export function dataIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function periodoAtalho(atalho: AtalhoPeriodo, agora: Date = new Date()): Periodo {
  const hoje = dataIso(agora);
  if (atalho === "mes_atual") {
    return {
      dataInicio: dataIso(new Date(agora.getFullYear(), agora.getMonth(), 1)),
      dataFim: hoje,
    };
  }
  if (atalho === "ultimos_3_meses") {
    // Mês atual + os dois anteriores
    return {
      dataInicio: dataIso(new Date(agora.getFullYear(), agora.getMonth() - 2, 1)),
      dataFim: hoje,
    };
  }
  return { dataInicio: dataIso(new Date(agora.getFullYear(), 0, 1)), dataFim: hoje };
}

export function periodoValido(p: Periodo): boolean {
  const ini = Date.parse(p.dataInicio);
  const fim = Date.parse(p.dataFim);
  return !Number.isNaN(ini) && !Number.isNaN(fim) && ini <= fim;
}

/** Rótulo "03/2026" ou "03/2026 a 05/2026" para títulos e nomes de arquivo. */
export function rotuloPeriodo(p: Periodo): string {
  const [, mi, di] = p.dataInicio.split("-");
  const [, mf, df] = p.dataFim.split("-");
  return `${di}/${mi} a ${df}/${mf}`;
}

/** Meses (YYYY-MM) cobertos pelo intervalo, em ordem. */
export function mesesDoPeriodo(p: Periodo): string[] {
  const [y0, m0] = p.dataInicio.split("-").map(Number);
  const [y1, m1] = p.dataFim.split("-").map(Number);
  const out: string[] = [];
  let y = y0;
  let m = m0;
  while (y < y1 || (y === y1 && m <= m1)) {
    out.push(`${y}-${pad(m)}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}
