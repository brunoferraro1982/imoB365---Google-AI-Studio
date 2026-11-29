// Tabela oficial de municípios da DIMOB (Anexo A da Receita: código TOM/SIAFI de 4 dígitos).
// Módulo puro, sem I/O: parser dos arquivos .htm por UF, normalização de nome e lookup de TOM.
//
// Formato dos arquivos (um por UF, ex.: SP.htm): linhas <TR><TD>Adamantina</TD><TD>6101</TD></TR>.
// Atributos nas tags TD podem existir. O cabeçalho "Município/Código" não é linha de dado.
// Entidades HTML (ex.: &aacute;) são decodificadas antes da normalização.

const ENTIDADES_NOMEADAS: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
  aacute: "á",
  Aacute: "Á",
  agrave: "à",
  Agrave: "À",
  acirc: "â",
  Acirc: "Â",
  atilde: "ã",
  Atilde: "Ã",
  eacute: "é",
  Eacute: "É",
  ecirc: "ê",
  Ecirc: "Ê",
  iacute: "í",
  Iacute: "Í",
  oacute: "ó",
  Oacute: "Ó",
  ocirc: "ô",
  Ocirc: "Ô",
  otilde: "õ",
  Otilde: "Õ",
  uacute: "ú",
  Uacute: "Ú",
  ucirc: "û",
  Ucirc: "Û",
  ccedil: "ç",
  Ccedil: "Ç",
};

/** Decodifica entidades numéricas (&#225; &#xE1;) e as nomeadas comuns em português. */
export function decodificarEntidadesHtml(texto: string): string {
  return texto.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (total, corpo: string) => {
    if (corpo.startsWith("#x") || corpo.startsWith("#X")) {
      const cp = parseInt(corpo.slice(2), 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : total;
    }
    if (corpo.startsWith("#")) {
      const cp = parseInt(corpo.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : total;
    }
    return ENTIDADES_NOMEADAS[corpo] ?? total;
  });
}

/** Chave de comparação de nome de município: sem acento, caixa alta, espaços colapsados. */
export function normalizarNomeMunicipio(nome: string | null | undefined): string {
  return decodificarEntidadesHtml(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

/** Chave canônica "CIDADE/UF" usada nos mapas de TOM e nas comparações de município. */
export function chaveMunicipio(
  cidade: string | null | undefined,
  uf: string | null | undefined,
): string {
  return `${normalizarNomeMunicipio(cidade)}/${(uf ?? "").trim().toUpperCase()}`;
}

export type MunicipioTom = { uf: string; nome: string; codigo: string };

export type ResultadoAnexoTom = {
  municipios: MunicipioTom[];
  /** Linhas de dado descartadas (código que não tem 4 dígitos). */
  ignoradas: number;
  /** Nomes repetidos no mesmo arquivo: fica a primeira ocorrência. */
  duplicados: string[];
};

function textoDaCelula(html: string): string {
  return decodificarEntidadesHtml(html.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

/** Interpreta um arquivo .htm do Anexo A de uma UF. Não faz I/O. */
export function parsearAnexoTomHtml(html: string, uf: string): ResultadoAnexoTom {
  const ufNorm = uf.trim().toUpperCase();
  const porNome = new Map<string, MunicipioTom>();
  const duplicados: string[] = [];
  let ignoradas = 0;

  const linhas = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
  for (const linha of linhas) {
    const celulas = [...linha.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      textoDaCelula(m[1]),
    );
    if (celulas.length < 2) continue;

    const nome = normalizarNomeMunicipio(celulas[0]);
    const codigo = celulas[1];
    if (!nome) continue;
    if (!/^\d{4}$/.test(codigo)) {
      // Cabeçalho ("Município" / "Código") não conta como linha descartada.
      if (!/c[oó]digo/i.test(codigo)) ignoradas++;
      continue;
    }
    if (porNome.has(nome)) {
      duplicados.push(`${nome}/${ufNorm}`);
      continue;
    }
    porNome.set(nome, { uf: ufNorm, nome, codigo });
  }

  return { municipios: [...porNome.values()], ignoradas, duplicados };
}

/** "SP.htm" -> "SP". Nome fora desse padrão -> null. */
export function ufDoNomeArquivo(nomeArquivo: string): string | null {
  const base = nomeArquivo.split(/[\\/]/).pop() ?? "";
  const m = base.match(/^([A-Za-z]{2})\.html?$/i);
  return m ? m[1].toUpperCase() : null;
}

/** Mapa "CIDADE/UF" -> código TOM, no formato que montarDimob consome. */
export function indexarTomMunicipios(municipios: MunicipioTom[]): Record<string, string> {
  const mapa: Record<string, string> = {};
  for (const m of municipios) mapa[chaveMunicipio(m.nome, m.uf)] = m.codigo;
  return mapa;
}

/** Código TOM do município (cidade + UF), ou undefined se não estiver na tabela. */
export function buscarCodigoTom(
  tomMunicipios: Record<string, string>,
  cidade: string | null | undefined,
  uf: string | null | undefined,
): string | undefined {
  if (!normalizarNomeMunicipio(cidade) || !(uf ?? "").trim()) return undefined;
  return tomMunicipios[chaveMunicipio(cidade, uf)];
}
