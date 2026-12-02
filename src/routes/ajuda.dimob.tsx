import { createFileRoute, redirect } from "@tanstack/react-router";

// A DIMOB agora é explicada como fluxograma em /plataforma/dimob (mesmo padrão
// das demais páginas de funcionalidade). O guia de texto longo continua em
// /ajuda/dimob-guia, linkado como "Guia completo" dentro da página nova.
export const Route = createFileRoute("/ajuda/dimob")({
  beforeLoad: () => {
    throw redirect({ to: "/plataforma/dimob", statusCode: 301, replace: true });
  },
});
