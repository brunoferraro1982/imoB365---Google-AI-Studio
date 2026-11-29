// Validação de CEP da DIMOB contra a base oficial (ViaCEP, dados dos Correios). Módulo puro.
// A consulta em si é feita no servidor (dimobCepConsulta.ts); aqui só entram os resultados.
//
// Por que bloquear: o PGD recusa a declaração quando o CEP não pertence à faixa do município
// ("CEP informado não corresponde a faixa destinada ao município"), e recusa CEP genérico
// terminado em 000 e 00000000.

import { chaveMunicipio } from "@/lib/dimobMunicipios";

export type EnderecoCep = {
  cep: string;
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
};

export type ResultadoCep =
  | { status: "encontrado"; endereco: EnderecoCep }
  | { status: "inexistente" }
  | { status: "indisponivel"; motivo: string };

const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Interpreta a resposta JSON do ViaCEP. Entrada desconhecida vira "indisponivel". */
export function parsearRespostaViaCep(json: unknown): ResultadoCep {
  if (!json || typeof json !== "object") {
    return { status: "indisponivel", motivo: "resposta inesperada da base de CEP" };
  }
  const o = json as Record<string, unknown>;
  if (o.erro === true || o.erro === "true") return { status: "inexistente" };
  return {
    status: "encontrado",
    endereco: {
      cep: texto(o.cep).replace(/\D/g, ""),
      logradouro: texto(o.logradouro),
      bairro: texto(o.bairro),
      cidade: texto(o.localidade),
      uf: texto(o.uf).toUpperCase(),
    },
  };
}

/** CEP genérico: terminado em 000 ou 00000000 (o PGD recusa). */
export function cepGenerico(cep8: string): boolean {
  return cep8 === "00000000" || cep8.endsWith("000");
}

export type RegistroCep = {
  cep: string | null | undefined;
  cidade: string | null | undefined;
  uf: string | null | undefined;
  /** Resultado da consulta oficial deste CEP. null = não consultado. */
  resultado: ResultadoCep | null;
};

/** Regras de CEP de um registro. Devolve mensagens sem o rótulo de origem. */
export function validarCepDoRegistro(r: RegistroCep): string[] {
  const cep = (r.cep ?? "").replace(/\D/g, "");
  if (!cep) return ["CEP ausente"];
  if (cep.length !== 8) return [`CEP ${r.cep} deve ter 8 dígitos`];
  if (cepGenerico(cep)) {
    return [
      `CEP ${cep} é genérico (termina em 000 ou é 00000000): a Receita recusa. Informe o CEP do logradouro`,
    ];
  }
  const erros: string[] = [];
  const temMunicipio = !!(r.cidade ?? "").trim() && !!(r.uf ?? "").trim();
  if (!temMunicipio) erros.push("cidade/UF ausente para conferir o CEP");

  const res = r.resultado;
  if (!res) return [...erros, `CEP ${cep} não foi verificado na base oficial`];
  if (res.status === "inexistente") {
    return [...erros, `CEP ${cep} inexistente na base oficial dos Correios`];
  }
  if (res.status === "indisponivel") {
    return [
      ...erros,
      `não foi possível consultar o CEP ${cep} na base oficial (${res.motivo}). Tente novamente`,
    ];
  }
  if (!res.endereco.logradouro) {
    return [
      ...erros,
      `CEP ${cep} não tem logradouro na base oficial (é genérico): use o CEP de um logradouro`,
    ];
  }
  if (
    temMunicipio &&
    chaveMunicipio(res.endereco.cidade, res.endereco.uf) !== chaveMunicipio(r.cidade, r.uf)
  ) {
    return [
      ...erros,
      `CEP ${cep} pertence a ${res.endereco.cidade}/${res.endereco.uf}, não a ${r.cidade}/${r.uf} (a Receita recusa CEP fora da faixa do município)`,
    ];
  }
  return erros;
}
