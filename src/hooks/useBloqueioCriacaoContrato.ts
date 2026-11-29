import { useQuery } from "@tanstack/react-query";
import { obterBloqueioCriacaoContrato } from "@/lib/contratos.functions";

// Informa se o tenant atual pode criar contrato novo (plano com o módulo de contratos
// e trial vigente). Leitura e edição de contratos existentes não são afetadas.
export function useBloqueioCriacaoContrato(tenantId: string | null | undefined) {
  const consulta = useQuery({
    queryKey: ["bloqueio-criacao-contrato", tenantId],
    enabled: !!tenantId,
    staleTime: 60_000,
    queryFn: () => obterBloqueioCriacaoContrato({ data: { tenant_id: tenantId as string } }),
  });
  const motivo = consulta.data?.motivo ?? null;
  return {
    bloqueado: motivo !== null,
    motivo,
    carregando: consulta.isLoading,
  };
}
