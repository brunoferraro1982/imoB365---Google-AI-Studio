import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { montarDimob, type DeclaranteDimob, type ResultadoDimob } from "@/lib/dimobArquivo";
import type { ContratoDimob } from "@/lib/dimobCalculo";
import type { ContratoVendaDimob } from "@/lib/dimobIntermediacao";
import { somenteDigitos } from "@/lib/dimobLeiaute";
import { OPCOES_DIMOB_PADRAO, type OpcoesDimob } from "@/lib/dimobOpcoes";

// Gerador do arquivo DIMOB. Regras:
// - tenant_id sempre derivado do perfil do usuário autenticado (nunca do cliente).
// - Dados do declarante ficam no cadastro do próprio tenant (tenants.dimob_*); o gerador
//   não inventa nada e bloqueia enquanto faltar algo.
// - Leiaute oficial do PGD DIMOB 2.9 (ver dimobLeiaute.ts); conferir no programa antes do envio.

const anoSchema = z.number().int().min(2000).max(2100);
const modoSchema = z.enum(["bruto", "comissao"]);
const uf = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "UF deve ter 2 letras");
const codigoTom = z.string().regex(/^\d{4}$/, "Código TOM deve ter 4 dígitos");

// Opções de execução: todas opcionais. Campo ausente usa o padrão (OPCOES_DIMOB_PADRAO).
const opcoesSchema = z
  .object({
    dataR04: z.enum(["inicio", "assinatura"]).optional(),
    comissaoR04: z.enum(["todas", "pagas"]).optional(),
    tipoSitioR04: z.enum(["rural", "urbano"]).optional(),
  })
  .optional()
  .nullable();

/** Mescla as opções recebidas com o padrão. */
function resolverOpcoes(recebidas: z.infer<typeof opcoesSchema>): OpcoesDimob {
  return {
    dataR04: recebidas?.dataR04 ?? OPCOES_DIMOB_PADRAO.dataR04,
    comissaoR04: recebidas?.comissaoR04 ?? OPCOES_DIMOB_PADRAO.comissaoR04,
    tipoSitioR04: recebidas?.tipoSitioR04 ?? OPCOES_DIMOB_PADRAO.tipoSitioR04,
  };
}

const declaranteSchema = z.object({
  cnpj: z.string().refine((v) => somenteDigitos(v).length === 14, "CNPJ deve ter 14 dígitos"),
  nomeEmpresarial: z.string().trim().min(1).max(60),
  cpfResponsavel: z
    .string()
    .refine((v) => somenteDigitos(v).length === 11, "CPF deve ter 11 dígitos"),
  logradouro: z.string().trim().min(1).max(120),
  numero: z.string().trim().min(1).max(10),
  complemento: z.string().trim().max(40).nullable(),
  bairro: z.string().trim().min(1).max(60),
  cep: z.string().refine((v) => somenteDigitos(v).length === 8, "CEP deve ter 8 dígitos"),
  uf,
  codigoMunicipio: codigoTom,
  tomMunicipios: z.record(z.string(), codigoTom),
});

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

export const getDimobDeclarante = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);
    const { data, error } = await supabase
      .from("tenants")
      .select(
        "nome,cnpj,dimob_nome_empresarial,dimob_cpf_responsavel,dimob_logradouro,dimob_numero,dimob_complemento,dimob_bairro,dimob_cep,dimob_uf,dimob_codigo_municipio,dimob_tom_municipios",
      )
      .eq("id", tenantId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar o cadastro do declarante");
    return {
      nomeTenant: data?.nome ?? "",
      cnpj: data?.cnpj ?? null,
      nomeEmpresarial: data?.dimob_nome_empresarial ?? null,
      cpfResponsavel: data?.dimob_cpf_responsavel ?? null,
      logradouro: data?.dimob_logradouro ?? null,
      numero: data?.dimob_numero ?? null,
      complemento: data?.dimob_complemento ?? null,
      bairro: data?.dimob_bairro ?? null,
      cep: data?.dimob_cep ?? null,
      uf: data?.dimob_uf ?? null,
      codigoMunicipio: data?.dimob_codigo_municipio ?? null,
      tomMunicipios: (data?.dimob_tom_municipios ?? {}) as Record<string, string>,
    };
  });

export const salvarDimobDeclarante = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => declaranteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);
    // Escrita sob RLS: tenants_admin_update exige admin do tenant.
    const { data: atualizado, error } = await supabase
      .from("tenants")
      .update({
        cnpj: somenteDigitos(data.cnpj),
        dimob_nome_empresarial: data.nomeEmpresarial.toUpperCase(),
        dimob_cpf_responsavel: somenteDigitos(data.cpfResponsavel),
        dimob_logradouro: data.logradouro,
        dimob_numero: data.numero,
        dimob_complemento: data.complemento || null,
        dimob_bairro: data.bairro,
        dimob_cep: somenteDigitos(data.cep),
        dimob_uf: data.uf,
        dimob_codigo_municipio: data.codigoMunicipio,
        dimob_tom_municipios: data.tomMunicipios,
      })
      .eq("id", tenantId)
      .select("id");
    if (error) throw new Error("Não foi possível salvar o cadastro do declarante");
    if (!atualizado || atualizado.length === 0) {
      throw new Error("Sem permissão para alterar o cadastro da imobiliária");
    }
    return { ok: true as const };
  });

export const gerarDimob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        ano: anoSchema,
        modo: modoSchema,
        reciboRetificadora: z.string().max(40).optional().nullable(),
        opcoes: opcoesSchema,
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<ResultadoDimob> => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);
    const ano = data.ano;
    const opcoes = resolverOpcoes(data.opcoes);

    const { data: tenant } = await supabase
      .from("tenants")
      .select(
        "cnpj,dimob_nome_empresarial,dimob_cpf_responsavel,dimob_logradouro,dimob_numero,dimob_complemento,dimob_bairro,dimob_cep,dimob_uf,dimob_codigo_municipio,dimob_tom_municipios",
      )
      .eq("id", tenantId)
      .maybeSingle();

    const declarante: DeclaranteDimob = {
      cnpj: tenant?.cnpj ?? null,
      nomeEmpresarial: tenant?.dimob_nome_empresarial ?? null,
      cpfResponsavel: tenant?.dimob_cpf_responsavel ?? null,
      logradouro: tenant?.dimob_logradouro ?? null,
      numero: tenant?.dimob_numero ?? null,
      complemento: tenant?.dimob_complemento ?? null,
      bairro: tenant?.dimob_bairro ?? null,
      cep: tenant?.dimob_cep ?? null,
      uf: tenant?.dimob_uf ?? null,
      codigoMunicipio: tenant?.dimob_codigo_municipio ?? null,
    };
    const tomMunicipios = (tenant?.dimob_tom_municipios ?? {}) as Record<string, string>;

    const { data: contratos } = await supabase
      .from("contratos")
      .select("id,numero,data_inicio,imovel_id")
      .eq("tenant_id", tenantId)
      .eq("tipo", "locacao");

    // R04 (intermediação de venda): contratos de venda concluídos. Sem data_inicio entram só
    // para bloquear o arquivo, porque sem data não há como saber se são do ano.
    // Prefiltro pela data_inicio. Se a data de assinatura virar coluna, este prefiltro
    // precisa considerar a data escolhida na opção, senão contratos do ano ficam de fora.
    const { data: vendasRaw } = await supabase
      .from("contratos")
      .select("id,numero,status,data_inicio,valor,comissao_valor,imovel_id")
      .eq("tenant_id", tenantId)
      .eq("tipo", "venda")
      .in("status", ["ativo", "encerrado"])
      .or(`data_inicio.is.null,and(data_inicio.gte.${ano}-01-01,data_inicio.lte.${ano}-12-31)`);
    const vendaIds = (vendasRaw ?? []).map((v) => v.id);

    // comissoes_members_read só mostra ao corretor as próprias comissões. Sem perfil
    // administrativo/financeiro, o total de comissão de venda sairia subestimado em silêncio:
    // por isso o R04 exige esse perfil.
    if (vendaIds.length > 0) {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .or(`tenant_id.eq.${tenantId},tenant_id.is.null`);
      const podeVerComissoes = (roles ?? []).some((r) =>
        ["admin", "financeiro", "super_admin"].includes(r.role),
      );
      if (!podeVerComissoes) {
        throw new Error(
          "Para incluir as intermediações de venda (R04) é preciso perfil administrativo ou financeiro.",
        );
      }
    }

    const contratoIds = (contratos ?? []).map((c) => c.id);
    if (contratoIds.length === 0 && vendaIds.length === 0) {
      return montarDimob({
        ano,
        modo: data.modo,
        declarante,
        tomMunicipios,
        contratos: [],
        vendas: [],
        opcoes,
      });
    }

    const [locPartes, locParcelas, locRepasses] = contratoIds.length
      ? await Promise.all([
          supabase
            .from("contrato_partes")
            .select("contrato_id,papel,nome,documento,percentual_participacao")
            .in("contrato_id", contratoIds)
            .eq("tenant_id", tenantId)
            .in("papel", ["locador", "locatario"]),
          supabase
            .from("contrato_parcelas")
            .select("contrato_id,valor,valor_base,encargos_incluidos,data_pagamento,status")
            .in("contrato_id", contratoIds)
            .eq("tenant_id", tenantId)
            .eq("status", "pago")
            .gte("data_pagamento", `${ano}-01-01`)
            .lte("data_pagamento", `${ano}-12-31`),
          supabase
            .from("locacao_repasses")
            .select("contrato_id,mes_referencia,taxa_admin_valor")
            .in("contrato_id", contratoIds)
            .eq("tenant_id", tenantId)
            .gte("mes_referencia", `${ano}-01-01`)
            .lte("mes_referencia", `${ano}-12-31`),
        ])
      : [null, null, null];
    const partes = locPartes?.data ?? [];
    const parcelas = locParcelas?.data ?? [];
    const repasses = locRepasses?.data ?? [];

    const vendaPartesQ = vendaIds.length
      ? await Promise.all([
          supabase
            .from("contrato_partes")
            .select("contrato_id,papel,nome,documento,percentual_participacao")
            .in("contrato_id", vendaIds)
            .eq("tenant_id", tenantId)
            .in("papel", ["comprador", "vendedor"]),
          supabase
            .from("comissoes")
            .select("contrato_id,valor,status,data_pagamento")
            .in("contrato_id", vendaIds)
            .eq("tenant_id", tenantId)
            .in("status", ["a_pagar", "paga"]),
        ])
      : [null, null];
    const partesVenda = vendaPartesQ[0]?.data ?? [];
    const comissoesVenda = vendaPartesQ[1]?.data ?? [];

    const imovelIds = [
      ...new Set(
        [...(contratos ?? []), ...(vendasRaw ?? [])]
          .map((c) => c.imovel_id)
          .filter((x): x is string => !!x),
      ),
    ];
    const { data: imoveis } = imovelIds.length
      ? await supabase
          .from("imoveis")
          .select(
            "id,titulo,tipo,endereco_logradouro,endereco_numero,endereco_complemento,endereco_bairro,endereco_cep,endereco_cidade,endereco_uf",
          )
          .in("id", imovelIds)
          .eq("tenant_id", tenantId)
      : { data: [] as never[] };
    const imovelPorId = new Map((imoveis ?? []).map((i) => [i.id, i]));

    // Endereço do imóvel no formato dos registros (logradouro, número, complemento - bairro).
    type ImovelRow = NonNullable<typeof imoveis>[number];
    const enderecoDoImovel = (im: ImovelRow) =>
      [
        [im.endereco_logradouro, im.endereco_numero, im.endereco_complemento]
          .filter(Boolean)
          .join(", "),
        im.endereco_bairro,
      ]
        .filter(Boolean)
        .join(" - ");

    const contratosDimob: ContratoDimob[] = (contratos ?? []).map((c) => {
      const im = c.imovel_id ? imovelPorId.get(c.imovel_id) : undefined;
      const partesDoContrato = partes.filter((p) => p.contrato_id === c.id);
      return {
        id: c.id,
        numero: c.numero,
        data_inicio: c.data_inicio,
        imovel: {
          titulo: im?.titulo ?? "(sem imóvel vinculado)",
          endereco: im ? enderecoDoImovel(im) : "",
          cep: im?.endereco_cep ?? null,
          cidade: im?.endereco_cidade ?? null,
          uf: im?.endereco_uf ?? null,
        },
        locadores: partesDoContrato
          .filter((p) => p.papel === "locador")
          .map((p) => ({
            nome: p.nome,
            documento: p.documento,
            percentual: p.percentual_participacao,
          })),
        locatarios: partesDoContrato
          .filter((p) => p.papel === "locatario")
          .map((p) => ({
            nome: p.nome,
            documento: p.documento,
            percentual: p.percentual_participacao,
          })),
        parcelas: parcelas
          .filter((p) => p.contrato_id === c.id)
          .map((p) => ({
            data_pagamento: p.data_pagamento,
            valor: Number(p.valor) || 0,
            valor_base: p.valor_base === null ? null : Number(p.valor_base),
            encargos_incluidos: Number(p.encargos_incluidos) || 0,
          })),
        repasses: repasses
          .filter((r) => r.contrato_id === c.id)
          .map((r) => ({
            mes_referencia: r.mes_referencia,
            taxa_admin_valor: Number(r.taxa_admin_valor) || 0,
          })),
      };
    });

    const vendasDimob: ContratoVendaDimob[] = (vendasRaw ?? []).map((v) => {
      const im = v.imovel_id ? imovelPorId.get(v.imovel_id) : undefined;
      const partesDaVenda = partesVenda.filter((p) => p.contrato_id === v.id);
      const mapParte = (p: (typeof partesDaVenda)[number]) => ({
        nome: p.nome,
        documento: p.documento,
        percentual: p.percentual_participacao,
      });
      return {
        id: v.id,
        numero: v.numero,
        status: v.status,
        data_inicio: v.data_inicio,
        valor: v.valor === null ? null : Number(v.valor),
        comissoes: comissoesVenda
          .filter((c) => c.contrato_id === v.id)
          .map((c) => ({
            valor: Number(c.valor) || 0,
            status: c.status,
            data_pagamento: c.data_pagamento,
          })),
        comissao_valor: v.comissao_valor === null ? null : Number(v.comissao_valor),
        imovel: im
          ? {
              endereco: enderecoDoImovel(im),
              cep: im.endereco_cep ?? null,
              cidade: im.endereco_cidade ?? null,
              uf: im.endereco_uf ?? null,
              tipo: im.tipo ?? null,
            }
          : null,
        compradores: partesDaVenda.filter((p) => p.papel === "comprador").map(mapParte),
        vendedores: partesDaVenda.filter((p) => p.papel === "vendedor").map(mapParte),
      };
    });

    return montarDimob({
      ano,
      modo: data.modo,
      declarante,
      tomMunicipios,
      contratos: contratosDimob,
      vendas: vendasDimob,
      reciboRetificadora: data.reciboRetificadora?.trim() ? data.reciboRetificadora.trim() : null,
      opcoes,
    });
  });
