import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { deduzirEncargosDoContrato, liquidoDoLocador } from "@/lib/locacaoEncargos";
import {
  encargosDoContrato,
  mascararDocumento,
  montarReciboParcela,
  type ComprovanteAnual,
  type ComprovanteMes,
  type ReciboLocacao,
} from "@/lib/recibosLocacao.functions";
import {
  chaveLocador,
  parteDoValor,
  resolverParticipacao,
  somarReais,
} from "@/lib/participacaoLocadores";

// Área do cliente (inquilino / proprietário) para contratos de LOCAÇÃO.
//
// Regras de escopo (não negociáveis):
// - O vínculo cliente-contrato é decidido NO BANCO, por auth.uid() + e-mail confirmado
//   (RPCs public_meu_papel_locacao / public_meus_contratos_locacao /
//   public_meu_contrato_locacao). Nenhum id de usuário ou e-mail vem do cliente.
// - Toda leitura de dados que o RLS de tenant bloquearia para um cliente (que não
//   tem tenant_id) passa por supabaseAdmin, e SÓ depois que a RPC confirmou que o
//   usuário é parte do contrato. Nunca há checagem por role aqui: um corretor/admin
//   que abre esta área vê só o que é parte dele, do mesmo jeito que um cliente.
// - Cliente nunca recebe vistoria, repasse, comissão, lançamento, chave PIX nem ids
//   de cobrança (Asaas). CPF/CNPJ sai mascarado. Nenhum documento vai em query string:
//   as telas usam server function (POST).

const uuidSchema = z.string().uuid();
const anoSchema = z.number().int().min(2000).max(2100);

type RpcResult<T> = { data: T; error: { message: string } | null };

// Chama uma RPC do usuário logado (JWT do request). Mantém o `this` do client.
function rpcUsuario<T>(
  supabase: SupabaseClient<Database>,
  fn: string,
  args: Record<string, unknown>,
): Promise<RpcResult<T>> {
  const client = supabase as unknown as {
    rpc: (name: string, params: Record<string, unknown>) => Promise<RpcResult<T>>;
  };
  return client.rpc(fn, args);
}

async function papelNoContrato(
  supabase: SupabaseClient<Database>,
  contratoId: string,
): Promise<string | null> {
  const { data, error } = await rpcUsuario<string | null>(supabase, "public_meu_papel_locacao", {
    p_contrato_id: contratoId,
  });
  if (error) throw new Error("Não foi possível verificar o acesso ao contrato");
  return data ?? null;
}

export type MeuContratoLocacaoItem = {
  id: string;
  numero: string | null;
  status: string;
  etapa_atual: string | null;
  valor: number | null;
  data_inicio: string | null;
  data_fim: string | null;
  papel: string;
  imovel_titulo: string | null;
  imovel_slug: string | null;
  tenant_nome: string | null;
};

export type MeuContratoLocacaoDetalhe = {
  papel: string;
  contrato: {
    id: string;
    numero: string | null;
    status: string;
    etapa_atual: string | null;
    valor: number | null;
    data_inicio: string | null;
    data_fim: string | null;
    valor_condominio: number | null;
    valor_iptu: number | null;
    valor_seguro: number | null;
    taxas_adicionais: { descricao: string; valor: number; incluir_na_cobranca?: boolean }[] | null;
    encargos_na_cobranca?: {
      valor_iptu?: boolean;
      valor_condominio?: boolean;
      valor_seguro?: boolean;
    } | null;
  };
  imovel: { titulo: string | null; slug: string | null };
  imobiliaria: string | null;
  partes: { papel: string; nome: string; documento: string | null }[];
  parcelas: {
    id: string;
    numero: number;
    valor: number;
    data_vencimento: string;
    data_pagamento: string | null;
    status: string;
  }[];
};

// Lista os contratos de locação em que o usuário logado é parte.
export const listarMeusContratosLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MeuContratoLocacaoItem[]> => {
    const { data, error } = await rpcUsuario<MeuContratoLocacaoItem[]>(
      context.supabase,
      "public_meus_contratos_locacao",
      {},
    );
    if (error) throw new Error("Não foi possível carregar seus contratos de locação");
    return data ?? [];
  });

// Detalhe de um contrato de locação do próprio usuário. NULL/erro se não é parte.
export const getMeuContratoLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ contratoId: uuidSchema }).parse(input))
  .handler(async ({ data, context }): Promise<MeuContratoLocacaoDetalhe> => {
    const { data: detalhe, error } = await rpcUsuario<MeuContratoLocacaoDetalhe | null>(
      context.supabase,
      "public_meu_contrato_locacao",
      { p_contrato_id: data.contratoId },
    );
    if (error) throw new Error("Não foi possível carregar o contrato");
    if (!detalhe) throw new Error("Contrato não encontrado");
    return detalhe;
  });

// Recibo de uma parcela paga, só se o usuário logado é parte do contrato da parcela.
export const getReciboParcelaCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ parcelaId: uuidSchema }).parse(input))
  .handler(async ({ data, context }): Promise<ReciboLocacao> => {
    const { data: parcela } = await supabaseAdmin
      .from("contrato_parcelas")
      .select("id,contrato_id,tenant_id")
      .eq("id", data.parcelaId)
      .maybeSingle();
    // Mesma mensagem para "não existe" e "não é sua": não revela existência.
    if (!parcela) throw new Error("Parcela não encontrada");

    const papel = await papelNoContrato(context.supabase, parcela.contrato_id);
    if (!papel) throw new Error("Parcela não encontrada");

    return montarReciboParcela(supabaseAdmin, parcela.tenant_id, data.parcelaId);
  });

// Comprovante anual de rendimentos. Só para o LOCADOR do contrato, e só do próprio
// contrato (não agrega outros contratos do mesmo CPF).
export const getComprovanteAnualCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ contratoId: uuidSchema, ano: anoSchema }).parse(input),
  )
  .handler(async ({ data, context }): Promise<ComprovanteAnual> => {
    const hoje = new Date().toISOString().slice(0, 10);
    const papel = await papelNoContrato(context.supabase, data.contratoId);
    if (papel !== "locador") {
      throw new Error("O comprovante anual é disponível apenas para o locador do contrato");
    }

    const { data: userData } = await context.supabase.auth.getUser();
    const email = userData.user?.email?.toLowerCase() ?? "";

    const { data: contrato } = await supabaseAdmin
      .from("contratos")
      .select(
        "id,numero,imovel_id,tenant_id,valor_condominio,valor_iptu,valor_seguro,taxas_adicionais,encargos_na_cobranca,deduzir_encargos_do_locador",
      )
      .eq("id", data.contratoId)
      .eq("tipo", "locacao")
      .maybeSingle();
    if (!contrato) throw new Error("Contrato de locação não encontrado");

    const { data: locadores } = await supabaseAdmin
      .from("contrato_partes")
      .select("nome,documento,email,percentual_participacao")
      .eq("contrato_id", contrato.id)
      .eq("tenant_id", contrato.tenant_id)
      .eq("papel", "locador");
    // O próprio locador (pelo e-mail confirmado da conta), não outros co-locadores.
    const eu = (locadores ?? []).find((l) => (l.email ?? "").toLowerCase() === email);
    // Divisão entre co-locadores: só a parte deste locador é exibida. Sem divisão
    // configurada, mostra o total do contrato com aviso (ver ComprovanteDocumento).
    const ls = (locadores ?? []).map((l) => ({
      chave: chaveLocador(l.nome, l.documento),
      nome: l.nome,
      percentual: l.percentual_participacao,
    }));
    const pesos = resolverParticipacao(ls);
    const chaveEu = eu ? chaveLocador(eu.nome, eu.documento) : null;
    const divisaoNaoConfigurada = ls.length > 1 && pesos === null;

    const [{ data: parcelas }, { data: imovel }] = await Promise.all([
      supabaseAdmin
        .from("contrato_parcelas")
        .select("valor,encargos_incluidos,data_pagamento,status")
        .eq("contrato_id", contrato.id)
        .eq("tenant_id", contrato.tenant_id)
        .eq("status", "pago")
        .gte("data_pagamento", `${data.ano}-01-01`)
        .lte("data_pagamento", `${data.ano}-12-31`),
      contrato.imovel_id
        ? supabaseAdmin
            .from("imoveis")
            .select("titulo")
            .eq("id", contrato.imovel_id)
            .eq("tenant_id", contrato.tenant_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const encargosMes = encargosDoContrato(contrato).reduce((s, e) => s + e.valor, 0);
    const deduzir = deduzirEncargosDoContrato(contrato.deduzir_encargos_do_locador);
    const meses: ComprovanteMes[] = Array.from({ length: 12 }, (_, i) => ({
      mes: i + 1,
      recebido: 0,
      encargos: 0,
      pagamentos: 0,
      encargos_pagos: 0,
      liquido: 0,
    }));
    for (const p of parcelas ?? []) {
      if (!p.data_pagamento || chaveEu === null) continue;
      const linha = meses[Number(p.data_pagamento.slice(5, 7)) - 1];
      linha.recebido = somarReais(
        linha.recebido,
        parteDoValor(Number(p.valor) || 0, pesos, chaveEu),
      );
      linha.encargos = somarReais(linha.encargos, parteDoValor(encargosMes, pesos, chaveEu));
      linha.encargos_pagos = somarReais(
        linha.encargos_pagos,
        parteDoValor(Number(p.encargos_incluidos) || 0, pesos, chaveEu),
      );
      linha.pagamentos += 1;
    }
    for (const linha of meses) {
      linha.liquido = liquidoDoLocador(linha.recebido, linha.encargos_pagos, deduzir);
    }
    const total_recebido = meses.reduce((s, m) => somarReais(s, m.recebido), 0);
    const total_encargos = meses.reduce((s, m) => somarReais(s, m.encargos), 0);
    const total_encargos_pagos = meses.reduce((s, m) => somarReais(s, m.encargos_pagos), 0);
    const total_liquido = liquidoDoLocador(total_recebido, total_encargos_pagos, deduzir);
    const contratos =
      total_recebido === 0 && total_encargos === 0
        ? []
        : [
            {
              contrato_id: contrato.id,
              numero: contrato.numero,
              imovel: imovel?.titulo ?? null,
              meses,
              total_recebido,
              total_encargos,
              total_liquido,
              deduzir_encargos: deduzir,
              total_encargos_pagos,
              participacao_percentual: pesos && chaveEu ? (pesos.get(chaveEu) ?? 0) / 100 : null,
              divisao_nao_configurada: divisaoNaoConfigurada,
              // Visão do locador: não expõe os nomes dos co-locadores.
              co_locadores: [],
            },
          ];

    return {
      ano: data.ano,
      emitido_em: hoje,
      locadores: eu
        ? [
            {
              nome: eu.nome,
              documento: mascararDocumento(eu.documento),
              contratos,
              total_recebido,
              total_encargos,
              total_liquido,
            },
          ]
        : [],
    };
  });
