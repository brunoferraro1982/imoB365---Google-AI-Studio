// Divisão do valor recebido de um contrato de locação entre co-locadores
// (comprovante anual de rendimentos). Função pura, sem I/O.
//
// Fonte: contrato_partes.percentual_participacao (numeric, em %). A aritmética é
// inteira: cada percentual vira basis points (1% = 100 bps) e os centavos são
// repartidos por floor, com o resto somado à cota do maior percentual. Assim a
// soma das partes sempre bate exatamente com o total.

export const BPS_TOTAL = 10000;

export type LocadorParticipacao = { chave: string; percentual: number | string | null };

export function percentualParaBps(p: number | string | null | undefined): number | null {
  if (p === null || p === undefined || p === "") return null;
  const n = Number(p);
  if (!Number.isFinite(n) || n <= 0 || n > 100) return null;
  return Math.round(n * 100);
}

// Chave que identifica o mesmo locador entre contratos: documento (dígitos)
// quando existe, senão o nome normalizado.
export function chaveLocador(nome: string, documento: string | null | undefined): string {
  const d = (documento ?? "").replace(/\D/g, "");
  if (d.length >= 11) return `doc:${d}`;
  return `nome:${nome.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

// Mapa chave -> bps quando a divisão está configurada e fecha em 100%.
// Retorna null (divisão não configurada) se faltar percentual, houver locador
// repetido ou a soma não for exatamente 100%. Contrato com um único locador
// pertence inteiro a ele, mesmo sem percentual.
export function resolverParticipacao(locadores: LocadorParticipacao[]): Map<string, number> | null {
  if (locadores.length === 0) return null;
  if (locadores.length === 1) return new Map([[locadores[0].chave, BPS_TOTAL]]);
  const mapa = new Map<string, number>();
  let soma = 0;
  for (const l of locadores) {
    const bps = percentualParaBps(l.percentual);
    if (bps === null || mapa.has(l.chave)) return null;
    mapa.set(l.chave, bps);
    soma += bps;
  }
  return soma === BPS_TOTAL ? mapa : null;
}

// Centavos inteiros de cada chave ao repartir `valor` (reais) pelos pesos em bps.
// A soma de todas as cotas é exatamente Math.round(valor * 100).
export function repartirCentavos(valor: number, pesos: Map<string, number>): Map<string, number> {
  const cents = Math.round(valor * 100);
  const entradas = [...pesos.entries()];
  const cotas = entradas.map(([, bps]) => Math.floor((cents * bps) / BPS_TOTAL));
  const resto = cents - cotas.reduce((s, c) => s + c, 0);
  let idxMaior = 0;
  entradas.forEach(([, bps], i) => {
    if (bps > entradas[idxMaior][1]) idxMaior = i;
  });
  const out = new Map<string, number>();
  entradas.forEach(([chave], i) => out.set(chave, cotas[i] + (i === idxMaior ? resto : 0)));
  return out;
}

// Parte de `valor` (reais) que cabe a `chave`. Sem pesos (divisão não configurada)
// devolve o valor inteiro, que é o comportamento de aviso exigido pelo comprovante.
export function parteDoValor(
  valor: number,
  pesos: Map<string, number> | null,
  chave: string,
): number {
  if (!pesos) return Math.round(valor * 100) / 100;
  return (repartirCentavos(valor, pesos).get(chave) ?? 0) / 100;
}

// Soma em reais sem erro de ponto flutuante.
export function somarReais(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}
