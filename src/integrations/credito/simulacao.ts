import { gerarAnaliseRisco } from "@/lib/creditScore";
import type { AdaptadorCredito, ResultadoCredito } from "./types";

// Provedor "Simulação": score derivado do CPF, SEM consulta a bureau.
// Usado enquanto o tenant não configura um provedor real. Todo resultado
// sai marcado com simulado = true, para a tela rotular como simulação.
export const adaptadorSimulacao: AdaptadorCredito = {
  provedor: "simulacao",

  async consultar(cpf: string): Promise<ResultadoCredito> {
    const analise = gerarAnaliseRisco(cpf);
    return {
      simulado: true,
      score: analise.score,
      status: analise.faixa === "recusado" ? "recusado" : "aprovado",
      resumo: analise.status,
      pendencias: [analise.pendencias],
      referencia: null,
    };
  },

  async testarConexao() {
    return { conectado: true, mensagem: "Simulação ativa: nenhuma conexão externa é usada." };
  },
};
