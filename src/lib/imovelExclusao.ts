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
