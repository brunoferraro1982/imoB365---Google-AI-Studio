// Moderação automática do anúncio do proprietário PF (módulo PURO: sem I/O).
//
// Cada diretriz recebe dados já carregados e devolve { aprovado, motivos, falhaTecnica }.
// O I/O (ViaCEP, Gemini, banco) fica em proprietarioModeracao.functions.ts.
//
// Regra de decisão (avaliarAnuncio):
// - Qualquer diretriz reprovada por motivo concreto => 'rejeitado' (com os motivos).
// - Sem reprovação, mas com falha técnica (IA ou CEP indisponível, faixa de preço não
//   configurada) => 'em_analise'. NUNCA aprova por falha: o cron tenta de novo.
// - Tudo ok => 'aprovado'.

import type { ResultadoCep } from "@/lib/dimobCep";

export type StatusModeracao = "aprovado" | "rejeitado" | "em_analise";

export type Diretriz =
  | "cadastro"
  | "cep"
  | "cpf"
  | "fotos"
  | "preco"
  | "duplicidade"
  | "contato"
  | "ia"
  | "denuncias";

export type ResultadoRegra = {
  aprovado: boolean;
  motivos: string[];
  /** true = não foi possível decidir (falha técnica). Nunca é aprovação. */
  falhaTecnica: boolean;
};

export type ConfigModeracao = {
  minFotos: number;
  denunciasParaPausar: number;
  /** Ver formato em proprietario_config.faixas_preco (migração 20261231130000). */
  faixasPreco: unknown;
};

export type AnuncioModeracao = {
  titulo: string | null;
  descricao: string | null;
  tipo: string | null;
  finalidade: string | null;
  preco: number | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  fotos: number;
};

export type ProprietarioModeracao = {
  telefone: string | null;
  /** O perfil existe e tem CPF hasheado e único (cadastro validou o DV). */
  cpfHashCadastrado: boolean;
  /** CPF em claro, só quando disponível (ex.: no cadastro). Ausente = não conferido aqui. */
  cpfDigitos?: string | null;
  /** Outro perfil já usa este CPF. A unicidade é garantida pelo banco (UNIQUE em cpf_hash). */
  cpfDuplicado: boolean;
};

export type AvaliacaoIa =
  | { status: "ok"; aprovado: boolean; motivos: string[] }
  | { status: "indisponivel"; motivo: string };

export type EntradaModeracao = {
  anuncio: AnuncioModeracao;
  proprietario: ProprietarioModeracao;
  /** null quando a consulta não foi feita. */
  cep: ResultadoCep | null;
  /** Outro anúncio ativo ou em análise com o mesmo CEP, número e complemento. */
  enderecoDuplicado: boolean;
  denuncias: number;
  ia: AvaliacaoIa;
};

export type Avaliacao = {
  status: StatusModeracao;
  aprovado: boolean;
  motivos: string[];
  regras: Record<Diretriz, ResultadoRegra>;
};

const OK: ResultadoRegra = { aprovado: true, motivos: [], falhaTecnica: false };

function reprova(...motivos: string[]): ResultadoRegra {
  return { aprovado: false, motivos, falhaTecnica: false };
}

function falhaTecnica(motivo: string): ResultadoRegra {
  return { aprovado: false, motivos: [motivo], falhaTecnica: true };
}

// ---------------------------------------------------------------------------
// Utilitários puros
// ---------------------------------------------------------------------------

/** Minúsculas, sem acento, espaços colapsados. Usado em comparações e chaves de config. */
export function normalizarTexto(valor: string | null | undefined): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Dígito verificador do CPF (módulo puro; mesma regra de format.ts). */
export function cpfDvValido(cpf: string): boolean {
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const calc = (base: string) => {
    let soma = 0;
    let peso = base.length + 1;
    for (const ch of base) {
      soma += Number(ch) * peso;
      peso--;
    }
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  const d1 = calc(digits.slice(0, 9));
  const d2 = calc(digits.slice(0, 9) + d1);
  return digits === digits.slice(0, 9) + String(d1) + String(d2);
}

/** CEP genérico (termina em 000 ou é 00000000): a Receita recusa. */
export function cepGenerico(cep8: string): boolean {
  return cep8 === "00000000" || cep8.endsWith("000");
}

function somenteDigitos(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\D/g, "");
}

function temTexto(valor: string | null | undefined): boolean {
  return (valor ?? "").trim().length > 0;
}

type Faixa = { min: number; max: number };

function ehFaixa(valor: unknown): valor is Faixa {
  if (!valor || typeof valor !== "object") return false;
  const f = valor as Record<string, unknown>;
  return typeof f.min === "number" && typeof f.max === "number" && f.min <= f.max;
}

/**
 * Faixa de preço aplicável. Ordem de busca (a mais específica vence):
 *   finalidade → tipo → "cidade/uf"  →  finalidade → tipo → default  →  finalidade → default
 */
export function buscarFaixaPreco(
  faixas: unknown,
  finalidade: string,
  tipo: string,
  cidade: string | null,
  uf: string | null,
): Faixa | null {
  if (!faixas || typeof faixas !== "object") return null;
  const porFinalidade = (faixas as Record<string, unknown>)[finalidade];
  if (!porFinalidade || typeof porFinalidade !== "object") return null;
  const pf = porFinalidade as Record<string, unknown>;

  const porTipo = pf[tipo];
  if (porTipo && typeof porTipo === "object" && !ehFaixa(porTipo)) {
    const pt = porTipo as Record<string, unknown>;
    const chaveCidade = `${normalizarTexto(cidade)}/${normalizarTexto(uf)}`;
    if (chaveCidade !== "/" && ehFaixa(pt[chaveCidade])) return pt[chaveCidade] as Faixa;
    if (ehFaixa(pt.default)) return pt.default as Faixa;
  } else if (ehFaixa(porTipo)) {
    return porTipo;
  }
  if (ehFaixa(pf.default)) return pf.default as Faixa;
  return null;
}

const FINALIDADES_ACEITAS = ["venda", "aluguel"];

// ---------------------------------------------------------------------------
// Diretrizes
// ---------------------------------------------------------------------------

/** Campos obrigatórios do anúncio e do proprietário. CEP tem regra própria (regraCep). */
export function regraCadastro(e: EntradaModeracao): ResultadoRegra {
  const a = e.anuncio;
  const motivos: string[] = [];
  if (!temTexto(a.titulo) || (a.titulo ?? "").trim().length < 5) {
    motivos.push("Título obrigatório (mínimo 5 caracteres)");
  }
  if (!temTexto(a.descricao) || (a.descricao ?? "").trim().length < 30) {
    motivos.push("Descrição obrigatória (mínimo 30 caracteres)");
  }
  if (!temTexto(a.tipo)) motivos.push("Tipo do imóvel obrigatório");
  if (!FINALIDADES_ACEITAS.includes(a.finalidade ?? "")) {
    motivos.push("Finalidade deve ser venda ou aluguel");
  }
  if (a.preco == null || !Number.isFinite(a.preco) || a.preco <= 0) {
    motivos.push("Preço obrigatório e maior que zero");
  }
  if (!temTexto(a.logradouro)) motivos.push("Logradouro obrigatório");
  if (!temTexto(a.numero)) motivos.push("Número obrigatório");
  if (!temTexto(a.bairro)) motivos.push("Bairro obrigatório");
  if (!temTexto(a.cidade)) motivos.push("Cidade obrigatória");
  if (!/^[A-Za-z]{2}$/.test(a.uf ?? "")) motivos.push("UF obrigatória (2 letras)");
  if (somenteDigitos(e.proprietario.telefone).length < 10) {
    motivos.push("Telefone do proprietário obrigatório (com DDD)");
  }
  return motivos.length ? reprova(...motivos) : OK;
}

/** CEP na base oficial (ViaCEP): formato, genérico, inexistente, cidade/UF coerentes. */
export function regraCep(e: EntradaModeracao): ResultadoRegra {
  const cep8 = somenteDigitos(e.anuncio.cep);
  if (cep8.length !== 8) return reprova("CEP inválido: informe os 8 dígitos do CEP");
  if (cepGenerico(cep8)) {
    return reprova("CEP genérico (termina em 000): informe o CEP exato do logradouro");
  }
  if (!e.cep) return falhaTecnica("Consulta de CEP não realizada");
  if (e.cep.status === "indisponivel") {
    return falhaTecnica(`Base de CEP indisponível no momento (${e.cep.motivo})`);
  }
  if (e.cep.status === "inexistente") return reprova("CEP inexistente na base oficial");

  const oficial = e.cep.endereco;
  if (
    temTexto(e.anuncio.cidade) &&
    temTexto(e.anuncio.uf) &&
    (normalizarTexto(oficial.cidade) !== normalizarTexto(e.anuncio.cidade) ||
      normalizarTexto(oficial.uf) !== normalizarTexto(e.anuncio.uf))
  ) {
    return reprova(
      `CEP pertence a ${oficial.cidade}/${oficial.uf}, diferente da cidade/UF informada`,
    );
  }
  return OK;
}

/** CPF do proprietário: presença do cadastro, DV (quando em claro) e unicidade. */
export function regraCpf(e: EntradaModeracao): ResultadoRegra {
  const motivos: string[] = [];
  if (!e.proprietario.cpfHashCadastrado) {
    motivos.push("CPF do proprietário não cadastrado");
  }
  const cpf = e.proprietario.cpfDigitos;
  if (cpf !== undefined && cpf !== null && !cpfDvValido(cpf)) {
    motivos.push("CPF inválido (dígito verificador não confere)");
  }
  if (e.proprietario.cpfDuplicado) {
    motivos.push("CPF já vinculado a outra conta");
  }
  return motivos.length ? reprova(...motivos) : OK;
}

/** Quantidade mínima de fotos (proprietario_config.min_fotos). */
export function regraFotos(e: EntradaModeracao, minFotos: number): ResultadoRegra {
  if (e.anuncio.fotos < minFotos) {
    return reprova(`São necessárias pelo menos ${minFotos} fotos (enviadas: ${e.anuncio.fotos})`);
  }
  return OK;
}

/** Preço dentro da faixa configurada para finalidade, tipo e cidade. */
export function regraPreco(e: EntradaModeracao, faixasPreco: unknown): ResultadoRegra {
  const a = e.anuncio;
  if (a.preco == null || !Number.isFinite(a.preco) || a.preco <= 0) {
    return reprova("Preço inválido");
  }
  const faixa = buscarFaixaPreco(faixasPreco, a.finalidade ?? "", a.tipo ?? "", a.cidade, a.uf);
  if (!faixa) {
    return falhaTecnica(
      `Faixa de preço não configurada para ${a.finalidade ?? "?"}/${a.tipo ?? "?"}`,
    );
  }
  if (a.preco < faixa.min || a.preco > faixa.max) {
    return reprova(
      `Preço fora da faixa esperada para ${a.tipo}/${a.finalidade} nesta região ` +
        `(entre R$ ${faixa.min.toLocaleString("pt-BR")} e R$ ${faixa.max.toLocaleString("pt-BR")}). Revise o valor.`,
    );
  }
  return OK;
}

/** Outro anúncio ativo ou em análise com o mesmo endereço (CEP + número + complemento). */
export function regraDuplicidade(e: EntradaModeracao): ResultadoRegra {
  return e.enderecoDuplicado
    ? reprova("Já existe outro anúncio ativo ou em análise para este endereço")
    : OK;
}

export type TipoContato = "telefone" | "e-mail" | "link" | "aplicativo de mensagem";

/** Detecta contato escondido no texto (telefone, e-mail, link, app de mensagem, @). */
export function detectarContato(texto: string): TipoContato[] {
  const tipos = new Set<TipoContato>();

  // E-mail é detectado primeiro e removido do texto, para que o domínio dele
  // (ex.: "mail.com") não seja contado de novo como link ou handle.
  const reEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
  if (reEmail.test(texto)) tipos.add("e-mail");
  const semEmail = texto.replace(reEmail, " ");

  // CEP (00000-000) não conta como telefone.
  const semCep = semEmail.replace(/\b\d{5}-\d{3}\b/g, " ");
  const sequencias = semCep.match(/\d(?:[\s.\-()/]*\d)*/g) ?? [];
  if (sequencias.some((s) => s.replace(/\D/g, "").length >= 8)) tipos.add("telefone");

  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|br|io|app|me|link|site)\b/i.test(semEmail)) {
    tipos.add("link");
  }

  if (
    /whats\s*app|\bwpp\b|\bzap\b|telegram|\bt\.me\b|\bsignal\b|messenger|@[a-z0-9_.]{3,}/i.test(
      semEmail,
    )
  ) {
    tipos.add("aplicativo de mensagem");
  }

  return [...tipos];
}

export function regraContato(e: EntradaModeracao): ResultadoRegra {
  const texto = `${e.anuncio.titulo ?? ""}\n${e.anuncio.descricao ?? ""}`;
  const tipos = detectarContato(texto);
  if (tipos.length === 0) return OK;
  return reprova(
    `Contato na descrição (${tipos.join(", ")}). Remova: o contato é feito pela plataforma`,
  );
}

/** Resultado da análise de texto e imagem (Gemini). Indisponível = falha técnica. */
export function regraIa(e: EntradaModeracao): ResultadoRegra {
  const ia = e.ia;
  if (ia.status === "indisponivel") {
    return falhaTecnica(`Análise automática indisponível (${ia.motivo})`);
  }
  if (ia.aprovado) return OK;
  return reprova(
    ...(ia.motivos.length
      ? ia.motivos
      : ["Conteúdo considerado impróprio ou suspeito pela análise automática"]),
  );
}

/** Denúncias acumuladas no anúncio, contra proprietario_config.denuncias_para_pausar. */
export function regraDenuncias(denuncias: number, limiar: number): ResultadoRegra {
  if (denuncias >= limiar) {
    return reprova(`Anúncio recebeu ${denuncias} denúncia(s) (limite: ${limiar})`);
  }
  return OK;
}

// ---------------------------------------------------------------------------
// Decisão final
// ---------------------------------------------------------------------------

export function avaliarAnuncio(e: EntradaModeracao, config: ConfigModeracao): Avaliacao {
  const regras: Record<Diretriz, ResultadoRegra> = {
    cadastro: regraCadastro(e),
    cep: regraCep(e),
    cpf: regraCpf(e),
    fotos: regraFotos(e, config.minFotos),
    preco: regraPreco(e, config.faixasPreco),
    duplicidade: regraDuplicidade(e),
    contato: regraContato(e),
    ia: regraIa(e),
    denuncias: regraDenuncias(e.denuncias, config.denunciasParaPausar),
  };

  const todas = Object.values(regras);
  // Rejeição concreta: reprovada por motivo, não por falha técnica.
  const rejeicoes = todas.filter((r) => !r.aprovado && !r.falhaTecnica);
  const falhas = todas.filter((r) => r.falhaTecnica);

  if (rejeicoes.length > 0) {
    return {
      status: "rejeitado",
      aprovado: false,
      motivos: rejeicoes.flatMap((r) => r.motivos),
      regras,
    };
  }
  if (falhas.length > 0) {
    return {
      status: "em_analise",
      aprovado: false,
      motivos: falhas.flatMap((r) => r.motivos),
      regras,
    };
  }
  return { status: "aprovado", aprovado: true, motivos: [], regras };
}
