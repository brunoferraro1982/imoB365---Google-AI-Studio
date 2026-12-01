import type { User } from "@supabase/supabase-js";

// Nome e telefone de um cadastro de cliente, lidos da sessão (metadados do
// signUp ou do provedor OAuth). Usado pelo /auth/callback e pela tela
// /escolher-perfil ao chamar registerAsClient, para que os dois caminhos
// gravem o mesmo perfil.
export function dadosClienteDoUsuario(
  user: User,
  nomePerfil?: string | null,
): { nome: string; telefone?: string } {
  const nome =
    nomePerfil ||
    (user.user_metadata?.nome as string | undefined) ||
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "Cliente";

  const telefoneMeta = user.user_metadata?.telefone;
  const telefone =
    typeof telefoneMeta === "string" && /^\d{10,11}$/.test(telefoneMeta) ? telefoneMeta : undefined;

  return { nome, telefone };
}
