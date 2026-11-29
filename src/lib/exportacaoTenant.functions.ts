import { createServerFn } from "@tanstack/react-start";
import { zipSync, strToU8 } from "fflate";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Exportação completa dos dados de uma imobiliária (LGPD / portabilidade).
 *
 * Regras de segurança:
 * - Apenas admin do tenant (ou super_admin) pode exportar.
 * - `tenant_id` é sempre derivado do perfil do usuário autenticado, nunca do cliente.
 * - Leituras passam pelo client do próprio usuário (RLS), com filtro explícito por tenant.
 * - Tabelas com credenciais (chaves de API, webhooks, tokens OAuth, canais) são excluídas
 *   inteiramente, e nenhuma coluna com nome sensível é exportada em tabela alguma.
 */

/** Tabelas de negócio exportadas, uma por CSV dentro do ZIP. */
const TABELAS_EXPORTAVEIS = [
  "imoveis",
  "leads",
  "lead_interacoes",
  "lead_mensagens",
  "lead_tarefas",
  "lead_imovel_matches",
  "lead_preferencias",
  "contratos",
  "contrato_partes",
  "contrato_parcelas",
  "contrato_documentos",
  "contrato_etapas",
  "contrato_checklist",
  "contrato_dados_pagamento",
  "contrato_modelos",
  "lancamentos_financeiros",
  "comissoes",
  "centros_custo",
  "plano_contas",
  "cobrancas_mercadopago",
  "locacao_repasses",
  "locacao_reajustes",
  "locacao_garantias",
  "locacao_vistorias",
  "locacao_ordens_servico",
  "visitas",
  "empreendimentos",
  "empreendimento_unidades",
  "empreendimento_reservas",
  "tenant_integracoes_financeiras",
] as const;

/** Tabelas que guardam credenciais ou segredos: nunca exportadas. */
const TABELAS_EXCLUIDAS = [
  "tenant_api_keys",
  "tenant_webhooks",
  "tenant_mercadopago_accounts",
  "tenant_meta_connections",
  "tenant_canva_connections",
  "tenant_docusign_connections",
  "tenant_atendimento_canal_config",
  "tenant_assinatura_config",
  "google_ads_config",
  "portal_feeds",
] as const;

/**
 * Colunas sensíveis removidas de qualquer tabela exportada:
 * configuração JSON de integrações, senhas, segredos, tokens, chaves e colunas cifradas (*_enc).
 */
const COLUNA_SENSIVEL =
  /^(config|.*senha.*|.*password.*|.*secret.*|.*token.*|.*api_?key.*|.*key_hash|.*key_prefix|.*private_key.*|.*credencia.*|.*_enc)$/i;

/** Chave de ordenação estável para paginação (tabelas sem `id`). */
const CHAVE_ORDENACAO: Record<string, string> = { lead_preferencias: "lead_id" };

const PAGINA = 1000; // mesmo teto padrão do PostgREST (db-max-rows)
const TETO_LINHAS_POR_TABELA = 50_000;

type Linha = Record<string, unknown>;

function removerColunasSensiveis(linha: Linha): Linha {
  const limpa: Linha = {};
  for (const [coluna, valor] of Object.entries(linha)) {
    if (!COLUNA_SENSIVEL.test(coluna)) limpa[coluna] = valor;
  }
  return limpa;
}

/** Lê todas as linhas de uma tabela do tenant, paginando e respeitando o teto. */
async function lerTabela(
  // Cliente do usuário autenticado (RLS ativo). Tipado como any: a lista de tabelas é dinâmica.
  supabase: any,
  tabela: string,
  tenantId: string,
): Promise<{ linhas: Linha[]; truncado: boolean }> {
  const linhas: Linha[] = [];
  for (let inicio = 0; inicio <= TETO_LINHAS_POR_TABELA; inicio += PAGINA) {
    // Pede uma linha além do teto para detectar truncamento.
    const fim = Math.min(inicio + PAGINA, TETO_LINHAS_POR_TABELA + 1) - 1;
    const { data, error } = await supabase
      .from(tabela)
      .select("*")
      .eq("tenant_id", tenantId)
      .order(CHAVE_ORDENACAO[tabela] ?? "id", { ascending: true })
      .range(inicio, fim);
    if (error) throw new Error(`Falha ao ler ${tabela}: ${error.message}`);
    const lote = (data ?? []) as Linha[];
    linhas.push(...lote.map(removerColunasSensiveis));
    if (lote.length < fim - inicio + 1) break; // última página
  }
  if (linhas.length > TETO_LINHAS_POR_TABELA) {
    linhas.length = TETO_LINHAS_POR_TABELA;
    return { linhas, truncado: true };
  }
  return { linhas, truncado: false };
}

function celulaCsv(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  const textual = typeof valor === "object" ? JSON.stringify(valor) : String(valor);
  // Mitiga injeção de fórmula em planilhas (apenas para texto/objetos).
  const texto =
    typeof valor === "string" || typeof valor === "object"
      ? textual.replace(/^([=+\-@\t\r])/, "'$1")
      : textual;
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** CSV com separador ";" (padrão do Excel em pt-BR) e BOM UTF-8. */
function gerarCsv(linhas: Linha[]): string {
  if (linhas.length === 0) return "";
  const colunas = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
  const corpo = linhas.map((l) => colunas.map((c) => celulaCsv(l[c])).join(";"));
  return "﻿" + [colunas.map(celulaCsv).join(";"), ...corpo].join("\r\n") + "\r\n";
}

function paraBase64(bytes: Uint8Array): string {
  let binario = "";
  const BLOCO = 0x8000;
  for (let i = 0; i < bytes.length; i += BLOCO) {
    binario += String.fromCharCode(...bytes.subarray(i, i + BLOCO));
  }
  return btoa(binario);
}

/**
 * Gera o ZIP com um CSV por tabela e um manifesto.json. Somente admins do tenant.
 * Registra a exportação em `tenant_export_log`.
 */
export const exportarDadosTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const { data: perfil, error: perfilErr } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("id", userId)
      .maybeSingle();
    if (perfilErr) throw new Error("Não foi possível identificar sua imobiliária");
    const tenantId = perfil?.tenant_id;
    if (!tenantId) throw new Error("Seu perfil não está vinculado a uma imobiliária");

    const [{ data: ehAdmin }, { data: ehSuper }] = await Promise.all([
      supabase.rpc("has_role_in_tenant", {
        _user_id: userId,
        _tenant_id: tenantId,
        _role: "admin",
      }),
      supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    ]);
    if (!ehAdmin && !ehSuper) {
      throw new Error("Apenas administradores podem exportar os dados da imobiliária");
    }

    const { data: tenant } = await supabase
      .from("tenants")
      .select("id, nome, slug")
      .eq("id", tenantId)
      .maybeSingle();

    const arquivos: Record<string, Uint8Array> = {};
    const resumo: { tabela: string; arquivo: string; linhas: number; truncado: boolean }[] = [];
    const avisos: string[] = [];
    let totalLinhas = 0;

    for (const tabela of TABELAS_EXPORTAVEIS) {
      const { linhas, truncado } = await lerTabela(supabase, tabela, tenantId);
      const arquivo = `${tabela}.csv`;
      arquivos[arquivo] = strToU8(gerarCsv(linhas));
      resumo.push({ tabela, arquivo, linhas: linhas.length, truncado });
      totalLinhas += linhas.length;
      if (truncado) {
        avisos.push(
          `A tabela ${tabela} excedeu o limite de ${TETO_LINHAS_POR_TABELA} linhas e foi truncada.`,
        );
      }
    }

    const geradoEm = new Date().toISOString();
    const manifesto = {
      versao: 1,
      gerado_em: geradoEm,
      tenant: {
        id: tenant?.id ?? tenantId,
        nome: tenant?.nome ?? null,
        slug: tenant?.slug ?? null,
      },
      gerado_por: userId,
      tabelas: resumo,
      total_linhas: totalLinhas,
      limite_por_tabela: TETO_LINHAS_POR_TABELA,
      tabelas_excluidas_por_seguranca: [...TABELAS_EXCLUIDAS],
      colunas_excluidas: "config, senhas, segredos, tokens, chaves de API e colunas *_enc",
      avisos,
    };
    arquivos["manifesto.json"] = strToU8(JSON.stringify(manifesto, null, 2));

    const zip = zipSync(arquivos, { level: 6 });

    // Registro de auditoria (feito com o client administrativo após a checagem de admin acima).
    const { error: logErr } = await (supabaseAdmin as any).from("tenant_export_log").insert({
      tenant_id: tenantId,
      usuario_id: userId,
      tabelas: TABELAS_EXPORTAVEIS as unknown as string[],
      linhas: totalLinhas,
      bytes: zip.byteLength,
    });
    if (logErr) throw new Error("Não foi possível registrar a exportação; tente novamente");

    const slug = (tenant?.slug ?? "imobiliaria").replace(/[^a-z0-9-]/gi, "-");
    return {
      nomeArquivo: `exportacao-${slug}-${geradoEm.slice(0, 10)}.zip`,
      base64: paraBase64(zip),
      bytes: zip.byteLength,
      linhas: totalLinhas,
      avisos,
    };
  });
