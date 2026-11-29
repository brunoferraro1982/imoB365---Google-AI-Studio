// Gerador do arquivo DIMOB (TXT posicional). Módulo puro, sem I/O.
//
// LEIAUTE CONFORME ESPECIFICAÇÃO INTERNA, PENDENTE DE CONFERÊNCIA COM O PROGRAMA OFICIAL.
// Os tamanhos e posições abaixo seguem a especificação de trabalho do produto; antes de
// qualquer envio à Receita o arquivo deve ser conferido no programa oficial.
//
// Regras do arquivo:
// - Linhas de tamanho fixo, sem delimitadores, terminadas em CRLF, ISO-8859-1 (só ASCII).
// - X (alfanumérico): caixa alta, alinhado à esquerda, completado com espaços à direita.
// - N (numérico): alinhado à direita, zeros à esquerda, sem pontos/vírgulas/traços.
// - Valores em centavos (14 dígitos). Datas DDMMAAAA (sem data = 00000000).
// - CPF/CNPJ (X): só dígitos, à esquerda, completado com espaços até 14.
//
// Nada é transliterado em silêncio: caractere fora do ASCII básico vira erro listado.

export const DIMOB_LEIAUTE_AVISO =
  "Leiaute conforme especificação interna, pendente de conferência com o programa oficial.";

export const DIMOB_TEXTO_CONFERENCIA =
  "Confira o arquivo no programa oficial da Receita antes de qualquer envio. Este sistema não transmite a declaração.";

export const DIMOB_TAMANHOS = {
  header: 374,
  R01: 270,
  R02: 779,
  R03: 226,
  R04: 300,
  T9: 102,
} as const;

/** Acumula erros de validação sem interromper a montagem (todos são listados). */
export type ContextoDimob = { erros: string[]; avisos: string[] };

export function novoContexto(): ContextoDimob {
  return { erros: [], avisos: [] };
}

export function somenteDigitos(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\D/g, "");
}

export function ehAsciiBasico(texto: string): boolean {
  return /^[\x20-\x7E]*$/.test(texto);
}

// ---------------------------------------------------------------------------
// Dígitos verificadores
// ---------------------------------------------------------------------------
export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf)) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (base: string, pesoInicial: number): number => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (pesoInicial - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(cpf.slice(0, 9), 10) === Number(cpf[9]) && dv(cpf.slice(0, 10), 11) === Number(cpf[10]);
}

export function cnpjValido(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj)) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;
  const dv = (base: string, pesos: number[]): number => {
    let soma = 0;
    for (let i = 0; i < pesos.length; i++) soma += Number(base[i]) * pesos[i];
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return (
    dv(cnpj.slice(0, 12), p1) === Number(cnpj[12]) && dv(cnpj.slice(0, 13), p2) === Number(cnpj[13])
  );
}

// ---------------------------------------------------------------------------
// Campos
// ---------------------------------------------------------------------------

/** X: caixa alta, ASCII, esquerda, espaços à direita. Erro se exceder o tamanho. */
export function campoX(
  valor: string | null | undefined,
  tamanho: number,
  rotulo: string,
  ctx: ContextoDimob,
): string {
  const s = (valor ?? "").toUpperCase();
  if (!ehAsciiBasico(s)) {
    ctx.erros.push(`${rotulo}: caracteres fora do ASCII básico (use letras sem acento): "${s}"`);
  }
  if (s.length > tamanho) {
    ctx.erros.push(`${rotulo}: excede ${tamanho} caracteres ("${s}")`);
  }
  return s.padEnd(tamanho, " ").slice(0, tamanho);
}

/** N: só dígitos, à direita, zeros à esquerda. Vazio vira zeros. */
export function campoN(
  valor: string | number | null | undefined,
  tamanho: number,
  rotulo: string,
  ctx: ContextoDimob,
): string {
  const s = valor === null || valor === undefined ? "" : String(valor);
  if (s !== "" && !/^\d+$/.test(s)) {
    ctx.erros.push(`${rotulo}: valor numérico inválido ("${s}")`);
    return "0".repeat(tamanho);
  }
  if (s.length > tamanho) {
    ctx.erros.push(`${rotulo}: excede ${tamanho} dígitos ("${s}")`);
  }
  return (s || "0").padStart(tamanho, "0").slice(-tamanho);
}

/** Valor monetário em centavos inteiros (14 N). Negativo ou não inteiro é erro. */
export function campoValor(centavos: number, rotulo: string, ctx: ContextoDimob): string {
  if (!Number.isInteger(centavos)) {
    ctx.erros.push(`${rotulo}: valor não está em centavos inteiros`);
    return "0".repeat(14);
  }
  if (centavos < 0) {
    ctx.erros.push(`${rotulo}: valor negativo não é permitido`);
    return "0".repeat(14);
  }
  if (String(centavos).length > 14) {
    ctx.erros.push(`${rotulo}: valor excede 14 dígitos`);
  }
  return String(centavos).padStart(14, "0").slice(-14);
}

/** Data ISO (YYYY-MM-DD) -> DDMMAAAA. Vazio = 00000000. Ano exigido é checado quando informado. */
export function campoData(
  iso: string | null | undefined,
  rotulo: string,
  ctx: ContextoDimob,
  anoExigido?: number,
): string {
  if (!iso) return "00000000";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) {
    ctx.erros.push(`${rotulo}: data inválida ("${iso}")`);
    return "00000000";
  }
  const [, a, mes, d] = m;
  const dt = new Date(Date.UTC(Number(a), Number(mes) - 1, Number(d)));
  if (
    dt.getUTCFullYear() !== Number(a) ||
    dt.getUTCMonth() !== Number(mes) - 1 ||
    dt.getUTCDate() !== Number(d)
  ) {
    ctx.erros.push(`${rotulo}: data inexistente ("${iso}")`);
  }
  if (anoExigido !== undefined && Number(a) !== anoExigido) {
    ctx.erros.push(`${rotulo}: data ${iso} fora do ano-calendário ${anoExigido}`);
  }
  return `${d}${mes}${a}`;
}

/** CPF/CNPJ (14 X): dígitos, DV obrigatório válido, à esquerda, espaços até 14. */
export function campoDocumento(
  valor: string | null | undefined,
  rotulo: string,
  ctx: ContextoDimob,
): string {
  const d = somenteDigitos(valor);
  if (d.length === 11) {
    if (!cpfValido(d)) ctx.erros.push(`${rotulo}: CPF com dígito verificador inválido (${d})`);
  } else if (d.length === 14) {
    if (!cnpjValido(d)) ctx.erros.push(`${rotulo}: CNPJ com dígito verificador inválido (${d})`);
  } else {
    ctx.erros.push(`${rotulo}: documento ausente ou com tamanho inválido`);
    return "".padEnd(14, " ");
  }
  return d.padEnd(14, " ");
}

/** Monta a linha concatenando as partes e confere o tamanho exato do registro. */
function montarLinha(
  tipo: string,
  partes: string[],
  tamanhoEsperado: number,
  ctx: ContextoDimob,
): string {
  const linha = partes.join("");
  if (linha.length !== tamanhoEsperado) {
    ctx.erros.push(`${tipo}: tamanho ${linha.length}, esperado ${tamanhoEsperado}`);
  }
  return linha;
}

const espacos = (n: number): string => " ".repeat(n);

// ---------------------------------------------------------------------------
// Registros
// ---------------------------------------------------------------------------

export function registroHeader(): string {
  return montarLinha("Header", ["DIMOB", espacos(369)], DIMOB_TAMANHOS.header, novoContexto());
}

export type DadosR01 = {
  cnpjDeclarante: string;
  ano: number;
  nomeEmpresarial: string;
  cpfResponsavel: string;
  endereco: string;
  uf: string;
  codigoMunicipio: string;
  retificadora?: boolean;
};

/** R01 — identificação do declarante (1 por arquivo). Situação normal (00). */
export function registroR01(d: DadosR01, ctx: ContextoDimob): string {
  const linha = montarLinha(
    "R01",
    [
      "R01",
      campoN(somenteDigitos(d.cnpjDeclarante), 14, "R01 CNPJ declarante", ctx),
      campoN(d.ano, 4, "R01 ano-calendário", ctx),
      d.retificadora ? "1" : "0",
      campoN(0, 10, "R01 nº recibo", ctx),
      "0",
      "00000000",
      "00",
      campoX(d.nomeEmpresarial, 60, "R01 nome empresarial", ctx),
      campoN(somenteDigitos(d.cpfResponsavel), 11, "R01 CPF responsável", ctx),
      campoX(d.endereco, 120, "R01 endereço", ctx),
      campoX(d.uf, 2, "R01 UF", ctx),
      campoN(d.codigoMunicipio, 4, "R01 código município TOM", ctx),
      espacos(20),
      espacos(10),
    ],
    DIMOB_TAMANHOS.R01,
    ctx,
  );
  return linha;
}

export type DadosR02 = {
  cnpjDeclarante: string;
  ano: number;
  sequencial: number;
  locadorDoc: string;
  locadorNome: string;
  locatarioDoc: string;
  locatarioNome: string;
  contratoNumero: string;
  dataContrato: string | null;
  /** 12 valores em centavos (índice 0 = janeiro). */
  rendimento: number[];
  comissao: number[];
  imposto: number[];
  tipoImovel: "U" | "R";
  enderecoImovel: string;
  cep: string;
  codigoMunicipio: string;
  uf: string;
};

/** R02 — rendimentos de locação por contrato/combinação de partes. 779 caracteres. */
export function registroR02(d: DadosR02, ctx: ContextoDimob): string {
  const sq = String(d.sequencial);
  const meses: string[] = [];
  for (let m = 0; m < 12; m++) {
    const rot = (campo: string) => `R02 seq ${sq} ${campo} mês ${m + 1}`;
    const trio =
      campoValor(d.rendimento[m] ?? 0, rot("rendimento"), ctx) +
      campoValor(d.comissao[m] ?? 0, rot("comissão"), ctx) +
      campoValor(d.imposto[m] ?? 0, rot("imposto"), ctx);
    meses.push(trio);
  }
  if (d.tipoImovel !== "U" && d.tipoImovel !== "R") {
    ctx.erros.push(`R02 seq ${sq}: tipo de imóvel deve ser U ou R`);
  }
  const rotR = `R02 seq ${sq}`;
  const linha = montarLinha(
    "R02",
    [
      "R02",
      campoN(somenteDigitos(d.cnpjDeclarante), 14, `${rotR} CNPJ declarante`, ctx),
      campoN(d.ano, 4, `${rotR} ano`, ctx),
      campoN(d.sequencial, 7, `${rotR} sequencial`, ctx),
      campoDocumento(d.locadorDoc, `${rotR} CPF/CNPJ locador`, ctx),
      campoX(d.locadorNome, 60, `${rotR} nome locador`, ctx),
      campoDocumento(d.locatarioDoc, `${rotR} CPF/CNPJ locatário`, ctx),
      campoX(d.locatarioNome, 60, `${rotR} nome locatário`, ctx),
      campoX(d.contratoNumero, 6, `${rotR} nº contrato`, ctx),
      campoData(d.dataContrato, `${rotR} data contrato`, ctx),
      ...meses,
      d.tipoImovel,
      campoX(d.enderecoImovel, 60, `${rotR} endereço imóvel`, ctx),
      campoN(somenteDigitos(d.cep), 8, `${rotR} CEP`, ctx),
      campoN(d.codigoMunicipio, 4, `${rotR} código município TOM`, ctx),
      campoX(d.uf, 2, `${rotR} UF`, ctx),
      espacos(10),
    ],
    DIMOB_TAMANHOS.R02,
    ctx,
  );
  return linha;
}

export type DadosR03 = {
  cnpjDeclarante: string;
  ano: number;
  sequencial: number;
  compradorDoc: string;
  compradorNome: string;
  numeroContrato: string;
  dataContrato: string | null;
  valorOperacao: number;
  valorPagoNoAno: number;
  tipoImovel: "U" | "R";
  endereco: string;
  cep: string;
  codigoMunicipio: string;
  uf: string;
};

/** R03 — venda própria/loteamento/incorporação. Só no ano da assinatura. 226 caracteres. */
export function registroR03(d: DadosR03, ctx: ContextoDimob): string {
  const rotR = `R03 seq ${d.sequencial}`;
  const linha = montarLinha(
    "R03",
    [
      "R03",
      campoN(somenteDigitos(d.cnpjDeclarante), 14, `${rotR} CNPJ declarante`, ctx),
      campoN(d.ano, 4, `${rotR} ano`, ctx),
      campoN(d.sequencial, 7, `${rotR} sequencial`, ctx),
      campoDocumento(d.compradorDoc, `${rotR} CPF/CNPJ comprador`, ctx),
      campoX(d.compradorNome, 60, `${rotR} nome comprador`, ctx),
      campoX(d.numeroContrato, 6, `${rotR} nº contrato`, ctx),
      campoData(d.dataContrato, `${rotR} data contrato`, ctx, d.ano),
      campoValor(d.valorOperacao, `${rotR} valor da operação`, ctx),
      campoValor(d.valorPagoNoAno, `${rotR} valor pago no ano`, ctx),
      d.tipoImovel,
      campoX(d.endereco, 60, `${rotR} endereço`, ctx),
      campoN(somenteDigitos(d.cep), 8, `${rotR} CEP`, ctx),
      campoN(d.codigoMunicipio, 4, `${rotR} código município TOM`, ctx),
      campoX(d.uf, 2, `${rotR} UF`, ctx),
      espacos(7),
    ],
    DIMOB_TAMANHOS.R03,
    ctx,
  );
  return linha;
}

export type DadosR04 = {
  cnpjDeclarante: string;
  ano: number;
  sequencial: number;
  compradorDoc: string;
  compradorNome: string;
  vendedorDoc: string;
  vendedorNome: string;
  numeroContrato: string;
  dataContrato: string | null;
  valorVenda: number;
  valorComissao: number;
  tipoImovel: "U" | "R";
  endereco: string;
  cep: string;
  codigoMunicipio: string;
  uf: string;
};

/** R04 — intermediação de venda. Só no ano da assinatura/escritura. 300 caracteres. */
export function registroR04(d: DadosR04, ctx: ContextoDimob): string {
  const rotR = `R04 seq ${d.sequencial}`;
  const linha = montarLinha(
    "R04",
    [
      "R04",
      campoN(somenteDigitos(d.cnpjDeclarante), 14, `${rotR} CNPJ declarante`, ctx),
      campoN(d.ano, 4, `${rotR} ano`, ctx),
      campoN(d.sequencial, 7, `${rotR} sequencial`, ctx),
      campoDocumento(d.compradorDoc, `${rotR} CPF/CNPJ comprador`, ctx),
      campoX(d.compradorNome, 60, `${rotR} nome comprador`, ctx),
      campoDocumento(d.vendedorDoc, `${rotR} CPF/CNPJ vendedor`, ctx),
      campoX(d.vendedorNome, 60, `${rotR} nome vendedor`, ctx),
      campoX(d.numeroContrato, 6, `${rotR} nº contrato`, ctx),
      campoData(d.dataContrato, `${rotR} data`, ctx, d.ano),
      campoValor(d.valorVenda, `${rotR} valor da venda`, ctx),
      campoValor(d.valorComissao, `${rotR} valor da comissão`, ctx),
      d.tipoImovel,
      campoX(d.endereco, 60, `${rotR} endereço`, ctx),
      campoN(somenteDigitos(d.cep), 8, `${rotR} CEP`, ctx),
      campoN(d.codigoMunicipio, 4, `${rotR} código município TOM`, ctx),
      campoX(d.uf, 2, `${rotR} UF`, ctx),
      espacos(7),
    ],
    DIMOB_TAMANHOS.R04,
    ctx,
  );
  return linha;
}

/** T9 — registro final: 102 caracteres. */
export function registroT9(): string {
  return montarLinha("T9", ["T9", espacos(100)], DIMOB_TAMANHOS.T9, novoContexto());
}

// ---------------------------------------------------------------------------
// Montagem do arquivo
// ---------------------------------------------------------------------------

export type RegistroDimob = {
  tipo: "header" | "R01" | "R02" | "R03" | "R04" | "T9";
  linha: string;
};

/**
 * Monta o arquivo completo a partir dos registros de negócio já prontos. Confere: tamanho
 * de cada linha, ASCII, sequenciais reiniciando por bloco e a contagem do T9. Devolve as
 * linhas, o texto final (CRLF) e erros/avisos. Só libere o download se `erros` vier vazio.
 */
export function montarArquivoDimob(
  linhas: RegistroDimob[],
  ctx: ContextoDimob,
): { texto: string; linhas: RegistroDimob[] } {
  const tamanhoDe: Record<RegistroDimob["tipo"], number> = {
    header: DIMOB_TAMANHOS.header,
    R01: DIMOB_TAMANHOS.R01,
    R02: DIMOB_TAMANHOS.R02,
    R03: DIMOB_TAMANHOS.R03,
    R04: DIMOB_TAMANHOS.R04,
    T9: DIMOB_TAMANHOS.T9,
  };
  const seqPorTipo: Partial<Record<RegistroDimob["tipo"], number>> = {};
  for (const r of linhas) {
    if (r.linha.length !== tamanhoDe[r.tipo]) {
      ctx.erros.push(
        `${r.tipo}: linha com ${r.linha.length} caracteres, esperado ${tamanhoDe[r.tipo]}`,
      );
    }
    if (!ehAsciiBasico(r.linha)) {
      ctx.erros.push(`${r.tipo}: linha contém caracteres fora do ASCII básico`);
    }
    if (r.tipo === "R02" || r.tipo === "R03" || r.tipo === "R04") {
      const seq = Number(r.linha.slice(21, 28));
      const esperado = (seqPorTipo[r.tipo] ?? 0) + 1;
      if (seq !== esperado) {
        ctx.erros.push(`${r.tipo}: sequencial ${seq} fora da ordem (esperado ${esperado})`);
      }
      seqPorTipo[r.tipo] = seq;
    }
  }
  const primeiro = linhas[0]?.tipo;
  const ultimo = linhas[linhas.length - 1]?.tipo;
  if (primeiro !== "header") ctx.erros.push("Arquivo deve começar pelo header");
  if (ultimo !== "T9") ctx.erros.push("Arquivo deve terminar pelo registro T9");
  if (linhas.filter((r) => r.tipo === "R01").length !== 1) {
    ctx.erros.push("Deve haver exatamente um registro R01");
  }
  const texto = linhas.map((r) => r.linha + "\r\n").join("");
  return { texto, linhas };
}

/** Converte o texto (já ASCII) em bytes ISO-8859-1. Falha se houver caractere fora de 0x00-0xFF. */
export function textoParaIso88591(texto: string): Uint8Array {
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    if (c > 0xff) throw new Error(`Caractere fora de ISO-8859-1 na posição ${i}`);
    bytes[i] = c;
  }
  return bytes;
}
