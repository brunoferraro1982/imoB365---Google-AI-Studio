import { createFileRoute } from "@tanstack/react-router";
import { LocacaoWizard } from "@/components/locacao/LocacaoWizard";
import { AvisoCriacaoContratoBloqueada } from "@/components/contratos/AvisoCriacaoContratoBloqueada";
import { useAuth } from "@/hooks/useAuth";
import { useBloqueioCriacaoContrato } from "@/hooks/useBloqueioCriacaoContrato";
import { actionGuard } from "@/lib/routeGuard";

export const Route = createFileRoute("/app/locacao/novo")({
  beforeLoad: actionGuard("imobiliario", "write"),
  component: NovoLocacao,
});

function NovoLocacao() {
  const { tenantId } = useAuth();
  const bloqueio = useBloqueioCriacaoContrato(tenantId);
  if (bloqueio.motivo) {
    return (
      <div className="p-4 md:p-8">
        <AvisoCriacaoContratoBloqueada motivo={bloqueio.motivo} />
      </div>
    );
  }
  // Wizard só é montado com a criação liberada (o banco revalida no INSERT).
  if (bloqueio.carregando) return null;
  return <LocacaoWizard modo="novo" />;
}
