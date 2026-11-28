import { z } from "zod";

// Régua de cobrança por WhatsApp (locação) — regras puras, sem I/O.
// Gravadas em tenant_atendimento_canal_config.config.regua_cobranca (canal
// 'whatsapp'), ao lado das chaves da Evolution API já existentes.

export const FUSO_NEGOCIO = "America/Sao_Paulo";

export const VARIAVEIS_MODELO = [
  "locatario",
  "valor",
  "vencimento",
  "imovel",
  "link_boleto",
] as const;

export const MODELOS_PADRAO = {
  modeloAntes:
    "Olá {locatario}, tudo bem? Lembrete: o pagamento de {valor} referente a {imovel} vence em {vencimento}. Segue o boleto: {link_boleto}",
  modeloNoDia:
    "Olá {locatario}, hoje ({vencimento}) vence o pagamento de {valor} referente a {imovel}. Boleto: {link_boleto}",
  modeloAtraso:
    "Olá {locatario}, identificamos que o pagamento de {valor} referente a {imovel}, com vencimento em {vencimento}, está em atraso. Regularize pelo boleto: {link_boleto}",
} as const;

const modeloSchema = (rotulo: string) =>
  z
    .string()
    .trim()
    .min(1, `Informe o modelo de ${rotulo}`)
    .max(1000, "Modelo muito longo (máx. 1000 caracteres)")
    .refine(
      (texto) => {
        const usadas = Array.from(texto.matchAll(/\{([a-z_]+)\}/g)).map((m) => m[1]);
        return usadas.every((v) => (VARIAVEIS_MODELO as readonly string[]).includes(v));
      },
      {
        message: `Variável desconhecida no modelo. Use apenas: ${VARIAVEIS_MODELO.map((v) => `{${v}}`).join(", ")}`,
      },
    );

export const reguaCobrancaSchema = z.object({
  ativo: z.boolean(),
  // Lembrete N dias antes do vencimento (1 a 30). null = desligado.
  diasAntes: z.number().int().min(1).max(30).nullable(),
  // Aviso no próprio dia do vencimento.
  noDia: z.boolean(),
  // Cobrança em atraso: N dias após o vencimento (lista, até 10 avisos).
  diasAtraso: z
    .array(z.number().int().min(1).max(90))
    .max(10, "Máximo de 10 avisos de atraso")
    .transform((lista) => Array.from(new Set(lista)).sort((a, b) => a - b)),
  modeloAntes: modeloSchema("lembrete"),
  modeloNoDia: modeloSchema("vencimento"),
  modeloAtraso: modeloSchema("atraso"),
});

export type ReguaCobrancaInput = z.input<typeof reguaCobrancaSchema>;
export type ReguaCobranca = z.output<typeof reguaCobrancaSchema>;

/** Formato gravado em config.regua_cobranca (snake_case, como as demais chaves). */
export type ReguaCobrancaConfig = {
  ativo?: boolean | null;
  dias_antes?: number | null;
  no_dia?: boolean | null;
  dias_atraso?: number[] | null;
  modelo_antes?: string | null;
  modelo_no_dia?: string | null;
  modelo_atraso?: string | null;
};

export const REGUA_PADRAO: ReguaCobranca = {
  ativo: false,
  diasAntes: 3,
  noDia: true,
  diasAtraso: [1, 5, 10],
  modeloAntes: MODELOS_PADRAO.modeloAntes,
  modeloNoDia: MODELOS_PADRAO.modeloNoDia,
  modeloAtraso: MODELOS_PADRAO.modeloAtraso,
};

/** Converte a config salva para a forma da UI/validação, preenchendo padrões. */
export function reguaDeConfig(cfg: ReguaCobrancaConfig | null | undefined): ReguaCobranca {
  if (!cfg) return { ...REGUA_PADRAO };
  return {
    ativo: !!cfg.ativo,
    diasAntes: cfg.dias_antes ?? null,
    noDia: cfg.no_dia ?? false,
    diasAtraso: Array.isArray(cfg.dias_atraso) ? cfg.dias_atraso : [],
    modeloAntes: cfg.modelo_antes || MODELOS_PADRAO.modeloAntes,
    modeloNoDia: cfg.modelo_no_dia || MODELOS_PADRAO.modeloNoDia,
    modeloAtraso: cfg.modelo_atraso || MODELOS_PADRAO.modeloAtraso,
  };
}

export function reguaParaConfig(regua: ReguaCobranca): ReguaCobrancaConfig {
  return {
    ativo: regua.ativo,
    dias_antes: regua.diasAntes,
    no_dia: regua.noDia,
    dias_atraso: regua.diasAtraso,
    modelo_antes: regua.modeloAntes,
    modelo_no_dia: regua.modeloNoDia,
    modelo_atraso: regua.modeloAtraso,
  };
}

/** Data (YYYY-MM-DD) "hoje" no fuso do negócio. */
export function hojeISO(agora: Date = new Date()): string {
  return dataISO(agora);
}

/** Data (YYYY-MM-DD) de um instante, no fuso do negócio. */
export function dataISO(instante: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO_NEGOCIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instante);
  const get = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Soma dias a uma data YYYY-MM-DD (aritmética de calendário, sem fuso). */
export function somarDiasISO(dataIso: string, dias: number): string {
  const [ano, mes, dia] = dataIso.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return d.toISOString().slice(0, 10);
}

export function dataBR(dataIso: string): string {
  const [ano, mes, dia] = dataIso.split("-");
  return `${dia}/${mes}/${ano}`;
}

export function valorBRL(valor: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
}

export type VariaveisMensagem = {
  locatario: string;
  valor: number;
  vencimento: string; // YYYY-MM-DD
  imovel: string;
  linkBoleto: string | null;
};

/** Substitui as variáveis do modelo. Variáveis desconhecidas são mantidas como texto. */
export function renderizarMensagem(modelo: string, vars: VariaveisMensagem): string {
  const mapa: Record<string, string> = {
    locatario: vars.locatario,
    valor: valorBRL(vars.valor),
    vencimento: dataBR(vars.vencimento),
    imovel: vars.imovel,
    link_boleto: vars.linkBoleto ?? "",
  };
  return modelo.replace(/\{([a-z_]+)\}/g, (trecho, nome: string) =>
    nome in mapa ? mapa[nome] : trecho,
  );
}

/**
 * Normaliza telefone para envio pela Evolution (somente dígitos, com DDI 55).
 * Retorna null quando não houver número plausível.
 */
export function normalizarTelefoneBR(telefone: string | null | undefined): string | null {
  if (!telefone) return null;
  let digitos = telefone.replace(/\D/g, "");
  if (digitos.startsWith("00")) digitos = digitos.slice(2);
  if (digitos.length === 10 || digitos.length === 11) digitos = `55${digitos}`;
  if (digitos.length < 12 || digitos.length > 13 || !digitos.startsWith("55")) return null;
  return digitos;
}
