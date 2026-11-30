import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { areaProfissionalGuard } from "@/lib/routeGuard";

// Somente super_admin. Pessoa física vai para /conta e demais contas para /app,
// antes de qualquer render da área administrativa.
export const Route = createFileRoute("/admin")({
  beforeLoad: areaProfissionalGuard({ exigeRole: "super_admin" }),
  component: () => <AppShell variant="admin" />,
});
