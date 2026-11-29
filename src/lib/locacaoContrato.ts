// Geração do contrato de locação a partir do modelo do tenant.
//
// Módulo puro (sem I/O): recebe as linhas já lidas do banco e devolve os valores
// das variáveis, o HTML renderizado e a lista de lacunas. Usado pelo servidor
// (server function `gerarContratoLocacao`, que informa o que falta na tela) e pela
// rota de impressão (`app.contratos.$id_.imprimir.tsx`), para que o aviso e o
// documento nunca divirjam.
//
// Mapeamento de variáveis (modelo -> origem no banco). Variáveis fora desta tabela
// caem como lacuna, com a própria chave no aviso.
//
//   partes.locador / partes.locatario   contrato_partes (papel locador/locatario): "Nome (CPF/CNPJ x)"
//   locador.* / locatario.*             contrato_partes: nome, documento, rg, endereco,
//                                       nacionalidade, estado_civil, profissao
//   procurador.nome                     contrato_partes (papel procurador)
//   imovel.titulo, imovel.codigo_interno, imovel.endereco   imoveis (endereço composto)
//   tenant.nome                         tenants.nome
//   contrato.valor                      contratos.valor (aluguel mensal, R$)
//   contrato.data_inicio / data_fim     contratos.data_inicio / data_fim
//   contrato.dia_vencimento             contratos.dia_vencimento ("dia X de cada mês")
//   contrato.indice_reajuste            contratos.indice_reajuste (ex.: IGP-M)
//   locacao.prazo_meses                 contratos.numero_parcelas (meses de locação)
//   locacao.valor_iptu / valor_condominio / valor_seguro   contratos.valor_* (R$)
//   locacao.taxas                       contratos.taxas_adicionais ("descrição: R$ x; ...")
//   locacao.taxa_administracao          contratos.taxa_administracao_percentual (%)
//   locacao.garantia                    locacao_garantias (tipo + dados da garantia)

export type ParteLocacao = {
  papel: string;
  nome: string;
  documento: string | null;
  rg: string | null;
  endereco: string | null;
  nacionalidade: string | null;
  estado_civil: string | null;
  profissao: string | null;
};

export type ContratoLocacaoDados = {
  valor: number | null;
  data_inicio: string | null;
  data_fim: string | null;
  numero_parcelas: number | null;
  dia_vencimento: number | null;
  indice_reajuste: string | null;
  valor_iptu: number | null;
  valor_condominio: number | null;
  valor_seguro: number | null;
  taxa_administracao_percentual?: number | null;
  taxas_adicionais: unknown;
};

export type GarantiaLocacaoDados = {
  tipo: string;
  dados: unknown;
} | null;

export type EntradaLocacao = {
  contrato: ContratoLocacaoDados;
  partes: ParteLocacao[];
  imovel: { titulo: string | null; codigo_interno: string | null; endereco: string | null } | null;
  tenant: { nome: string | null } | null;
  garantia: GarantiaLocacaoDados;
};

export type Lacuna = { chave: string; rotulo: string; obrigatoria: boolean };

// Rótulos usados no aviso e na marcação de lacuna no documento.
const ROTULOS: Record<string, string> = {
  "partes.locador": "Locador",
  "partes.locatario": "Locatário",
  "locador.nome": "Nome do locador",
  "locador.documento": "CPF/CNPJ do locador",
  "locador.rg": "RG do locador",
  "locador.endereco": "Endereço do locador",
  "locador.nacionalidade": "Nacionalidade do locador",
  "locador.estado_civil": "Estado civil do locador",
  "locador.profissao": "Profissão do locador",
  "locatario.nome": "Nome do locatário",
  "locatario.documento": "CPF/CNPJ do locatário",
  "locatario.rg": "RG do locatário",
  "locatario.endereco": "Endereço do locatário",
  "locatario.nacionalidade": "Nacionalidade do locatário",
  "locatario.estado_civil": "Estado civil do locatário",
  "locatario.profissao": "Profissão do locatário",
  "procurador.nome": "Nome do procurador",
  "imovel.titulo": "Título do imóvel",
  "imovel.codigo_interno": "Código do imóvel",
  "imovel.endereco": "Endereço do imóvel",
  "tenant.nome": "Nome da imobiliária",
  "contrato.valor": "Valor do aluguel",
  "contrato.data_inicio": "Data de início",
  "contrato.data_fim": "Data de término",
  "contrato.dia_vencimento": "Dia de vencimento",
  "contrato.indice_reajuste": "Índice de reajuste",
  "locacao.prazo_meses": "Prazo da locação (meses)",
  "locacao.valor_iptu": "Valor do IPTU",
  "locacao.valor_condominio": "Valor do condomínio",
  "locacao.valor_seguro": "Valor do seguro",
  "locacao.taxas": "Outras taxas",
  "locacao.taxa_administracao": "Taxa de administração",
  "locacao.garantia": "Garantia locatícia",
};

// Variáveis que o aviso de lacunas exige. As demais são opcionais (ex.: IPTU, taxas).
const OBRIGATORIAS = new Set([
  "locador.nome",
  "locador.documento",
  "locatario.nome",
  "locatario.documento",
  "imovel.endereco",
  "contrato.valor",
  "contrato.data_inicio",
  "contrato.data_fim",
  "locacao.prazo_meses",
  "contrato.dia_vencimento",
  "contrato.indice_reajuste",
  "locacao.garantia",
]);

function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function vazioParaNulo(v: string | null | undefined): string | null {
  if (v == null) return null;
  const t = v.trim();
  return t === "" ? null : t;
}

function formatarBRL(v: number | null | undefined): string | null {
  if (v == null || Number.isNaN(Number(v))) return null;
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarData(iso: string | null): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return null;
  return `${d}/${m}/${y}`;
}

function nomeComDocumento(p: ParteLocacao | undefined): string | null {
  if (!p) return null;
  const doc = vazioParaNulo(p.documento);
  return doc ? `${p.nome} (CPF/CNPJ ${doc})` : p.nome;
}

function taxasDe(raw: unknown): string | null {
  if (!Array.isArray(raw)) return null;
  const linhas = raw
    .map((t) => {
      const item = t as { descricao?: unknown; valor?: unknown };
      const desc = typeof item.descricao === "string" ? item.descricao.trim() : "";
      const valor = typeof item.valor === "number" ? formatarBRL(item.valor) : null;
      if (!desc && !valor) return null;
      return valor ? `${desc || "Taxa"}: ${valor}` : desc;
    })
    .filter((x): x is string => Boolean(x));
  return linhas.length ? linhas.join("; ") : null;
}

function garantiaDe(g: GarantiaLocacaoDados): string | null {
  if (!g) return null;
  if (g.tipo === "nenhuma") return "Sem garantia locatícia";
  if (g.tipo === "seguro_incendio") {
    const d = (g.dados ?? {}) as { seguradora?: unknown; apolice?: unknown };
    const seg = typeof d.seguradora === "string" ? d.seguradora.trim() : "";
    const ap = typeof d.apolice === "string" ? d.apolice.trim() : "";
    if (!seg || !ap) return null; // seguro sem seguradora/apólice = lacuna
    return `seguro incêndio, seguradora ${seg}, apólice ${ap}`;
  }
  return g.tipo.replace(/_/g, " ");
}

// Valores de todas as variáveis conhecidas. null = lacuna.
export function montarValoresLocacao(e: EntradaLocacao): Record<string, string | null> {
  const { contrato: c, partes, imovel, tenant, garantia } = e;
  const locador = partes.find((p) => p.papel === "locador");
  const locatario = partes.find((p) => p.papel === "locatario");
  const procurador = partes.find((p) => p.papel === "procurador");

  const pessoa = (prefixo: string, p: ParteLocacao | undefined) => ({
    [`${prefixo}.nome`]: vazioParaNulo(p?.nome),
    [`${prefixo}.documento`]: vazioParaNulo(p?.documento),
    [`${prefixo}.rg`]: vazioParaNulo(p?.rg),
    [`${prefixo}.endereco`]: vazioParaNulo(p?.endereco),
    [`${prefixo}.nacionalidade`]: vazioParaNulo(p?.nacionalidade),
    [`${prefixo}.estado_civil`]: vazioParaNulo(p?.estado_civil),
    [`${prefixo}.profissao`]: vazioParaNulo(p?.profissao),
  });

  const prazo = c.numero_parcelas;
  return {
    "partes.locador": nomeComDocumento(locador),
    "partes.locatario": nomeComDocumento(locatario),
    ...pessoa("locador", locador),
    ...pessoa("locatario", locatario),
    "procurador.nome": vazioParaNulo(procurador?.nome),
    "imovel.titulo": vazioParaNulo(imovel?.titulo),
    "imovel.codigo_interno": vazioParaNulo(imovel?.codigo_interno),
    "imovel.endereco": vazioParaNulo(imovel?.endereco),
    "tenant.nome": vazioParaNulo(tenant?.nome),
    "contrato.valor": formatarBRL(c.valor),
    "contrato.data_inicio": formatarData(c.data_inicio),
    "contrato.data_fim": formatarData(c.data_fim),
    "contrato.dia_vencimento": c.dia_vencimento ? `dia ${c.dia_vencimento}` : null,
    "contrato.indice_reajuste": vazioParaNulo(c.indice_reajuste),
    "locacao.prazo_meses": prazo ? `${prazo} ${prazo === 1 ? "mês" : "meses"}` : null,
    "locacao.valor_iptu": formatarBRL(c.valor_iptu),
    "locacao.valor_condominio": formatarBRL(c.valor_condominio),
    "locacao.valor_seguro": formatarBRL(c.valor_seguro),
    "locacao.taxas": taxasDe(c.taxas_adicionais),
    "locacao.taxa_administracao":
      c.taxa_administracao_percentual != null ? `${c.taxa_administracao_percentual}%` : null,
    "locacao.garantia": garantiaDe(garantia),
  };
}

// Lacunas do conjunto de variáveis: as obrigatórias sem valor e qualquer chave desconhecida usada no modelo.
export function lacunasDoModelo(
  conteudo: string,
  valores: Record<string, string | null>,
): Lacuna[] {
  const usadas = new Set<string>();
  for (const m of conteudo.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) usadas.add(m[1]!);
  const out: Lacuna[] = [];
  for (const chave of new Set([...usadas, ...OBRIGATORIAS])) {
    const semValor = valores[chave] == null;
    const obrigatoria = OBRIGATORIAS.has(chave);
    if (semValor && (obrigatoria || usadas.has(chave))) {
      out.push({ chave, rotulo: ROTULOS[chave] ?? chave, obrigatoria });
    }
  }
  // Obrigatórias primeiro, depois as demais, na ordem do aviso.
  return out.sort((a, b) => Number(b.obrigatoria) - Number(a.obrigatoria));
}

// Renderiza o modelo: valores escapados; lacuna vira marcação visível no documento.
export function renderizarModeloLocacao(
  conteudo: string,
  valores: Record<string, string | null>,
): string {
  return conteudo.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, chave: string) => {
    const valor = valores[chave];
    if (valor != null) return escapeHtml(valor);
    const rotulo = ROTULOS[chave] ?? chave;
    return `<span class="lacuna" style="background:#fde68a;padding:0 2px">[PREENCHER: ${escapeHtml(rotulo)}]</span>`;
  });
}

// Modelo padrão da biblioteca usado quando o tenant não tem modelo de locação: comercial x residencial.
export function slugModeloLocacaoPara(
  tipoImovel: string | null | undefined,
): "locacao-comercial" | "locacao-residencial" {
  return tipoImovel && tipoImovel.startsWith("comercial_")
    ? "locacao-comercial"
    : "locacao-residencial";
}
