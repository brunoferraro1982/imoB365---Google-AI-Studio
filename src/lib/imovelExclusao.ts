/**
 * Regra de exclusão de imóvel com contratos/locações vinculados (módulo puro, testável).
 *
 * Um imóvel NÃO pode ser excluído enquanto existir contrato vinculado a ele
 * (`contratos.imovel_id`) em qualquer status que não seja definitivamente encerrado.
 *
 * Escolha de segurança (registrada): só `cancelado` e `encerrado` são definitivos.
 * `rascunho`, `ativo` e `rescindido` BLOQUEIAM a exclusão. `rescindido` fica bloqueante
 * de propósito: a rescisão antecipada ainda pode ter pendências financeiras, garantias e
 * prestação de contas. Para liberá-lo, basta acrescentá-lo em
 * `STATUS_CONTRATO_ENCERRADO_DEFINITIVO`.
 *
 * Motivo: a FK `contratos.imovel_id` é `ON DELETE SET NULL`. Sem esta regra, a exclusão
 * deixa a locação com imóvel "—" (referência órfã).
 */
export const STATUS_CONTRATO_ENCERRADO_DEFINITIVO: readonly string[] = ["cancelado", "encerrado"];

export type ContratoVinculadoImovel = {
  id: string;
  numero: string | null;
  tipo: string;
  status: string;
};

/** Contratos vinculados ao imóvel que impedem a exclusão (status não definitivamente encerrado). */
export function contratosImpeditivosExclusao(
  contratos: ContratoVinculadoImovel[],
): ContratoVinculadoImovel[] {
  return contratos.filter((c) => !STATUS_CONTRATO_ENCERRADO_DEFINITIVO.includes(c.status));
}

function identificador(c: ContratoVinculadoImovel): string {
  return c.numero?.trim() || `sem número (${c.id.slice(0, 8)})`;
}

function listar(itens: string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/**
 * Mensagem exibida quando a exclusão é bloqueada. Ex.:
 * "Este imóvel tem a locação LOC001 vinculada. Encerre ou desvincule a locação antes de excluir."
 */
export function mensagemBloqueioExclusaoImovel(bloqueantes: ContratoVinculadoImovel[]): string {
  const multiplos = bloqueantes.length > 1;
  const todasLocacoes = bloqueantes.every((c) => c.tipo === "locacao");

  const substantivo = todasLocacoes
    ? multiplos
      ? "locações"
      : "locação"
    : multiplos
      ? "contratos"
      : "contrato";
  const artigo = todasLocacoes ? (multiplos ? "as" : "a") : multiplos ? "os" : "o";
  const adjetivo = todasLocacoes
    ? multiplos
      ? "vinculadas"
      : "vinculada"
    : multiplos
      ? "vinculados"
      : "vinculado";

  const nomes = listar(bloqueantes.map(identificador));
  return `Este imóvel tem ${artigo} ${substantivo} ${nomes} ${adjetivo}. Encerre ou desvincule ${artigo} ${substantivo} antes de excluir.`;
}

/**
 * Mensagem de negócio quando o banco bloqueia a exclusão por registro dependente que não é
 * contrato (ex.: aceite de termos de um anúncio PF). A FK `aceites_termos.imovel_id` e o trigger
 * de imutabilidade continuam sendo a barreira real — esta função só troca o erro técnico.
 */
export const MENSAGEM_ACEITE_EXCLUSAO_IMOVEL =
  "Este anúncio tem registros de aceite e não pode ser excluído. Despublique o anúncio para retirá-lo do site.";

export const MENSAGEM_VINCULO_EXCLUSAO_IMOVEL =
  "Este imóvel tem registros vinculados e não pode ser excluído. Despublique o anúncio para retirá-lo do site.";

/** Traduz erro do banco (código 23503 = violação de FK) numa mensagem de negócio. `null` se não for esse caso. */
export function mensagemErroExclusaoBanco(erro: {
  code?: string | null;
  message?: string | null;
}): string | null {
  if (erro.code !== "23503") return null;
  if ((erro.message ?? "").includes("aceites_termos")) return MENSAGEM_ACEITE_EXCLUSAO_IMOVEL;
  return MENSAGEM_VINCULO_EXCLUSAO_IMOVEL;
}
