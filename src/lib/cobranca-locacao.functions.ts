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

// ─── Cancelar e regerar boletos após mudança de valor ─────────────────────
//
// Decisão do dono: quando o aluguel ou um encargo muda e a parcela pendente já tem
// boleto emitido, o boleto antigo é cancelado no Asaas e outro é emitido com o novo
// valor — só depois da confirmação explícita do usuário (feita na tela, antes de salvar).
//
// Regras de segurança:
//   - Só cancela boleto com status PENDING no Asaas. Pago, vencido (OVERDUE) ou qualquer
//     outro status não é cancelado aqui (exige decisão separada).
//   - Falha no cancelamento: a parcela fica exatamente como estava.
//   - Falha na nova emissão: o boleto antigo já foi cancelado; a parcela fica sem boleto,
//     com o valor anterior, cobranca_status = 'cancelada', e a mensagem manda gerar de novo.
//   - Falha ao gravar o novo boleto na parcela: o novo boleto é cancelado (compensação).

export type ResultadoRegerarBoletos = {
  regeradas: number;
  erros: { parcelaId: string; numero: number | null; mensagem: string }[];
};

const itemRegerarBoleto = z
  .object({
    parcelaId: z.string().uuid(),
    valor_base: z.number().nonnegative(),
    encargos_incluidos: z.number().nonnegative(),
    valor_cobrado: z.number().positive(),
    encargos_detalhe: z
      .array(z.object({ rotulo: z.string().max(200), valor: z.number().positive() }))
      .max(30),
  })
  .refine(
    (i) =>
      Math.round(i.valor_base * 100) + Math.round(i.encargos_incluidos * 100) ===
      Math.round(i.valor_cobrado * 100),
    { message: "Composição do valor inconsistente (aluguel + encargos ≠ total)" },
  );

const regerarBoletosInput = z.object({
  contratoId: z.string().uuid(),
  itens: z.array(itemRegerarBoleto).min(1, "Nenhuma parcela para regerar").max(LIMITE_LOTE),
});

const LIMPAR_BOLETO = {
  asaas_payment_id: null,
  boleto_url: null,
  linha_digitavel: null,
  pix_copia_cola: null,
  pix_qrcode_url: null,
  cobranca_status: "cancelada",
};

export const regerarBoletosLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(regerarBoletosInput)
  .handler(async ({ context, data }): Promise<ResultadoRegerarBoletos> => {
    const { tenantId } = await resolverContexto(context.supabase, context.userId);
    const db = context.supabase as any;
    const resultado: ResultadoRegerarBoletos = { regeradas: 0, erros: [] };

    const { data: parcelas, error } = await db
      .from("contrato_parcelas")
      .select("id,tenant_id,contrato_id,numero,valor,data_vencimento,status,asaas_payment_id")
      .in(
        "id",
        data.itens.map((i) => i.parcelaId),
      )
      .eq("tenant_id", tenantId)
      .eq("contrato_id", data.contratoId);
    if (error) throw new Error("Não foi possível carregar as parcelas");
    const porId = new Map<string, ParcelaCobranca>(
      ((parcelas ?? []) as ParcelaCobranca[]).map((p) => [p.id, p]),
    );

    const { data: contrato } = await db
      .from("contratos")
      .select("id,numero")
      .eq("id", data.contratoId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    const { data: locatario } = await db
      .from("contrato_partes")
      .select("nome,documento,email,telefone")
      .eq("contrato_id", data.contratoId)
      .eq("tenant_id", tenantId)
      .eq("papel", "locatario")
      .limit(1)
      .maybeSingle();

    const client = await clienteAsaasOuErro(tenantId);
    let customerId: string | null = null;
    const numeroContrato = contrato?.numero ?? "s/n";

    for (const item of data.itens) {
      const parcela = porId.get(item.parcelaId);
      const numero = parcela?.numero ?? null;
      try {
        if (!parcela || parcela.status !== "pendente" || !parcela.asaas_payment_id) {
          throw new Error(
            "A parcela não está pendente com boleto emitido. Nada foi alterado nela.",
          );
        }

        // 1) Confere no Asaas: só cancela boleto ainda pendente.
        const atual = await client.get<AsaasPayment>(`/payments/${parcela.asaas_payment_id}`);
        if (atual.status !== "PENDING") {
          throw new Error(
            `O boleto está com status ${atual.status} no Asaas e não foi cancelado. Sincronize a cobrança antes de alterar a parcela.`,
          );
        }

        // 2) Cancela o boleto antigo. Se falhar, a parcela continua como estava.
        try {
          await client.delete(`/payments/${parcela.asaas_payment_id}`);
        } catch {
          throw new Error(
            "Não foi possível cancelar o boleto anterior no Asaas. A parcela foi mantida como estava.",
          );
        }

        // 3) Emite o novo boleto com o valor atualizado.
        let novo: AsaasPayment;
        try {
          if (!customerId) {
            if (!locatario?.documento || !somenteDigitos(locatario.documento)) {
              throw new Error("Cadastre o locatário com CPF/CNPJ nas partes do contrato.");
            }
            customerId = await garantirClienteAsaas(client, locatario);
          }
          novo = await client.post<AsaasPayment>("/payments", {
            customer: customerId,
            billingType: "UNDEFINED",
            value: item.valor_cobrado,
            dueDate: parcela.data_vencimento,
            description: `Aluguel - contrato ${numeroContrato} - parcela ${parcela.numero}`,
            externalReference: parcela.id,
          });
          if (!novo?.id) throw new Error("O Asaas não retornou a cobrança criada");
        } catch (errEmissao) {
          await db
            .from("contrato_parcelas")
            .update(LIMPAR_BOLETO)
            .eq("id", parcela.id)
            .eq("tenant_id", tenantId);
          const motivo = errEmissao instanceof Error ? errEmissao.message : "falha desconhecida";
          throw new Error(
            `O boleto anterior foi cancelado no Asaas, mas o novo não foi emitido (${motivo}). A parcela ficou sem boleto, com o valor anterior: gere o boleto novamente.`,
          );
        }

        // Campos auxiliares são best-effort (como na geração inicial).
        const [linha, pix] = await Promise.all([
          client
            .get<AsaasIdentificationField>(`/payments/${novo.id}/identificationField`)
            .catch(() => null),
          client.get<AsaasPixQrCode>(`/payments/${novo.id}/pixQrCode`).catch(() => null),
        ]);

        // 4) Grava a parcela com o novo valor e o novo boleto.
        const { error: updError } = await db
          .from("contrato_parcelas")
          .update({
            valor: item.valor_cobrado,
            valor_base: item.valor_base,
            encargos_incluidos: item.encargos_incluidos,
            encargos_detalhe: item.encargos_detalhe,
            asaas_payment_id: novo.id,
            boleto_url: novo.bankSlipUrl ?? null,
            linha_digitavel: linha?.identificationField ?? null,
            pix_copia_cola: pix?.payload ?? null,
            pix_qrcode_url: pix?.encodedImage ? `data:image/png;base64,${pix.encodedImage}` : null,
            cobranca_status: "gerada",
          })
          .eq("id", parcela.id)
          .eq("tenant_id", tenantId);
        if (updError) {
          // Compensação: cancela o boleto novo para não deixar cobrança órfã no Asaas.
          let novoCancelado = true;
          try {
            await client.delete(`/payments/${novo.id}`);
          } catch {
            novoCancelado = false;
          }
          if (!novoCancelado) {
            throw new Error(
              `Novo boleto criado no Asaas (id ${novo.id}), mas não foi possível salvá-lo na parcela nem cancelá-lo. Cancele-o manualmente no Asaas.`,
            );
          }
          await db
            .from("contrato_parcelas")
            .update(LIMPAR_BOLETO)
            .eq("id", parcela.id)
            .eq("tenant_id", tenantId);
          throw new Error(
            "Não foi possível salvar o novo boleto na parcela. O novo boleto foi cancelado e a parcela ficou sem boleto, com o valor anterior: gere o boleto novamente.",
          );
        }
        resultado.regeradas++;
      } catch (err) {
        resultado.erros.push({
          parcelaId: item.parcelaId,
          numero,
          mensagem: err instanceof Error && err.message ? err.message : "Falha ao regerar o boleto",
        });
      }
    }

    return resultado;
  });
