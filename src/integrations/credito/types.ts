// Contrato comum dos provedores de análise de crédito (BYO por tenant).
//
// Regra de segurança: o resultado NUNCA carrega o CPF em claro. A referência
// é só o identificador da consulta no provedor (quando houver).

export const PROVEDORES_CREDITO = ["simulacao", "asaas_serasa", "locacheck", "outro"] as const;
export type ProvedorCredito = (typeof PROVEDORES_CREDITO)[number];

export const PROVEDOR_CREDITO_NOME: Record<ProvedorCredito, string> = {
  simulacao: "Simulação",
  asaas_serasa: "Serasa via Asaas",
  locacheck: "LocaCheck",
  outro: "Outro provedor",
};

export type AmbienteCredito = "sandbox" | "producao";

export type StatusCredito = "aprovado" | "atencao" | "recusado" | "pendente_relatorio";

export type ResultadoCredito = {
  // true quando o resultado é derivado do CPF (sem consulta a bureau).
  simulado: boolean;
  // Score 0–1000 quando o provedor devolve um; null quando não devolve.
  score: number | null;
  status: StatusCredito;
  resumo: string;
  pendencias: string[];
  // Identificador da consulta no provedor (nunca dado pessoal).
  referencia: string | null;
};

export type TesteConexaoCredito = { conectado: boolean; mensagem: string };

export interface AdaptadorCredito {
  readonly provedor: ProvedorCredito;
  consultar(cpf: string): Promise<ResultadoCredito>;
  testarConexao(): Promise<TesteConexaoCredito>;
}

// Erro para provedores ainda não integrados de fato. Mensagem fixa e segura
// para exibir ao usuário.
export class ProvedorCreditoNaoImplementado extends Error {
  constructor(nome: string) {
    super(
      `Provedor não implementado: ${nome}. A integração ainda não foi confirmada com o fornecedor.`,
    );
    this.name = "ProvedorCreditoNaoImplementado";
  }
}
