// Destino do CTA "Anunciar Imóvel" por perfil (site público e menu do usuário).
//
// - visitante: /anunciar, que redireciona para /signup com o caminho do proprietário destacado
// - proprietário PF: a área dele (/conta/meus-imoveis)
// - cliente logado sem tenant: a área de anúncios (/conta/meus-imoveis). CPF e
//   termos só são pedidos no envio do anúncio para análise, não antes. Ele não
//   é profissional, então não cai no onboarding de corretor/imobiliária.
// - corretor/imobiliária (tenant): cadastro de imóvel, como antes
// - conta sem tipo definido: onboarding profissional, como antes

export function destinoAnunciar(opts: {
  user: unknown;
  tenantId: string | null;
  tipoUsuario: string | null;
}): string {
  if (!opts.user) return "/anunciar";
  if (opts.tipoUsuario === "proprietario") return "/conta/meus-imoveis";
  if (opts.tenantId) return "/app/imoveis/novo";
  if (opts.tipoUsuario === "cliente") return "/conta/meus-imoveis";
  return "/onboarding";
}
