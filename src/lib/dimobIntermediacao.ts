// R04 da DIMOB (intermediação de venda) a partir dos contratos de venda do tenant.
// Módulo puro, sem I/O. Leiaute oficial do PGD DIMOB 2.9 (ver dimobLeiaute.ts).
//
// Fontes (reaproveitadas, nenhum cadastro novo):
// - contratos (tipo = 'venda'): número, data_inicio (data do contrato), valor (valor da venda),
//   comissao_valor (campo de fallback da comissão), imovel_id, status.
// - contrato_partes com papel 'comprador' e 'vendedor': nome e CPF/CNPJ de cada parte.
// - comissoes do contrato (status a_pagar/paga): soma = valor da comissão. Sem comissão
//   registrada, usa contratos.comissao_valor. Sem nenhum dos dois, bloqueia.
// - imoveis: endereço, CEP, cidade/UF (-> código TOM via tenants.dimob_tom_municipios) e tipo.
//
// Regras de inclusão (decididas aqui, registradas no relatório):
// - status 'ativo' ou 'encerrado' (contrato concluído). Rascunho, cancelado e rescindido não
//   entram e são ignorados sem erro, porque não houve venda declarável.
// - data_inicio no ano-calendário. Contrato de outro ano é ignorado sem erro.
// - Contrato concluído sem data_inicio NÃO é ignorado: não há como saber o ano, então bloqueia.
// - Faltando qualquer dado obrigatório (data, imóvel, valor, comprador/vendedor com CPF/CNPJ,
//   endereço, CEP, cidade/UF com código TOM, comissão), o contrato bloqueia a geração e a
//   mensagem aponta o que falta, por contrato. Nada é inventado.
// - Mais de um comprador ou vendedor: um R04 por combinação comprador x vendedor, com valor e
//   comissão rateados em centavos exatos pelo percentual de participação (mesma regra do R02).
// - Tipo do imóvel: sítio, chácara e fazenda viram R (rural); demais viram U (urbano).
//   Opção "urbano" (OpcoesDimob.tipoSitioR04) manda esses tipos como U.
// - Opções de execução (OpcoesDimob, padrão = comportamento original):
//   dataR04 "inicio" usa data_inicio; "assinatura" usa data_assinatura (coluna ainda não existe
//   em contratos: sem ela o contrato bloqueia com mensagem própria).
//   comissaoR04 "todas" soma a_pagar + paga; "pagas" soma só paga com data_pagamento no ano.

import { pesosDasPartes, ratear, type ParteDimob } from "@/lib/dimobCalculo";
import { somenteDigitos, type DadosR04 } from "@/lib/dimobLeiaute";
import { OPCOES_DIMOB_PADRAO, type OpcoesDimob } from "@/lib/dimobOpcoes";

export const STATUS_VENDA_CONCLUIDA = ["ativo", "encerrado"] as const;
const TIPOS_IMOVEL_RURAL = new Set(["sitio", "chacara", "fazenda"]);

export type ImovelVendaDimob = {
  endereco: string;
  cep: string | null;
  cidade: string | null;
  uf: string | null;
  tipo: string | null;
};

export type ComissaoVendaDimob = {
  valor: number;
  status: string;
  data_pagamento: string | null;
};

export type ContratoVendaDimob = {
  id: string;
  numero: string | null;
  status: string;
  data_inicio: string | null;
  /** Data de assinatura, quando o contrato tiver. Hoje o schema não tem essa coluna. */
  data_assinatura?: string | null;
  /** Valor da venda, em reais. */
  valor: number | null;
  /** Comissões não canceladas do contrato (a pagar ou paga). Valor em reais. */
  comissoes: ComissaoVendaDimob[];
  /** contratos.comissao_valor, usado só quando não há comissão registrada. */
  comissao_valor: number | null;
  imovel: ImovelVendaDimob | null;
  compradores: ParteDimob[];
  vendedores: ParteDimob[];
};

/** Contrato de venda que não entra no R04 (rascunho, cancelado, rescindido...), só para listar o motivo. */
export type VendaNaoConcluidaDimob = {
  id: string;
  numero: string | null;
  status: string;
  data_inicio: string | null;
};

export type EntradaIntermediacao = {
  ano: number;
  cnpjDeclarante: string;
  contratos: ContratoVendaDimob[];
  /** Contratos de venda com status fora de ativo/encerrado: não entram, mas são listados. */
  naoConcluidos?: VendaNaoConcluidaDimob[];
  /** Código TOM do município do imóvel, ou undefined se não cadastrado. */
  codigoTomDe: (cidade: string, uf: string) => string | undefined;
  opcoes?: OpcoesDimob;
};

export type ResultadoIntermediacao = {
  registros: DadosR04[];
  erros: string[];
  /** Rótulos dos contratos que geraram R04 (para conferência). */
  incluidos: string[];
  avisos: string[];
  /** Contratos de venda ignorados, com o motivo (não são erro: a regra de inclusão não mudou). */
  ignorados: { rotulo: string; motivo: string }[];
};

const centavos = (reais: number): number => Math.round(reais * 100);

const ROTULO_STATUS_VENDA: Record<string, string> = {
  rascunho: "em rascunho",
  cancelado: "cancelado",
  rescindido: "rescindido",
};

/** Motivo de um contrato de venda não entrar no R04, em linguagem de usuário. */
export function motivoVendaIgnorada(numero: string, status: string): string {
  const situacao = ROTULO_STATUS_VENDA[status] ?? `com status "${status}"`;
  return `Contrato ${numero} está ${situacao}: não entra no R04`;
}

export function calcularIntermediacoes(entrada: EntradaIntermediacao): ResultadoIntermediacao {
  const erros: string[] = [];
  const avisos: string[] = [];
  const registros: DadosR04[] = [];
  const incluidos: string[] = [];
  const ignorados: { rotulo: string; motivo: string }[] = [];
  const opcoes = entrada.opcoes ?? OPCOES_DIMOB_PADRAO;

  // Não concluídos: nunca entram no R04. Só são listados quando são do ano (ou sem data,
  // mesmo critério do prefiltro da query), para a prévia explicar o que ficou de fora.
  for (const c of entrada.naoConcluidos ?? []) {
    if (c.status === "ativo" || c.status === "encerrado") continue;
    if (c.data_inicio && !c.data_inicio.startsWith(`${entrada.ano}-`)) continue;
    const numero = c.numero ?? c.id.slice(0, 8);
    ignorados.push({ rotulo: `Contrato ${numero}`, motivo: motivoVendaIgnorada(numero, c.status) });
  }

  for (const c of entrada.contratos) {
    if (!(STATUS_VENDA_CONCLUIDA as readonly string[]).includes(c.status)) continue;
    const dataR04 = opcoes.dataR04 === "assinatura" ? (c.data_assinatura ?? null) : c.data_inicio;
    if (dataR04 && !dataR04.startsWith(`${entrada.ano}-`)) continue;

    const rot = `Contrato ${c.numero ?? c.id.slice(0, 8)}`;
    const antes = erros.length;

    if (!dataR04) {
      erros.push(
        opcoes.dataR04 === "assinatura"
          ? `${rot}: não disponível: contrato sem data de assinatura cadastrada`
          : `${rot}: data do contrato ausente`,
      );
    }
    if (c.valor === null || !(c.valor > 0)) erros.push(`${rot}: valor da venda não informado`);

    for (const [papel, partes] of [
      ["comprador", c.compradores],
      ["vendedor", c.vendedores],
    ] as const) {
      if (partes.length === 0) {
        erros.push(`${rot}: ${papel} não identificado nas partes do contrato`);
      }
      for (const p of partes) {
        if (!somenteDigitos(p.documento)) {
          erros.push(`${rot}: ${papel} "${p.nome}" sem CPF/CNPJ`);
        }
      }
    }

    const im = c.imovel;
    let tom: string | undefined;
    if (!im) {
      erros.push(`${rot}: sem imóvel vinculado`);
    } else {
      if (!im.endereco) erros.push(`${rot}: endereço do imóvel ausente`);
      if (!im.cep) erros.push(`${rot}: CEP do imóvel ausente`);
      if (!im.cidade || !im.uf) {
        erros.push(`${rot}: cidade/UF do imóvel ausente`);
      } else {
        tom = entrada.codigoTomDe(im.cidade, im.uf);
        if (!tom) {
          erros.push(
            `${rot}: código TOM do município ${im.cidade}/${im.uf} não cadastrado (cadastre na configuração DIMOB)`,
          );
        }
      }
    }

    let comissaoCentavos: number | null = null;
    if (opcoes.comissaoR04 === "pagas") {
      // Só comissão paga no ano conta. Sem nenhuma comissão registrada, bloqueia como no padrão.
      if (c.comissoes.length === 0) {
        erros.push(`${rot}: comissão não registrada (cadastre a comissão do contrato)`);
      } else {
        const pagasNoAno = c.comissoes.filter(
          (x) => x.status === "paga" && !!x.data_pagamento?.startsWith(`${entrada.ano}-`),
        );
        comissaoCentavos = pagasNoAno.reduce((s, x) => s + centavos(x.valor), 0);
        if (pagasNoAno.length === 0) {
          avisos.push(
            `${rot}: nenhuma comissão paga em ${entrada.ano}: comissão enviada como 0,00 no R04`,
          );
        }
      }
    } else if (c.comissoes.length > 0) {
      comissaoCentavos = c.comissoes.reduce((s, v) => s + centavos(v.valor), 0);
    } else if (c.comissao_valor !== null) {
      comissaoCentavos = centavos(c.comissao_valor);
    } else {
      erros.push(`${rot}: comissão não registrada (cadastre a comissão do contrato)`);
    }

    if (erros.length > antes || !im || !tom || comissaoCentavos === null || !dataR04) continue;

    const pesosC = pesosDasPartes(c.compradores, `${rot}: compradores`, erros);
    const pesosV = pesosDasPartes(c.vendedores, `${rot}: vendedores`, erros);
    if (!pesosC || !pesosV) continue;

    const pesosComb: bigint[] = [];
    for (const pc of pesosC) for (const pv of pesosV) pesosComb.push(pc * pv);
    const valorCotas = ratear(centavos(c.valor as number), pesosComb);
    const comissaoCotas = ratear(comissaoCentavos, pesosComb);

    let k = 0;
    for (const comp of c.compradores) {
      for (const vend of c.vendedores) {
        registros.push({
          cnpjDeclarante: entrada.cnpjDeclarante,
          ano: entrada.ano,
          sequencial: registros.length + 1,
          compradorDoc: comp.documento ?? "",
          compradorNome: comp.nome,
          vendedorDoc: vend.documento ?? "",
          vendedorNome: vend.nome,
          numeroContrato: c.numero ?? "",
          dataContrato: dataR04,
          valorVenda: valorCotas[k],
          valorComissao: comissaoCotas[k],
          tipoImovel:
            TIPOS_IMOVEL_RURAL.has(im.tipo ?? "") && opcoes.tipoSitioR04 === "rural" ? "R" : "U",
          endereco: im.endereco,
          cep: im.cep ?? "",
          codigoMunicipio: tom,
          uf: im.uf ?? "",
        });
        k++;
      }
    }
    incluidos.push(rot);
  }

  return { registros, erros, incluidos, avisos, ignorados };
}
