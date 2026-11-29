/**
 * Rota legada — o hub de integrações foi movido para
 * /app/configuracoes/integracoes. Mantida para compatibilidade com links antigos.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/app/configuracoes/integracoes-bancarias/")({
  beforeLoad: () => {
    throw redirect({ to: "/app/configuracoes/integracoes", statusCode: 301, replace: true });
  },
});
