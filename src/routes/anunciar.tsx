import { createFileRoute, redirect } from "@tanstack/react-router";

// Entrada do CTA "Anunciar Imóvel" para visitantes. Redireciona para /signup
// com o caminho "Tenho um imóvel para anunciar" destacado. Existe como rota
// própria porque o caminho do CTA não carrega query string.
export const Route = createFileRoute("/anunciar")({
  beforeLoad: () => {
    throw redirect({ to: "/signup", search: { caminho: "proprietario" }, replace: true });
  },
  component: () => null,
});
