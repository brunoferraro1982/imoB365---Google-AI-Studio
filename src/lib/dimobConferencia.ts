// Conferência de localização (CEP + município + código TOM) antes de gerar a DIMOB.
// Módulo puro: recebe o mapa de TOM e os resultados de CEP já consultados no servidor.

import { buscarCodigoTom } from "@/lib/dimobMunicipios";
import { validarCepDoRegistro, type RegistroCep, type ResultadoCep } from "@/lib/dimobCep";
import { precisaTransliterar, transliterarAscii } from "@/lib/dimobLeiaute";

export type ItemLocalizacao = RegistroCep & {
  /** Quem é conferido, para a mensagem (ex.: "Declarante", "Contrato de locação LOC-1"). */
  origem: string;
};

/** Erros de um item: CEP (formato, genérico, existência, município) e código TOM. */
export function conferirLocalizacao(
  item: ItemLocalizacao,
  tomMunicipios: Record<string, string>,
  consultas: Map<string, ResultadoCep>,
): string[] {
  const cep = (item.cep ?? "").replace(/\D/g, "");
  const erros = validarCepDoRegistro({
    cep: item.cep,
    cidade: item.cidade,
    uf: item.uf,
    resultado: cep.length === 8 ? (consultas.get(cep) ?? null) : null,
  });

  if (!(item.cidade ?? "").trim() || !(item.uf ?? "").trim()) {
    erros.push("cidade/UF ausente: não é possível obter o código TOM");
  } else {
    const tom = buscarCodigoTom(tomMunicipios, item.cidade, item.uf);
    if (!tom) {
      erros.push(
        `código TOM de ${item.cidade}/${item.uf} não encontrado na tabela oficial de municípios DIMOB`,
      );
    } else if (tom === "0000") {
      erros.push(`código TOM de ${item.cidade}/${item.uf} é zero`);
    }
  }

  return erros.map((e) => `${item.origem}: ${e}`);
}

/** Avisos (não bloqueiam) de texto que o arquivo vai gravar transliterado, sem acento. */
export function avisosLocalizacao(item: ItemLocalizacao): string[] {
  const cidade = (item.cidade ?? "").trim();
  if (!cidade || !precisaTransliterar(cidade)) return [];
  return [
    `${item.origem}: município "${cidade.toUpperCase()}" será gravado como "${transliterarAscii(cidade).toUpperCase()}" (sem acento)`,
  ];
}
