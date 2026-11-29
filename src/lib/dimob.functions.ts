import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { chaveMunicipio, buscarCodigoTom, normalizarNomeMunicipio } from "@/lib/dimobMunicipios";
import {
  montarDimob,
  type DeclaranteDimob,
  type EntradaDimob,
  type ResultadoDimob,
} from "@/lib/dimobArquivo";
import { calcularDimob, type ContratoDimob, type ModoRendimento } from "@/lib/dimobCalculo";
import type { ContratoVendaDimob } from "@/lib/dimobIntermediacao";
import { somenteDigitos } from "@/lib/dimobLeiaute";
import { OPCOES_DIMOB_PADRAO, type OpcoesDimob } from "@/lib/dimobOpcoes";
import { cepGenerico, validarCepDoRegistro, type ResultadoCep } from "@/lib/dimobCep";
import { consultarCepOficial, consultarCepsUnicos } from "@/lib/dimobCepConsulta";
import {
  avisosLocalizacao,
  conferirLocalizacao,
  type ItemLocalizacao,
} from "@/lib/dimobConferencia";

// Gerador do arquivo DIMOB. Regras:
// - tenant_id sempre derivado do perfil do usuário autenticado (nunca do cliente).
// - Código TOM (declarante e imóveis) vem da tabela oficial dimob_municipios (UF + município
//   normalizado). O código IBGE não serve e tenants.dimob_tom_municipios não é mais fonte.
// - CEP é conferido na base oficial (ViaCEP) no servidor, antes de gerar: CEP inválido,
//   inexistente, genérico ou de outro município bloqueia o arquivo.
// - Leiaute oficial do PGD DIMOB 2.9 (ver dimobLeiaute.ts); conferir no programa antes do envio.

const anoSchema = z.number().int().min(2000).max(2100);
const modoSchema = z.enum(["bruto", "comissao"]);
const uf = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "UF deve ter 2 letras");
const cepSchema = z
  .string()
  .refine((v) => somenteDigitos(v).length === 8, "CEP deve ter 8 dígitos");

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
  cep: cepSchema,
  uf,
  /** Nome do município, escolhido da lista oficial (tabela dimob_municipios). */
  municipio: z.string().trim().min(1).max(120),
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

/** Carrega a tabela oficial (paginada, o PostgREST corta em 1000 linhas) das UFs pedidas. */
async function carregarTomPorUfs(
  supabase: SupabaseClient<Database>,
  ufs: (string | null | undefined)[],
  mapa: Record<string, string> = {},
): Promise<Record<string, string>> {
  const unicas = [...new Set(ufs.map((u) => (u ?? "").trim().toUpperCase()).filter(Boolean))];
  for (const u of unicas) {
    if (!/^[A-Z]{2}$/.test(u)) continue;
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("dimob_municipios")
        .select("uf,nome,codigo")
        .eq("uf", u)
        .order("nome")
        .range(from, from + 999);
      if (error) throw new Error("Não foi possível carregar a tabela oficial de municípios DIMOB");
      for (const r of data ?? []) mapa[chaveMunicipio(r.nome, r.uf)] = r.codigo.trim();
      if (!data || data.length < 1000) break;
    }
  }
  return mapa;
}

/** Busca um município na tabela oficial pela UF e pelo nome normalizado. */
async function buscarMunicipioOficial(
  supabase: SupabaseClient<Database>,
  ufSigla: string,
  nome: string,
): Promise<{ nome: string; codigo: string } | null> {
  const { data, error } = await supabase
    .from("dimob_municipios")
    .select("nome,codigo")
    .eq("uf", ufSigla.toUpperCase())
    .eq("nome", normalizarNomeMunicipio(nome))
    .maybeSingle();
  if (error) throw new Error("Não foi possível consultar a tabela oficial de municípios DIMOB");
  return data ? { nome: data.nome, codigo: data.codigo.trim() } : null;
}

export const getDimobDeclarante = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);
    const { data, error } = await supabase
      .from("tenants")
      .select(
        "nome,cnpj,dimob_nome_empresarial,dimob_cpf_responsavel,dimob_logradouro,dimob_numero,dimob_complemento,dimob_bairro,dimob_cep,dimob_uf,dimob_municipio_nome",
      )
      .eq("id", tenantId)
      .maybeSingle();
    if (error) throw new Error("Não foi possível carregar o cadastro do declarante");
    // Código TOM derivado da tabela oficial (não da coluna antiga digitada à mão).
    const municipio =
      data?.dimob_uf && data?.dimob_municipio_nome
        ? await buscarMunicipioOficial(supabase, data.dimob_uf, data.dimob_municipio_nome)
        : null;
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
      municipio: municipio?.nome ?? data?.dimob_municipio_nome ?? null,
      codigoMunicipio: municipio?.codigo ?? null,
    };
  });

export const salvarDimobDeclarante = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => declaranteSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);

    const municipio = await buscarMunicipioOficial(supabase, data.uf, data.municipio);
    if (!municipio) {
      throw new Error(
        `Município "${data.municipio}" não encontrado na tabela oficial da UF ${data.uf}. Escolha-o da lista.`,
      );
    }
    // CEP do declarante conferido na base oficial antes de gravar.
    const cep8 = somenteDigitos(data.cep);
    const resultado: ResultadoCep | null = cepGenerico(cep8)
      ? null
      : await consultarCepOficial(cep8);
    const errosCep = validarCepDoRegistro({
      cep: cep8,
      cidade: municipio.nome,
      uf: data.uf,
      resultado,
    });
    if (errosCep.length > 0) throw new Error(`CEP do declarante: ${errosCep[0]}`);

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
        dimob_cep: cep8,
        dimob_uf: data.uf,
        dimob_municipio_nome: municipio.nome,
        dimob_codigo_municipio: municipio.codigo,
      })
      .eq("id", tenantId)
      .select("id");
    if (error) throw new Error("Não foi possível salvar o cadastro do declarante");
    if (!atualizado || atualizado.length === 0) {
      throw new Error("Sem permissão para alterar o cadastro da imobiliária");
    }
    return { ok: true as const };
  });

/** Autopreenchimento do endereço a partir do CEP (consulta oficial, no servidor). */
export const consultarCepDimob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ cep: cepSchema }).parse(input))
  .handler(async ({ data }): Promise<{ resultado: ResultadoCep; generico: boolean }> => {
    const cep8 = somenteDigitos(data.cep);
    if (cepGenerico(cep8)) {
      return { resultado: { status: "inexistente" }, generico: true };
    }
    return { resultado: await consultarCepOficial(cep8), generico: false };
  });

const dadosGeraisSchema = z.object({
  ano: anoSchema,
  modo: modoSchema,
  opcoes: opcoesSchema,
});

type LocaisDimob = { locais: ItemLocalizacao[]; tomMunicipios: Record<string, string> };

/**
 * Monta a entrada do gerador a partir do banco (mesma leitura para gerar e para conferir).
 * O declarante usa o município da tabela; imóveis usam o endereço cadastrado.
 */
async function montarEntradaDimob(
  supabase: SupabaseClient<Database>,
  userId: string,
  tenantId: string,
  ano: number,
  modo: ModoRendimento,
  opcoes: OpcoesDimob,
): Promise<{
  entrada: EntradaDimob;
  locais: ItemLocalizacao[];
  tomMunicipios: Record<string, string>;
}> {
  const { data: tenant } = await supabase
    .from("tenants")
    .select(
      "cnpj,dimob_nome_empresarial,dimob_cpf_responsavel,dimob_logradouro,dimob_numero,dimob_complemento,dimob_bairro,dimob_cep,dimob_uf,dimob_municipio_nome",
    )
    .eq("id", tenantId)
    .maybeSingle();

  const tomMunicipios = await carregarTomPorUfs(supabase, [tenant?.dimob_uf]);
  const codigoDeclarante = buscarCodigoTom(
    tomMunicipios,
    tenant?.dimob_municipio_nome,
    tenant?.dimob_uf,
  );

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
    codigoMunicipio: codigoDeclarante ?? null,
  };
  const locais: ItemLocalizacao[] = [
    {
      origem: "Declarante",
      cep: tenant?.dimob_cep ?? null,
      cidade: tenant?.dimob_municipio_nome ?? null,
      uf: tenant?.dimob_uf ?? null,
      resultado: null,
    },
  ];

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

  // Contratos de venda que NÃO entram no R04 (rascunho, cancelado, rescindido). Só para a
  // prévia listar o que ficou de fora e o motivo: a regra de inclusão acima não muda.
  const { data: vendasNaoConcluidasRaw } = await supabase
    .from("contratos")
    .select("id,numero,status,data_inicio")
    .eq("tenant_id", tenantId)
    .eq("tipo", "venda")
    .not("status", "in", "(ativo,encerrado)")
    .or(`data_inicio.is.null,and(data_inicio.gte.${ano}-01-01,data_inicio.lte.${ano}-12-31)`);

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
    return {
      entrada: {
        ano,
        modo,
        declarante,
        tomMunicipios,
        contratos: [],
        vendas: [],
        vendasNaoConcluidas: vendasNaoConcluidasRaw ?? [],
        opcoes,
      },
      locais,
      tomMunicipios,
    };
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

  // Código TOM dos municípios dos imóveis, pela tabela oficial.
  await carregarTomPorUfs(
    supabase,
    (imoveis ?? []).map((i) => i.endereco_uf),
    tomMunicipios,
  );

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

  // Localizações conferidas: imóveis dos contratos que vão para o arquivo (locação com
  // movimentação no ano) e dos contratos de venda incluídos.
  const comMovimento = new Set(
    calcularDimob(contratosDimob, ano, modo).combinacoes.map((c) => c.contratoId),
  );
  for (const c of contratosDimob) {
    if (!comMovimento.has(c.id)) continue;
    locais.push({
      origem: `Contrato de locação ${c.numero ?? c.id.slice(0, 8)}`,
      cep: c.imovel.cep,
      cidade: c.imovel.cidade,
      uf: c.imovel.uf,
      resultado: null,
    });
  }
  for (const v of vendasDimob) {
    if (!v.imovel) continue;
    locais.push({
      origem: `Contrato de venda ${v.numero ?? v.id.slice(0, 8)}`,
      cep: v.imovel.cep,
      cidade: v.imovel.cidade,
      uf: v.imovel.uf,
      resultado: null,
    });
  }

  return {
    entrada: {
      ano,
      modo,
      declarante,
      tomMunicipios,
      contratos: contratosDimob,
      vendas: vendasDimob,
      vendasNaoConcluidas: vendasNaoConcluidasRaw ?? [],
      opcoes,
    },
    locais,
    tomMunicipios,
  };
}

/** Confere os CEPs e os códigos TOM de todos os itens. Consulta a base oficial (servidor). */
async function conferirLocais({
  locais,
  tomMunicipios,
}: LocaisDimob): Promise<{ erros: string[]; avisos: string[] }> {
  const ceps = locais
    .map((l) => (l.cep ?? "").replace(/\D/g, ""))
    .filter((c) => c.length === 8 && !cepGenerico(c));
  const consultas = await consultarCepsUnicos(ceps);
  return {
    erros: locais.flatMap((l) => conferirLocalizacao(l, tomMunicipios, consultas)),
    avisos: locais.flatMap(avisosLocalizacao),
  };
}

/** Conferência antes de gerar: lista de erros por registro (declarante, contrato, imóvel). */
export const conferirDimob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => dadosGeraisSchema.parse(input))
  .handler(
    async ({
      data,
      context,
    }): Promise<{ erros: string[]; avisos: string[]; verificados: number }> => {
      const { supabase, userId } = context;
      const tenantId = await tenantDoUsuario(supabase, userId);
      const { locais, tomMunicipios } = await montarEntradaDimob(
        supabase,
        userId,
        tenantId,
        data.ano,
        data.modo,
        resolverOpcoes(data.opcoes),
      );
      const conf = await conferirLocais({ locais, tomMunicipios });
      return {
        erros: [...new Set(conf.erros)],
        avisos: [...new Set(conf.avisos)],
        verificados: locais.length,
      };
    },
  );

export const gerarDimob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    dadosGeraisSchema
      .extend({ reciboRetificadora: z.string().max(40).optional().nullable() })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<ResultadoDimob> => {
    const { supabase, userId } = context;
    const tenantId = await tenantDoUsuario(supabase, userId);
    const opcoes = resolverOpcoes(data.opcoes);

    const { entrada, locais, tomMunicipios } = await montarEntradaDimob(
      supabase,
      userId,
      tenantId,
      data.ano,
      data.modo,
      opcoes,
    );
    const resultado = montarDimob({
      ...entrada,
      reciboRetificadora: data.reciboRetificadora?.trim() ? data.reciboRetificadora.trim() : null,
    });

    // Conferência de CEP e TOM: entra nos erros e bloqueia o download (erros > 0).
    const conf = await conferirLocais({ locais, tomMunicipios });
    return {
      ...resultado,
      erros: [...new Set([...conf.erros, ...resultado.erros])],
      avisos: [...new Set([...resultado.avisos, ...conf.avisos])],
    };
  });
