import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AsaasClient } from "@/integrations/asaas/client.server";
import { getClienteAsaasDoTenant } from "@/lib/asaas.functions";

// Cobrança de aluguel (módulo Locação) via Asaas — boletos e PIX por parcela.
//
// Reutiliza a integração Asaas já configurada por tenant
// (Configurações > Integrações > Asaas, ver asaas.functions.ts). Não há
// migration nesta etapa: as colunas de cobrança em contrato_parcelas
// (asaas_payment_id, boleto_url, linha_digitavel, pix_copia_cola,
// pix_qrcode_url, cobranca_status) ainda não existem no schema versionado,
// por isso as escritas usam cast para `any` até a migration ser aplicada.
//
// SEGURANÇA:
//   - tenant_id sempre derivado do perfil do usuário autenticado.
//   - Permissão: admin, financeiro ou super_admin (módulo financeiro).
//   - A chave de API do Asaas nunca entra em logs nem em respostas; ela só
//     é decifrada dentro de getClienteAsaasDoTenant.
//   - Erros devolvidos ao cliente são mensagens fixas ou resumos seguros
//     (AsaasError não ecoa corpo de resposta da API).

export const MENSAGEM_ASAAS_NAO_CONFIGURADO =
  "A integração com o Asaas não está configurada. Configure em Configurações > Integrações > Asaas.";

const LIMITE_LOTE = 50;

// ─── Auth / tenant / permissão ────────────────────────────────────────────

type ContextoCobranca = { supabase: any; userId: string; tenantId: string };

async function resolverContexto(supabase: any, userId: string): Promise<ContextoCobranca> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.tenant_id) throw new Error("Usuário sem imobiliária vinculada");
  const tenantId = profile.tenant_id as string;

  const [{ data: isAdmin }, { data: isFinanceiro }, { data: isSuper }] = await Promise.all([
    supabase.rpc("has_role_in_tenant", {
      _user_id: userId,
      _tenant_id: tenantId,
      _role: "admin",
    }),
    supabase.rpc("has_role_in_tenant", {
      _user_id: userId,
      _tenant_id: tenantId,
      _role: "financeiro",
    }),
    supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
  ]);
  if (!isAdmin && !isFinanceiro && !isSuper) {
    throw new Error("Sem permissão para gerenciar cobranças de locação");
  }
  return { supabase, userId, tenantId };
}

// Carrega o cliente Asaas do tenant ou devolve a mensagem de ponte para a
// tela de configuração. Qualquer falha de configuração vira a mesma mensagem.
async function clienteAsaasOuErro(tenantId: string): Promise<AsaasClient> {
  try {
    const { cliente } = await getClienteAsaasDoTenant(tenantId);
    return cliente;
  } catch {
    throw new Error(MENSAGEM_ASAAS_NAO_CONFIGURADO);
  }
}

// ─── Helpers de mapeamento ────────────────────────────────────────────────

const somenteDigitos = (v: string) => v.replace(/\D/g, "");

function hojeIso(): string {
  return new Date().toISOString().slice(0, 10);
}

// Status do Asaas -> cobranca_status. Os status conhecidos têm rótulo fixo;
// os demais (estornos, chargebacks etc.) são gravados em minúsculas.
const COBRANCA_STATUS_ASAAS: Record<string, string> = {
  PENDING: "pendente",
  RECEIVED: "recebida",
  CONFIRMED: "recebida",
  RECEIVED_IN_CASH: "recebida",
  OVERDUE: "vencida",
};

function cobrancaStatusDoAsaas(status: string): string {
  return COBRANCA_STATUS_ASAAS[status] ?? status.toLowerCase();
}

type AsaasPayment = {
  id: string;
  status: string;
  bankSlipUrl?: string | null;
  invoiceUrl?: string | null;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
};

type AsaasIdentificationField = { identificationField?: string | null };
type AsaasPixQrCode = { payload?: string | null; encodedImage?: string | null };

// Campos de cobrança ainda não existem no schema gerado: acesso via any.
type ParcelaCobranca = {
  id: string;
  tenant_id: string;
  contrato_id: string;
  numero: number;
  valor: number;
  data_vencimento: string;
  status: string;
  asaas_payment_id: string | null;
};

// Localiza (por CPF/CNPJ) ou cria o cliente no Asaas. Reaproveita o cliente
// existente para não duplicar cadastro a cada boleto.
async function garantirClienteAsaas(
  client: AsaasClient,
  locatario: { nome: string; documento: string; email: string | null; telefone: string | null },
): Promise<string> {
  const cpfCnpj = somenteDigitos(locatario.documento);
  const busca = await client.get<{ data?: { id: string }[] }>(`/customers?cpfCnpj=${cpfCnpj}`);
  const existente = busca.data?.[0];
  if (existente?.id) return existente.id;

  const criado = await client.post<{ id: string }>("/customers", {
    name: locatario.nome,
    cpfCnpj,
    ...(locatario.email ? { email: locatario.email } : {}),
    ...(locatario.telefone ? { mobilePhone: somenteDigitos(locatario.telefone) } : {}),
  });
  if (!criado?.id) throw new Error("O Asaas não retornou o cliente criado");
  return criado.id;
}

// ─── Gerar boletos (lote) ─────────────────────────────────────────────────

export type ResultadoGerarBoletos = {
  geradas: number;
  ignoradas: number;
  erros: { parcelaId: string; numero: number; mensagem: string }[];
};

const gerarBoletosInput = z.object({
  parcelaIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma parcela").max(LIMITE_LOTE),
});

export const gerarBoletosLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(gerarBoletosInput)
  .handler(async ({ context, data }): Promise<ResultadoGerarBoletos> => {
    const { tenantId } = await resolverContexto(context.supabase, context.userId);
    const db = context.supabase as any;

    const { data: parcelas, error } = await db
      .from("contrato_parcelas")
      .select("id,tenant_id,contrato_id,numero,valor,data_vencimento,status,asaas_payment_id")
      .in("id", data.parcelaIds)
      .eq("tenant_id", tenantId);
    if (error) throw new Error("Não foi possível carregar as parcelas");

    const lista = (parcelas ?? []) as ParcelaCobranca[];
    const resultado: ResultadoGerarBoletos = { geradas: 0, ignoradas: 0, erros: [] };

    const elegiveis: ParcelaCobranca[] = [];
    for (const p of lista) {
      if (p.status !== "pendente" && p.status !== "atrasado") {
        resultado.ignoradas++;
      } else if (p.asaas_payment_id) {
        resultado.ignoradas++;
      } else {
        elegiveis.push(p);
      }
    }
    if (elegiveis.length === 0) return resultado;

    const client = await clienteAsaasOuErro(tenantId);

    const contratoIds = [...new Set(elegiveis.map((p) => p.contrato_id))];
    const [{ data: contratos }, { data: partes }] = await Promise.all([
      db.from("contratos").select("id,numero").in("id", contratoIds).eq("tenant_id", tenantId),
      db
        .from("contrato_partes")
        .select("contrato_id,nome,documento,email,telefone")
        .in("contrato_id", contratoIds)
        .eq("tenant_id", tenantId)
        .eq("papel", "locatario"),
    ]);
    const numeroContrato = new Map<string, string>(
      (contratos ?? []).map((c: any) => [c.id, c.numero]),
    );
    const locatarioPorContrato = new Map<string, any>();
    for (const parte of partes ?? []) {
      if (!locatarioPorContrato.has(parte.contrato_id)) {
        locatarioPorContrato.set(parte.contrato_id, parte);
      }
    }
    const clientePorContrato = new Map<string, string>();

    for (const parcela of elegiveis) {
      try {
        const locatario = locatarioPorContrato.get(parcela.contrato_id);
        if (!locatario?.documento || !somenteDigitos(locatario.documento)) {
          throw new Error(
            "Cadastre o locatário com CPF/CNPJ nas partes do contrato antes de gerar o boleto.",
          );
        }

        let customerId = clientePorContrato.get(parcela.contrato_id);
        if (!customerId) {
          customerId = await garantirClienteAsaas(client, locatario);
          clientePorContrato.set(parcela.contrato_id, customerId);
        }

        const numero = numeroContrato.get(parcela.contrato_id) ?? "s/n";
        // billingType UNDEFINED: o pagador escolhe boleto ou PIX na fatura.
        const payment = await client.post<AsaasPayment>("/payments", {
          customer: customerId,
          billingType: "UNDEFINED",
          value: Number(parcela.valor),
          dueDate: parcela.data_vencimento,
          description: `Aluguel - contrato ${numero} - parcela ${parcela.numero}`,
          externalReference: parcela.id,
        });
        if (!payment?.id) throw new Error("O Asaas não retornou a cobrança criada");

        // Campos auxiliares são best-effort: falha aqui não desfaz a cobrança
        // já criada no Asaas (ela fica registrada com asaas_payment_id).
        const [linha, pix] = await Promise.all([
          client
            .get<AsaasIdentificationField>(`/payments/${payment.id}/identificationField`)
            .catch(() => null),
          client.get<AsaasPixQrCode>(`/payments/${payment.id}/pixQrCode`).catch(() => null),
        ]);

        const { error: updError } = await db
          .from("contrato_parcelas")
          .update({
            asaas_payment_id: payment.id,
            boleto_url: payment.bankSlipUrl ?? null,
            linha_digitavel: linha?.identificationField ?? null,
            pix_copia_cola: pix?.payload ?? null,
            pix_qrcode_url: pix?.encodedImage ? `data:image/png;base64,${pix.encodedImage}` : null,
            cobranca_status: "gerada",
          })
          .eq("id", parcela.id)
          .eq("tenant_id", tenantId);
        if (updError) {
          // Cobrança existe no Asaas mas não foi gravada: o financeiro precisa
          // conferir (id no Asaas = externalReference = id da parcela).
          throw new Error(
            "Boleto criado no Asaas, mas não foi possível salvar na parcela. Confira antes de gerar novamente.",
          );
        }
        resultado.geradas++;
      } catch (err) {
        resultado.erros.push({
          parcelaId: parcela.id,
          numero: parcela.numero,
          mensagem:
            err instanceof Error && err.message
              ? err.message
              : "Falha ao gerar o boleto desta parcela",
        });
      }
    }

    return resultado;
  });

// ─── Consultar status das cobranças de um contrato ────────────────────────

export type ResultadoConsultaCobrancas = {
  atualizadas: number;
  erros: number;
};

const consultarCobrancasInput = z.object({
  contratoId: z.string().uuid(),
});

export const consultarCobrancasLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(consultarCobrancasInput)
  .handler(async ({ context, data }): Promise<ResultadoConsultaCobrancas> => {
    const { tenantId } = await resolverContexto(context.supabase, context.userId);
    const db = context.supabase as any;

    const { data: parcelas, error } = await db
      .from("contrato_parcelas")
      .select("id,tenant_id,contrato_id,numero,valor,data_vencimento,status,asaas_payment_id")
      .eq("contrato_id", data.contratoId)
      .eq("tenant_id", tenantId)
      .not("asaas_payment_id", "is", null);
    if (error) throw new Error("Não foi possível carregar as cobranças do contrato");

    const lista = (parcelas ?? []) as ParcelaCobranca[];
    if (lista.length === 0) return { atualizadas: 0, erros: 0 };

    const client = await clienteAsaasOuErro(tenantId);
    const resultado: ResultadoConsultaCobrancas = { atualizadas: 0, erros: 0 };

    for (const parcela of lista) {
      try {
        const pagamento = await client.get<AsaasPayment>(`/payments/${parcela.asaas_payment_id}`);
        const cobrancaStatus = cobrancaStatusDoAsaas(pagamento.status);
        const update: Record<string, unknown> = { cobranca_status: cobrancaStatus };

        if (pagamento.status === "RECEIVED" || pagamento.status === "CONFIRMED") {
          update.status = "pago";
          update.data_pagamento = pagamento.paymentDate ?? pagamento.clientPaymentDate ?? hojeIso();
        } else if (pagamento.status === "OVERDUE" && parcela.status === "pendente") {
          update.status = "atrasado";
        }

        const { error: updError } = await db
          .from("contrato_parcelas")
          .update(update)
          .eq("id", parcela.id)
          .eq("tenant_id", tenantId);
        if (updError) throw updError;
        resultado.atualizadas++;
      } catch {
        resultado.erros++;
      }
    }

    return resultado;
  });

// ─── Status da integração (para a tela mostrar o aviso de configuração) ───

export const obterStatusAsaasLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ configurada: boolean }> => {
    const { tenantId } = await resolverContexto(context.supabase, context.userId);
    const db = context.supabase as any;
    const { data, error } = await db
      .from("tenant_integracoes_financeiras")
      .select("ativo,config")
      .eq("tenant_id", tenantId)
      .eq("provider", "asaas")
      .eq("tipo", "erp")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return { configurada: false };
    return { configurada: !!data?.ativo && !!data?.config?.api_key_enc };
  });
