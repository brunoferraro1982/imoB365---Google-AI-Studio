import { useState } from "react";
import { periodoAtalho, type Periodo } from "@/lib/relatoriosPeriodo";

/** Estado de período + corretor de cada aba de relatório. */
export function useFiltrosRelatorio() {
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoAtalho("mes_atual"));
  const [corretorId, setCorretorId] = useState<string | null>(null);
  return { periodo, setPeriodo, corretorId, setCorretorId };
}
