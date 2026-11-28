import {
  consultarSaldoAsaas,
  criarClienteAsaas,
  type AsaasAmbiente,
} from "@/integrations/asaas/client.server";
import type { AdaptadorCredito, ResultadoCredito } from "./types";

// Serasa via Asaas (server-only).
//
// Confirmado na documentação oficial (docs.asaas.com, "Realizar consulta"):
//   POST /v3/creditBureauReport  body: { cpfCnpj } (ou { customer })
//   resposta 200: id, dateCreated, cpfCnpj, customer, downloadReport
//                 (link do PDF, válido só até 23:59 do dia), reportFile (PDF base64,
//                 só na criação).
//   Exige que a conta esteja liberada para Consultas Serasa via API
//   (pedido ao gerente de contas Asaas).
//
// Limitação: a resposta NÃO traz score nem pendências estruturadas. O resultado
// fica como "pendente_relatorio" e a referência é o id da consulta. O PDF não é
// guardado aqui (contém dados pessoais e expira no mesmo dia).
// Custo por consulta: não confirmado na documentação consultada.

type RespostaConsultaAsaas = { id?: string };

export function criarAdaptadorAsaasSerasa(opts: {
  apiKey: string;
  ambiente: AsaasAmbiente;
}): AdaptadorCredito {
  const client = criarClienteAsaas({ apiKey: opts.apiKey, ambiente: opts.ambiente });

  return {
    provedor: "asaas_serasa",

    async consultar(cpf: string): Promise<ResultadoCredito> {
      const resposta = await client.post<RespostaConsultaAsaas>("/creditBureauReport", {
        cpfCnpj: cpf,
      });
      return {
        simulado: false,
        score: null,
        status: "pendente_relatorio",
        resumo:
          "Consulta Serasa emitida pelo Asaas. A API não retorna score estruturado: o relatório PDF deve ser consultado na conta Asaas.",
        pendencias: [],
        referencia: typeof resposta.id === "string" ? resposta.id : null,
      };
    },

    async testarConexao() {
      // Usa o saldo (sem custo de consulta). A permissão de Consulta Serasa só
      // é verificada de fato na primeira consulta.
      try {
        await consultarSaldoAsaas(client);
        return {
          conectado: true,
          mensagem: "Conectado. A permissão de Consulta Serasa é verificada na primeira consulta.",
        };
      } catch (err) {
        return {
          conectado: false,
          mensagem:
            err instanceof Error ? err.message : "Não foi possível testar a conexão com o Asaas.",
        };
      }
    },
  };
}
