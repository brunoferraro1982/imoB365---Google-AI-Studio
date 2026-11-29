import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
import { BUILTIN_TEMPLATES } from "@/lib/contractTemplatesLibrary";
import {
  lacunasDoModelo,
  montarValoresLocacao,
  slugModeloLocacaoPara,
  type Lacuna,
} from "@/lib/locacaoContrato";

const gerarPayload = z.object({ contratoId: z.string().uuid() });

export type ResultadoGeracaoLocacao = {
  contratoId: string;
  templateId: string;
  templateNome: string;
  lacunas: Lacuna[];
};

// Gera (vincula) o contrato de locação rascunho a partir do modelo de locação do tenant.
//
// - O contrato é a própria locação (contratos.tipo = 'locacao', status 'rascunho'): não é
//   enviado para assinatura nem ativado aqui. A ativação segue no gate de `ativarContrato`.
// - Leitura: feita com o JWT do usuário (RLS). O tenant_id vem da linha do contrato, nunca do cliente.
// - Vínculo (contrato_modelos) e cópia do modelo padrão: feitos com o service role porque
//   as políticas de escrita de contrato_modelos e contrato_templates só liberam admin/jurídico/
//   financeiro. Um corretor que cadastra a locação precisa gerar o rascunho mesmo assim.
//   A autorização já foi verificada pela leitura do contrato acima.
// - Se a locação já tiver um modelo vinculado, ele é mantido (idempotente).
export const gerarContratoLocacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(gerarPayload)
  .handler(async ({ context, data }): Promise<ResultadoGeracaoLocacao> => {
    const sb = context.supabase;
    const { data: contrato, error: errContrato } = await sb
      .from("contratos")
      .select("*")
      .eq("id", data.contratoId)
      .maybeSingle();
    if (errContrato) throw new Error(errContrato.message);
    if (!contrato || contrato.tipo !== "locacao") throw new Error("Locação não encontrada");

    const tenantId = contrato.tenant_id;

    const [{ data: partes }, { data: garantias }, { data: imovel }, { data: tenant }] =
      await Promise.all([
        sb
          .from("contrato_partes")
          .select("papel,nome,documento,rg,endereco,nacionalidade,estado_civil,profissao")
          .eq("contrato_id", contrato.id)
          .eq("tenant_id", tenantId),
        sb
          .from("locacao_garantias")
          .select("tipo,dados,created_at")
          .eq("contrato_id", contrato.id)
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(1),
        contrato.imovel_id
          ? sb
              .from("imoveis")
              .select(
                "titulo,codigo_interno,tipo,endereco_logradouro,endereco_numero,endereco_bairro,endereco_cidade,endereco_uf",
              )
              .eq("id", contrato.imovel_id)
              .eq("tenant_id", tenantId)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        sb.from("tenants").select("nome").eq("id", tenantId).maybeSingle(),
      ]);

    // Modelo já vinculado a esta locação: só recalcula as lacunas.
    const { data: vinculo } = await supabaseAdmin
      .from("contrato_modelos")
      .select("template_id")
      .eq("contrato_id", contrato.id)
      .eq("tenant_id", tenantId)
      .limit(1)
      .maybeSingle();

    let template: { id: string; nome: string; conteudo: string } | null = null;
    if (vinculo) {
      const { data: t } = await supabaseAdmin
        .from("contrato_templates")
        .select("id,nome,conteudo")
        .eq("id", vinculo.template_id)
        .maybeSingle();
      template = t;
    }

    if (!template) {
      const kind = slugModeloLocacaoPara(imovel?.tipo);
      const { data: disponiveis } = await supabaseAdmin
        .from("contrato_templates")
        .select("id,nome,conteudo")
        .eq("tenant_id", tenantId)
        .eq("tipo", "locacao")
        .eq("ativo", true)
        .order("nome");
      const lista = disponiveis ?? [];
      // Modelo do tenant: prefere o de mesmo tipo de imóvel (comercial x residencial), senão o primeiro.
      const ehComercial = (nome: string) => /comercial/i.test(nome);
      const mesmoKind = lista.find((t) => ehComercial(t.nome) === (kind === "locacao-comercial"));
      template = mesmoKind ?? lista[0] ?? null;

      if (!template) {
        // Sem modelo de locação no tenant: copia o padrão da biblioteca para o tenant e usa essa cópia.
        const padrao = BUILTIN_TEMPLATES.find((t) => t.slug === kind);
        if (!padrao) throw new Error("Modelo padrão de locação não encontrado");
        const { data: criado, error: errCriado } = await supabaseAdmin
          .from("contrato_templates")
          .insert({
            tenant_id: tenantId,
            nome: padrao.nome,
            tipo: "locacao",
            conteudo: padrao.conteudo,
            ativo: true,
            created_by: context.userId,
          })
          .select("id,nome,conteudo")
          .single();
        if (errCriado || !criado)
          throw new Error(errCriado?.message ?? "Erro ao criar modelo padrão");
        template = criado;
      }

      const { error: errVinculo } = await supabaseAdmin
        .from("contrato_modelos")
        .insert({ tenant_id: tenantId, contrato_id: contrato.id, template_id: template.id });
      // 23505 = vínculo já existe (corrida entre chamadas): não é erro.
      if (errVinculo && errVinculo.code !== "23505") throw new Error(errVinculo.message);
    }

    const garantia = garantias?.[0] ?? null;
    const valores = montarValoresLocacao({
      contrato,
      partes: partes ?? [],
      imovel: imovel
        ? {
            titulo: imovel.titulo,
            codigo_interno: imovel.codigo_interno,
            endereco:
              [
                imovel.endereco_logradouro,
                imovel.endereco_numero,
                imovel.endereco_bairro,
                imovel.endereco_cidade && `${imovel.endereco_cidade}/${imovel.endereco_uf ?? ""}`,
              ]
                .filter(Boolean)
                .join(", ") || null,
          }
        : null,
      tenant: tenant ?? null,
      garantia: garantia ? { tipo: garantia.tipo, dados: garantia.dados } : null,
    });

    return {
      contratoId: contrato.id,
      templateId: template.id,
      templateNome: template.nome,
      lacunas: lacunasDoModelo(template.conteudo, valores),
    };
  });
