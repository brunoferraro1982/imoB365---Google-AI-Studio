/**
 * Geração de CSV para exportação da listagem de locações.
 * UTF-8 com BOM, separador ";" (padrão do Excel em pt-BR). Sem envio externo:
 * o arquivo é montado e baixado no próprio navegador.
 */

export type CelulaCsv = string | number | null | undefined;

function escapar(valor: CelulaCsv): string {
  if (valor === null || valor === undefined) return "";
  const texto = String(valor);
  if (/[";\r\n]/.test(texto)) return `"${texto.replace(/"/g, '""')}"`;
  return texto;
}

export function montarCsv(cabecalho: string[], linhas: CelulaCsv[][]): string {
  const corpo = [cabecalho, ...linhas].map((linha) => linha.map(escapar).join(";"));
  return `\uFEFF${corpo.join("\r\n")}\r\n`;
}

export function baixarCsv(nomeArquivo: string, conteudo: string): void {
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
