// Máscara de moeda em reais (padrão brasileiro) para campos monetários.
// Texto digitado → número gravado: use parseNumeroDigitado (src/lib/format.ts).

/** Valor em reais no padrão brasileiro com duas casas: 1250000 → "1.250.000,00". */
export function formatarMoedaBR(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Máscara enquanto o usuário digita. Os dígitos antes da vírgula formam o
 * inteiro com separador de milhar; a parte decimal tem sempre duas casas
 * (",00" é acrescentado automaticamente). Devolve o texto e a posição do
 * cursor ajustada para o novo texto.
 */
export function formatarMoedaDigitada(
  raw: string,
  caret: number = raw.length,
): { texto: string; caret: number } {
  const virgula = raw.indexOf(",");
  const temVirgula = virgula >= 0;
  const parteInt = temVirgula ? raw.slice(0, virgula) : raw;
  const digitosIntBruto = parteInt.replace(/\D/g, "");
  const digitosInt = digitosIntBruto.replace(/^0+(?=\d)/, "");
  const digitosDec = temVirgula
    ? raw
        .slice(virgula + 1)
        .replace(/\D/g, "")
        .slice(0, 2)
    : "";

  if (digitosInt === "" && !temVirgula) return { texto: "", caret: 0 };

  const intFmt = (digitosInt === "" ? "0" : digitosInt).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const texto = `${intFmt},${temVirgula ? digitosDec.padEnd(2, "0") : "00"}`;

  if (temVirgula && caret > virgula) {
    const decAntes = raw.slice(virgula + 1, caret).replace(/\D/g, "").length;
    return { texto, caret: intFmt.length + 1 + Math.min(decAntes, 2) };
  }

  // Cursor na parte inteira: mantém a mesma quantidade de dígitos à esquerda.
  const removidosZeros = digitosIntBruto.length - digitosInt.length;
  const intAntes = raw.slice(0, Math.min(caret, temVirgula ? virgula : raw.length));
  const k = Math.max(0, intAntes.replace(/\D/g, "").length - removidosZeros);
  let pos = 0;
  let contados = 0;
  while (pos < intFmt.length && contados < k) {
    if (/\d/.test(intFmt.charAt(pos))) contados += 1;
    pos += 1;
  }
  return { texto, caret: pos };
}
