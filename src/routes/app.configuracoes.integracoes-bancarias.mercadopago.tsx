/**
 * Rota legada — a página do Mercado Pago agora vive em
 * /app/configuracoes/integracoes/mercadopago. Mantida para compatibilidade
 * com links antigos e bookmarks.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/app/configuracoes/integracoes-bancarias/mercadopago")({
  beforeLoad: () => {
    throw redirect({
      to: "/app/configuracoes/integracoes/mercadopago",
      statusCode: 301,
      replace: true,
    });
  },
});
