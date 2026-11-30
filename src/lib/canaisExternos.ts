/**
 * Regra de exposição de anúncios em canais externos (feeds, sitemap, API pública v1,
 * e-mails de alerta). Esses canais usam service role, que ignora RLS, então o filtro
 * precisa ser aplicado explicitamente na query.
 *
 * - Anúncio de tenant (origem='tenant') segue o filtro de sempre (publicado + status).
 * - Anúncio de proprietário PF (origem='proprietario') só sai quando publicado=true,
 *   status='ativo' e moderacao_status='aprovado'.
 *
 * Usar sempre junto com `.eq("publicado", true).eq("status", "ativo")` já existentes.
 * `origem` é NOT NULL com default 'tenant', então a condição `origem.neq` é segura.
 */
export const FILTRO_CANAL_EXTERNO_OR = "origem.neq.proprietario,moderacao_status.eq.aprovado";

export type ImovelCanalExterno = {
  origem: string | null;
  moderacao_status: string | null;
  publicado: boolean | null;
  status: string | null;
};

/** Espelha em JS a mesma regra que FILTRO_CANAL_EXTERNO_OR + publicado/status aplicam no SQL. */
export function imovelPermitidoEmCanalExterno(imovel: ImovelCanalExterno): boolean {
  if (imovel.publicado !== true || imovel.status !== "ativo") return false;
  if (imovel.origem === "proprietario") return imovel.moderacao_status === "aprovado";
  return true;
}
