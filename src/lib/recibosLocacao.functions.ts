import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  deduzirEncargosDoContrato,
  detalheEncargosParcela,
  encargosInformativosDoContrato,
  liquidoDoLocador,
  type EncargoItem,
} from "@/lib/locacaoEncargos";
import {
  chaveLocador,
  parteDoValor,
  resolverParticipacao,
  somarReais,
} from "@/lib/participacaoLocadores";

// Recibos de aluguel e comprovante anual de rendimentos (locação).
//
// Regras:
// - tenant_id é sempre derivado do perfil do usuário autenticado no servidor.
// - CPF/CNPJ sai mascarado dos documentos (só os dígitos finais), e nunca vai
//   em URL/query string: as telas usam server function (POST) para ler os dados.
// - chave_pix e demais dados bancários não são selecionados.
// - Valor cobrado da parcela = aluguel (valor_base) + encargos incluídos na cobrança
//   (checkbox "Incluir na cobrança do aluguel"). O recibo mostra cada parte em linha
//   separada. Encargos não marcados continuam informativos e ficam fora do valor pago.

const uuidSchema = z.string().uuid();
const anoSchema = z.number().int().min(2000).max(2100);

export type Encargo = { rotulo: string; valor: number };

export type ReciboLocacao = {
  numero: string;
  emitido_em: string;
  competencia: string; // YYYY-MM
  valor_pago: number; // total cobrado na parcela: valor_aluguel + soma de encargos_incluidos
  valor_aluguel: number;
  encargos_incluidos: Encargo[];
  // Dedução opcional (contratos.deduzir_encargos_do_locador). Desligada: líquido = valor_pago.
  deduzir_encargos: boolean;
  valor_liquido_locador: number;
  data_pagamento: string;
  forma_pagamento: string;
  locador: { nome: string; documento: string | null; endereco: string | null };
  locatario: { nome: string; documento: string | null };
  imovel: { titulo: string | null; endereco: string | null };
  encargos_informativos: Encargo[];
};

export type ComprovanteMes = {
  mes: number; // 1..12
  recebido: number;
  encargos: number; // informativo: encargos NÃO incluídos na cobrança
  pagamentos: number;
  encargos_pagos: number; // encargos incluídos pagos (descontados só se deduzir_encargos)
  liquido: number;
};

export type ComprovanteContrato = {
  contrato_id: string;
  numero: string | null;
  imovel: string | null;
  meses: ComprovanteMes[];
  // Valores já são a parte deste locador. Se a divisão não estiver configurada
  // (divisao_nao_configurada), mostram o total do contrato com aviso.
  total_recebido: number;
  total_encargos: number;
  total_liquido: number;
  deduzir_encargos: boolean;
  total_encargos_pagos: number;
  participacao_percentual: number | null; // null quando a divisão não está configurada
  divisao_nao_configurada: boolean;
  co_locadores: string[]; // nomes dos demais locadores do contrato (só na visão do gestor)
};

export type ComprovanteLocador = {
  nome: string;
  documento: string | null;
  contratos: ComprovanteContrato[];
  total_recebido: number;
  total_encargos: number;
  total_liquido: number;
};

export type ComprovanteAnual = {
  ano: number;
  emitido_em: string;
  locadores: ComprovanteLocador[];
};

// ---------------------------------------------------------------------------
// helpers puros (sem I/O)
// ---------------------------------------------------------------------------

export function mascararDocumento(doc: string | null | undefined): string | null {
  if (!doc) return null;
  const d = doc.replace(/\D/g, "");
  if (d.length === 11) return `***.***.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length === 14) return `**.***.***/****-${d.slice(12)}`;
  return null;
}

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

type ContratoEncargosRow = {
  valor_condominio: number | null;
  valor_iptu: number | null;
  valor_seguro: number | null;
  taxas_adicionais: unknown;
  encargos_na_cobranca?: unknown;
};

// Encargos NÃO marcados para a cobrança: continuam informativos (fora do valor pago).
// Encargos marcados entram no valor da parcela e são lidos de encargos_detalhe.
export function encargosDoContrato(c: ContratoEncargosRow): Encargo[] {
  return encargosInformativosDoContrato(c);
}

function formaPagamentoDe(asaasPaymentId: string | null): string {
  return asaasPaymentId ? "Cobrança Asaas (boleto ou PIX)" : "Registrado manualmente";
}

function enderecoDe(p: {
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
}): string | null {
  const linha1 = [p.logradouro, p.numero, p.complemento].filter(Boolean).join(", ");
  const linha2 = [p.bairro, [p.cidade, p.uf].filter(Boolean).join("/")].filter(Boolean).join(" - ");
  const partes = [linha1, linha2, p.cep ? `CEP ${p.cep}` : ""].filter(Boolean);
  return partes.length > 0 ? partes.join(" · ") : null;
}

async function tenantDoUsuario(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<string> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  const tenantId = profile?.tenant_id as string | null | undefined;
  if (!tenantId) throw new Error("Usuário sem imobiliária vinculada");
  return tenantId;
}

// ---------------------------------------------------------------------------
// Recibo de uma parcela paga
// ---------------------------------------------------------------------------

export const getReciboParcela = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ parcelaId: uuidSchema }).parse(input))
  .handler(async ({ data, context }): Promise<ReciboLocacao> => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);
    return montarReciboParcela(supabase, tenantId, data.parcelaId);
  });

// Monta o recibo de uma parcela paga. NÃO checa autorização: quem chama precisa ter
// verificado o escopo antes (tenant do usuário logado, ou vínculo de parte do contrato
// no fluxo de cliente — ver locacaoCliente.functions.ts).
export async function montarReciboParcela(
  supabase: SupabaseClient<Database>,
  tenantId: string,
  parcelaId: string,
): Promise<ReciboLocacao> {
  const { data: parcela } = await supabase
    .from("contrato_parcelas")
    .select(
      "id,numero,valor,valor_base,encargos_incluidos,encargos_detalhe,data_vencimento,data_pagamento,status,contrato_id,asaas_payment_id",
    )
    .eq("id", parcelaId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!parcela) throw new Error("Parcela não encontrada");
  if (parcela.status !== "pago" || !parcela.data_pagamento) {
    throw new Error("O recibo só pode ser emitido para parcelas já pagas");
  }

  const { data: contrato } = await supabase
    .from("contratos")
    .select(
      "id,numero,tipo,imovel_id,valor_condominio,valor_iptu,valor_seguro,taxas_adicionais,encargos_na_cobranca,deduzir_encargos_do_locador",
    )
    .eq("id", parcela.contrato_id)
    .eq("tenant_id", tenantId)
    .eq("tipo", "locacao")
    .maybeSingle();
  if (!contrato) throw new Error("Contrato de locação não encontrado");

  const [{ data: partes }, { data: imovel }] = await Promise.all([
    supabase
      .from("contrato_partes")
      .select("papel,nome,documento,logradouro,numero,complemento,bairro,cidade,uf,cep")
      .eq("contrato_id", contrato.id)
      .eq("tenant_id", tenantId)
      .in("papel", ["locador", "locatario"]),
    contrato.imovel_id
      ? supabase
          .from("imoveis")
          .select(
            "titulo,endereco_logradouro,endereco_numero,endereco_complemento,endereco_bairro,endereco_cidade,endereco_uf,endereco_cep",
          )
          .eq("id", contrato.imovel_id)
          .eq("tenant_id", tenantId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const locador = (partes ?? []).find((p) => p.papel === "locador");
  const locatario = (partes ?? []).find((p) => p.papel === "locatario");

  const enderecoImovel = imovel
    ? enderecoDe({
        logradouro: imovel.endereco_logradouro,
        numero: imovel.endereco_numero,
        complemento: imovel.endereco_complemento,
        bairro: imovel.endereco_bairro,
        cidade: imovel.endereco_cidade,
        uf: imovel.endereco_uf,
        cep: imovel.endereco_cep,
      })
    : null;

  const competencia = String(parcela.data_vencimento).slice(0, 7);
  const numeroContrato = contrato.numero ?? contrato.id.slice(0, 8);
  // Parcela legada (sem valor_base): o aluguel é o valor gravado menos os encargos (zero em legado).
  const encargosParcela: EncargoItem[] = detalheEncargosParcela(parcela.encargos_detalhe);
  const valorCobrado = Number(parcela.valor) || 0;
  const valorAluguel =
    parcela.valor_base != null
      ? Number(parcela.valor_base)
      : Math.round((valorCobrado - encargosParcela.reduce((s, e) => s + e.valor, 0)) * 100) / 100;

  const deduzir = deduzirEncargosDoContrato(contrato.deduzir_encargos_do_locador);
  const encargosPagos = encargosParcela.reduce((s, e) => s + e.valor, 0);

  return {
    numero: `${numeroContrato}-${String(parcela.numero).padStart(3, "0")}`,
    emitido_em: hojeISO(),
    competencia,
    valor_pago: valorCobrado,
    valor_aluguel: valorAluguel,
    encargos_incluidos: encargosParcela,
    deduzir_encargos: deduzir,
    valor_liquido_locador: liquidoDoLocador(valorCobrado, encargosPagos, deduzir),
    data_pagamento: parcela.data_pagamento,
    forma_pagamento: formaPagamentoDe(parcela.asaas_payment_id),
    locador: {
      nome: locador?.nome ?? "—",
      documento: mascararDocumento(locador?.documento),
      endereco: locador ? enderecoDe(locador) : null,
    },
    locatario: {
      nome: locatario?.nome ?? "—",
      documento: mascararDocumento(locatario?.documento),
    },
    imovel: { titulo: imovel?.titulo ?? null, endereco: enderecoImovel },
    encargos_informativos: encargosInformativosDoContrato(contrato),
  };
}

// ---------------------------------------------------------------------------
// Comprovante anual de rendimentos (por locador, por contrato, por ano)
// ---------------------------------------------------------------------------

export const getComprovanteAnual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ contratoId: uuidSchema, ano: anoSchema }).parse(input),
  )
  .handler(async ({ data, context }): Promise<ComprovanteAnual> => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);

    // Locadores de todos os contratos do tenant: necessário para agrupar o
    // mesmo locador entre contratos diferentes.
    const { data: partesLocador } = await supabase
      .from("contrato_partes")
      .select("contrato_id,nome,documento,percentual_participacao")
      .eq("tenant_id", tenantId)
      .eq("papel", "locador");

    const chavesPorContrato = new Map<string, Set<string>>();
    const locadoresPorContrato = new Map<
      string,
      { chave: string; nome: string; percentual: number | null }[]
    >();
    const infoPorChave = new Map<string, { nome: string; documento: string | null }>();
    for (const p of partesLocador ?? []) {
      const chave = chaveLocador(p.nome, p.documento);
      if (!chavesPorContrato.has(p.contrato_id)) chavesPorContrato.set(p.contrato_id, new Set());
      chavesPorContrato.get(p.contrato_id)!.add(chave);
      if (!locadoresPorContrato.has(p.contrato_id)) locadoresPorContrato.set(p.contrato_id, []);
      locadoresPorContrato
        .get(p.contrato_id)!
        .push({ chave, nome: p.nome, percentual: p.percentual_participacao });
      if (!infoPorChave.has(chave)) {
        infoPorChave.set(chave, { nome: p.nome, documento: p.documento });
      }
    }
    // Pesos (bps) de cada contrato, ou null quando a divisão não está configurada.
    const pesosPorContrato = new Map<string, Map<string, number> | null>();
    for (const [contratoId, ls] of locadoresPorContrato) {
      pesosPorContrato.set(contratoId, resolverParticipacao(ls));
    }

    const chavesAlvo = chavesPorContrato.get(data.contratoId);
    if (!chavesAlvo || chavesAlvo.size === 0) {
      return { ano: data.ano, emitido_em: hojeISO(), locadores: [] };
    }

    // Todos os contratos (do tenant) em que cada locador alvo aparece.
    const contratosPorChave = new Map<string, Set<string>>();
    for (const [contratoId, chaves] of chavesPorContrato) {
      for (const chave of chaves) {
        if (!chavesAlvo.has(chave)) continue;
        if (!contratosPorChave.has(chave)) contratosPorChave.set(chave, new Set());
        contratosPorChave.get(chave)!.add(contratoId);
      }
    }

    const todosContratoIds = [...new Set([...contratosPorChave.values()].flatMap((s) => [...s]))];

    const [{ data: contratos }, { data: parcelas }] = await Promise.all([
      supabase
        .from("contratos")
        .select(
          "id,numero,imovel_id,valor_condominio,valor_iptu,valor_seguro,taxas_adicionais,encargos_na_cobranca,deduzir_encargos_do_locador,tipo",
        )
        .in("id", todosContratoIds)
        .eq("tenant_id", tenantId)
        .eq("tipo", "locacao"),
      supabase
        .from("contrato_parcelas")
        .select("contrato_id,valor,encargos_incluidos,data_pagamento,status")
        .in("contrato_id", todosContratoIds)
        .eq("tenant_id", tenantId)
        .eq("status", "pago")
        .gte("data_pagamento", `${data.ano}-01-01`)
        .lte("data_pagamento", `${data.ano}-12-31`),
    ]);

    const imovelIds = [
      ...new Set((contratos ?? []).map((c) => c.imovel_id).filter((x): x is string => !!x)),
    ];
    const { data: imoveis } = imovelIds.length
      ? await supabase
          .from("imoveis")
          .select("id,titulo")
          .in("id", imovelIds)
          .eq("tenant_id", tenantId)
      : { data: [] as { id: string; titulo: string }[] };
    const tituloImovel = new Map((imoveis ?? []).map((i) => [i.id, i.titulo]));

    const contratoPorId = new Map((contratos ?? []).map((c) => [c.id, c]));

    const locadores: ComprovanteLocador[] = [];
    for (const chave of chavesAlvo) {
      const info = infoPorChave.get(chave);
      if (!info) continue;
      const contratosDoLocador: ComprovanteContrato[] = [];

      for (const contratoId of contratosPorChave.get(chave) ?? []) {
        const c = contratoPorId.get(contratoId);
        if (!c) continue;
        const ls = locadoresPorContrato.get(contratoId) ?? [];
        const pesos = pesosPorContrato.get(contratoId) ?? null;
        const divisaoNaoConfigurada = ls.length > 1 && pesos === null;
        const participacaoPercentual = pesos === null ? null : (pesos.get(chave) ?? 0) / 100;
        // Só encargos NÃO marcados são informativos. Os marcados já estão no valor recebido.
        const encargosMes = encargosInformativosDoContrato(c).reduce((s, e) => s + e.valor, 0);
        const deduzir = deduzirEncargosDoContrato(c.deduzir_encargos_do_locador);
        const meses: ComprovanteMes[] = Array.from({ length: 12 }, (_, i) => ({
          mes: i + 1,
          recebido: 0,
          encargos: 0,
          pagamentos: 0,
          encargos_pagos: 0,
          liquido: 0,
        }));
        for (const p of (parcelas ?? []).filter((x) => x.contrato_id === contratoId)) {
          if (!p.data_pagamento) continue;
          const mes = Number(p.data_pagamento.slice(5, 7));
          const linha = meses[mes - 1];
          linha.recebido = somarReais(
            linha.recebido,
            parteDoValor(Number(p.valor) || 0, pesos, chave),
          );
          linha.encargos = somarReais(linha.encargos, parteDoValor(encargosMes, pesos, chave));
          linha.encargos_pagos = somarReais(
            linha.encargos_pagos,
            parteDoValor(Number(p.encargos_incluidos) || 0, pesos, chave),
          );
          linha.pagamentos += 1;
        }
        for (const linha of meses) {
          linha.liquido = liquidoDoLocador(linha.recebido, linha.encargos_pagos, deduzir);
        }
        const total_recebido = meses.reduce((s, m) => somarReais(s, m.recebido), 0);
        const total_encargos = meses.reduce((s, m) => somarReais(s, m.encargos), 0);
        const total_encargos_pagos = meses.reduce((s, m) => somarReais(s, m.encargos_pagos), 0);
        if (total_recebido === 0 && total_encargos === 0) continue;
        contratosDoLocador.push({
          contrato_id: contratoId,
          numero: c.numero,
          imovel: c.imovel_id ? (tituloImovel.get(c.imovel_id) ?? null) : null,
          meses,
          total_recebido,
          total_encargos,
          // Líquido = recebido bruto menos encargos incluídos pagos, só se deduzir_encargos.
          total_liquido: liquidoDoLocador(total_recebido, total_encargos_pagos, deduzir),
          deduzir_encargos: deduzir,
          total_encargos_pagos,
          participacao_percentual: participacaoPercentual,
          divisao_nao_configurada: divisaoNaoConfigurada,
          co_locadores: ls.filter((l) => l.chave !== chave).map((l) => l.nome),
        });
      }

      const total_recebido = contratosDoLocador.reduce((s, c) => s + c.total_recebido, 0);
      const total_encargos = contratosDoLocador.reduce((s, c) => s + c.total_encargos, 0);
      const total_liquido = contratosDoLocador.reduce((s, c) => somarReais(s, c.total_liquido), 0);
      locadores.push({
        nome: info.nome,
        documento: mascararDocumento(info.documento),
        contratos: contratosDoLocador,
        total_recebido,
        total_encargos,
        total_liquido,
      });
    }

    return { ano: data.ano, emitido_em: hojeISO(), locadores };
  });
