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
  /**
   * Exceção de TESTE, somente dev (proprietario_config.moderacao_teste_aprova).
   * Quando true, a checagem de fotos é pulada. Demais regras seguem.
   */
  moderacaoTesteAprova: boolean;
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

// Textos mostrados ao proprietário: orientação, sem jargão técnico.
const MSG_CEP_INCOMPLETO = "CEP incompleto. Informe os 8 dígitos do CEP";
const MSG_CEP_NAO_CONFIRMADO =
  "Não conseguimos confirmar o CEP. Confira o endereço e tente de novo";
const MSG_PRECO_FORA_FAIXA =
  "O preço está fora da faixa usual para este tipo de imóvel na sua região. Revise o valor e envie de novo";
const MSG_ANALISE_INDISPONIVEL =
  "Não foi possível concluir a análise automática do anúncio agora. Ele será verificado de novo";

/**
 * Traduz motivos já gravados em versões antigas (texto técnico) para a versão
 * mostrada ao dono. Motivos novos já chegam em português de orientação e passam direto.
 */
export function traduzirMotivoParaDono(motivo: string): string {
  const m = motivo.trim();
  if (/Faixa de pre[cç]o n[aã]o configurada|Pre[cç]o fora da faixa esperada/i.test(m)) {
    return MSG_PRECO_FORA_FAIXA;
  }
  if (/Consulta de CEP n[aã]o realizada|Base de CEP indispon[ií]vel/i.test(m)) {
    return MSG_CEP_NAO_CONFIRMADO;
  }
  if (/CEP inv[aá]lido/i.test(m)) return MSG_CEP_INCOMPLETO;
  if (/CEP inexistente/i.test(m)) return "Não encontramos este CEP. Confira o endereço";
  if (/An[uú]ncio recebeu \d+ den[uú]ncia/i.test(m)) {
    return "O anúncio recebeu denúncias e precisa de revisão da imob365";
  }
  if (/An[aá]lise autom[aá]tica indispon[ií]vel/i.test(m)) return MSG_ANALISE_INDISPONIVEL;
  if (/Contato na descri[cç][aã]o/i.test(m)) {
    return "A descrição contém contato (telefone, e-mail, link ou app de mensagem). Retire esses dados: o contato é feito pela imob365";
  }
  return m;
}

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
    motivos.push("Informe um título com pelo menos 5 caracteres");
  }
  if (!temTexto(a.descricao) || (a.descricao ?? "").trim().length < 30) {
    motivos.push("Escreva uma descrição com pelo menos 30 caracteres");
  }
  if (!temTexto(a.tipo)) motivos.push("Escolha o tipo do imóvel");
  if (!FINALIDADES_ACEITAS.includes(a.finalidade ?? "")) {
    motivos.push("Escolha se o imóvel é para venda ou aluguel");
  }
  if (a.preco == null || !Number.isFinite(a.preco) || a.preco <= 0) {
    motivos.push("Informe o preço do imóvel");
  }
  if (!temTexto(a.logradouro)) motivos.push("Informe o endereço (rua ou avenida)");
  if (!temTexto(a.numero)) motivos.push("Informe o número do imóvel");
  if (!temTexto(a.bairro)) motivos.push("Informe o bairro");
  if (!temTexto(a.cidade)) motivos.push("Informe a cidade");
  if (!/^[A-Za-z]{2}$/.test(a.uf ?? "")) motivos.push("Informe o estado (UF)");
  if (somenteDigitos(e.proprietario.telefone).length < 10) {
    motivos.push("Informe um telefone com DDD na sua conta");
  }
  return motivos.length ? reprova(...motivos) : OK;
}

/** CEP na base oficial (ViaCEP): formato, genérico, inexistente, cidade/UF coerentes. */
export function regraCep(e: EntradaModeracao): ResultadoRegra {
  const cep8 = somenteDigitos(e.anuncio.cep);
  if (cep8.length !== 8) return reprova(MSG_CEP_INCOMPLETO);
  if (cepGenerico(cep8)) {
    return reprova("Este CEP é genérico (termina em 000). Informe o CEP exato da rua");
  }
  if (!e.cep) return falhaTecnica(MSG_CEP_NAO_CONFIRMADO);
  if (e.cep.status === "indisponivel") return falhaTecnica(MSG_CEP_NAO_CONFIRMADO);
  if (e.cep.status === "inexistente") {
    return reprova("Não encontramos este CEP. Confira o endereço");
  }

  const oficial = e.cep.endereco;
  if (
    temTexto(e.anuncio.cidade) &&
    temTexto(e.anuncio.uf) &&
    (normalizarTexto(oficial.cidade) !== normalizarTexto(e.anuncio.cidade) ||
      normalizarTexto(oficial.uf) !== normalizarTexto(e.anuncio.uf))
  ) {
    return reprova(
      `Este CEP é de ${oficial.cidade}/${oficial.uf}, e não da cidade informada. Confira o endereço`,
    );
  }
  return OK;
}

/** CPF do proprietário: presença do cadastro, DV (quando em claro) e unicidade. */
export function regraCpf(e: EntradaModeracao): ResultadoRegra {
  const motivos: string[] = [];
  if (!e.proprietario.cpfHashCadastrado) {
    motivos.push("Confirme seu CPF na sua conta antes de enviar o anúncio");
  }
  const cpf = e.proprietario.cpfDigitos;
  if (cpf !== undefined && cpf !== null && !cpfDvValido(cpf)) {
    motivos.push("O CPF informado não é válido. Revise seus dados");
  }
  if (e.proprietario.cpfDuplicado) {
    motivos.push("Este CPF já está vinculado a outra conta. Fale com a imob365 pelo chat");
  }
  return motivos.length ? reprova(...motivos) : OK;
}

/** Quantidade mínima de fotos (proprietario_config.min_fotos). */
export function regraFotos(e: EntradaModeracao, minFotos: number): ResultadoRegra {
  if (e.anuncio.fotos < minFotos) {
    return reprova(`Envie pelo menos ${minFotos} fotos do imóvel (você enviou ${e.anuncio.fotos})`);
  }
  return OK;
}

/** Preço dentro da faixa configurada para finalidade, tipo e cidade. */
export function regraPreco(e: EntradaModeracao, faixasPreco: unknown): ResultadoRegra {
  const a = e.anuncio;
  if (a.preco == null || !Number.isFinite(a.preco) || a.preco <= 0) {
    return reprova("Informe um preço válido");
  }
  const faixa = buscarFaixaPreco(faixasPreco, a.finalidade ?? "", a.tipo ?? "", a.cidade, a.uf);
  if (!faixa) {
    return falhaTecnica(MSG_PRECO_FORA_FAIXA);
  }
  if (a.preco < faixa.min || a.preco > faixa.max) {
    return reprova(
      `O preço está fora da faixa usual para este tipo de imóvel na sua região (entre R$ ${faixa.min.toLocaleString("pt-BR")} e R$ ${faixa.max.toLocaleString("pt-BR")}). Revise o valor e envie de novo`,
    );
  }
  return OK;
}

/** Outro anúncio ativo ou em análise com o mesmo endereço (CEP + número + complemento). */
export function regraDuplicidade(e: EntradaModeracao): ResultadoRegra {
  return e.enderecoDuplicado
    ? reprova("Já existe outro anúncio no ar ou em análise para este endereço")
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
    `A descrição contém ${tipos.join(", ")}. Retire esses dados: o contato com interessados é feito pela imob365`,
  );
}

/** Resultado da análise de texto e imagem (Gemini). Indisponível = falha técnica. */
export function regraIa(e: EntradaModeracao): ResultadoRegra {
  const ia = e.ia;
  if (ia.status === "indisponivel") {
    return falhaTecnica(MSG_ANALISE_INDISPONIVEL);
  }
  if (ia.aprovado) return OK;
  return reprova(
    ...(ia.motivos.length
      ? ia.motivos
      : ["O texto ou as fotos não seguem as diretrizes da plataforma. Revise o anúncio"]),
  );
}

/** Denúncias acumuladas no anúncio, contra proprietario_config.denuncias_para_pausar. */
export function regraDenuncias(denuncias: number, limiar: number): ResultadoRegra {
  if (denuncias >= limiar) {
    return reprova(`O anúncio recebeu ${denuncias} denúncia(s) e precisa de revisão da imob365`);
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
    // Exceção de teste (somente dev): pula a checagem de fotos. Ver proprietario_config.
    fotos: config.moderacaoTesteAprova ? OK : regraFotos(e, config.minFotos),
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
