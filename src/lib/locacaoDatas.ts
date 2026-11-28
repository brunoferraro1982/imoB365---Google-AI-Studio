/** Utilitários de data da locação. Datas trafegam como YYYY-MM-DD (sem fuso). */

function diasNoMes(ano: number, mesIndex: number): number {
  return new Date(ano, mesIndex + 1, 0).getDate();
}

export function isoValido(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= diasNoMes(y, m - 1);
}

/** Soma `meses` ao ISO preservando o dia (dia 31 em mês curto cai no último dia). */
export function addMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const total = m - 1 + meses;
  const ano = y + Math.floor(total / 12);
  const mesIndex = ((total % 12) + 12) % 12;
  const dia = Math.min(d, diasNoMes(ano, mesIndex));
  return `${ano}-${String(mesIndex + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Quantidade de meses inteiros completos entre `inicio` e `fim` (fim inclusive). */
export function mesesEntre(inicio: string, fim: string): number {
  let k = 0;
  while (k < 1200 && addMeses(inicio, k + 1) <= fim) k++;
  return k;
}

/** Exibe YYYY-MM-DD como DD/MM/YYYY ("—" quando vazio). */
export function fmtDataBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
