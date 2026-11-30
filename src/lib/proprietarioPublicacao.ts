// Publicação do anúncio do proprietário PF (Fase 2).
// Toda escrita passa pelas RPCs SECURITY DEFINER proprietario_* (migração 20261231120000).
// O cliente só envia a lista fechada de campos abaixo; o banco ignora o resto.
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { parseNumeroDigitado } from "@/lib/format";

export const TIPOS_IMOVEL_PROPRIETARIO = [
  "apartamento",
  "casa",
  "casa_condominio",
  "sobrado",
  "cobertura",
  "flat",
  "kitnet",
  "terreno",
  "sitio",
  "chacara",
  "fazenda",
  "comercial_sala",
  "comercial_loja",
  "comercial_galpao",
  "comercial_predio",
  "outro",
] as const;

export const TIPO_LABEL: Record<(typeof TIPOS_IMOVEL_PROPRIETARIO)[number], string> = {
  apartamento: "Apartamento",
  casa: "Casa",
  casa_condominio: "Casa em condomínio",
  sobrado: "Sobrado",
  cobertura: "Cobertura",
  flat: "Flat",
  kitnet: "Kitnet",
  terreno: "Terreno",
  sitio: "Sítio",
  chacara: "Chácara",
  fazenda: "Fazenda",
  comercial_sala: "Sala comercial",
  comercial_loja: "Loja",
  comercial_galpao: "Galpão",
  comercial_predio: "Prédio comercial",
  outro: "Outro",
};

const opcionalNumero = (min: number, max: number, inteiro = false) =>
  z
    .number()
    .min(min, "Valor inválido")
    .max(max, "Valor muito alto")
    .refine((n) => !inteiro || Number.isInteger(n), "Informe um número inteiro")
    .nullable();

// Schema do payload enviado às RPCs (valores já convertidos para número/null).
export const anuncioPayloadSchema = z.object({
  titulo: z
    .string()
    .trim()
    .min(1, "Informe o título do anúncio")
    .max(120, "Máximo de 120 caracteres"),
  descricao: z.string().max(5000, "Máximo de 5000 caracteres").nullable(),
  tipo: z.enum(TIPOS_IMOVEL_PROPRIETARIO),
  finalidade: z.enum(["venda", "aluguel"]),
  preco: z.number({ invalid_type_error: "Informe o preço" }).min(0, "Preço inválido").max(1e12),
  cep: z
    .string()
    .regex(/^\d{5}-?\d{3}$/, "CEP inválido (use 00000-000)")
    .nullable(),
  endereco: z.string().max(200).nullable(),
  numero: z.string().max(20).nullable(),
  complemento: z.string().max(60).nullable(),
  bairro: z.string().max(100).nullable(),
  cidade: z.string().max(100).nullable(),
  uf: z
    .string()
    .regex(/^[A-Za-z]{2}$/, "UF inválida")
    .nullable(),
  quartos: opcionalNumero(0, 100, true),
  banheiros: opcionalNumero(0, 100, true),
  vagas: opcionalNumero(0, 100, true),
  area_util: opcionalNumero(0, 1_000_000),
  area_total: opcionalNumero(0, 1_000_000),
  condominio: opcionalNumero(0, 1e9),
  iptu: opcionalNumero(0, 1e9),
});

export type AnuncioPayload = z.infer<typeof anuncioPayloadSchema>;

// Estado do formulário (campos de texto/número como string, como o input entrega).
export type AnuncioForm = {
  titulo: string;
  descricao: string;
  tipo: AnuncioPayload["tipo"];
  finalidade: AnuncioPayload["finalidade"];
  preco: string;
  cep: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  quartos: string;
  banheiros: string;
  vagas: string;
  area_util: string;
  area_total: string;
  condominio: string;
  iptu: string;
};

export const FORM_VAZIO: AnuncioForm = {
  titulo: "",
  descricao: "",
  tipo: "apartamento",
  finalidade: "venda",
  preco: "",
  cep: "",
  endereco: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
  quartos: "",
  banheiros: "",
  vagas: "",
  area_util: "",
  area_total: "",
  condominio: "",
  iptu: "",
};

const numOuNull = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : Number.NaN;
};

// Campos monetários chegam com máscara brasileira ("1.250.000,00").
const moedaOuNull = (s: string): number | null => {
  if (s.trim() === "") return null;
  return parseNumeroDigitado(s) ?? Number.NaN;
};

export function formParaPayload(
  f: AnuncioForm,
): { ok: true; payload: AnuncioPayload } | { ok: false; erro: string } {
  const preco = moedaOuNull(f.preco);
  const bruto = {
    titulo: f.titulo,
    descricao: f.descricao.trim() === "" ? null : f.descricao,
    tipo: f.tipo,
    finalidade: f.finalidade,
    preco: preco ?? Number.NaN,
    cep: f.cep.trim() === "" ? null : f.cep.trim(),
    endereco: f.endereco.trim() === "" ? null : f.endereco.trim(),
    numero: f.numero.trim() === "" ? null : f.numero.trim(),
    complemento: f.complemento.trim() === "" ? null : f.complemento.trim(),
    bairro: f.bairro.trim() === "" ? null : f.bairro.trim(),
    cidade: f.cidade.trim() === "" ? null : f.cidade.trim(),
    uf: f.uf.trim() === "" ? null : f.uf.trim().toUpperCase(),
    quartos: numOuNull(f.quartos),
    banheiros: numOuNull(f.banheiros),
    vagas: numOuNull(f.vagas),
    area_util: numOuNull(f.area_util),
    area_total: numOuNull(f.area_total),
    condominio: moedaOuNull(f.condominio),
    iptu: moedaOuNull(f.iptu),
  };
  const r = anuncioPayloadSchema.safeParse(bruto);
  if (!r.success) {
    return { ok: false, erro: r.error.issues[0]?.message ?? "Dados inválidos" };
  }
  return { ok: true, payload: r.data };
}

export const STATUS_MODERACAO_LABEL: Record<string, string> = {
  rascunho: "Rascunho",
  em_analise: "Em análise",
  aprovado: "Aprovado",
  rejeitado: "Recusado",
  pausado: "Pausado",
};

// Estado para exibição ao proprietário.
export function situacaoAnuncio(imovel: {
  moderacao_status: string | null;
  publicado: boolean;
  status: string;
}): { label: string; tom: "neutro" | "info" | "ok" | "erro" } {
  if (imovel.status === "inativo") return { label: "Pausado", tom: "neutro" };
  if (imovel.moderacao_status === "aprovado" && imovel.publicado)
    return { label: "Publicado", tom: "ok" };
  if (imovel.moderacao_status === "em_analise") return { label: "Em análise", tom: "info" };
  if (imovel.moderacao_status === "rejeitado") return { label: "Recusado", tom: "erro" };
  return { label: "Rascunho", tom: "neutro" };
}

// Chamadas às RPCs com a sessão do próprio usuário (o banco confere dono e perfil).
export async function salvarRascunhoAnuncio(
  id: string | null,
  payload: AnuncioPayload,
): Promise<string> {
  const { data, error } = await supabase.rpc("proprietario_salvar_rascunho", {
    p_imovel_id: id ?? undefined,
    p_dados: payload,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function registrarAceiteImovel(imovelId: string): Promise<string> {
  const { data, error } = await supabase.rpc("proprietario_registrar_aceite_imovel", {
    p_imovel_id: imovelId,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function enviarParaAnalise(imovelId: string, aceiteVersaoId: string): Promise<void> {
  const { error } = await supabase.rpc("proprietario_enviar_para_analise", {
    p_imovel_id: imovelId,
    p_aceite_imovel_versao_id: aceiteVersaoId,
  });
  if (error) throw new Error(error.message);
}

export async function pausarAnuncio(imovelId: string): Promise<void> {
  const { error } = await supabase.rpc("proprietario_pausar", { p_imovel_id: imovelId });
  if (error) throw new Error(error.message);
}

// Mensagem exibida ao proprietário para qualquer erro de publicação/RPC.
// Nunca mostra o texto cru do banco: conhecidos viram orientação em pt-BR,
// desconhecidos caem na mensagem genérica.
const MSG_GENERICA = "Não foi possível concluir agora. Tente novamente em instantes.";

const TRADUCOES_ERRO_ANUNCIO: Array<[RegExp, string]> = [
  [
    /sess[aã]o inv[aá]lida|autentica[cç][aã]o obrigat[oó]ria|jwt expired/i,
    "Sua sessão expirou. Entre novamente para continuar.",
  ],
  [/confirme seu e-?mail/i, "Confirme seu e-mail antes de continuar."],
  [/cpf inv[aá]lido/i, "CPF inválido. Confira o número informado."],
  [/telefone inv[aá]lido/i, "Telefone inválido. Informe DDD e número."],
  [
    /cpf j[aá] est[aá] cadastrado|outro cpf cadastrado|vinculado a outra conta/i,
    "Este CPF já está vinculado a outra conta. Fale com a imob365 pelo chat.",
  ],
  [/aceite .*termos/i, "Aceite os Termos do Proprietário para continuar."],
  [/cep inv[aá]lido/i, "CEP inválido. Informe os 8 dígitos do CEP."],
  [
    /an[uú]ncio em an[aá]lise n[aã]o pode ser editado/i,
    "O anúncio está em análise e não pode ser alterado agora. Aguarde o resultado.",
  ],
  [
    /somente rascunho pode ser enviado/i,
    "Este anúncio já foi enviado. Atualize a página para ver a situação atual.",
  ],
  [
    /limite de \d+ fotos|limite de 20 fotos/i,
    "Este imóvel já tem o máximo de fotos. Remova alguma antes de adicionar outra.",
  ],
  [
    /limite de rascunhos/i,
    "Você já tem o número máximo de rascunhos. Envie um deles para análise antes de criar outro.",
  ],
  [/descri[cç][aã]o muito longa/i, "A descrição passou do limite de 5000 caracteres."],
  [/t[ií]tulo obrigat[oó]rio/i, "Informe um título para o anúncio (até 120 caracteres)."],
  [
    /im[oó]vel n[aã]o encontrado|an[uú]ncio n[aã]o encontrado/i,
    "Não encontramos este anúncio. Atualize a página e tente de novo.",
  ],
  [
    /acesso restrito a proprietario/i,
    "Sua conta ainda não pode anunciar. Confirme seu e-mail e conclua o cadastro e tente de novo.",
  ],
  [
    /permission denied|row-level security|sem permiss[aã]o|n[aã]o foi poss[ií]vel excluir/i,
    "Você não tem permissão para fazer isso.",
  ],
];

const LIMITE_ANUNCIOS =
  /limite de imoveis (?:em analise ou publicados|publicados do proprietario) atingido \((\d+) de \d+\)/i;

/** Converte um erro de RPC/Supabase na mensagem exibida ao proprietário. */
export function mensagemErroAnuncio(erro: unknown): string {
  const texto = (
    erro instanceof Error ? erro.message : typeof erro === "string" ? erro : ""
  ).trim();
  if (!texto) return MSG_GENERICA;

  const limite = texto.match(LIMITE_ANUNCIOS);
  if (limite) {
    const n = Number(limite[1]);
    return `Você já tem ${n} ${n === 1 ? "anúncio" : "anúncios"} no ar. Despublique um para publicar outro.`;
  }

  for (const [padrao, msg] of TRADUCOES_ERRO_ANUNCIO) {
    if (padrao.test(texto)) return msg;
  }
  return MSG_GENERICA;
}
