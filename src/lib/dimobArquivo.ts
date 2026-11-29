// Monta o arquivo DIMOB completo (header, R01, R02..., T9) a partir dos dados de negócio.
// Módulo puro, sem I/O. Leiaute oficial do PGD DIMOB 2.9 (ver dimobLeiaute.ts).
//
// Nada do declarante é inventado: se faltar qualquer dado obrigatório do cadastro do
// tenant (CNPJ, nome, endereço, UF, código TOM, CPF do responsável) ou o código TOM de um
// município de imóvel, o gerador devolve erro e o download fica bloqueado.

import {
  campoDocumento,
  cpfValido,
  DIMOB_LEIAUTE_AVISO,
  montarArquivoDimob,
  novoContexto,
  registroHeader,
  registroR01,
  registroR02,
  registroR04,
  registroT9,
  somenteDigitos,
  type ContextoDimob,
  type DadosR01,
  type RegistroDimob,
} from "@/lib/dimobLeiaute";
import {
  calcularDimob,
  somarTotais,
  type ContratoDimob,
  type ModoRendimento,
} from "@/lib/dimobCalculo";
import {
  calcularIntermediacoes,
  type ContratoVendaDimob,
  type VendaNaoConcluidaDimob,
} from "@/lib/dimobIntermediacao";
import { OPCOES_DIMOB_PADRAO, type OpcoesDimob } from "@/lib/dimobOpcoes";
import { chaveMunicipio } from "@/lib/dimobMunicipios";

export type DeclaranteDimob = {
  cnpj: string | null;
  nomeEmpresarial: string | null;
  cpfResponsavel: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  uf: string | null;
  codigoMunicipio: string | null;
};

// Chave canônica "CIDADE/UF" vem do módulo de municípios (fonte única de normalização).
export { chaveMunicipio };

export type EntradaDimob = {
  ano: number;
  modo: ModoRendimento;
  declarante: DeclaranteDimob;
  /** chaveMunicipio -> código TOM de 4 dígitos. */
  tomMunicipios: Record<string, string>;
  contratos: ContratoDimob[];
  /** Contratos de venda (R04, intermediação). Opcional: sem eles só sai R02. */
  vendas?: ContratoVendaDimob[];
  /** Contratos de venda que não entram no R04 (rascunho, cancelado...): só listados na prévia. */
  vendasNaoConcluidas?: VendaNaoConcluidaDimob[];
  /** Recibo de 12 dígitos da declaração original. Só existe com retificadora. */
  reciboRetificadora?: string | null;
  /** Opções de execução. Sem elas vale o padrão (comportamento original). */
  opcoes?: OpcoesDimob;
};

export type LinhaPrevia = {
  nome: string;
  documento: string;
  rendimento: number;
  comissao: number;
  imposto: number;
};

export type ResultadoDimob = {
  erros: string[];
  avisos: string[];
  linhas: RegistroDimob[];
  texto: string;
  /** Totais: `comissao` é só a de locação; `comissaoVenda` vem do R04; `comissaoTotal` soma os dois. */
  totais: {
    rendimento: number;
    comissao: number;
    comissaoVenda: number;
    comissaoTotal: number;
    imposto: number;
    registros: number;
  };
  porImovel: { contratoId: string; titulo: string; rendimento: number; comissao: number }[];
  porLocador: LinhaPrevia[];
  /** Municípios dos imóveis com movimentação, para o usuário cadastrar o código TOM. */
  municipios: { chave: string; cidade: string; uf: string; codigoTom: string | null }[];
  /** Resumo dos R04 (intermediação de venda) incluídos no arquivo. */
  intermediacao: { quantidade: number; valorVenda: number; comissao: number };
  /** Contratos de venda fora do R04, com o motivo (conferência, não erro). */
  vendasIgnoradas: { rotulo: string; motivo: string }[];
};

function enderecoDeclarante(d: DeclaranteDimob, erros: string[]): string {
  if (!d.logradouro || !d.numero || !d.bairro || !d.cep) {
    erros.push("Declarante: endereço incompleto (logradouro, número, bairro e CEP)");
  }
  return [[d.logradouro, d.numero, d.complemento].filter(Boolean).join(", "), d.bairro]
    .filter(Boolean)
    .join(" - ");
}

export function montarDimob(entrada: EntradaDimob): ResultadoDimob {
  const ctx: ContextoDimob = novoContexto();
  const { declarante: d, ano } = entrada;
  const opcoes = entrada.opcoes ?? OPCOES_DIMOB_PADRAO;

  // Pré-requisitos do declarante: bloqueiam o arquivo, nunca são inventados.
  const faltando: string[] = [];
  if (!d.cnpj) faltando.push("CNPJ");
  if (!d.nomeEmpresarial) faltando.push("nome empresarial");
  if (!d.cpfResponsavel) faltando.push("CPF do responsável");
  if (!d.logradouro) faltando.push("logradouro");
  if (!d.numero) faltando.push("número");
  if (!d.bairro) faltando.push("bairro");
  if (!d.cep) faltando.push("CEP");
  if (!d.uf) faltando.push("UF");
  if (!d.codigoMunicipio) faltando.push("código do município TOM");
  if (faltando.length) {
    ctx.erros.push(`Cadastre os dados do declarante antes de gerar: ${faltando.join(", ")}`);
  }
  if (d.cpfResponsavel && !cpfValido(somenteDigitos(d.cpfResponsavel))) {
    ctx.erros.push("CPF do responsável com dígito verificador inválido");
  }

  const recibo = entrada.reciboRetificadora?.replace(/\D/g, "") ?? "";
  if (entrada.reciboRetificadora && recibo.length !== 12) {
    ctx.erros.push("Recibo da declaração original deve ter 12 dígitos (retificadora)");
  }

  const dadosR01: DadosR01 = {
    reciboRetificadora: recibo.length === 12 ? recibo : null,
    cnpjDeclarante: d.cnpj ?? "",
    ano,
    nomeEmpresarial: d.nomeEmpresarial ?? "",
    cpfResponsavel: d.cpfResponsavel ?? "",
    endereco: enderecoDeclarante(d, ctx.erros),
    uf: d.uf ?? "",
    codigoMunicipio: d.codigoMunicipio ?? "",
  };
  if (d.cnpj) campoDocumento(d.cnpj, "Declarante CNPJ", ctx);

  const registros: RegistroDimob[] = [{ tipo: "header", linha: registroHeader() }];
  registros.push({ tipo: "R01", linha: registroR01(dadosR01, ctx) });

  // Cálculo dos valores e erros de dados (locador/locatário/percentuais).
  const calc = calcularDimob(entrada.contratos, ano, entrada.modo);
  ctx.erros.push(...calc.erros);
  ctx.avisos.push(...calc.avisos);

  const contratoPorId = new Map(entrada.contratos.map((c) => [c.id, c]));
  const municipiosMap = new Map<
    string,
    { chave: string; cidade: string; uf: string; codigoTom: string | null }
  >();
  const imoveisDeTodos = [
    ...entrada.contratos.map((c) => c.imovel),
    ...(entrada.vendas ?? []).map((v) => v.imovel).filter((x) => x !== null),
  ];
  for (const im of imoveisDeTodos) {
    const chave = chaveMunicipio(im.cidade, im.uf);
    if (!chave || chave === "/" || municipiosMap.has(chave)) continue;
    municipiosMap.set(chave, {
      chave,
      cidade: im.cidade ?? "",
      uf: im.uf ?? "",
      codigoTom: entrada.tomMunicipios[chave] ?? null,
    });
  }
  const totaisPorImovel = new Map<
    string,
    { titulo: string; rendimento: number; comissao: number }
  >();
  const totaisPorLocador = new Map<string, LinhaPrevia>();

  let seq = 0;
  for (const comb of calc.combinacoes) {
    seq++;
    const contrato = contratoPorId.get(comb.contratoId);
    if (!contrato) continue;
    const imovel = contrato.imovel;
    const rot = `Contrato ${contrato.numero ?? contrato.id.slice(0, 8)}`;

    if (!contrato.numero) ctx.erros.push(`${rot}: número do contrato ausente`);
    if (!contrato.data_inicio) ctx.erros.push(`${rot}: data de início ausente`);
    if (!comb.locadorDoc) ctx.erros.push(`${rot}: locador "${comb.locadorNome}" sem CPF/CNPJ`);
    if (!comb.locatarioDoc)
      ctx.erros.push(`${rot}: locatário "${comb.locatarioNome}" sem CPF/CNPJ`);

    const chave = chaveMunicipio(imovel.cidade, imovel.uf);
    const tom = entrada.tomMunicipios[chave];
    if (!tom || !/^\d{4}$/.test(tom)) {
      ctx.erros.push(
        `Imóvel "${imovel.titulo}": código TOM do município ${imovel.cidade ?? "?"}/${imovel.uf ?? "?"} não cadastrado`,
      );
    }
    if (!imovel.endereco) ctx.erros.push(`Imóvel "${imovel.titulo}": endereço ausente`);
    if (!imovel.cep)
      ctx.avisos.push(`Imóvel "${imovel.titulo}": CEP ausente, enviado como 00000000`);

    const linha = registroR02(
      {
        cnpjDeclarante: d.cnpj ?? "",
        ano,
        sequencial: seq,
        locadorDoc: comb.locadorDoc,
        locadorNome: comb.locadorNome,
        locatarioDoc: comb.locatarioDoc,
        locatarioNome: comb.locatarioNome,
        contratoNumero: contrato.numero ?? "",
        dataContrato: contrato.data_inicio,
        rendimento: comb.rendimento,
        comissao: comb.comissao,
        imposto: comb.imposto,
        tipoImovel: "U",
        enderecoImovel: imovel.endereco ?? "",
        cep: imovel.cep ?? "",
        codigoMunicipio: tom ?? "",
        uf: imovel.uf ?? "",
      },
      ctx,
    );
    registros.push({ tipo: "R02", linha });

    const tot = somarTotais([comb]);
    const pi = totaisPorImovel.get(contrato.id) ?? {
      titulo: imovel.titulo,
      rendimento: 0,
      comissao: 0,
    };
    pi.rendimento += tot.rendimento;
    pi.comissao += tot.comissao;
    totaisPorImovel.set(contrato.id, pi);

    const docKey = comb.locadorDoc || comb.locadorNome;
    const pl = totaisPorLocador.get(docKey) ?? {
      nome: comb.locadorNome,
      documento: comb.locadorDoc,
      rendimento: 0,
      comissao: 0,
      imposto: 0,
    };
    pl.rendimento += tot.rendimento;
    pl.comissao += tot.comissao;
    totaisPorLocador.set(docKey, pl);
  }

  // R04 — intermediação de venda (sequencial próprio, reinicia em 1). Não usa o modo de rendimento.
  const inter = calcularIntermediacoes({
    ano,
    cnpjDeclarante: d.cnpj ?? "",
    contratos: entrada.vendas ?? [],
    naoConcluidos: entrada.vendasNaoConcluidas ?? [],
    codigoTomDe: (cidade, uf) => entrada.tomMunicipios[chaveMunicipio(cidade, uf)],
    opcoes,
  });
  ctx.erros.push(...inter.erros);
  ctx.avisos.push(...inter.avisos);
  for (const reg of inter.registros) {
    registros.push({ tipo: "R04", linha: registroR04(reg, ctx) });
  }

  registros.push({ tipo: "T9", linha: registroT9() });
  const { texto, linhas } = montarArquivoDimob(registros, ctx);

  const totaisGerais = somarTotais(calc.combinacoes);
  const comissaoVenda = inter.registros.reduce((s, r) => s + r.valorComissao, 0);
  // Avisos iguais (ex.: transliteração em vários registros) aparecem uma vez só.
  const avisos = [...new Set([...ctx.avisos, DIMOB_LEIAUTE_AVISO])];

  return {
    erros: ctx.erros,
    avisos,
    linhas,
    texto,
    totais: {
      rendimento: totaisGerais.rendimento,
      comissao: totaisGerais.comissao,
      comissaoVenda,
      comissaoTotal: totaisGerais.comissao + comissaoVenda,
      imposto: 0,
      registros: linhas.length,
    },
    porImovel: [...totaisPorImovel.entries()].map(([contratoId, v]) => ({ contratoId, ...v })),
    porLocador: [...totaisPorLocador.values()].map((l) => ({ ...l, imposto: 0 })),
    municipios: [...municipiosMap.values()],
    intermediacao: {
      quantidade: inter.registros.length,
      valorVenda: inter.registros.reduce((s, r) => s + r.valorVenda, 0),
      comissao: comissaoVenda,
    },
    vendasIgnoradas: inter.ignorados,
  };
}
