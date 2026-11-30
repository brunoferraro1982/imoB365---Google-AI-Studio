import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { areaProfissionalGuard } from "@/lib/routeGuard";

// Layout pai: o guard roda antes de qualquer sub-rota (/app/*), então pessoa física
// (cliente/anunciante sem tenant) vai para /conta sem renderizar dados internos.
export const Route = createFileRoute("/app")({
  beforeLoad: areaProfissionalGuard(),
  component: () => <AppShell variant="tenant" />,
});
