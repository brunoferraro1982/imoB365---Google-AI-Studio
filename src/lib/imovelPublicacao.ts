import { z } from "zod";

/**
 * Regra de publicação de imóvel (módulo puro, usado na tela e nas server functions).
 *
 * Um imóvel só pode ser publicado (publicado=true) com preço maior que zero.
 * Rascunho pode ficar sem preço. A barreira real no banco é o trigger
 * `tg_imovel_publicacao_exige_preco` (migração 20261231350000).
 */
export const MENSAGEM_PRECO_PUBLICACAO =
  "Informe o preço do imóvel (maior que zero) para publicar.";

export const precoPublicacaoSchema = z
  .number({
    required_error: MENSAGEM_PRECO_PUBLICACAO,
    invalid_type_error: MENSAGEM_PRECO_PUBLICACAO,
  })
  .finite(MENSAGEM_PRECO_PUBLICACAO)
  .gt(0, MENSAGEM_PRECO_PUBLICACAO);

export function podePublicarComPreco(preco: number | null | undefined): boolean {
  return precoPublicacaoSchema.safeParse(preco).success;
}
