/** Tipos compartilhados da listagem de locações e seus diálogos. */

export const STATUS_ENCERRADOS = ["encerrado", "cancelado", "rescindido"];

/** Campos do contrato de locação usados pelos diálogos de encerramento e renovação. */
export type ContratoLocacao = {
  id: string;
  numero: string | null;
  status: string;
  imovel_id: string | null;
  titulo: string | null;
  data_fim: string | null;
  numero_parcelas: number | null;
};
