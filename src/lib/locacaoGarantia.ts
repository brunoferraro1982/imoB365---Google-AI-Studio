// Regra da garantia locatícia única (Lei 8.245/1991, art. 37, parágrafo único).
//
// É vedado cumular mais de uma garantia no mesmo contrato. Esta lógica é a camada de UX e de
// validação do client; a barreira real fica no banco (trigger trg_locacao_garantia_unica).
// Seguro incêndio é obrigação de seguro do imóvel, não garantia locatícia, então não conta.

export const GARANTIAS_LOCATICIAS = [
  "caucao",
  "fiador",
  "seguro_fianca",
  "titulo_capitalizacao",
] as const;

export type GarantiaLocaticia = (typeof GARANTIAS_LOCATICIAS)[number];

export const MSG_GARANTIA_UNICA =
  "A lei não permite mais de uma garantia no mesmo contrato. Escolha uma.";

export function isGarantiaLocaticia(tipo: string): tipo is GarantiaLocaticia {
  return (GARANTIAS_LOCATICIAS as readonly string[]).includes(tipo);
}

/**
 * Retorna a mensagem de bloqueio se cadastrar `tipo` como garantia ativa conflita com as
 * garantias ativas já existentes no contrato. Null quando pode gravar.
 * `existentes` são as linhas de locacao_garantias do contrato (só as ativas importam).
 */
export function bloqueioNovaGarantia(
  existentes: { id?: string; tipo: string; ativo?: boolean }[],
  tipo: string,
  idAtual?: string,
): string | null {
  if (!isGarantiaLocaticia(tipo)) return null;
  const conflito = existentes.some(
    (g) => g.id !== idAtual && g.ativo !== false && isGarantiaLocaticia(g.tipo),
  );
  return conflito ? MSG_GARANTIA_UNICA : null;
}
