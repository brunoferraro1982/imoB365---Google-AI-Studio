import { createFileRoute, redirect } from "@tanstack/react-router";

// A etapa de CPF e aceite dos termos saiu do cadastro: agora é pedida no envio
// do anúncio para análise, dentro de /conta/meus-imoveis (ver conta.imovel.$id.tsx).
// Esta rota fica só como redirecionamento, para links e e-mails antigos.
export const Route = createFileRoute("/conta/concluir-proprietario")({
  beforeLoad: () => {
    throw redirect({ to: "/conta/meus-imoveis", replace: true });
  },
});
