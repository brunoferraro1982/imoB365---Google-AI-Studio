import {
  ProvedorCreditoNaoImplementado,
  PROVEDOR_CREDITO_NOME,
  type AdaptadorCredito,
  type ProvedorCredito,
} from "./types";

// Provedores SEM integração confirmada. Não inventamos endpoints: consultar e
// testar devolvem erro explícito "Provedor não implementado".
//
// LocaCheck: a busca na documentação pública não encontrou API pública nem
// documentação do produto (não confirmado). Quando houver contrato e docs, substituir
// este stub por um adaptador real em um arquivo próprio.

function criarStub(provedor: Extract<ProvedorCredito, "locacheck" | "outro">): AdaptadorCredito {
  const nome = PROVEDOR_CREDITO_NOME[provedor];
  return {
    provedor,
    async consultar() {
      throw new ProvedorCreditoNaoImplementado(nome);
    },
    async testarConexao() {
      return {
        conectado: false,
        mensagem: `Provedor não implementado: ${nome}. Escolha outro provedor ou use a Simulação.`,
      };
    },
  };
}

export const adaptadorLocaCheck = criarStub("locacheck");
export const adaptadorOutro = criarStub("outro");
