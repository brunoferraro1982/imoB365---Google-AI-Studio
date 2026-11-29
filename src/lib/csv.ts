/**
 * Geração de CSV para exportação dos relatórios.
 *
 * - BOM UTF-8 (Excel abre com acentuação correta)
 * - separador ";" (padrão do Excel em pt-BR)
 * - números em formato brasileiro (vírgula decimal), sem aspas
 * - texto que começa com = + - @ (ou tab/CR) recebe apóstrofo, evitando
 *   que o Excel execute o conteúdo como fórmula (CSV injection)
 *
 * Módulo puro (sem DOM), exceto `downloadCsv`, que só roda no navegador.
 */

export type CsvCell = string | number | null | undefined;

/** Byte order mark UTF-8 (U+FEFF). */
const BOM_UTF8 = "﻿";
const PERIGO_FORMULA = /^[=+\-@\t\r]/;

export function escaparCelulaCsv(valor: CsvCell): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) return "";
    // Números são valores, não texto: não recebem escape de fórmula.
    return valor.toFixed(2).replace(".", ",");
  }
  let texto = String(valor);
  if (PERIGO_FORMULA.test(texto)) texto = `'${texto}`;
  if (/[";\r\n]/.test(texto)) texto = `"${texto.replace(/"/g, '""')}"`;
  return texto;
}

export function toCsv(cabecalho: string[], linhas: CsvCell[][]): string {
  const todas = [cabecalho, ...linhas].map((linha) =>
    linha.map((c) => escaparCelulaCsv(c)).join(";"),
  );
  return BOM_UTF8 + todas.join("\r\n") + "\r\n";
}

export function downloadCsv(nomeArquivo: string, conteudo: string): void {
  const blob = new Blob([conteudo], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
