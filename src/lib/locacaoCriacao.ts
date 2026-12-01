// Contrato de entrada da criação atômica de locação (RPC `criar_imovel_e_locacao`, migração 20261228130000).
//
// Schema puro (sem I/O), testável sem banco. A server function (`locacaoCriacao.functions.ts`)
// valida com este schema antes de chamar a RPC. Campos fora do schema são descartados (z.object
// strip), então o client não consegue gravar colunas que a RPC não mapeia.

import { z } from "zod";

// Data no formato AAAA-MM-DD que existe de fato (rejeita 2026-02-30 e 2026-13-01).
function dataIsoValida(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const dataIso = z.string().refine(dataIsoValida, "Data inválida (AAAA-MM-DD)");
const textoOpcional = z.string().max(500).nullable().optional();
const numeroOpcional = z.number().finite().nullable().optional();

export const imovelNovoSchema = z.object({
  titulo: z.string().trim().min(3).max(200),
  slug: z.string().trim().min(3).max(220),
  tipo: z.enum([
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
  ]),
  endereco_logradouro: z.string().trim().min(3).max(200),
  endereco_numero: z.string().trim().min(1).max(20),
  endereco_complemento: textoOpcional,
  endereco_bairro: z.string().trim().min(2).max(100),
  endereco_cidade: z.string().trim().min(2).max(100),
  endereco_uf: z.string().trim().length(2),
  endereco_cep: textoOpcional,
  quartos: z.number().int().min(0).max(99).nullable().optional(),
  banheiros: z.number().int().min(0).max(99).nullable().optional(),
  caracteristicas: z.array(z.string().max(100)).max(50),
});

export const contratoLocacaoSchema = z.object({
  valor: z.number().positive().max(100_000_000),
  valor_iptu: numeroOpcional,
  valor_condominio: numeroOpcional,
  valor_seguro: numeroOpcional,
  taxas_adicionais: z
    .array(
      z.object({
        descricao: z.string().min(1).max(100),
        valor: z.number().positive(),
        incluir_na_cobranca: z.boolean().optional(),
      }),
    )
    .max(20),
  encargos_na_cobranca: z.record(z.boolean()),
  deduzir_encargos_do_locador: z.boolean(),
  dia_vencimento: z.number().int().min(1).max(28),
  data_inicio: dataIso,
  data_fim: dataIso,
  numero_parcelas: z.number().int().min(1).max(360),
  renovacao_automatica: z.boolean(),
  observacoes: z.string().max(2000).nullable().optional(),
  taxa_administracao_percentual: numeroOpcional,
  indice_reajuste: z.enum(["IPCA", "IGP-M", "INPC"]),
  comissao_primeiro_aluguel_retida: z.boolean(),
  comissao_percentual: numeroOpcional,
  comissao_valor: numeroOpcional,
});

const parteSchema = z.object({
  papel: z.enum(["locador", "procurador", "locatario"]),
  nome: z.string().trim().min(3).max(200),
  documento: z.string().max(30).nullable().optional(),
  email: z.string().max(200).nullable().optional(),
  telefone: z.string().max(30).nullable().optional(),
  nacionalidade: textoOpcional,
  estado_civil: textoOpcional,
  profissao: textoOpcional,
  rg: textoOpcional,
  data_nascimento: z.string().nullable().optional(),
  endereco: textoOpcional,
  chave_pix: textoOpcional,
  cep: textoOpcional,
  logradouro: textoOpcional,
  numero: textoOpcional,
  complemento: textoOpcional,
  bairro: textoOpcional,
  cidade: textoOpcional,
  uf: textoOpcional,
  conjuge: z.unknown().nullable().optional(),
  creci: textoOpcional,
  responsabilidade: textoOpcional,
});

// Uma garantia por contrato (Lei 8.245/1991, art. 37, parágrafo único). O RPC grava só uma linha;
// a trigger trg_locacao_garantia_unica barra uma segunda garantia ativa em qualquer outro caminho.
export const garantiaSchema = z
  .object({
    tipo: z.enum([
      "caucao",
      "fiador",
      "seguro_fianca",
      "titulo_capitalizacao",
      "seguro_incendio",
      "nenhuma",
    ]),
    dados: z.record(z.unknown()),
    vencimento: dataIso.nullable().optional(),
  })
  .nullable()
  .superRefine((g, ctx) => {
    if (!g || g.tipo !== "fiador") return;
    const nome = typeof g.dados.fiador_nome === "string" ? g.dados.fiador_nome.trim() : "";
    const doc = typeof g.dados.fiador_documento === "string" ? g.dados.fiador_documento : "";
    if (nome.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dados", "fiador_nome"],
        message: "Informe o nome do fiador",
      });
    }
    if (doc.replace(/\D/g, "").length < 11) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dados", "fiador_documento"],
        message: "Informe o CPF ou CNPJ do fiador",
      });
    }
  });

export const parcelaSchema = z.object({
  numero: z.number().int().min(1).max(360),
  valor: z.number().finite().min(0),
  valor_base: z.number().finite().min(0),
  encargos_incluidos: z.number().finite().min(0),
  encargos_detalhe: z.array(z.unknown()),
  data_vencimento: dataIso,
});

export const criarLocacaoSchema = z
  .object({
    tenantId: z.string().uuid(),
    imovel: imovelNovoSchema.optional(),
    imovelId: z.string().uuid().optional(),
    contrato: contratoLocacaoSchema,
    partes: z
      .array(parteSchema)
      .min(2, "Informe o locador e o locatário")
      .max(3)
      .refine((ps) => ps.some((p) => p.papel === "locador"), "Falta o locador")
      .refine((ps) => ps.some((p) => p.papel === "locatario"), "Falta o locatário"),
    garantia: garantiaSchema.optional(),
    parcelas: z.array(parcelaSchema).min(1).max(360),
  })
  .refine((v) => (v.imovel !== undefined) !== (v.imovelId !== undefined), {
    message: "Informe um imóvel novo OU um imóvel existente",
    path: ["imovelId"],
  })
  .refine((v) => v.parcelas.length === v.contrato.numero_parcelas, {
    message: "A quantidade de parcelas não bate com o prazo da locação",
    path: ["parcelas"],
  });

export type CriarLocacaoEntrada = z.infer<typeof criarLocacaoSchema>;
