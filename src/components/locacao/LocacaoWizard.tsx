import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { ChevronLeft, ChevronRight, Check, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { gerarContratoLocacao } from "@/lib/locacaoContrato.functions";
import { criarImovelELocacao } from "@/lib/locacaoCriacao.functions";
import { MSG_EDICAO_IMOVEL_NOVO_BLOQUEADO, podeCadastrarImovelNovo } from "@/lib/locacaoImovelModo";
import type { Lacuna } from "@/lib/locacaoContrato";
import { regerarBoletosLocacao } from "@/lib/cobranca-locacao.functions";
import {
  exigeConfirmacao,
  planejarRecalculo,
  quantidadeComBoleto,
  type ItemRecalculo,
  type ParcelaParaRecalculo,
} from "@/lib/locacaoParcelasRecalculo";
import { RecalculoParcelasDialog } from "@/components/locacao/RecalculoParcelasDialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { isValidCPF, slugify, TIPO_LABEL } from "@/lib/format";
import { erroCpfProprietario } from "@/lib/proprietarioCpfContrato";
import { consultarCreditoLocatario, type ConsultaCreditoView } from "@/lib/credito.functions";
import { LeituraDocumentoIdentidade } from "@/components/locacao/LeituraDocumentoIdentidade";
import { type ContratoParaOcupacao, idsImoveisOcupados } from "@/lib/locacaoDisponibilidade";
import {
  calcularCobranca,
  encargosIncluidosDoContrato,
  flagsEncargos,
  type EncargoItem,
  type EncargosNaCobranca,
} from "@/lib/locacaoEncargos";
import { valorMensalCobrado } from "@/lib/locacaoValores";
import { sugestoesDoTipo } from "@/lib/checklistContratos";

// Colunas que ainda não estão em types.ts (a migração é aplicada pelo dono em
// separado). Estende o Insert/Update gerados; o cast restrito fica só nos pontos de gravação.
type ContratoInsertGerado = Database["public"]["Tables"]["contratos"]["Insert"];
type ContratoUpdateGerado = Database["public"]["Tables"]["contratos"]["Update"];
type ContratoParteInsert = Database["public"]["Tables"]["contrato_partes"]["Insert"];
type ContratoParteUpdate = Database["public"]["Tables"]["contrato_partes"]["Update"];
type ContratoLinha = Database["public"]["Tables"]["contratos"]["Row"];
type ParteLinha = Database["public"]["Tables"]["contrato_partes"]["Row"];

export type TaxaAdicional = { descricao: string; valor: number };

export type ContratoInsertLocacao = ContratoInsertGerado & {
  taxa_administracao_percentual?: number | null;
  indice_reajuste?: string;
  taxas_adicionais?: TaxaAdicional[];
  comissao_primeiro_aluguel_retida?: boolean;
};
export type ContratoUpdateLocacao = ContratoUpdateGerado & {
  taxa_administracao_percentual?: number | null;
  indice_reajuste?: string;
  taxas_adicionais?: TaxaAdicional[];
  comissao_primeiro_aluguel_retida?: boolean;
};

// data_nascimento e creci: colunas da migração do PR #432.
// Endereço estruturado e chave_pix: colunas da migração de locação (ainda não em types.ts).
export type ParteInsertCompleta = ContratoParteInsert & {
  data_nascimento?: string | null;
  creci?: string | null;
  chave_pix?: string | null;
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
};
type ParteDados = Omit<ParteInsertCompleta, "tenant_id" | "contrato_id" | "papel">;

// Linha de locacao_garantias usada pelo wizard (uma garantia "principal" por locação).
type GarantiaLinha = Database["public"]["Tables"]["locacao_garantias"]["Row"];
type GarantiaVinculada = { id: string; tipo: string };

const INDICES_REAJUSTE = ["IPCA", "IGP-M", "INPC"] as const;
type IndiceReajuste = (typeof INDICES_REAJUSTE)[number];

const ESTADOS_CIVIS = [
  "solteiro(a)",
  "casado(a)",
  "divorciado(a)",
  "viúvo(a)",
  "união estável",
] as const;

const TIPOS_IMOVEL = [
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

const NACIONALIDADE_PADRAO = "brasileiro(a)";
const LIMITE_VALOR = 100_000_000;
const MAX_TAXAS = 20;

const STEPS = ["Imóvel", "Partes", "Valores", "Resumo"] as const;

// ---------- Valores monetários (formato brasileiro) ----------
// Enquanto se digita: "1500" mostra 1.500 e "1500,5" mostra 1.500,5 (valor 1500.5).
// Ao sair do campo completa os centavos: 1.500,00 e 1.500,50.
// "." é aceito como decimal só quando vier logo antes de 1 ou 2 dígitos no fim
// (ex.: "1500.50"); em "1.500" é separador de milhar.

function normalizarDigitacaoMoeda(raw: string): string {
  let s = raw.replace(/[^\d.,]/g, "");
  if (!s.includes(",")) {
    const m = s.match(/\.(\d{0,2})$/);
    if (m && m.index !== undefined) s = `${s.slice(0, m.index)},${m[1]}`;
  }
  const temVirgula = s.includes(",");
  const [parteInt = "", ...resto] = s.split(",");
  const inteiro = parteInt.replace(/\./g, "").replace(/^0+(?=\d)/, "");
  const decimal = resto.join("").replace(/[.,]/g, "").slice(0, 2);
  const inteiroFormatado = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (!temVirgula) return inteiroFormatado;
  return `${inteiroFormatado || "0"},${decimal}`;
}

// Converte o texto digitado em número. Vazio vira undefined.
function parseMoedaInput(texto: string): number | undefined {
  const t = texto.trim();
  if (t === "") return undefined;
  const [inteiro = "", decimal = ""] = t.split(",");
  const n = Number(`${inteiro.replace(/\./g, "") || "0"}.${decimal || "0"}`);
  return Number.isFinite(n) ? n : undefined;
}

function formatMoedaInput(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Ao sair do campo: completa os centavos (1500 vira 1.500,00) ou vazio se não houver valor.
function completarMoeda(texto: string): string {
  const n = parseMoedaInput(texto);
  return n === undefined ? "" : formatMoedaInput(n);
}

function CampoMoeda({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        R$
      </span>
      <Input
        inputMode="decimal"
        className="pl-9"
        placeholder={placeholder ?? "0,00"}
        value={value}
        onChange={(e) => onChange(normalizarDigitacaoMoeda(e.target.value))}
        onBlur={() => onChange(completarMoeda(value))}
      />
    </div>
  );
}

// ---------- Validação (Zod) ----------

function isValidCNPJ(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (tamanho: number) => {
    const pesos =
      tamanho === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

function hojeISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const documentoSchema = z
  .string()
  .trim()
  .refine((v) => {
    const d = v.replace(/\D/g, "");
    return d.length === 11 ? isValidCPF(d) : d.length === 14 ? isValidCNPJ(d) : false;
  }, "Informe um CPF ou CNPJ válido");

const dataNascimentoSchema = z
  .string()
  .refine(
    (v) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v < hojeISO()),
    "A data de nascimento deve ser anterior a hoje",
  );

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Chave PIX: e-mail, CPF, CNPJ, telefone, chave aleatória (UUID) ou texto curto (até 77 caracteres).
// Só rejeita formatos claramente inválidos; devolve a mensagem de erro ou null.
function erroChavePix(v: string): string | null {
  if (v === "") return null;
  if (v.length > 77) return "A chave PIX tem no máximo 77 caracteres";
  if (v.includes("@")) return EMAIL_RE.test(v) ? null : "E-mail da chave PIX inválido";
  if (UUID_RE.test(v)) return null;
  if (/^\+?[\d\s().\-/]+$/.test(v)) {
    const d = v.replace(/\D/g, "");
    if (d.length === 11) {
      // CPF válido ou celular (3º dígito 9 após o DDD).
      return isValidCPF(d) || /^\d{2}9\d{8}$/.test(d) ? null : "CPF da chave PIX inválido";
    }
    if (d.length === 14) return isValidCNPJ(d) ? null : "CNPJ da chave PIX inválido";
    if (d.length === 10 || ((d.length === 12 || d.length === 13) && d.startsWith("55"))) {
      return null;
    }
    return "Telefone da chave PIX inválido";
  }
  return null; // texto curto (chave aleatória ou outro formato)
}

const chavePixSchema = z
  .string()
  .trim()
  .superRefine((v, ctx) => {
    const erro = erroChavePix(v);
    if (erro) ctx.addIssue({ code: z.ZodIssueCode.custom, message: erro });
  });

const cepSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{5}-?\d{3}$/.test(v), "CEP com 8 dígitos");

const ufSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || /^[A-Za-z]{2}$/.test(v), "UF com 2 letras");

const documentoOpcionalSchema = z
  .string()
  .trim()
  .refine((v) => {
    const d = v.replace(/\D/g, "");
    return v === "" || (d.length === 11 && isValidCPF(d));
  }, "CPF do cônjuge inválido");

const emailOpcionalSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || EMAIL_RE.test(v), "E-mail inválido")
  .refine((v) => v.length <= 200, "E-mail muito longo");

// Estado civil que exige os dados do cônjuge (seção própria no formulário).
function requerConjuge(estadoCivil: string): boolean {
  return estadoCivil === "casado(a)" || estadoCivil === "união estável";
}

const parteBaseSchema = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo").max(200),
  nacionalidade: z.string().trim().max(60),
  estado_civil: z
    .string()
    .refine(
      (v) => v === "" || (ESTADOS_CIVIS as readonly string[]).includes(v),
      "Estado civil inválido",
    ),
  profissao: z.string().trim().max(120),
  documento: documentoSchema,
  rg: z.string().trim().max(30),
  rg_orgao: z.string().trim().max(30),
  data_nascimento: dataNascimentoSchema,
  email: z.string().trim().email("E-mail inválido").max(200),
  telefone: z.string().trim().min(8, "Informe o telefone").max(30),
  chave_pix: chavePixSchema,
  cep: cepSchema,
  logradouro: z.string().trim().max(200),
  numero: z.string().trim().max(20),
  complemento: z.string().trim().max(100),
  bairro: z.string().trim().max(100),
  cidade: z.string().trim().max(100),
  uf: ufSchema,
  conjuge_nome: z.string().trim().max(200),
  conjuge_documento: documentoOpcionalSchema,
  conjuge_rg: z.string().trim().max(30),
  conjuge_data_nascimento: dataNascimentoSchema,
  conjuge_profissao: z.string().trim().max(120),
  conjuge_email: emailOpcionalSchema,
  conjuge_telefone: z.string().trim().max(30),
});

// Regras que dependem do estado civil: cônjuge obrigatório com nome completo.
function validarConjuge(
  v: { estado_civil: string; conjuge_nome: string },
  ctx: z.RefinementCtx,
  prefixo: string[] = [],
) {
  if (!requerConjuge(v.estado_civil)) return;
  if (v.conjuge_nome.length < 3) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...prefixo, "conjuge_nome"],
      message: "Informe o nome completo do cônjuge",
    });
  }
}

const procuradorSchema = z.object({
  nome: z.string().trim().max(200),
  documento: z.string().trim(),
  rg: z.string().trim().max(30),
  rg_orgao: z.string().trim().max(30),
  creci: z.string().trim().max(30),
});

const locadorSchema = parteBaseSchema
  .extend({ representado: z.boolean(), procurador: procuradorSchema })
  .superRefine((v, ctx) => {
    // Chave PIX do locador é obrigatória: é para onde vai o repasse dos aluguéis.
    if (v.chave_pix === "") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["chave_pix"],
        message: "Informe a chave PIX do locador para o repasse",
      });
    }
    validarConjuge(v, ctx);
    if (!v.representado) return;
    if (v.procurador.nome.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["procurador", "nome"],
        message: "Informe o nome completo do procurador",
      });
    }
    if (!isValidCPF(v.procurador.documento)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["procurador", "documento"],
        message: "Informe um CPF válido para o procurador",
      });
    }
    if (v.procurador.creci.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["procurador", "creci"],
        message: "Informe o CRECI do procurador",
      });
    }
  });

const locatarioSchema = parteBaseSchema.superRefine((v, ctx) => validarConjuge(v, ctx));

// Cadastro de garantia locatícia (uma garantia principal por locação).
const TIPOS_GARANTIA = [
  { value: "caucao", label: "Caução" },
  { value: "fiador", label: "Fiador" },
  { value: "seguro_fianca", label: "Seguro fiança" },
  { value: "titulo_capitalizacao", label: "Título de capitalização" },
  { value: "seguro_incendio", label: "Seguro incêndio" },
  { value: "nenhuma", label: "Nenhuma" },
] as const;

const garantiaSchema = z
  .object({
    tipo: z.enum([
      "caucao",
      "fiador",
      "seguro_fianca",
      "titulo_capitalizacao",
      "seguro_incendio",
      "nenhuma",
    ]),
    seguradora: z.string().trim().max(120),
    apolice: z.string().trim().max(60),
    vigencia_inicio: z.string(),
    vigencia_fim: z.string(),
    fiador_nome: z.string().trim().max(200),
    fiador_documento: z.string().trim().max(30),
    fiador_telefone: z.string().trim().max(30),
  })
  .superRefine((g, ctx) => {
    if (g.tipo === "fiador") {
      if (g.fiador_nome.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fiador_nome"],
          message: "Informe o nome do fiador",
        });
      }
      if (!documentoSchema.safeParse(g.fiador_documento).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fiador_documento"],
          message: "Informe o CPF ou CNPJ do fiador",
        });
      }
      if (g.fiador_telefone.length < 8) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fiador_telefone"],
          message: "Informe o telefone do fiador",
        });
      }
    }
    if (g.tipo !== "seguro_incendio") return;
    if (g.seguradora.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["seguradora"],
        message: "Informe a seguradora",
      });
    }
    if (g.apolice.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["apolice"],
        message: "Informe o número da apólice",
      });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g.vigencia_fim)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vigencia_fim"],
        message: "Informe o fim da vigência",
      });
    } else if (g.vigencia_inicio && g.vigencia_fim < g.vigencia_inicio) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vigencia_fim"],
        message: "O fim da vigência deve ser depois do início",
      });
    }
  });

const numeroOpcionalSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{1,2}$/.test(v), "Informe um número inteiro");

const novoImovelSchema = z.object({
  tipo: z.enum(TIPOS_IMOVEL, { errorMap: () => ({ message: "Selecione o tipo do imóvel" }) }),
  logradouro: z.string().trim().min(3, "Informe o logradouro").max(200),
  numero: z.string().trim().min(1, "Informe o número").max(20),
  complemento: z.string().trim().max(100),
  bairro: z.string().trim().min(2, "Informe o bairro").max(100),
  cidade: z.string().trim().min(2, "Informe a cidade").max(100),
  uf: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "UF com 2 letras"),
  cep: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{5}-?\d{3}$/.test(v), "CEP inválido"),
  quartos: numeroOpcionalSchema,
  banheiros: numeroOpcionalSchema,
  sala: z.boolean(),
  cozinha: z.boolean(),
  quintal: z.boolean(),
  area_servico: z.boolean(),
  outras: z.string().trim().max(300),
});

const stepImovelSchema = z.discriminatedUnion("modo", [
  z.object({ modo: z.literal("existente"), imovel_id: z.string().uuid("Selecione um imóvel") }),
  z.object({ modo: z.literal("novo"), novo_imovel: novoImovelSchema }),
]);

const stepPartesSchema = z.object({
  locador: locadorSchema,
  locatario: locatarioSchema,
});

const valorMoedaOpcionalSchema = z
  .number({ invalid_type_error: "Valor inválido" })
  .min(0, "O valor não pode ser negativo")
  .max(LIMITE_VALOR, "Valor acima do limite")
  .optional();

const taxaAdicionalSchema = z.object({
  descricao: z
    .string()
    .min(2, "Informe a descrição da taxa")
    .max(100, "Descrição com no máximo 100 caracteres"),
  valor: z
    .number({
      required_error: "Informe o valor da taxa",
      invalid_type_error: "Informe o valor da taxa",
    })
    .positive("O valor da taxa deve ser maior que zero")
    .max(LIMITE_VALOR, "Valor acima do limite"),
  incluir_na_cobranca: z.boolean().optional(),
});

const encargosNaCobrancaSchema = z
  .object({
    valor_iptu: z.boolean().optional(),
    valor_condominio: z.boolean().optional(),
    valor_seguro: z.boolean().optional(),
  })
  .optional();

const stepValoresSchema = z
  .object({
    aluguel: z
      .number({
        required_error: "Informe o valor do aluguel",
        invalid_type_error: "Informe o valor do aluguel",
      })
      .positive("O aluguel deve ser maior que zero")
      .max(LIMITE_VALOR, "Valor acima do limite"),
    valor_iptu: valorMoedaOpcionalSchema,
    valor_condominio: valorMoedaOpcionalSchema,
    valor_seguro: valorMoedaOpcionalSchema,
    taxas: z.array(taxaAdicionalSchema).max(MAX_TAXAS, `Máximo de ${MAX_TAXAS} taxas`),
    encargos_na_cobranca: encargosNaCobrancaSchema,
    deduzir_encargos_locador: z.boolean().optional(),
    dia_vencimento: z
      .number({ invalid_type_error: "Informe o dia de vencimento" })
      .int()
      .min(1, "Dia de vencimento entre 1 e 28")
      .max(28, "Dia de vencimento entre 1 e 28"),
    data_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de início"),
    prazo_meses: z
      .number({ invalid_type_error: "Informe o prazo em meses" })
      .int()
      .min(1, "Prazo mínimo de 1 mês")
      .max(360, "Prazo máximo de 360 meses"),
    renovacao_automatica: z.boolean(),
    taxa_administracao_percentual: z
      .number({ invalid_type_error: "Taxa inválida" })
      .min(0, "A taxa não pode ser negativa")
      .max(100, "A taxa não pode passar de 100%")
      .optional(),
    indice_reajuste: z.enum(INDICES_REAJUSTE),
    observacoes: z.string().trim().max(2000, "Máximo de 2000 caracteres").optional(),
    comissao_retida: z.boolean(),
    comissao_percentual: z
      .number({ invalid_type_error: "Informe a comissão em %" })
      .min(0, "A comissão não pode ser negativa")
      .max(100, "A comissão não pode passar de 100%")
      .optional(),
    garantia: garantiaSchema,
  })
  .superRefine((v, ctx) => {
    if (v.comissao_retida && v.comissao_percentual === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["comissao_percentual"],
        message: "Informe a comissão em % da primeira locação",
      });
    }
  });

const schemasPorEtapa = [stepImovelSchema, stepPartesSchema, stepValoresSchema] as const;

// ---------- Estado do formulário ----------

type ParteBaseForm = {
  nome: string;
  nacionalidade: string;
  estado_civil: string;
  profissao: string;
  documento: string;
  rg: string;
  rg_orgao: string;
  data_nascimento: string;
  email: string;
  telefone: string;
  chave_pix: string;
  // Endereço estruturado (o texto composto vai para a coluna endereco).
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  // Cônjuge: seção visível só para casado(a) ou união estável.
  conjuge_nome: string;
  conjuge_documento: string;
  conjuge_rg: string;
  conjuge_data_nascimento: string;
  conjuge_profissao: string;
  conjuge_email: string;
  conjuge_telefone: string;
};

type ProcuradorForm = {
  nome: string;
  documento: string;
  rg: string;
  rg_orgao: string;
  creci: string;
};

type LocadorForm = ParteBaseForm & { representado: boolean; procurador: ProcuradorForm };

type LocatarioForm = ParteBaseForm;

type GarantiaForm = {
  tipo: string;
  seguradora: string;
  apolice: string;
  vigencia_inicio: string;
  vigencia_fim: string;
  fiador_nome: string;
  fiador_documento: string;
  fiador_telefone: string;
};

type NovoImovelForm = {
  tipo: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
  quartos: string;
  banheiros: string;
  sala: boolean;
  cozinha: boolean;
  quintal: boolean;
  area_servico: boolean;
  outras: string;
};

// Valores monetários ficam como texto digitado ("1.500,50"); viram número só ao validar/salvar.
// incluir: o encargo entra na cobrança mensal do aluguel (checkbox "Incluir na cobrança do aluguel").
type TaxaForm = { id: string; descricao: string; valor: string; incluir: boolean };

type LocacaoForm = {
  imovel_modo: "existente" | "novo";
  imovel_id: string;
  novo_imovel: NovoImovelForm;
  locador: LocadorForm;
  locatario: LocatarioForm;
  aluguel: string;
  valor_iptu: string;
  valor_condominio: string;
  valor_seguro: string;
  // Flags dos encargos fixos (IPTU, condomínio, seguro) incluídos na cobrança.
  encargos_na_cobranca: { valor_iptu: boolean; valor_condominio: boolean; valor_seguro: boolean };
  // Opcional, padrão desligado: deduz os encargos incluídos do valor recebido pelo locador.
  deduzir_encargos_locador: boolean;
  taxas: TaxaForm[];
  dia_vencimento: string;
  data_inicio: string;
  prazo_meses: string;
  renovacao_automatica: boolean;
  taxa_administracao_percentual: string;
  indice_reajuste: IndiceReajuste;
  observacoes: string;
  comissao_retida: boolean;
  comissao_percentual: string;
  garantia: GarantiaForm;
};

// Ids já gravados (modo edição). Ausente = ainda não existe no banco.
type IdsPartes = {
  locador?: string;
  procurador?: string;
  locatario?: string;
  garantia?: GarantiaVinculada;
};

const parteBaseVazia = (): ParteBaseForm => ({
  nome: "",
  nacionalidade: NACIONALIDADE_PADRAO,
  estado_civil: "",
  profissao: "",
  documento: "",
  rg: "",
  rg_orgao: "",
  data_nascimento: "",
  email: "",
  telefone: "",
  chave_pix: "",
  cep: "",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
  conjuge_nome: "",
  conjuge_documento: "",
  conjuge_rg: "",
  conjuge_data_nascimento: "",
  conjuge_profissao: "",
  conjuge_email: "",
  conjuge_telefone: "",
});

const garantiaVazia = (): GarantiaForm => ({
  tipo: "nenhuma",
  seguradora: "",
  apolice: "",
  vigencia_inicio: "",
  vigencia_fim: "",
  fiador_nome: "",
  fiador_documento: "",
  fiador_telefone: "",
});

const procuradorVazio = (): ProcuradorForm => ({
  nome: "",
  documento: "",
  rg: "",
  rg_orgao: "",
  creci: "",
});

const novoImovelVazio = (): NovoImovelForm => ({
  tipo: "casa",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "",
  cep: "",
  quartos: "",
  banheiros: "",
  sala: false,
  cozinha: false,
  quintal: false,
  area_servico: false,
  outras: "",
});

let sequenciaTaxa = 0;
function novaTaxaVazia(): TaxaForm {
  sequenciaTaxa += 1;
  return { id: `taxa-${sequenciaTaxa}`, descricao: "", valor: "", incluir: false };
}

function estadoInicial(): LocacaoForm {
  return {
    imovel_modo: "existente",
    imovel_id: "",
    novo_imovel: novoImovelVazio(),
    locador: { ...parteBaseVazia(), representado: false, procurador: procuradorVazio() },
    locatario: parteBaseVazia(),
    aluguel: "",
    valor_iptu: "",
    valor_condominio: "",
    valor_seguro: "",
    encargos_na_cobranca: { valor_iptu: false, valor_condominio: false, valor_seguro: false },
    deduzir_encargos_locador: false,
    taxas: [],
    dia_vencimento: "10",
    data_inicio: hojeISO(),
    prazo_meses: "30",
    renovacao_automatica: true,
    taxa_administracao_percentual: "",
    indice_reajuste: "IPCA",
    observacoes: "",
    comissao_retida: false,
    comissao_percentual: "",
    garantia: garantiaVazia(),
  };
}

// Percentual digitado ("10" ou "7,5") vira número; vazio vira undefined.
function parsePercentual(texto: string): number | undefined {
  const t = texto.trim();
  if (t === "") return undefined;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

// Cônjuge só é validado/gravado quando o estado civil exige; senão zera os dados
// (o nome é mantido para não apagar dado antigo gravado sem o estado civil preenchido).
function entradaParte<T extends ParteBaseForm>(p: T): T {
  if (requerConjuge(p.estado_civil)) return p;
  return {
    ...p,
    conjuge_documento: "",
    conjuge_rg: "",
    conjuge_data_nascimento: "",
    conjuge_profissao: "",
    conjuge_email: "",
    conjuge_telefone: "",
  };
}

// Só taxas com alguma informação entram na validação e no total.
function taxasPreenchidas(f: LocacaoForm): TaxaForm[] {
  return f.taxas.filter((t) => t.descricao.trim() !== "" || t.valor.trim() !== "");
}

// Converte o estado de texto em valores tipados para validação.
function paraEntrada(f: LocacaoForm) {
  const taxa = f.taxa_administracao_percentual.trim();
  return {
    modo: f.imovel_modo,
    imovel_id: f.imovel_id,
    novo_imovel: f.novo_imovel,
    locador: entradaParte(f.locador),
    locatario: entradaParte(f.locatario),
    aluguel: parseMoedaInput(f.aluguel),
    valor_iptu: parseMoedaInput(f.valor_iptu),
    valor_condominio: parseMoedaInput(f.valor_condominio),
    valor_seguro: parseMoedaInput(f.valor_seguro),
    taxas: taxasPreenchidas(f).map((t) => ({
      descricao: t.descricao.trim(),
      valor: parseMoedaInput(t.valor),
      incluir_na_cobranca: t.incluir,
    })),
    encargos_na_cobranca: f.encargos_na_cobranca,
    deduzir_encargos_locador: f.deduzir_encargos_locador,
    dia_vencimento: Number(f.dia_vencimento),
    data_inicio: f.data_inicio,
    prazo_meses: Number(f.prazo_meses),
    renovacao_automatica: f.renovacao_automatica,
    taxa_administracao_percentual: taxa === "" ? undefined : Number(taxa.replace(",", ".")),
    indice_reajuste: f.indice_reajuste,
    observacoes: f.observacoes,
    comissao_retida: f.comissao_retida,
    comissao_percentual: f.comissao_retida ? parsePercentual(f.comissao_percentual) : undefined,
    garantia: f.garantia,
  };
}

// Comissão do primeiro aluguel: só existe quando a imobiliária reteve a comissão direto do aluguel.
function comissaoDe(aluguel: number, retida: boolean, percentual: number | undefined) {
  if (!retida || percentual === undefined) {
    return {
      comissao_primeiro_aluguel_retida: false,
      comissao_percentual: null,
      comissao_valor: null,
    };
  }
  const valor = Math.round(((aluguel * percentual) / 100) * 100) / 100;
  return {
    comissao_primeiro_aluguel_retida: true,
    comissao_percentual: percentual,
    comissao_valor: valor,
  };
}

// Endereço composto em texto (coluna endereco, mantida para compatibilidade).
function enderecoComposto(p: ParteBaseForm): string | null {
  const cidadeUf = [p.cidade.trim(), p.uf.trim().toUpperCase()].filter(Boolean).join("/");
  const partes = [
    [p.logradouro.trim(), p.numero.trim()].filter(Boolean).join(", "),
    p.complemento.trim(),
    p.bairro.trim(),
    cidadeUf,
    p.cep.trim() ? `CEP ${p.cep.trim()}` : "",
  ].filter(Boolean);
  return partes.join(" - ") || null;
}

// Vencimentos das parcelas: o dia de vencimento a partir de data_inicio
// (primeira ocorrência do dia em/após o início). Dia máximo 28, então sempre existe no mês.
function vencimentosParcelas(inicio: string, dia: number, total: number): string[] {
  const [y, m, d] = inicio.split("-").map(Number);
  const primeiroMes = d <= dia ? 0 : 1;
  const datas: string[] = [];
  for (let i = 0; i < total; i++) {
    const dt = new Date(y, m - 1 + primeiroMes + i, dia);
    datas.push(
      `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`,
    );
  }
  return datas;
}

// Encargos do contrato a partir de valores já tipados (formulário validado ou estado em edição).
// Única fonte para "quais encargos entram na cobrança": usada no cálculo das parcelas e no Resumo.
type EntradaEncargos = {
  valor_iptu?: number | null;
  valor_condominio?: number | null;
  valor_seguro?: number | null;
  taxas?: { descricao: string; valor: number; incluir_na_cobranca?: boolean }[];
  encargos_na_cobranca?: EncargosNaCobranca;
};

function encargosIncluidosDe(e: EntradaEncargos): EncargoItem[] {
  return encargosIncluidosDoContrato({
    valor_iptu: e.valor_iptu ?? null,
    valor_condominio: e.valor_condominio ?? null,
    valor_seguro: e.valor_seguro ?? null,
    taxas_adicionais: (e.taxas ?? []).map((t) => ({
      descricao: t.descricao,
      valor: t.valor,
      incluir_na_cobranca: t.incluir_na_cobranca === true,
    })),
    encargos_na_cobranca: e.encargos_na_cobranca ?? {},
  });
}

// Totais mensais exibidos no Resumo. Aluguel + encargos marcados = cobrança mensal.
// Os encargos não marcados aparecem como informativos e ficam fora da cobrança.
function valoresMensais(f: LocacaoForm) {
  const num = (s: string) => parseMoedaInput(s) ?? 0;
  const taxas = taxasPreenchidas(f).map((t) => ({
    descricao: t.descricao.trim(),
    valor: num(t.valor),
    incluir: t.incluir,
  }));
  const aluguel = num(f.aluguel);
  const iptu = num(f.valor_iptu);
  const condominio = num(f.valor_condominio);
  const seguro = num(f.valor_seguro);
  const flags = f.encargos_na_cobranca;
  const incluidos = encargosIncluidosDe({
    valor_iptu: iptu,
    valor_condominio: condominio,
    valor_seguro: seguro,
    taxas: taxas.map((t) => ({
      descricao: t.descricao,
      valor: t.valor,
      incluir_na_cobranca: t.incluir,
    })),
    encargos_na_cobranca: flags,
  });
  // Mesma regra da listagem de locações (locacaoValores.ts): aluguel + encargos marcados.
  const cobranca = valorMensalCobrado({
    aluguel,
    valor_iptu: iptu,
    valor_condominio: condominio,
    valor_seguro: seguro,
    taxas_adicionais: taxas.map((t) => ({
      descricao: t.descricao,
      valor: t.valor,
      incluir_na_cobranca: t.incluir,
    })),
    encargos_na_cobranca: flags,
  });
  return {
    aluguel,
    iptu,
    condominio,
    seguro,
    taxas,
    flags,
    incluidos,
    cobranca,
    total: cobranca,
  };
}

// Data de hoje no fuso local (AAAA-MM-DD), para decidir quais parcelas ainda estão a vencer.
function hojeLocalISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Término do contrato: último dia antes do aniversário do início.
function somarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1 + meses, d - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function formatBRL(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatData(iso: string): string {
  return iso ? iso.split("-").reverse().join("/") : "";
}

// RG é gravado no campo único rg como "número órgão".
function rgComposto(numero: string, orgao: string): string | null {
  return (
    [numero, orgao]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(" ") || null
  );
}

// Inverso de rgComposto: separa o último trecho como órgão expedidor.
function rgSeparado(rg: string | null): { rg: string; rg_orgao: string } {
  const t = (rg ?? "").trim();
  const i = t.lastIndexOf(" ");
  if (i === -1) return { rg: t, rg_orgao: "" };
  return { rg: t.slice(0, i), rg_orgao: t.slice(i + 1) };
}

function caracteristicasDe(n: NovoImovelForm): string[] {
  const marcadas = [
    n.sala ? "Sala" : null,
    n.cozinha ? "Cozinha" : null,
    n.quintal ? "Quintal" : null,
    n.area_servico ? "Área de serviço" : null,
  ].filter((x): x is string => x !== null);
  const outras = n.outras
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return [...marcadas, ...outras];
}

// Cônjuge gravado como JSON em contrato_partes.conjuge. Formato antigo {nome} continua válido.
// Grava quando o estado civil exige, ou quando já existe nome gravado (não apaga dado antigo).
function conjugeDe(p: ParteBaseForm): Record<string, string | null> | null {
  if (!requerConjuge(p.estado_civil) && !p.conjuge_nome.trim()) return null;
  return {
    nome: p.conjuge_nome.trim(),
    documento: p.conjuge_documento.trim(),
    rg: p.conjuge_rg.trim(),
    data_nascimento: p.conjuge_data_nascimento || null,
    profissao: p.conjuge_profissao.trim(),
    email: p.conjuge_email.trim(),
    telefone: p.conjuge_telefone.trim(),
  };
}

function dadosParte(p: ParteBaseForm): ParteDados {
  return {
    nome: p.nome,
    nacionalidade: p.nacionalidade || null,
    estado_civil: p.estado_civil || null,
    profissao: p.profissao || null,
    documento: p.documento,
    rg: rgComposto(p.rg, p.rg_orgao),
    data_nascimento: p.data_nascimento || null,
    endereco: enderecoComposto(p),
    email: p.email,
    telefone: p.telefone,
    chave_pix: p.chave_pix.trim() || null,
    cep: p.cep ? p.cep.replace(/\D/g, "") : null,
    logradouro: p.logradouro.trim() || null,
    numero: p.numero.trim() || null,
    complemento: p.complemento.trim() || null,
    bairro: p.bairro.trim() || null,
    cidade: p.cidade.trim() || null,
    uf: p.uf ? p.uf.trim().toUpperCase() : null,
    conjuge: conjugeDe(p),
  };
}

function dadosProcurador(p: ProcuradorForm): ParteDados {
  return {
    nome: p.nome,
    documento: p.documento,
    rg: rgComposto(p.rg, p.rg_orgao),
    creci: p.creci,
    responsabilidade: "representa o locador",
  };
}

function dadosLocatario(l: LocatarioForm): ParteDados {
  return dadosParte(l);
}

// Documentos do locatário: itens de documentação do checklist padrão de locação (reaproveitado,
// não duplicado). Comprovante de renda é pedido só do locatário, nunca do comprador.
const DOCUMENTOS_LOCATARIO = sugestoesDoTipo("locacao")
  .filter((i) => i.etapa === "documentacao")
  .map((i) => i.titulo);

// Garantia locatícia: gravada em locacao_garantias (tipo 'seguro_incendio' para seguro incêndio).
// Seguro incêndio guarda seguradora, apólice e início da vigência em dados; o fim vai em vencimento.
function dadosGarantia(g: GarantiaForm) {
  if (g.tipo === "fiador") {
    return {
      dados: {
        fiador_nome: g.fiador_nome.trim(),
        fiador_documento: g.fiador_documento.trim(),
        fiador_telefone: g.fiador_telefone.trim(),
      },
      vencimento: null as string | null,
    };
  }
  if (g.tipo !== "seguro_incendio") {
    return { dados: {}, vencimento: null as string | null };
  }
  return {
    dados: {
      seguradora: g.seguradora.trim(),
      apolice: g.apolice.trim(),
      vigencia_inicio: g.vigencia_inicio || null,
    },
    vencimento: g.vigencia_fim || null,
  };
}

type ImovelOpcao = {
  id: string;
  titulo: string;
  endereco_logradouro: string | null;
  endereco_numero: string | null;
  endereco_bairro: string | null;
  endereco_cidade: string | null;
  preco: number;
  // Imóvel de proprietário cadastrado: o locador precisa de CPF válido na contratação.
  proprietario_user_id?: string | null;
};

// Colunas de chave PIX e endereço estruturado: ainda fora de types.ts (migração de locação).
type ParteLinhaLocacao = ParteLinha &
  Pick<
    ParteInsertCompleta,
    "chave_pix" | "cep" | "logradouro" | "numero" | "complemento" | "bairro" | "cidade" | "uf"
  >;

// Reconstrói o formulário a partir do contrato, das partes e da garantia gravadas (modo edição).
function formularioDeContrato(
  c: ContratoLinha,
  partes: ParteLinhaLocacao[],
  garantia: GarantiaLinha | null,
): { form: LocacaoForm; ids: IdsPartes } {
  const ids: IdsPartes = {};
  const vazia = estadoInicial();

  const locadorRow = partes.find((p) => p.papel === "locador");
  const procuradorRow = partes.find((p) => p.papel === "procurador");
  const locatarioRow = partes.find((p) => p.papel === "locatario");
  if (locadorRow) ids.locador = locadorRow.id;
  if (procuradorRow) ids.procurador = procuradorRow.id;
  if (locatarioRow) ids.locatario = locatarioRow.id;

  // Endereço antigo (só texto) cai no logradouro para o usuário completar os demais campos.
  const parteDe = (p: ParteLinhaLocacao | undefined): ParteBaseForm => {
    if (!p) return parteBaseVazia();
    const rg = rgSeparado(p.rg);
    const temEstruturado = Boolean(p.logradouro || p.cep || p.cidade);
    const conjuge = p.conjuge as Record<string, unknown> | null | undefined;
    const texto = (v: unknown) => (typeof v === "string" ? v : "");
    return {
      nome: p.nome,
      nacionalidade: p.nacionalidade ?? "",
      estado_civil: p.estado_civil ?? "",
      profissao: p.profissao ?? "",
      documento: p.documento ?? "",
      rg: rg.rg,
      rg_orgao: rg.rg_orgao,
      data_nascimento: p.data_nascimento ?? "",
      email: p.email ?? "",
      telefone: p.telefone ?? "",
      chave_pix: p.chave_pix ?? "",
      cep: p.cep ?? "",
      logradouro: temEstruturado ? (p.logradouro ?? "") : (p.endereco ?? ""),
      numero: p.numero ?? "",
      complemento: p.complemento ?? "",
      bairro: p.bairro ?? "",
      cidade: p.cidade ?? "",
      uf: p.uf ?? "",
      conjuge_nome: texto(conjuge?.nome),
      conjuge_documento: texto(conjuge?.documento),
      conjuge_rg: texto(conjuge?.rg),
      conjuge_data_nascimento: texto(conjuge?.data_nascimento),
      conjuge_profissao: texto(conjuge?.profissao),
      conjuge_email: texto(conjuge?.email),
      conjuge_telefone: texto(conjuge?.telefone),
    };
  };

  const procRg = rgSeparado(procuradorRow?.rg ?? null);
  const garantiaDados = (garantia?.dados ?? {}) as Record<string, unknown>;
  const garantiaTipoConhecido =
    garantia !== null &&
    TIPOS_GARANTIA.some((t) => t.value === garantia.tipo && t.value !== "nenhuma");
  if (garantia && garantiaTipoConhecido) {
    ids.garantia = { id: garantia.id, tipo: garantia.tipo };
  }
  const garantiaForm: GarantiaForm =
    garantia && garantiaTipoConhecido
      ? {
          tipo: garantia.tipo,
          seguradora: typeof garantiaDados.seguradora === "string" ? garantiaDados.seguradora : "",
          apolice: typeof garantiaDados.apolice === "string" ? garantiaDados.apolice : "",
          vigencia_inicio:
            typeof garantiaDados.vigencia_inicio === "string" ? garantiaDados.vigencia_inicio : "",
          vigencia_fim: garantia.vencimento ?? "",
          fiador_nome:
            typeof garantiaDados.fiador_nome === "string" ? garantiaDados.fiador_nome : "",
          fiador_documento:
            typeof garantiaDados.fiador_documento === "string"
              ? garantiaDados.fiador_documento
              : "",
          fiador_telefone:
            typeof garantiaDados.fiador_telefone === "string" ? garantiaDados.fiador_telefone : "",
        }
      : garantiaVazia();
  const taxasBrutas = (c as ContratoLinha & { taxas_adicionais?: unknown }).taxas_adicionais;
  const taxas: TaxaForm[] = Array.isArray(taxasBrutas)
    ? taxasBrutas
        .filter((t): t is { descricao: string; valor: number } => {
          const x = t as { descricao?: unknown; valor?: unknown };
          return typeof x?.descricao === "string" && typeof x?.valor === "number";
        })
        .map((t) => ({
          ...novaTaxaVazia(),
          descricao: t.descricao,
          valor: formatMoedaInput(t.valor),
          incluir: (t as { incluir_na_cobranca?: unknown }).incluir_na_cobranca === true,
        }))
    : [];

  const form: LocacaoForm = {
    ...vazia,
    imovel_modo: "existente",
    imovel_id: c.imovel_id ?? "",
    locador: {
      ...parteDe(locadorRow),
      representado: Boolean(procuradorRow),
      procurador: procuradorRow
        ? {
            nome: procuradorRow.nome,
            documento: procuradorRow.documento ?? "",
            rg: procRg.rg,
            rg_orgao: procRg.rg_orgao,
            creci: procuradorRow.creci ?? "",
          }
        : procuradorVazio(),
    },
    locatario: parteDe(locatarioRow),
    aluguel: formatMoedaInput(c.valor),
    valor_iptu: formatMoedaInput(c.valor_iptu),
    valor_condominio: formatMoedaInput(c.valor_condominio),
    valor_seguro: formatMoedaInput(c.valor_seguro),
    encargos_na_cobranca: {
      valor_iptu: flagsEncargos(c.encargos_na_cobranca).valor_iptu === true,
      valor_condominio: flagsEncargos(c.encargos_na_cobranca).valor_condominio === true,
      valor_seguro: flagsEncargos(c.encargos_na_cobranca).valor_seguro === true,
    },
    taxas,
    dia_vencimento: String(c.dia_vencimento ?? 10),
    data_inicio: c.data_inicio ?? hojeISO(),
    prazo_meses: c.numero_parcelas != null ? String(c.numero_parcelas) : "",
    deduzir_encargos_locador: c.deduzir_encargos_do_locador === true,
    renovacao_automatica: c.renovacao_automatica,
    taxa_administracao_percentual:
      c.taxa_administracao_percentual != null
        ? String(c.taxa_administracao_percentual).replace(".", ",")
        : "",
    indice_reajuste: (INDICES_REAJUSTE as readonly string[]).includes(c.indice_reajuste)
      ? (c.indice_reajuste as IndiceReajuste)
      : "IPCA",
    observacoes: c.observacoes ?? "",
    comissao_retida: Boolean(
      (c as ContratoLinha & { comissao_primeiro_aluguel_retida?: boolean | null })
        .comissao_primeiro_aluguel_retida,
    ),
    comissao_percentual:
      c.comissao_percentual != null ? String(c.comissao_percentual).replace(".", ",") : "",
    garantia: garantiaForm,
  };
  return { form, ids };
}

// Grava as partes de uma locação já existente: atualiza as linhas atuais, insere as que faltam
// e remove o procurador quando o locador deixa de ser representado. Não duplica partes.
async function sincronizarPartes(
  contratoId: string,
  tenantId: string,
  ids: IdsPartes,
  locador: LocadorForm,
  locatario: LocatarioForm,
): Promise<string | null> {
  const operacoes: {
    papel: "locador" | "procurador" | "locatario";
    id?: string;
    dados: ParteDados | null;
  }[] = [
    { papel: "locador", id: ids.locador, dados: dadosParte(locador) },
    {
      papel: "procurador",
      id: ids.procurador,
      dados: locador.representado ? dadosProcurador(locador.procurador) : null,
    },
    { papel: "locatario", id: ids.locatario, dados: dadosLocatario(locatario) },
  ];

  for (const op of operacoes) {
    if (!op.dados) {
      if (op.id) {
        const { error } = await supabase
          .from("contrato_partes")
          .delete()
          .eq("id", op.id)
          .eq("tenant_id", tenantId);
        if (error) return error.message;
      }
      continue;
    }
    if (op.id) {
      const { error } = await supabase
        .from("contrato_partes")
        // Cast restrito: colunas de chave PIX, endereço estruturado e cônjuge ainda ausentes em types.ts.
        .update(op.dados as ContratoParteUpdate)
        .eq("id", op.id)
        .eq("tenant_id", tenantId);
      if (error) return error.message;
    } else {
      const { error } = await supabase
        .from("contrato_partes")
        .insert([
          { tenant_id: tenantId, contrato_id: contratoId, papel: op.papel, ...op.dados },
        ] as ContratoParteInsert[]);
      if (error) return error.message;
    }
  }
  return null;
}

// Grava a garantia principal da locação. Mesmo tipo na edição: atualiza a linha existente.
// Tipo diferente (ou "nenhuma"): desativa a linha anterior e cria a nova. Nunca apaga.
async function sincronizarGarantia(
  contratoId: string,
  tenantId: string,
  g: GarantiaForm,
  atual: GarantiaVinculada | undefined,
): Promise<string | null> {
  const dados = dadosGarantia(g);
  if (atual && atual.tipo === g.tipo && g.tipo !== "nenhuma") {
    if (g.tipo !== "seguro_incendio" && g.tipo !== "fiador") return null;
    const { error } = await supabase
      .from("locacao_garantias")
      .update({ dados: dados.dados, vencimento: dados.vencimento })
      .eq("id", atual.id)
      .eq("tenant_id", tenantId);
    return error?.message ?? null;
  }
  if (atual) {
    const { error } = await supabase
      .from("locacao_garantias")
      .update({ ativo: false })
      .eq("id", atual.id)
      .eq("tenant_id", tenantId);
    if (error) return error.message;
  }
  if (g.tipo === "nenhuma") return null;
  const { error } = await supabase.from("locacao_garantias").insert({
    tenant_id: tenantId,
    contrato_id: contratoId,
    tipo: g.tipo,
    ativo: true,
    valor: null,
    dados: dados.dados,
    vencimento: dados.vencimento,
  });
  return error?.message ?? null;
}

// Linhas das parcelas de aluguel a partir do número inicial (função pura, sem I/O).
// valor (cobrado) = valor_base (aluguel) + encargos incluídos. Ver calcularCobranca em locacaoEncargos.ts.
type LinhaParcela = {
  numero: number;
  valor: number;
  valor_base: number;
  encargos_incluidos: number;
  encargos_detalhe: ReturnType<typeof calcularCobranca>["detalhe"];
  data_vencimento: string;
};

function montarLinhasParcelas(
  dados: {
    valor: number;
    data_inicio: string;
    dia_vencimento: number;
    prazo_meses: number;
    encargos: EncargoItem[];
  },
  numeroInicial: number,
): LinhaParcela[] {
  if (numeroInicial > dados.prazo_meses) return [];
  const vencimentos = vencimentosParcelas(
    dados.data_inicio,
    dados.dia_vencimento,
    dados.prazo_meses,
  ).slice(numeroInicial - 1);
  const composicao = calcularCobranca(dados.valor, dados.encargos);
  return vencimentos.map((data_vencimento, i) => ({
    numero: numeroInicial + i,
    valor: composicao.valor_cobrado,
    valor_base: composicao.valor_base,
    encargos_incluidos: composicao.encargos_incluidos,
    encargos_detalhe: composicao.detalhe,
    data_vencimento,
  }));
}

// Gera as parcelas de aluguel a partir do número informado (o próximo na edição).
// Só cria os números que ainda não existem; nunca apaga nem recria parcelas já gravadas.
async function criarParcelasLocacao(
  contratoId: string,
  tenantId: string,
  dados: {
    valor: number;
    data_inicio: string;
    dia_vencimento: number;
    prazo_meses: number;
    encargos: EncargoItem[];
  },
  numeroInicial: number,
): Promise<string | null> {
  const linhas: Database["public"]["Tables"]["contrato_parcelas"]["Insert"][] =
    montarLinhasParcelas(dados, numeroInicial).map((l) => ({
      ...l,
      tenant_id: tenantId,
      contrato_id: contratoId,
      tipo: "parcela",
      status: "pendente",
    }));
  if (linhas.length === 0) return null;
  const { error } = await supabase.from("contrato_parcelas").insert(linhas);
  return error?.message ?? null;
}

// Recalcula só as parcelas a vencer ao salvar a locação: pendentes, com vencimento hoje ou depois
// e ainda sem cobrança no Asaas (uma cobrança já gerada tem valor fixo lá; mudá-la exige cancelar e gerar de novo).
// Parcelas pagas, atrasadas ou já cobradas não são tocadas. Idempotente: só grava o que mudou.
async function planejarRecalculoContrato(
  contratoId: string,
  tenantId: string,
  valorBase: number,
  encargos: EncargoItem[],
): Promise<{ erro: string | null; itens: ItemRecalculo[] }> {
  const { data: parcelas, error } = await supabase
    .from("contrato_parcelas")
    .select("id,numero,valor,valor_base,encargos_incluidos,data_vencimento,status,asaas_payment_id")
    .eq("contrato_id", contratoId)
    .eq("tenant_id", tenantId)
    .eq("status", "pendente")
    .gte("data_vencimento", hojeLocalISO());
  if (error) return { erro: error.message, itens: [] };
  const itens = planejarRecalculo(
    (parcelas ?? []) as ParcelaParaRecalculo[],
    { valor_base: valorBase, encargos },
    hojeLocalISO(),
  );
  return { erro: null, itens };
}

// Grava no banco só as parcelas a vencer SEM boleto emitido do plano confirmado.
// Parcelas com boleto são tratadas no servidor (regerarBoletosLocacao).
async function aplicarRecalculoSemBoleto(
  tenantId: string,
  itens: ItemRecalculo[],
): Promise<string | null> {
  for (const it of itens.filter((i) => !i.boleto)) {
    const { error } = await supabase
      .from("contrato_parcelas")
      .update({
        valor: it.valor_novo,
        valor_base: it.valor_base_novo,
        encargos_incluidos: it.encargos_incluidos_novo,
        encargos_detalhe: it.encargos_detalhe_novo,
      })
      .eq("id", it.id)
      .eq("tenant_id", tenantId)
      .eq("status", "pendente");
    if (error) return error.message;
  }
  return null;
}

// ---------- Componente público ----------

export type LocacaoWizardProps = { modo: "novo" } | { modo: "editar"; contratoId: string };

// Gera o rascunho do contrato a partir do modelo de locação e avisa as variáveis que faltam.
// Falha aqui não desfaz a locação (já salva): só informa que o rascunho não foi gerado.
async function gerarRascunhoContrato(contratoId: string): Promise<void> {
  try {
    const r = await gerarContratoLocacao({ data: { contratoId } });
    const lacunas: Lacuna[] = r.lacunas;
    if (lacunas.length === 0) {
      toast.success("Contrato de locação gerado como rascunho");
      return;
    }
    const obrigatorias = lacunas.filter((l) => l.obrigatoria).map((l) => l.rotulo);
    const outras = lacunas.filter((l) => !l.obrigatoria).map((l) => l.rotulo);
    toast.warning(`Contrato gerado como rascunho com ${lacunas.length} campo(s) a preencher`, {
      duration: 15000,
      description: [
        obrigatorias.length ? `Obrigatórios: ${obrigatorias.join(", ")}.` : "",
        outras.length ? `Opcionais: ${outras.join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" "),
      action: {
        label: "Ver contrato",
        onClick: () => {
          window.location.href = `/app/contratos/${contratoId}/imprimir`;
        },
      },
    });
  } catch (err) {
    toast.error(
      "A locação foi salva, mas o contrato não foi gerado: " +
        (err instanceof Error ? err.message : "erro desconhecido"),
    );
  }
}

export function LocacaoWizard(props: LocacaoWizardProps) {
  if (props.modo === "novo") {
    return <FormularioLocacao modo="novo" inicial={estadoInicial()} ids={{}} imovelAtual={null} />;
  }
  return <CarregarLocacao contratoId={props.contratoId} />;
}

// Busca o contrato e as partes para o modo edição; só então monta o formulário.
function CarregarLocacao({ contratoId }: { contratoId: string }) {
  const { tenantId } = useAuth();
  const [estado, setEstado] = useState<
    | { status: "carregando" }
    | { status: "erro"; mensagem: string }
    | {
        status: "ok";
        form: LocacaoForm;
        ids: IdsPartes;
        imovelAtual: ImovelOpcao | null;
        contratoId: string;
      }
  >({ status: "carregando" });

  useEffect(() => {
    if (!tenantId) return;
    let ativo = true;
    (async () => {
      const { data: contrato, error } = await supabase
        .from("contratos")
        .select("*")
        .eq("id", contratoId)
        .eq("tenant_id", tenantId)
        .eq("tipo", "locacao")
        .maybeSingle();
      if (!ativo) return;
      if (error || !contrato) {
        setEstado({ status: "erro", mensagem: error?.message ?? "Locação não encontrada" });
        return;
      }
      const { data: partes, error: errPartes } = await supabase
        .from("contrato_partes")
        .select("*")
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId);
      if (!ativo) return;
      if (errPartes) {
        setEstado({ status: "erro", mensagem: errPartes.message });
        return;
      }
      let imovelAtual: ImovelOpcao | null = null;
      if (contrato.imovel_id) {
        const { data: imovel } = await supabase
          .from("imoveis")
          .select(
            "id,titulo,endereco_logradouro,endereco_numero,endereco_bairro,endereco_cidade,preco,proprietario_user_id",
          )
          .eq("id", contrato.imovel_id)
          .eq("tenant_id", tenantId)
          .maybeSingle();
        imovelAtual = (imovel as ImovelOpcao | null) ?? null;
      }
      if (!ativo) return;
      // Garantia principal: primeira ativa de um tipo cadastrável pelo wizard.
      const { data: garantias } = await supabase
        .from("locacao_garantias")
        .select("*")
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId)
        .eq("ativo", true)
        .order("created_at", { ascending: false });
      if (!ativo) return;
      const garantia =
        (garantias ?? []).find((g: GarantiaLinha) =>
          TIPOS_GARANTIA.some((t) => t.value === g.tipo && t.value !== "nenhuma"),
        ) ?? null;
      const { form, ids } = formularioDeContrato(
        contrato,
        (partes ?? []) as ParteLinhaLocacao[],
        garantia,
      );
      setEstado({ status: "ok", form, ids, imovelAtual, contratoId });
    })();
    return () => {
      ativo = false;
    };
  }, [contratoId, tenantId]);

  if (estado.status === "carregando") {
    return <p className="p-8 text-sm text-muted-foreground">Carregando locação…</p>;
  }
  if (estado.status === "erro") {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-8">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/app/locacao">
            <ChevronLeft className="mr-1 h-4 w-4" /> Voltar
          </Link>
        </Button>
        <p className="text-sm text-destructive">
          Não foi possível carregar a locação: {estado.mensagem}
        </p>
      </div>
    );
  }
  return (
    <FormularioLocacao
      modo="editar"
      contratoId={estado.contratoId}
      inicial={estado.form}
      ids={estado.ids}
      imovelAtual={estado.imovelAtual}
    />
  );
}

function enderecoDoImovel(im: ImovelOpcao): string {
  return [im.endereco_logradouro, im.endereco_numero, im.endereco_bairro, im.endereco_cidade]
    .filter(Boolean)
    .join(", ");
}

type AbaPartes = { value: string; label: string };

// Abas da etapa Partes: procurador e cônjuge só aparecem quando se aplicam.
function abasDasPartes(form: LocacaoForm): AbaPartes[] {
  const abas: AbaPartes[] = [{ value: "locador", label: "Locador" }];
  if (form.locador.representado) abas.push({ value: "procurador", label: "Procurador" });
  if (requerConjuge(form.locador.estado_civil)) {
    abas.push({ value: "conjuge-locador", label: "Cônjuge do locador" });
  }
  abas.push({ value: "locatario", label: "Locatário" });
  if (requerConjuge(form.locatario.estado_civil)) {
    abas.push({ value: "conjuge-locatario", label: "Cônjuge do locatário" });
  }
  return abas;
}

// Quais erros de validação (chaves como "locador.nome") pertencem a cada aba.
function chavesDaAba(aba: string): (chave: string) => boolean {
  switch (aba) {
    case "locador":
      return (c) =>
        c.startsWith("locador.") &&
        !c.startsWith("locador.procurador.") &&
        !c.startsWith("locador.conjuge_");
    case "procurador":
      return (c) => c.startsWith("locador.procurador.");
    case "conjuge-locador":
      return (c) => c.startsWith("locador.conjuge_");
    case "locatario":
      return (c) => c.startsWith("locatario.") && !c.startsWith("locatario.conjuge_");
    case "conjuge-locatario":
      return (c) => c.startsWith("locatario.conjuge_");
    default:
      return () => false;
  }
}

// Campos obrigatórios da aba (os mesmos exigidos pelo schema) e se cada um está preenchido.
function checagensDaAba(aba: string, form: LocacaoForm): { nome: string; checagens: boolean[] } {
  const ao3 = (v: string) => v.trim().length >= 3;
  switch (aba) {
    case "locador": {
      const p = form.locador;
      const pix = p.chave_pix.trim();
      return {
        nome: p.nome.trim(),
        checagens: [
          ao3(p.nome),
          documentoSchema.safeParse(p.documento).success,
          p.telefone.trim().length >= 8,
          pix !== "" && erroChavePix(pix) === null,
        ],
      };
    }
    case "locatario": {
      const p = form.locatario;
      return {
        nome: p.nome.trim(),
        checagens: [
          ao3(p.nome),
          documentoSchema.safeParse(p.documento).success,
          p.telefone.trim().length >= 8,
        ],
      };
    }
    case "procurador": {
      const p = form.locador.procurador;
      return {
        nome: p.nome.trim(),
        checagens: [ao3(p.nome), isValidCPF(p.documento), ao3(p.creci)],
      };
    }
    case "conjuge-locador":
      return {
        nome: form.locador.conjuge_nome.trim(),
        checagens: [ao3(form.locador.conjuge_nome)],
      };
    case "conjuge-locatario":
      return {
        nome: form.locatario.conjuge_nome.trim(),
        checagens: [ao3(form.locatario.conjuge_nome)],
      };
    default:
      return { nome: "", checagens: [] };
  }
}

// Cabeçalho de cada aba de Partes: nome já preenchido e progresso dos obrigatórios.
function CabecalhoParte({
  titulo,
  nome,
  checagens,
}: {
  titulo: string;
  nome: string;
  checagens: boolean[];
}) {
  const feitos = checagens.filter(Boolean).length;
  const total = checagens.length;
  const completo = total > 0 && feitos === total;
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  return (
    <div className="space-y-2 rounded-md bg-muted/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{titulo}</p>
          <p className="truncate font-medium">{nome || "Nome não informado"}</p>
        </div>
        <Badge variant={completo ? "default" : "outline"}>
          {completo ? "Completo" : `${feitos} de ${total} obrigatórios`}
        </Badge>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={`Preenchimento de ${titulo}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------- Formulário (wizard) ----------

type FormularioProps =
  | { modo: "novo"; inicial: LocacaoForm; ids: IdsPartes; imovelAtual: ImovelOpcao | null }
  | {
      modo: "editar";
      contratoId: string;
      inicial: LocacaoForm;
      ids: IdsPartes;
      imovelAtual: ImovelOpcao | null;
    };

function FormularioLocacao(props: FormularioProps) {
  const { modo, inicial, ids, imovelAtual } = props;
  const { user, tenantId } = useAuth();
  const navigate = useNavigate();
  const [etapa, setEtapa] = useState(0);
  const [form, setForm] = useState<LocacaoForm>(inicial);
  const [erros, setErros] = useState<Record<string, string>>({});
  // Imóveis disponíveis para locação (seletor único da etapa Imóvel).
  const [imoveis, setImoveis] = useState<ImovelOpcao[]>([]);
  const [carregandoImoveis, setCarregandoImoveis] = useState(true);
  const [abaPartes, setAbaPartes] = useState("locador");
  const [saving, setSaving] = useState(false);
  // Criação da locação (modo novo): gravada uma única vez. `criacaoRef` guarda o id do contrato
  // criado nesta tela; `criandoRef` trava chamadas concorrentes antes do re-render.
  const criacaoRef = useRef<{ contratoId: string } | null>(null);
  const criandoRef = useRef(false);
  // Plano de recálculo aguardando confirmação do usuário (edição com parcelas a vencer alteradas).
  const [recalculoPendente, setRecalculoPendente] = useState<ItemRecalculo[] | null>(null);
  const editando = modo === "editar";
  // Imóvel novo só existe na criação; na edição a etapa Imóvel só troca por imóvel existente.
  const imovelNovoVisivel = podeCadastrarImovelNovo(modo) && form.imovel_modo === "novo";
  const contratoIdAtual = props.modo === "editar" ? props.contratoId : null;

  useEffect(() => {
    if (!tenantId) return;
    let ativo = true;
    setCarregandoImoveis(true);
    (async () => {
      const [resImoveis, resOutras] = await Promise.all([
        supabase
          .from("imoveis")
          .select(
            "id,titulo,endereco_logradouro,endereco_numero,endereco_bairro,endereco_cidade,preco,proprietario_user_id",
          )
          .eq("tenant_id", tenantId)
          .eq("finalidade", "aluguel")
          .eq("status", "ativo")
          .order("titulo"),
        // Locações de outros contratos do tenant: a regra de ocupação é aplicada em idsImoveisOcupados.
        contratoIdAtual
          ? supabase
              .from("contratos")
              .select("imovel_id,status,assinatura_status")
              .eq("tenant_id", tenantId)
              .eq("tipo", "locacao")
              .neq("id", contratoIdAtual)
              .not("imovel_id", "is", null)
          : Promise.resolve({
              data: [] as ContratoParaOcupacao[],
              error: null,
            }),
      ]);
      if (!ativo) return;
      if (resImoveis.error) toast.error("Erro ao carregar imóveis: " + resImoveis.error.message);
      if (resOutras.error) toast.error("Erro ao verificar locações: " + resOutras.error.message);
      const ocupados = idsImoveisOcupados((resOutras.data as ContratoParaOcupacao[] | null) ?? []);
      const lista = (resImoveis.data as ImovelOpcao[] | null) ?? [];
      setImoveis(lista.filter((i) => !ocupados.has(i.id)));
      setCarregandoImoveis(false);
    })();
    return () => {
      ativo = false;
    };
  }, [tenantId, contratoIdAtual]);

  function set<K extends keyof LocacaoForm>(key: K, value: LocacaoForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function setNovoImovel<K extends keyof NovoImovelForm>(key: K, value: NovoImovelForm[K]) {
    setForm((f) => ({ ...f, novo_imovel: { ...f.novo_imovel, [key]: value } }));
  }

  function setLocador(key: keyof ParteBaseForm, value: string) {
    setForm((f) => ({ ...f, locador: { ...f.locador, [key]: value } }));
  }

  function setProcurador(key: keyof ProcuradorForm, value: string) {
    setForm((f) => ({
      ...f,
      locador: { ...f.locador, procurador: { ...f.locador.procurador, [key]: value } },
    }));
  }

  function setLocatario(key: keyof LocatarioForm, value: string) {
    setForm((f) => ({ ...f, locatario: { ...f.locatario, [key]: value } }));
  }

  function setGarantia(key: keyof GarantiaForm, value: string) {
    setForm((f) => ({ ...f, garantia: { ...f.garantia, [key]: value } }));
  }

  function alterarTaxa(id: string, campo: "descricao" | "valor", valor: string) {
    const novoValor = campo === "valor" ? normalizarDigitacaoMoeda(valor) : valor;
    setForm((f) => ({
      ...f,
      taxas: f.taxas.map((t) => (t.id === id ? { ...t, [campo]: novoValor } : t)),
    }));
  }

  function removerTaxa(id: string) {
    setForm((f) => ({ ...f, taxas: f.taxas.filter((t) => t.id !== id) }));
  }

  function adicionarTaxa() {
    setForm((f) => ({ ...f, taxas: [...f.taxas, novaTaxaVazia()] }));
  }

  // Checkbox "Incluir na cobrança do aluguel" de um encargo fixo (IPTU, condomínio, seguro).
  function alterarEncargoCobranca(
    chave: keyof LocacaoForm["encargos_na_cobranca"],
    marcado: boolean,
  ) {
    setForm((f) => ({
      ...f,
      encargos_na_cobranca: { ...f.encargos_na_cobranca, [chave]: marcado },
    }));
  }

  // Checkbox "Incluir na cobrança do aluguel" de uma taxa adicional.
  function alterarTaxaIncluir(id: string, marcado: boolean) {
    setForm((f) => ({
      ...f,
      taxas: f.taxas.map((t) => (t.id === id ? { ...t, incluir: marcado } : t)),
    }));
  }

  // Valida só a etapa atual; mostra erros por campo.
  function validarEtapa(indice: number): boolean {
    const entrada = paraEntrada(form);
    const r = schemasPorEtapa[indice].safeParse(entrada);
    if (r.success) {
      setErros({});
      return true;
    }
    const mapa: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const chave = issue.path.join(".");
      if (!mapa[chave]) mapa[chave] = issue.message;
    }
    setErros(mapa);
    if (indice === 1) {
      // Leva o usuário à primeira aba de Partes que tem erro.
      const alvo = abasDasPartes(form).find((a) => Object.keys(mapa).some(chavesDaAba(a.value)));
      if (alvo) setAbaPartes(alvo.value);
    }
    toast.error(r.error.issues[0]?.message ?? "Verifique os campos");
    return false;
  }

  function proximo() {
    if (etapa === 1) {
      // Partes: avança uma aba por vez (locador → procurador → locatário ...).
      const abas = abasDasPartes(form);
      const idx = abas.findIndex((a) => a.value === abaPartesAtiva);
      const emAba = chavesDaAba(abaPartesAtiva);
      const r = schemasPorEtapa[1].safeParse(paraEntrada(form));
      const mapa: Record<string, string> = {};
      if (!r.success) {
        for (const issue of r.error.issues) {
          const chave = issue.path.join(".");
          if (!mapa[chave]) mapa[chave] = issue.message;
        }
      }
      const erroNaAba = Object.keys(mapa).find((k) => emAba(k));
      if (erroNaAba) {
        setErros(mapa);
        toast.error(mapa[erroNaAba]);
        return;
      }
      if (idx >= 0 && idx < abas.length - 1) {
        setErros({});
        setAbaPartes(abas[idx + 1].value);
        return;
      }
      // Última aba: valida a etapa inteira antes de seguir para Valores.
      if (!validarEtapa(etapa)) return;
    }
    if (!validarEtapa(etapa)) return;
    setErros({});
    setEtapa((e) => Math.min(e + 1, STEPS.length - 1));
  }

  function voltar() {
    setErros({});
    if (etapa === 1) {
      const abas = abasDasPartes(form);
      const idx = abas.findIndex((a) => a.value === abaPartesAtiva);
      if (idx > 0) {
        setAbaPartes(abas[idx - 1].value);
        return;
      }
    }
    setEtapa((e) => Math.max(e - 1, 0));
  }

  // Opções do seletor: disponíveis + o imóvel já vinculado (mesmo que hoje esteja indisponível).
  const opcoesImovel =
    imovelAtual && !imoveis.some((i) => i.id === imovelAtual.id)
      ? [imovelAtual, ...imoveis]
      : imoveis;
  const imovelSelecionado = opcoesImovel.find((i) => i.id === form.imovel_id);
  const abasPartes = abasDasPartes(form);
  const abaPartesAtiva = abasPartes.some((a) => a.value === abaPartes) ? abaPartes : "locador";
  const rotuloAba = (aba: AbaPartes) => {
    const { checagens } = checagensDaAba(aba.value, form);
    const completo = checagens.length > 0 && checagens.every(Boolean);
    const comErro = Object.keys(erros).some(chavesDaAba(aba.value));
    return (
      <span className="inline-flex items-center gap-1.5">
        {aba.label}
        {completo && <Check className="h-3.5 w-3.5 text-primary" aria-label="Completo" />}
        {comErro && (
          <span
            className="h-2 w-2 rounded-full bg-destructive"
            role="img"
            aria-label="Campos com erro"
          />
        )}
      </span>
    );
  };

  // planoConfirmado: plano de recálculo já confirmado pelo usuário na tela de confirmação.
  async function confirmar(e: FormEvent | null, planoConfirmado?: ItemRecalculo[]) {
    e?.preventDefault();
    if (!tenantId || !user) return toast.error("Sessão inválida. Entre novamente.");

    // Revalida o formulário inteiro antes de gravar.
    const entrada = paraEntrada(form);
    const rImovel = stepImovelSchema.safeParse(entrada);
    const rPartes = stepPartesSchema.safeParse(entrada);
    const rValores = stepValoresSchema.safeParse(entrada);
    if (!rImovel.success || !rPartes.success || !rValores.success) {
      const idx = !rImovel.success ? 0 : !rPartes.success ? 1 : 2;
      setEtapa(idx);
      validarEtapa(idx);
      return;
    }
    const v = rValores.data;
    const { locador, locatario } = rPartes.data;

    // CPF do proprietário (imóvel com proprietário cadastrado): o locador precisa de CPF válido,
    // não basta CPF/CNPJ. O CPF é gravado em contrato_partes, nunca em proprietarios_perfil.
    if (imovelSelecionado?.proprietario_user_id) {
      const erroCpf = erroCpfProprietario(form.locador.documento);
      if (erroCpf) {
        toast.error(erroCpf);
        setEtapa(1);
        return;
      }
    }

    const parcelasBase = {
      valor: v.aluguel,
      data_inicio: v.data_inicio,
      dia_vencimento: v.dia_vencimento,
      prazo_meses: v.prazo_meses,
      encargos: encargosIncluidosDe({
        valor_iptu: v.valor_iptu ?? null,
        valor_condominio: v.valor_condominio ?? null,
        valor_seguro: v.valor_seguro ?? null,
        taxas: v.taxas,
        encargos_na_cobranca: v.encargos_na_cobranca,
      }),
    };

    // Edição: plano do recálculo das parcelas a vencer (novo aluguel + encargos incluídos).
    // Qualquer mudança exige confirmação explícita antes de gravar; com boleto emitido, o
    // boleto é cancelado e regerado no Asaas só depois desse "Confirmar".
    let plano: ItemRecalculo[] = planoConfirmado ?? [];
    if (editando && !planoConfirmado) {
      const r = await planejarRecalculoContrato(
        props.modo === "editar" ? props.contratoId : "",
        tenantId,
        parcelasBase.valor,
        parcelasBase.encargos,
      );
      if (r.erro) return toast.error("Não foi possível verificar as parcelas a vencer: " + r.erro);
      if (exigeConfirmacao(r.itens)) {
        setRecalculoPendente(r.itens);
        return;
      }
      plano = r.itens;
    }

    setSaving(true);

    // Campos do contrato comuns ao cadastro e à edição.
    const camposContrato = {
      valor: v.aluguel,
      valor_iptu: v.valor_iptu ?? null,
      valor_condominio: v.valor_condominio ?? null,
      valor_seguro: v.valor_seguro ?? null,
      taxas_adicionais: v.taxas,
      encargos_na_cobranca: flagsEncargos(v.encargos_na_cobranca),
      deduzir_encargos_do_locador: v.deduzir_encargos_locador === true,
      dia_vencimento: v.dia_vencimento,
      data_inicio: v.data_inicio,
      data_fim: somarMeses(v.data_inicio, v.prazo_meses),
      numero_parcelas: v.prazo_meses,
      renovacao_automatica: v.renovacao_automatica,
      observacoes: v.observacoes ? v.observacoes : null,
      taxa_administracao_percentual: v.taxa_administracao_percentual ?? null,
      indice_reajuste: v.indice_reajuste,
      ...comissaoDe(v.aluguel, v.comissao_retida, v.comissao_percentual),
    };
    // Edição não cadastra imóvel novo: só troca para um imóvel já existente.
    if (rImovel.data.modo === "novo" && !podeCadastrarImovelNovo(modo)) {
      setSaving(false);
      return toast.error(MSG_EDICAO_IMOVEL_NOVO_BLOQUEADO);
    }

    if (modo === "novo") {
      // Criação atômica: imóvel (se novo), locação, partes, garantia e parcelas gravados numa
      // única transação no servidor. Se qualquer etapa falhar, nada é gravado (sem imóvel órfão).
      const imovelNovo =
        rImovel.data.modo === "novo"
          ? (() => {
              const n = rImovel.data.novo_imovel;
              const titulo = `${TIPO_LABEL[n.tipo]} – ${n.logradouro}, ${n.numero} – ${n.bairro}`;
              return {
                titulo,
                slug: `${slugify(titulo)}-${Date.now().toString(36)}`,
                tipo: n.tipo,
                endereco_logradouro: n.logradouro,
                endereco_numero: n.numero,
                endereco_complemento: n.complemento || null,
                endereco_bairro: n.bairro,
                endereco_cidade: n.cidade,
                endereco_uf: n.uf.toUpperCase(),
                endereco_cep: n.cep || null,
                quartos: n.quartos === "" ? null : Number(n.quartos),
                banheiros: n.banheiros === "" ? null : Number(n.banheiros),
                caracteristicas: caracteristicasDe(n),
              };
            })()
          : undefined;

      const garantiaPayload =
        v.garantia.tipo === "nenhuma"
          ? null
          : { tipo: v.garantia.tipo, ...dadosGarantia(v.garantia) };

      // Trava síncrona: um segundo clique/Enter antes do re-render não pode disparar outra
      // criação. Depois de criado, qualquer nova tentativa reaproveita o mesmo contrato.
      if (criacaoRef.current) {
        setSaving(false);
        await gerarRascunhoContrato(criacaoRef.current.contratoId);
        navigate({ to: "/app/locacao" });
        return;
      }
      if (criandoRef.current) return;
      criandoRef.current = true;

      try {
        const { contratoId } = await criarImovelELocacao({
          data: {
            tenantId,
            imovel: imovelNovo,
            imovelId: rImovel.data.modo === "existente" ? rImovel.data.imovel_id : undefined,
            contrato: camposContrato,
            partes: [
              { papel: "locador", ...dadosParte(locador) },
              ...(locador.representado
                ? [{ papel: "procurador" as const, ...dadosProcurador(locador.procurador) }]
                : []),
              { papel: "locatario", ...dadosLocatario(locatario) },
            ],
            garantia: garantiaPayload,
            parcelas: montarLinhasParcelas(parcelasBase, 1),
          },
        });

        criacaoRef.current = { contratoId };
        setSaving(false);
        toast.success("Locação cadastrada");
        await gerarRascunhoContrato(contratoId);
        navigate({ to: "/app/locacao" });
      } catch (err) {
        criandoRef.current = false;
        setSaving(false);
        toast.error(
          "Não foi possível cadastrar a locação: " +
            (err instanceof Error ? err.message : "erro desconhecido") +
            ". Nada foi gravado.",
        );
      }
      return;
    }

    // Edição: só troca para imóvel já cadastrado (cadastro de imóvel novo não existe nesta tela).
    const escolhaImovel = rImovel.data;
    if (escolhaImovel.modo !== "existente") {
      setSaving(false);
      return toast.error(MSG_EDICAO_IMOVEL_NOVO_BLOQUEADO);
    }
    const imovelId = escolhaImovel.imovel_id;

    // Edição: atualiza o contrato existente e sincroniza as partes.
    const contratoUpdate: ContratoUpdateLocacao = { ...camposContrato, imovel_id: imovelId };
    const { error: errContrato } = await supabase
      .from("contratos")
      // Cast restrito: colunas de locação ainda ausentes em types.ts.
      .update(contratoUpdate as ContratoUpdateGerado)
      .eq("id", props.contratoId)
      .eq("tenant_id", tenantId);
    if (errContrato) {
      setSaving(false);
      return toast.error("Não foi possível salvar a locação: " + errContrato.message);
    }

    const erroPartes = await sincronizarPartes(props.contratoId, tenantId, ids, locador, locatario);
    if (erroPartes) {
      setSaving(false);
      return toast.error(
        "A locação foi atualizada, mas não foi possível salvar as partes: " + erroPartes,
      );
    }

    const erroGarantia = await sincronizarGarantia(
      props.contratoId,
      tenantId,
      v.garantia,
      ids.garantia,
    );
    if (erroGarantia) {
      setSaving(false);
      return toast.error(
        "A locação foi atualizada, mas não foi possível salvar a garantia: " + erroGarantia,
      );
    }

    // Parcelas: só cria as que ainda não existem (prazo aumentado). Nunca apaga nem recria.
    const { data: existentes, error: errExistentes } = await supabase
      .from("contrato_parcelas")
      .select("numero")
      .eq("contrato_id", props.contratoId)
      .eq("tenant_id", tenantId);
    if (errExistentes) {
      setSaving(false);
      return toast.error(
        "A locação foi atualizada, mas não foi possível verificar as parcelas: " +
          errExistentes.message,
      );
    }
    const maiorNumero = Math.max(0, ...(existentes ?? []).map((p) => p.numero));
    const erroParcelas = await criarParcelasLocacao(
      props.contratoId,
      tenantId,
      parcelasBase,
      maiorNumero + 1,
    );
    if (erroParcelas) {
      setSaving(false);
      return toast.error(
        "A locação foi atualizada, mas não foi possível criar as novas parcelas: " + erroParcelas,
      );
    }

    // Parcelas a vencer sem boleto: gravadas direto. Parcelas pagas/atrasadas não entram no plano.
    const erroSemBoleto = await aplicarRecalculoSemBoleto(tenantId, plano);
    if (erroSemBoleto) {
      setSaving(false);
      return toast.error(
        "A locação foi atualizada, mas não foi possível atualizar a cobrança das parcelas: " +
          erroSemBoleto,
      );
    }

    // Parcelas com boleto emitido: cancela no Asaas e emite outro com o novo valor (no servidor).
    const comBoleto = plano.filter((i) => i.boleto);
    if (comBoleto.length > 0) {
      let falhas: string[] = [];
      let regeradas = 0;
      try {
        const r = await regerarBoletosLocacao({
          data: {
            contratoId: props.contratoId,
            itens: comBoleto.map((i) => ({
              parcelaId: i.id,
              valor_base: i.valor_base_novo,
              encargos_incluidos: i.encargos_incluidos_novo,
              valor_cobrado: i.valor_novo,
              encargos_detalhe: i.encargos_detalhe_novo,
            })),
          },
        });
        regeradas = r.regeradas;
        falhas = r.erros.map((e) => `parcela ${e.numero ?? "?"}: ${e.mensagem}`);
      } catch (err) {
        falhas = [err instanceof Error ? err.message : "falha ao regerar os boletos"];
      }
      if (falhas.length > 0) {
        setSaving(false);
        return toast.error(
          `A locação foi atualizada, mas ${falhas.length} de ${comBoleto.length} boleto(s) não foram regerados (${regeradas} ok). ${falhas.join(" ")}`,
          { duration: 20000 },
        );
      }
    }

    setSaving(false);
    toast.success(
      plano.length > 0
        ? `Locação atualizada (${plano.length} parcela(s) a vencer recalculada(s)${quantidadeComBoleto(plano) > 0 ? `, ${quantidadeComBoleto(plano)} com boleto regerado no Asaas` : ""})`
        : "Locação atualizada",
    );
    await gerarRascunhoContrato(props.contratoId);
    navigate({ to: "/app/locacao" });
  }

  const novo = form.novo_imovel;
  const tituloNovo = `${TIPO_LABEL[novo.tipo] ?? ""} – ${novo.logradouro}, ${novo.numero} – ${novo.bairro}`;
  const mensais = valoresMensais(form);
  // Cada encargo no Resumo: "(cobrado no aluguel)" quando marcado; "(informativo)" caso contrário.
  const encargosResumo: [string, string][] = [
    { rotulo: "IPTU", valor: mensais.iptu, marcado: mensais.flags.valor_iptu === true },
    {
      rotulo: "Condomínio",
      valor: mensais.condominio,
      marcado: mensais.flags.valor_condominio === true,
    },
    { rotulo: "Seguro", valor: mensais.seguro, marcado: mensais.flags.valor_seguro === true },
  ].map(({ rotulo, valor, marcado }): [string, string] => [
    rotulo,
    valor > 0
      ? `${formatBRL(valor)} (${marcado ? "cobrado no aluguel" : "informativo"})`
      : "Não informado",
  ]);
  const taxasResumo = mensais.taxas.map((t): [string, string] => [
    t.descricao,
    `${formatBRL(t.valor)} (${t.incluir ? "cobrado no aluguel" : "informativo"})`,
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-8">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/app/locacao">
          <ChevronLeft className="mr-1 h-4 w-4" /> Voltar
        </Link>
      </Button>

      <header>
        <h1 className="text-2xl font-bold">{editando ? "Editar locação" : "Nova locação"}</h1>
        <p className="text-sm text-muted-foreground">
          {editando
            ? "Altere os dados da locação. O Jurídico usa estes dados para gerar o contrato."
            : "Cadastre a locação aqui. O Jurídico usa estes dados para gerar o contrato."}
        </p>
      </header>

      <RecalculoParcelasDialog
        open={recalculoPendente !== null}
        itens={recalculoPendente ?? []}
        salvando={saving}
        onCancelar={() => setRecalculoPendente(null)}
        onConfirmar={() => {
          const plano = recalculoPendente ?? [];
          setRecalculoPendente(null);
          void confirmar(null, plano);
        }}
      />

      <ol className="flex flex-wrap gap-2 text-sm">
        {STEPS.map((nome, i) => (
          <li
            key={nome}
            className={`flex items-center gap-2 rounded-full border px-3 py-1 ${
              i === etapa ? "border-primary font-semibold text-primary" : "text-muted-foreground"
            }`}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs">
              {i < etapa ? <Check className="h-3 w-3" /> : i + 1}
            </span>
            {nome}
          </li>
        ))}
      </ol>

      <form onSubmit={confirmar} className="space-y-6 rounded-xl border bg-card p-6">
        {etapa === 0 && (
          <section className="space-y-4">
            <h2 className="text-base font-semibold">1. Imóvel</h2>
            {imovelNovoVisivel && (
              <div>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => set("imovel_modo", "existente")}
                >
                  ← Escolher imóvel já cadastrado
                </Button>
              </div>
            )}

            {!imovelNovoVisivel ? (
              <div className="space-y-1">
                <Label>Imóvel</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm md:max-w-md"
                    value={form.imovel_id}
                    disabled={carregandoImoveis}
                    aria-invalid={!!erros["imovel_id"]}
                    onChange={(e) => set("imovel_id", e.target.value)}
                  >
                    <option value="">
                      {carregandoImoveis ? "Carregando imóveis…" : "Selecione um imóvel"}
                    </option>
                    {opcoesImovel.map((im) => (
                      <option key={im.id} value={im.id}>
                        {im.titulo}
                        {imoveis.some((i) => i.id === im.id)
                          ? ""
                          : " (indisponível para nova locação)"}
                      </option>
                    ))}
                  </select>
                  {podeCadastrarImovelNovo(modo) && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0"
                      onClick={() => set("imovel_modo", "novo")}
                    >
                      Cadastrar novo imóvel
                    </Button>
                  )}
                </div>
                {!carregandoImoveis && imoveis.length === 0 && !imovelAtual && (
                  <p className="text-xs text-muted-foreground">
                    {podeCadastrarImovelNovo(modo)
                      ? "Nenhum imóvel disponível para locação. Cadastre um novo imóvel ou ajuste em Imóveis."
                      : "Nenhum imóvel disponível para locação. Cadastre o imóvel em Imóveis."}
                  </p>
                )}
                {erros["imovel_id"] && (
                  <p className="text-xs text-destructive">{erros["imovel_id"]}</p>
                )}
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <Campo label="Tipo" erro={erros["novo_imovel.tipo"]}>
                  <select
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={novo.tipo}
                    onChange={(e) => setNovoImovel("tipo", e.target.value)}
                  >
                    {TIPOS_IMOVEL.map((t) => (
                      <option key={t} value={t}>
                        {TIPO_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo label="Logradouro" erro={erros["novo_imovel.logradouro"]}>
                  <Input
                    value={novo.logradouro}
                    onChange={(e) => setNovoImovel("logradouro", e.target.value)}
                  />
                </Campo>
                <Campo label="Número" erro={erros["novo_imovel.numero"]}>
                  <Input
                    value={novo.numero}
                    onChange={(e) => setNovoImovel("numero", e.target.value)}
                  />
                </Campo>
                <Campo label="Complemento" erro={erros["novo_imovel.complemento"]}>
                  <Input
                    value={novo.complemento}
                    onChange={(e) => setNovoImovel("complemento", e.target.value)}
                  />
                </Campo>
                <Campo label="Bairro" erro={erros["novo_imovel.bairro"]}>
                  <Input
                    value={novo.bairro}
                    onChange={(e) => setNovoImovel("bairro", e.target.value)}
                  />
                </Campo>
                <Campo label="Cidade" erro={erros["novo_imovel.cidade"]}>
                  <Input
                    value={novo.cidade}
                    onChange={(e) => setNovoImovel("cidade", e.target.value)}
                  />
                </Campo>
                <Campo label="UF" erro={erros["novo_imovel.uf"]}>
                  <Input
                    maxLength={2}
                    placeholder="SP"
                    value={novo.uf}
                    onChange={(e) => setNovoImovel("uf", e.target.value.toUpperCase())}
                  />
                </Campo>
                <Campo label="CEP" erro={erros["novo_imovel.cep"]}>
                  <Input
                    inputMode="numeric"
                    placeholder="00000-000"
                    value={novo.cep}
                    onChange={(e) => setNovoImovel("cep", e.target.value)}
                  />
                </Campo>
                <Campo label="Dormitórios (quartos)" erro={erros["novo_imovel.quartos"]}>
                  <Input
                    inputMode="numeric"
                    value={novo.quartos}
                    onChange={(e) => setNovoImovel("quartos", e.target.value)}
                  />
                </Campo>
                <Campo label="Banheiros" erro={erros["novo_imovel.banheiros"]}>
                  <Input
                    inputMode="numeric"
                    value={novo.banheiros}
                    onChange={(e) => setNovoImovel("banheiros", e.target.value)}
                  />
                </Campo>
                <div className="space-y-2 md:col-span-2">
                  <Label>Características</Label>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                    <CheckItem
                      label="Sala"
                      checked={novo.sala}
                      onChange={(v) => setNovoImovel("sala", v)}
                    />
                    <CheckItem
                      label="Cozinha"
                      checked={novo.cozinha}
                      onChange={(v) => setNovoImovel("cozinha", v)}
                    />
                    <CheckItem
                      label="Quintal"
                      checked={novo.quintal}
                      onChange={(v) => setNovoImovel("quintal", v)}
                    />
                    <CheckItem
                      label="Área de serviço"
                      checked={novo.area_servico}
                      onChange={(v) => setNovoImovel("area_servico", v)}
                    />
                  </div>
                  <Input
                    placeholder="Outras características, separadas por vírgula"
                    value={novo.outras}
                    onChange={(e) => setNovoImovel("outras", e.target.value)}
                  />
                </div>
              </div>
            )}
          </section>
        )}

        {etapa === 1 && (
          <section className="space-y-4">
            <h2 className="text-base font-semibold">2. Partes</h2>
            <Tabs value={abaPartesAtiva} onValueChange={setAbaPartes}>
              <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
                {abasPartes.map((aba) => (
                  <TabsTrigger key={aba.value} value={aba.value} className="whitespace-normal">
                    {rotuloAba(aba)}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="locador" className="space-y-4">
                <CabecalhoParte
                  titulo="Locador (proprietário)"
                  nome={form.locador.nome}
                  checagens={checagensDaAba("locador", form).checagens}
                />
                <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                  <div>
                    <Label htmlFor="representado">Representado por procurador?</Label>
                    <p className="text-xs text-muted-foreground">
                      Marque se outra pessoa assina em nome do locador.
                    </p>
                  </div>
                  <Switch
                    id="representado"
                    checked={form.locador.representado}
                    onCheckedChange={(v) =>
                      setForm((f) => ({ ...f, locador: { ...f.locador, representado: v } }))
                    }
                  />
                </div>
                <ParteCampos
                  prefixo="locador"
                  valor={form.locador}
                  erros={erros}
                  onChange={setLocador}
                  chavePixObrigatoria
                />
              </TabsContent>

              {form.locador.representado && (
                <TabsContent value="procurador" className="space-y-4">
                  <CabecalhoParte
                    titulo="Procurador do locador"
                    nome={form.locador.procurador.nome}
                    checagens={checagensDaAba("procurador", form).checagens}
                  />
                  <div className="space-y-3 rounded-md border border-dashed p-3">
                    <Campo label="Nome completo" erro={erros["locador.procurador.nome"]}>
                      <Input
                        value={form.locador.procurador.nome}
                        onChange={(e) => setProcurador("nome", e.target.value)}
                      />
                    </Campo>
                    <Campo label="CPF" erro={erros["locador.procurador.documento"]}>
                      <Input
                        inputMode="numeric"
                        value={form.locador.procurador.documento}
                        onChange={(e) => setProcurador("documento", e.target.value)}
                      />
                    </Campo>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Campo label="RG (número)" erro={erros["locador.procurador.rg"]}>
                        <Input
                          value={form.locador.procurador.rg}
                          onChange={(e) => setProcurador("rg", e.target.value)}
                        />
                      </Campo>
                      <Campo label="Órgão expedidor" erro={erros["locador.procurador.rg_orgao"]}>
                        <Input
                          placeholder="Ex.: SSP/SP"
                          value={form.locador.procurador.rg_orgao}
                          onChange={(e) => setProcurador("rg_orgao", e.target.value)}
                        />
                      </Campo>
                    </div>
                    <Campo label="CRECI" erro={erros["locador.procurador.creci"]}>
                      <Input
                        value={form.locador.procurador.creci}
                        onChange={(e) => setProcurador("creci", e.target.value)}
                      />
                    </Campo>
                  </div>
                </TabsContent>
              )}

              {requerConjuge(form.locador.estado_civil) && (
                <TabsContent value="conjuge-locador" className="space-y-4">
                  <CabecalhoParte
                    titulo="Cônjuge do locador"
                    nome={form.locador.conjuge_nome}
                    checagens={checagensDaAba("conjuge-locador", form).checagens}
                  />
                  <ParteCampos
                    prefixo="locador"
                    secao="conjuge"
                    valor={form.locador}
                    erros={erros}
                    onChange={setLocador}
                  />
                </TabsContent>
              )}

              <TabsContent value="locatario" className="space-y-4">
                <CabecalhoParte
                  titulo="Locatário (inquilino)"
                  nome={form.locatario.nome}
                  checagens={checagensDaAba("locatario", form).checagens}
                />
                <div className="space-y-2 rounded-md border p-3 text-sm">
                  <p>
                    <span className="font-medium">Locatário:</span> quem aluga o imóvel e assina o
                    contrato. Pague o aluguel e responde pelas obrigações da locação.
                  </p>
                  <p className="font-medium">Documentos do locatário</p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {DOCUMENTOS_LOCATARIO.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    Itens do checklist padrão de locação. Acompanhe no checklist do contrato.
                  </p>
                </div>
                <ParteCampos
                  prefixo="locatario"
                  valor={form.locatario}
                  erros={erros}
                  onChange={setLocatario}
                  consultaCredito={{ parteId: ids.locatario ?? null }}
                />
              </TabsContent>

              {requerConjuge(form.locatario.estado_civil) && (
                <TabsContent value="conjuge-locatario" className="space-y-4">
                  <CabecalhoParte
                    titulo="Cônjuge do locatário"
                    nome={form.locatario.conjuge_nome}
                    checagens={checagensDaAba("conjuge-locatario", form).checagens}
                  />
                  <ParteCampos
                    prefixo="locatario"
                    secao="conjuge"
                    valor={form.locatario}
                    erros={erros}
                    onChange={setLocatario}
                  />
                </TabsContent>
              )}
            </Tabs>
          </section>
        )}

        {etapa === 2 && (
          <section className="grid gap-4 md:grid-cols-2">
            <h2 className="text-base font-semibold md:col-span-2">3. Valores e condições</h2>

            <Campo label="Aluguel mensal (R$)" erro={erros["aluguel"]}>
              <CampoMoeda value={form.aluguel} onChange={(v) => set("aluguel", v)} />
            </Campo>

            <div className="space-y-2">
              <Campo label="IPTU mensal (R$) — opcional" erro={erros["valor_iptu"]}>
                <CampoMoeda value={form.valor_iptu} onChange={(v) => set("valor_iptu", v)} />
              </Campo>
              <CheckItem
                label="Incluir na cobrança do aluguel"
                checked={form.encargos_na_cobranca.valor_iptu}
                onChange={(m) => alterarEncargoCobranca("valor_iptu", m)}
              />
            </div>

            <div className="space-y-2">
              <Campo label="Condomínio (R$) — opcional" erro={erros["valor_condominio"]}>
                <CampoMoeda
                  value={form.valor_condominio}
                  onChange={(v) => set("valor_condominio", v)}
                />
              </Campo>
              <CheckItem
                label="Incluir na cobrança do aluguel"
                checked={form.encargos_na_cobranca.valor_condominio}
                onChange={(m) => alterarEncargoCobranca("valor_condominio", m)}
              />
            </div>

            <div className="space-y-2">
              <Campo label="Seguro (R$) — opcional" erro={erros["valor_seguro"]}>
                <CampoMoeda value={form.valor_seguro} onChange={(v) => set("valor_seguro", v)} />
              </Campo>
              <CheckItem
                label="Incluir na cobrança do aluguel"
                checked={form.encargos_na_cobranca.valor_seguro}
                onChange={(m) => alterarEncargoCobranca("valor_seguro", m)}
              />
            </div>

            <div className="md:col-span-2">
              <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={form.deduzir_encargos_locador}
                  onCheckedChange={(m) =>
                    setForm((f) => ({ ...f, deduzir_encargos_locador: m === true }))
                  }
                />
                <span>
                  <span className="block font-medium">
                    Deduzir encargos marcados do valor recebido pelo locador
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Desligado (padrão): os encargos marcados aparecem só como informação no recibo e
                    no comprovante do locador, que recebe o valor total cobrado. Ligado: esses
                    encargos aparecem como descontos do valor recebido pelo locador (ex.: quando ele
                    repassa o IPTU ou o condomínio). Não altera parcelas, boletos nem repasses já
                    gerados.
                  </span>
                </span>
              </label>
            </div>

            <Campo label="Dia de vencimento (1 a 28)" erro={erros["dia_vencimento"]}>
              <Input
                type="number"
                min={1}
                max={28}
                value={form.dia_vencimento}
                onChange={(e) => set("dia_vencimento", e.target.value)}
              />
            </Campo>

            <Campo label="Data de início" erro={erros["data_inicio"]}>
              <Input
                type="date"
                value={form.data_inicio}
                onChange={(e) => set("data_inicio", e.target.value)}
              />
            </Campo>

            <Campo label="Prazo (meses)" erro={erros["prazo_meses"]}>
              <Input
                type="number"
                min={1}
                max={360}
                value={form.prazo_meses}
                onChange={(e) => set("prazo_meses", e.target.value)}
              />
            </Campo>

            <Campo
              label="Taxa de administração (%) desta locação"
              erro={erros["taxa_administracao_percentual"]}
            >
              <Input
                inputMode="decimal"
                placeholder="Ex.: 10"
                value={form.taxa_administracao_percentual}
                onChange={(e) => set("taxa_administracao_percentual", e.target.value)}
              />
            </Campo>

            <Campo label="Índice de reajuste" erro={erros["indice_reajuste"]}>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form.indice_reajuste}
                onChange={(e) => set("indice_reajuste", e.target.value as IndiceReajuste)}
              >
                {INDICES_REAJUSTE.map((i) => (
                  <option key={i} value={i}>
                    {i === "IPCA" ? "IPCA (padrão)" : i}
                  </option>
                ))}
              </select>
            </Campo>

            <div className="space-y-3 rounded-md border p-3 md:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Outras taxas mensais</Label>
                  <p className="text-xs text-muted-foreground">
                    Taxas extras cobradas todo mês (ex.: taxa de água, limpeza). Opcional.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={adicionarTaxa}
                  disabled={form.taxas.length >= MAX_TAXAS}
                >
                  <Plus className="mr-1 h-4 w-4" /> Adicionar taxa
                </Button>
              </div>
              {form.taxas.length === 0 && (
                <p className="text-sm text-muted-foreground">Nenhuma taxa adicional.</p>
              )}
              {form.taxas.map((t, i) => (
                <div key={t.id} className="grid gap-2 md:grid-cols-[1fr_200px_auto] md:items-start">
                  <Campo label={`Descrição da taxa ${i + 1}`} erro={erros[`taxas.${i}.descricao`]}>
                    <Input
                      placeholder="Ex.: Taxa de água"
                      value={t.descricao}
                      onChange={(e) => alterarTaxa(t.id, "descricao", e.target.value)}
                    />
                  </Campo>
                  <Campo label="Valor (R$)" erro={erros[`taxas.${i}.valor`]}>
                    <CampoMoeda value={t.valor} onChange={(v) => alterarTaxa(t.id, "valor", v)} />
                  </Campo>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover taxa ${i + 1}`}
                    className="md:mt-7"
                    onClick={() => removerTaxa(t.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  <div className="md:col-span-3">
                    <CheckItem
                      label="Incluir na cobrança do aluguel"
                      checked={t.incluir}
                      onChange={(m) => alterarTaxaIncluir(t.id, m)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-md border p-3 md:col-span-2">
              <div>
                <Label htmlFor="renovacao">Renovação automática</Label>
                <p className="text-xs text-muted-foreground">
                  O contrato renova ao fim do prazo, salvo aviso em contrário.
                </p>
              </div>
              <Switch
                id="renovacao"
                checked={form.renovacao_automatica}
                onCheckedChange={(v) => set("renovacao_automatica", v)}
              />
            </div>

            <div className="space-y-3 rounded-md border p-3 md:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={form.comissao_retida}
                  onCheckedChange={(v) => set("comissao_retida", v === true)}
                />
                A imobiliária já reteve a comissão de locação direto do 1º aluguel
              </label>
              {form.comissao_retida && (
                <div className="grid gap-4 md:grid-cols-2">
                  <Campo label="Comissão (%)" erro={erros["comissao_percentual"]}>
                    <Input
                      inputMode="decimal"
                      placeholder="Ex.: 100"
                      value={form.comissao_percentual}
                      onChange={(e) => set("comissao_percentual", e.target.value)}
                    />
                  </Campo>
                  <div className="space-y-1">
                    <Label>Valor da comissão</Label>
                    <p className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm">
                      {(() => {
                        const aluguel = parseMoedaInput(form.aluguel) ?? 0;
                        const pct = parsePercentual(form.comissao_percentual);
                        return pct !== undefined && Number.isFinite(pct)
                          ? formatBRL(Math.round(((aluguel * pct) / 100) * 100) / 100)
                          : "—";
                      })()}
                    </p>
                    <p className="text-xs text-muted-foreground">Calculado: aluguel × %.</p>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-md border p-3 md:col-span-2">
              <div>
                <Label htmlFor="garantia-tipo">Garantia locatícia</Label>
                <p className="text-xs text-muted-foreground">
                  Escolha uma garantia. A lei não permite cumular mais de uma no mesmo contrato (Lei
                  8.245/1991, art. 37, parágrafo único). Seguro incêndio é seguro do imóvel, não
                  garantia locatícia: informe a apólice e a vigência.
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Campo label="Tipo de garantia" erro={erros["garantia.tipo"]}>
                  <select
                    id="garantia-tipo"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={form.garantia.tipo}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, garantia: { ...f.garantia, tipo: e.target.value } }))
                    }
                  >
                    {TIPOS_GARANTIA.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </Campo>
                {form.garantia.tipo === "fiador" && (
                  <>
                    <p className="md:col-span-2 text-xs text-muted-foreground">
                      Dados mínimos do fiador. Ele assina o contrato como garantidor da locação.
                    </p>
                    <Campo label="Nome do fiador" erro={erros["garantia.fiador_nome"]}>
                      <Input
                        value={form.garantia.fiador_nome}
                        onChange={(e) => setGarantia("fiador_nome", e.target.value)}
                      />
                    </Campo>
                    <Campo label="CPF ou CNPJ do fiador" erro={erros["garantia.fiador_documento"]}>
                      <Input
                        value={form.garantia.fiador_documento}
                        onChange={(e) => setGarantia("fiador_documento", e.target.value)}
                      />
                    </Campo>
                    <Campo label="Telefone do fiador" erro={erros["garantia.fiador_telefone"]}>
                      <Input
                        value={form.garantia.fiador_telefone}
                        onChange={(e) => setGarantia("fiador_telefone", e.target.value)}
                      />
                    </Campo>
                  </>
                )}
                {form.garantia.tipo === "seguro_incendio" && (
                  <>
                    <Campo label="Seguradora" erro={erros["garantia.seguradora"]}>
                      <Input
                        value={form.garantia.seguradora}
                        onChange={(e) => setGarantia("seguradora", e.target.value)}
                      />
                    </Campo>
                    <Campo label="Número da apólice" erro={erros["garantia.apolice"]}>
                      <Input
                        value={form.garantia.apolice}
                        onChange={(e) => setGarantia("apolice", e.target.value)}
                      />
                    </Campo>
                    <Campo label="Vigência: início" erro={erros["garantia.vigencia_inicio"]}>
                      <Input
                        type="date"
                        value={form.garantia.vigencia_inicio}
                        onChange={(e) => setGarantia("vigencia_inicio", e.target.value)}
                      />
                    </Campo>
                    <Campo label="Vigência: fim" erro={erros["garantia.vigencia_fim"]}>
                      <Input
                        type="date"
                        value={form.garantia.vigencia_fim}
                        onChange={(e) => setGarantia("vigencia_fim", e.target.value)}
                      />
                    </Campo>
                  </>
                )}
              </div>
            </div>

            <Campo label="Observações" erro={erros["observacoes"]} className="md:col-span-2">
              <Textarea
                rows={3}
                value={form.observacoes}
                onChange={(e) => set("observacoes", e.target.value)}
              />
            </Campo>
          </section>
        )}

        {etapa === 3 && (
          <section className="space-y-4 text-sm">
            <h2 className="text-base font-semibold">4. Resumo</h2>

            <BlocoResumo
              titulo="Imóvel"
              itens={
                form.imovel_modo === "existente"
                  ? [
                      ["Imóvel", imovelSelecionado?.titulo ?? "—"],
                      [
                        "Endereço",
                        [
                          imovelSelecionado?.endereco_logradouro,
                          imovelSelecionado?.endereco_numero,
                          imovelSelecionado?.endereco_bairro,
                          imovelSelecionado?.endereco_cidade,
                        ]
                          .filter(Boolean)
                          .join(", ") || "—",
                      ],
                    ]
                  : [
                      ["Imóvel", tituloNovo],
                      [
                        "Endereço",
                        [
                          novo.logradouro,
                          novo.numero,
                          novo.complemento,
                          novo.bairro,
                          novo.cidade,
                          novo.uf,
                          novo.cep,
                        ]
                          .filter(Boolean)
                          .join(", "),
                      ],
                      [
                        "Dormitórios / banheiros",
                        `${novo.quartos || "—"} / ${novo.banheiros || "—"}`,
                      ],
                      ["Características", caracteristicasDe(novo).join(", ") || "—"],
                    ]
              }
            />

            <BlocoResumo
              titulo="Locador"
              itens={[
                ["Nome", form.locador.nome],
                ["Nacionalidade", form.locador.nacionalidade],
                ["Estado civil", form.locador.estado_civil],
                ["Profissão", form.locador.profissao],
                ["CPF / CNPJ", form.locador.documento],
                ["RG", rgComposto(form.locador.rg, form.locador.rg_orgao) ?? ""],
                ["Nascimento", formatData(form.locador.data_nascimento)],
                ["Endereço", enderecoComposto(form.locador) ?? ""],
                ["Chave PIX", form.locador.chave_pix],
                [
                  "Contato",
                  [form.locador.email, form.locador.telefone].filter(Boolean).join(" · "),
                ],
                ...(requerConjuge(form.locador.estado_civil)
                  ? ([["Cônjuge", form.locador.conjuge_nome]] as [string, string][])
                  : []),
              ]}
            />

            {form.locador.representado && (
              <BlocoResumo
                titulo="Procurador do locador"
                itens={[
                  ["Nome", form.locador.procurador.nome],
                  ["CPF", form.locador.procurador.documento],
                  [
                    "RG",
                    rgComposto(form.locador.procurador.rg, form.locador.procurador.rg_orgao) ?? "",
                  ],
                  ["CRECI", form.locador.procurador.creci],
                  ["Relação", "representa o locador"],
                ]}
              />
            )}

            <BlocoResumo
              titulo="Locatário"
              itens={[
                ["Nome", form.locatario.nome],
                ["Nacionalidade", form.locatario.nacionalidade],
                ["Estado civil", form.locatario.estado_civil],
                ["Profissão", form.locatario.profissao],
                ["CPF / CNPJ", form.locatario.documento],
                ["RG", rgComposto(form.locatario.rg, form.locatario.rg_orgao) ?? ""],
                ["Nascimento", formatData(form.locatario.data_nascimento)],
                ["Endereço", enderecoComposto(form.locatario) ?? ""],
                ["Chave PIX", form.locatario.chave_pix],
                [
                  "Contato",
                  [form.locatario.email, form.locatario.telefone].filter(Boolean).join(" · "),
                ],
                ...(requerConjuge(form.locatario.estado_civil)
                  ? ([["Cônjuge", form.locatario.conjuge_nome]] as [string, string][])
                  : []),
              ]}
            />

            <BlocoResumo
              titulo="Valores mensais"
              itens={[
                ["Aluguel (valor base)", formatBRL(mensais.aluguel)],
                ...encargosResumo,
                ...taxasResumo,
                ["Cobrança mensal (aluguel + encargos incluídos)", formatBRL(mensais.cobranca)],
              ]}
            />

            <BlocoResumo
              titulo="Condições"
              itens={[
                ["Vencimento", `Dia ${form.dia_vencimento}`],
                ["Início", formatData(form.data_inicio)],
                [
                  "Prazo",
                  `${form.prazo_meses} meses (até ${formatData(somarMeses(form.data_inicio, Number(form.prazo_meses) || 0))})`,
                ],
                ["Renovação automática", form.renovacao_automatica ? "Sim" : "Não"],
                [
                  "Taxa de administração",
                  form.taxa_administracao_percentual
                    ? `${form.taxa_administracao_percentual}%`
                    : "Não informada",
                ],
                ["Reajuste", form.indice_reajuste],
                [
                  "Comissão do 1º aluguel",
                  form.comissao_retida
                    ? `${form.comissao_percentual || "—"}% (já retida pela imobiliária)`
                    : "Não retida no 1º aluguel",
                ],
                [
                  "Garantia",
                  TIPOS_GARANTIA.find((t) => t.value === form.garantia.tipo)?.label ?? "—",
                ],
              ]}
            />

            <p className="text-xs text-muted-foreground">
              {editando
                ? "As alterações são salvas na locação existente. Ela continua como rascunho até o Jurídico gerar o contrato."
                : "A locação será salva como rascunho, pronta para o Jurídico gerar o contrato."}
            </p>
          </section>
        )}

        <footer className="flex items-center justify-between border-t pt-4">
          <Button type="button" variant="outline" onClick={voltar} disabled={etapa === 0 || saving}>
            <ChevronLeft className="mr-1 h-4 w-4" /> Voltar
          </Button>
          {/* keys distintas: o botão "Próximo" (type=button) nunca vira o "Confirmar"
              (type=submit) no mesmo nó DOM. Trocar o type durante o clique faz o navegador
              disparar o submit do formulário, gravando a locação ao avançar de Valores. */}
          {etapa < STEPS.length - 1 ? (
            <Button key="proximo" type="button" onClick={proximo}>
              Próximo <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          ) : (
            <Button key="confirmar" type="submit" disabled={saving}>
              {saving ? "Salvando…" : editando ? "Salvar alterações" : "Confirmar locação"}
            </Button>
          )}
        </footer>
      </form>
    </div>
  );
}

// Consulta de crédito do locatário (botão junto ao CPF). Exige consentimento
// explícito do titular. Sem provedor configurado, o servidor responde com a
// simulação, e a tela mostra o rótulo "Simulação".
function ConsultaCreditoLocatario({ cpf, parteId }: { cpf: string; parteId: string | null }) {
  const consultar = useServerFn(consultarCreditoLocatario);
  const [consentimento, setConsentimento] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [resultado, setResultado] = useState<ConsultaCreditoView | null>(null);
  const cpfDigitos = cpf.replace(/\D/g, "");
  const cpfCompleto = cpfDigitos.length === 11;

  async function executar() {
    if (!consentimento) {
      toast.error("Registre o consentimento do locatário antes de consultar.");
      return;
    }
    setConsultando(true);
    try {
      const retorno = await consultar({
        data: { cpf: cpfDigitos, consentimento: true, parteId },
      });
      setResultado(retorno);
    } catch (err: any) {
      toast.error(err?.message ?? "Não foi possível consultar o crédito.");
    } finally {
      setConsultando(false);
    }
  }

  if (!cpfCompleto) return null;

  return (
    <div className="mt-2 space-y-2 rounded-md border border-border bg-muted/30 p-3">
      <div className="flex items-start gap-2">
        <Checkbox
          id="credito-consentimento"
          checked={consentimento}
          onCheckedChange={(v) => setConsentimento(v === true)}
        />
        <Label htmlFor="credito-consentimento" className="text-xs font-normal leading-snug">
          O locatário autorizou a consulta de crédito com a finalidade de análise da locação (LGPD).
        </Label>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={executar} disabled={consultando}>
        {consultando ? "Consultando…" : "Consultar crédito"}
      </Button>

      {resultado && (
        <div className="space-y-1 rounded-md border border-border bg-background p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={resultado.simulado ? "secondary" : "default"}>
              {resultado.simulado ? "Simulação" : resultado.provedorNome}
            </Badge>
            {resultado.resultado.score !== null && (
              <span className="font-medium">Score: {resultado.resultado.score}</span>
            )}
          </div>
          <p>{resultado.resultado.resumo}</p>
          {resultado.resultado.pendencias.map((p) => (
            <p key={p} className="text-muted-foreground">
              {p}
            </p>
          ))}
          {resultado.simulado && (
            <p className="text-muted-foreground">
              Simulação derivada do CPF, sem consulta a bureau de crédito.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Campo({
  label,
  erro,
  className,
  children,
}: {
  label: string;
  erro?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`space-y-1 ${className ?? ""}`}>
      <Label>{label}</Label>
      {children}
      {erro && <p className="text-xs text-destructive">{erro}</p>}
    </div>
  );
}

function CheckItem({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 rounded-md border p-2 text-sm">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      {label}
    </label>
  );
}

const ESTADO_CIVIL_OPCOES = ["", ...ESTADOS_CIVIS] as const;

// Busca opcional de CEP (ViaCEP, mesmo serviço usado no cadastro de imóveis). Falha silenciosa.
async function consultarCep(cep: string): Promise<{
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
} | null> {
  const clean = cep.replace(/\D/g, "");
  if (clean.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
    const json = await res.json();
    if (json.erro) return null;
    return {
      logradouro: json.logradouro ?? "",
      bairro: json.bairro ?? "",
      cidade: json.localidade ?? "",
      uf: json.uf ?? "",
    };
  } catch {
    return null;
  }
}

function ParteCampos({
  valor,
  erros,
  prefixo,
  onChange,
  chavePixObrigatoria = false,
  secao = "principal",
  consultaCredito,
}: {
  valor: ParteBaseForm;
  erros: Record<string, string>;
  prefixo: string;
  onChange: (k: keyof ParteBaseForm, v: string) => void;
  chavePixObrigatoria?: boolean;
  // Cada aba de Partes mostra ou os dados da parte ou os dados do cônjuge.
  secao?: "principal" | "conjuge";
  // Quando presente (aba Locatário), mostra o botão de consulta de crédito junto ao CPF.
  consultaCredito?: { parteId: string | null };
}) {
  const erro = (campo: string) => erros[`${prefixo}.${campo}`];
  const [buscandoCep, setBuscandoCep] = useState(false);
  const comConjuge = requerConjuge(valor.estado_civil);
  const cepCompleto = valor.cep.replace(/\D/g, "").length === 8;

  async function buscarCep() {
    setBuscandoCep(true);
    const dados = await consultarCep(valor.cep);
    setBuscandoCep(false);
    if (!dados) {
      toast.error("CEP não encontrado. Preencha o endereço manualmente.");
      return;
    }
    if (dados.logradouro) onChange("logradouro", dados.logradouro);
    if (dados.bairro) onChange("bairro", dados.bairro);
    if (dados.cidade) onChange("cidade", dados.cidade);
    if (dados.uf) onChange("uf", dados.uf);
  }

  return (
    <div className="space-y-3">
      {secao === "principal" && (
        <>
          <LeituraDocumentoIdentidade
            onExtraidos={(campos) => {
              // Preenche para revisão; nunca grava no banco. Só campos lidos com sucesso.
              for (const [campo, valorLido] of Object.entries(campos)) {
                onChange(campo as keyof ParteBaseForm, valorLido);
              }
            }}
          />
          <Campo label="Nome completo" erro={erro("nome")}>
            <Input value={valor.nome} onChange={(e) => onChange("nome", e.target.value)} />
          </Campo>
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="Nacionalidade" erro={erro("nacionalidade")}>
              <Input
                value={valor.nacionalidade}
                onChange={(e) => onChange("nacionalidade", e.target.value)}
              />
            </Campo>
            <Campo label="Estado civil" erro={erro("estado_civil")}>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={valor.estado_civil}
                onChange={(e) => onChange("estado_civil", e.target.value)}
              >
                {ESTADO_CIVIL_OPCOES.map((op) => (
                  <option key={op || "vazio"} value={op}>
                    {op || "Não informado"}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
          <Campo label="Profissão" erro={erro("profissao")}>
            <Input
              value={valor.profissao}
              onChange={(e) => onChange("profissao", e.target.value)}
            />
          </Campo>
          <Campo label="CPF / CNPJ" erro={erro("documento")}>
            <Input
              value={valor.documento}
              onChange={(e) => onChange("documento", e.target.value)}
            />
            {consultaCredito && (
              <ConsultaCreditoLocatario cpf={valor.documento} parteId={consultaCredito.parteId} />
            )}
          </Campo>
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="RG (número)" erro={erro("rg")}>
              <Input value={valor.rg} onChange={(e) => onChange("rg", e.target.value)} />
            </Campo>
            <Campo label="Órgão expedidor" erro={erro("rg_orgao")}>
              <Input
                placeholder="Ex.: SSP/SP"
                value={valor.rg_orgao}
                onChange={(e) => onChange("rg_orgao", e.target.value)}
              />
            </Campo>
          </div>
          <Campo label="Data de nascimento" erro={erro("data_nascimento")}>
            <Input
              type="date"
              value={valor.data_nascimento}
              onChange={(e) => onChange("data_nascimento", e.target.value)}
            />
          </Campo>

          <div className="space-y-3 rounded-md border border-dashed p-3">
            <h4 className="text-sm font-semibold">Endereço</h4>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <Campo label="CEP" erro={erro("cep")}>
                <Input
                  inputMode="numeric"
                  placeholder="00000-000"
                  value={valor.cep}
                  onChange={(e) => onChange("cep", e.target.value)}
                />
              </Campo>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={buscarCep}
                disabled={!cepCompleto || buscandoCep}
              >
                {buscandoCep ? "Buscando…" : "Buscar CEP"}
              </Button>
            </div>
            <Campo label="Logradouro" erro={erro("logradouro")}>
              <Input
                value={valor.logradouro}
                onChange={(e) => onChange("logradouro", e.target.value)}
              />
            </Campo>
            <div className="grid gap-2 sm:grid-cols-2">
              <Campo label="Número" erro={erro("numero")}>
                <Input value={valor.numero} onChange={(e) => onChange("numero", e.target.value)} />
              </Campo>
              <Campo label="Complemento" erro={erro("complemento")}>
                <Input
                  value={valor.complemento}
                  onChange={(e) => onChange("complemento", e.target.value)}
                />
              </Campo>
            </div>
            <Campo label="Bairro" erro={erro("bairro")}>
              <Input value={valor.bairro} onChange={(e) => onChange("bairro", e.target.value)} />
            </Campo>
            <div className="grid grid-cols-[1fr_96px] gap-2">
              <Campo label="Cidade" erro={erro("cidade")}>
                <Input value={valor.cidade} onChange={(e) => onChange("cidade", e.target.value)} />
              </Campo>
              <Campo label="UF" erro={erro("uf")}>
                <Input
                  maxLength={2}
                  placeholder="SP"
                  value={valor.uf}
                  onChange={(e) => onChange("uf", e.target.value.toUpperCase())}
                />
              </Campo>
            </div>
          </div>

          <Campo
            label={chavePixObrigatoria ? "Chave PIX para repasse *" : "Chave PIX (opcional)"}
            erro={erro("chave_pix")}
          >
            <Input
              placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória"
              value={valor.chave_pix}
              onChange={(e) => onChange("chave_pix", e.target.value)}
            />
            {chavePixObrigatoria && (
              <p className="text-xs text-muted-foreground">
                Conta do proprietário que recebe o repasse dos aluguéis.
              </p>
            )}
          </Campo>
          <Campo label="E-mail" erro={erro("email")}>
            <Input
              type="email"
              value={valor.email}
              onChange={(e) => onChange("email", e.target.value)}
            />
          </Campo>
          <Campo label="Telefone" erro={erro("telefone")}>
            <Input value={valor.telefone} onChange={(e) => onChange("telefone", e.target.value)} />
          </Campo>
        </>
      )}

      {secao === "conjuge" && comConjuge && (
        <div className="space-y-3 rounded-md border border-primary/40 p-3">
          <h4 className="text-sm font-semibold">Cônjuge</h4>
          <Campo label="Nome completo" erro={erro("conjuge_nome")}>
            <Input
              value={valor.conjuge_nome}
              onChange={(e) => onChange("conjuge_nome", e.target.value)}
            />
          </Campo>
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="CPF" erro={erro("conjuge_documento")}>
              <Input
                inputMode="numeric"
                value={valor.conjuge_documento}
                onChange={(e) => onChange("conjuge_documento", e.target.value)}
              />
            </Campo>
            <Campo label="RG" erro={erro("conjuge_rg")}>
              <Input
                value={valor.conjuge_rg}
                onChange={(e) => onChange("conjuge_rg", e.target.value)}
              />
            </Campo>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="Data de nascimento" erro={erro("conjuge_data_nascimento")}>
              <Input
                type="date"
                value={valor.conjuge_data_nascimento}
                onChange={(e) => onChange("conjuge_data_nascimento", e.target.value)}
              />
            </Campo>
            <Campo label="Profissão" erro={erro("conjuge_profissao")}>
              <Input
                value={valor.conjuge_profissao}
                onChange={(e) => onChange("conjuge_profissao", e.target.value)}
              />
            </Campo>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="E-mail" erro={erro("conjuge_email")}>
              <Input
                type="email"
                value={valor.conjuge_email}
                onChange={(e) => onChange("conjuge_email", e.target.value)}
              />
            </Campo>
            <Campo label="Telefone" erro={erro("conjuge_telefone")}>
              <Input
                value={valor.conjuge_telefone}
                onChange={(e) => onChange("conjuge_telefone", e.target.value)}
              />
            </Campo>
          </div>
        </div>
      )}
    </div>
  );
}

function BlocoResumo({ titulo, itens }: { titulo: string; itens: [string, string][] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{titulo}</h3>
      <dl className="grid gap-2 md:grid-cols-2">
        {itens.map(([label, valor], i) => (
          <div key={`${i}-${label}`} className="rounded-md border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium">{valor || "—"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
