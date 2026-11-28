import type { AmbienteCredito, AdaptadorCredito, ProvedorCredito } from "./types";
import { adaptadorSimulacao } from "./simulacao";
import { criarAdaptadorAsaasSerasa } from "./asaas-serasa.server";
import { adaptadorLocaCheck, adaptadorOutro } from "./stubs.server";

export * from "./types";

// Fábrica: monta o adaptador do provedor escolhido pelo tenant.
// Chamar só no servidor (recebe a chave já decifrada, que nunca sai do servidor).
export function criarAdaptadorCredito(config: {
  provedor: ProvedorCredito;
  apiKey?: string | null;
  ambiente?: AmbienteCredito;
}): AdaptadorCredito {
  switch (config.provedor) {
    case "simulacao":
      return adaptadorSimulacao;
    case "asaas_serasa":
      if (!config.apiKey) {
        throw new Error("Provedor sem chave de API configurada. Reconfigure em Integrações.");
      }
      return criarAdaptadorAsaasSerasa({
        apiKey: config.apiKey,
        ambiente: config.ambiente ?? "sandbox",
      });
    case "locacheck":
      return adaptadorLocaCheck;
    case "outro":
      return adaptadorOutro;
  }
}
