/**
 * Regra de descrição obrigatória para publicar/enviar um anúncio (módulo puro,
 * usado na tela e nas server functions).
 *
 * Rascunho pode ficar sem descrição. Enviar para análise (pessoa física) e
 * publicar (corretor/imobiliária) exigem pelo menos 30 caracteres, sem contar
 * espaços nas pontas.
 */
export const MIN_CARACTERES_DESCRICAO = 30;

export const MENSAGEM_DESCRICAO_OBRIGATORIA = `Escreva uma descrição com pelo menos ${MIN_CARACTERES_DESCRICAO} caracteres.`;

export function descricaoValida(descricao: string | null | undefined): boolean {
  return (descricao ?? "").trim().length >= MIN_CARACTERES_DESCRICAO;
}
