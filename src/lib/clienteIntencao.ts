// Intenção declarada pelo cliente: comprar, alugar ou ambos.
// Módulo puro (sem I/O), usado tanto no client quanto no server function
// registerAsClient. Os valores batem com o CHECK de profiles.intencao_cliente
// (migration 20261231380000_cliente_intencao.sql).

export const INTENCOES_CLIENTE = ["comprar", "alugar", "ambos"] as const;
export type IntencaoCliente = (typeof INTENCOES_CLIENTE)[number];

export const INTENCAO_CLIENTE_OPCOES: { value: IntencaoCliente; label: string; ajuda: string }[] = [
  {
    value: "comprar",
    label: "Comprar",
    ajuda: "Quero encontrar imóveis à venda.",
  },
  {
    value: "alugar",
    label: "Alugar",
    ajuda: "Quero encontrar imóveis para alugar.",
  },
  {
    value: "ambos",
    label: "Ambos",
    ajuda: "Quero ver imóveis para comprar e para alugar.",
  },
];

// Padrão quando o cliente não responde: nada é bloqueado e nenhum filtro
// é aplicado (equivale a "ambos").
export const INTENCAO_CLIENTE_PADRAO: IntencaoCliente = "ambos";

export function intencaoClienteValida(valor: unknown): IntencaoCliente | undefined {
  return typeof valor === "string" && (INTENCOES_CLIENTE as readonly string[]).includes(valor)
    ? (valor as IntencaoCliente)
    : undefined;
}

// Finalidade de busca de /buscar e de buscas salvas (ver buscar.tsx).
// "ambos" não restringe: vira "todos".
export function finalidadeBuscaDaIntencao(
  intencao: IntencaoCliente | null | undefined,
): "venda" | "aluguel" | null {
  if (intencao === "comprar") return "venda";
  if (intencao === "alugar") return "aluguel";
  return null;
}

// Finalidade gravada em leads.finalidade_interesse (espelha a trigger do banco).
export function finalidadeLeadDaIntencao(
  intencao: IntencaoCliente | null | undefined,
): "venda" | "locacao" | "ambas" | null {
  if (intencao === "comprar") return "venda";
  if (intencao === "alugar") return "locacao";
  if (intencao === "ambos") return "ambas";
  return null;
}
