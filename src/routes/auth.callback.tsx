import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { registerAsClient } from "@/lib/onboarding.functions";
import { dadosClienteDoUsuario } from "@/lib/clienteDados";
import {
  consumeProfessionalSignupIntent,
  consumeProprietarioSignupIntent,
} from "@/lib/signupIntent";
import { toast } from "sonner";
import { intencaoClienteValida } from "@/lib/clienteIntencao";

export const Route = createFileRoute("/auth/callback")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, follow" }] }),
  component: AuthCallback,
});

function AuthCallback() {
  const navigate = useNavigate();
  const registerAsClientFn = useServerFn(registerAsClient);

  useEffect(() => {
    void (async () => {
      try {
        // Exchange PKCE code for session (Supabase handles this automatically)
        const {
          data: { session },
          error: sessionErr,
        } = await supabase.auth.getSession();

        if (sessionErr) throw sessionErr;

        if (!session) {
          void navigate({ to: "/", replace: true });
          return;
        }

        const user = session.user;

        // Veio do cadastro "Tenho um imóvel para anunciar" (lido uma única vez).
        const anunciarComoProprietario = consumeProprietarioSignupIntent();

        const { data: profile, error: profileErr } = await supabase
          .from("profiles")
          .select("nome, tipo_usuario, aprovado, tenant_id")
          .eq("id", user.id)
          .maybeSingle();

        // Erro real de consulta (rede/RLS) é diferente de "usuário novo, sem
        // profile ainda" — tratar os dois igual mandaria um usuário existente,
        // cuja consulta só falhou, de volta para o onboarding por engano.
        if (profileErr) throw profileErr;

        if (!profile?.tipo_usuario) {
          // Intenção profissional: vem do localStorage (marcado antes do redirect
          // OAuth ou do cadastro por e-mail) ou do metadado `intencao_cadastro`
          // gravado no signUp, que sobrevive à confirmação em outro navegador.
          // Em qualquer dos dois casos o destino é o onboarding, nunca o tipo
          // direto: o tipo só nasce lá (CRECI/CNPJ, trial, aprovação).
          // Sem esse sinal, todo cadastro novo vira cliente por padrão — mesmo
          // padrão das plataformas de referência: virar profissional é opt-in.
          const intencaoLocal = consumeProfessionalSignupIntent();
          const intencaoMetadado = user.user_metadata?.intencao_cadastro;
          if (intencaoLocal || intencaoMetadado === "profissional") {
            void navigate({ to: "/onboarding", replace: true });
            return;
          }

          // Conta sem perfil e sem intenção registrada nunca vira cliente sozinha:
          // a pessoa escolhe o próprio perfil em /escolher-perfil. Só seguem direto
          // os cadastros com escolha explícita já feita (cliente ou proprietário,
          // gravada no signUp ou no marcador de proprietário).
          const escolhaExplicita: "cliente" | "proprietario" | null =
            anunciarComoProprietario || intencaoMetadado === "proprietario"
              ? "proprietario"
              : intencaoMetadado === "cliente"
                ? "cliente"
                : null;

          if (!escolhaExplicita) {
            void navigate({ to: "/escolher-perfil", replace: true });
            return;
          }

          // Intenção escolhida no cadastro (metadado do signUp). Ausente em OAuth: fica NULL.
          const intencao = intencaoClienteValida(user.user_metadata?.intencao_cliente);
          await registerAsClientFn({
            data: {
              ...dadosClienteDoUsuario(user, profile?.nome),
              ...(intencao ? { intencao_cliente: intencao } : {}),
            },
          });
          void navigate({
            to: escolhaExplicita === "proprietario" ? "/conta/meus-imoveis" : "/conta",
            replace: true,
          });
          return;
        }

        // Proprietário já concluído: o login sempre passa por aqui, então
        // não pode cair no painel profissional (/app).
        if (profile.tipo_usuario === "proprietario") {
          void navigate({ to: "/conta/meus-imoveis", replace: true });
          return;
        }

        if (anunciarComoProprietario && profile.tipo_usuario === "cliente") {
          void navigate({ to: "/conta/meus-imoveis", replace: true });
          return;
        }

        // Pessoa física (cliente sem tenant profissional) vai direto para /conta.
        // Cair em /app só geraria um redirect extra via AppShell.
        if (profile.tipo_usuario === "cliente" && !profile.tenant_id) {
          void navigate({ to: "/conta", replace: true });
          return;
        }

        if (!profile.aprovado) {
          void navigate({ to: "/pending-approval", replace: true });
          return;
        }

        void navigate({ to: "/app", replace: true });
      } catch (err: any) {
        toast.error(
          err?.message ?? "Não foi possível carregar seu perfil. Tente entrar novamente.",
        );
        void navigate({ to: "/login", replace: true });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roda uma única vez no mount; registerAsClientFn não deve reiniciar o efeito
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center space-y-3">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm text-muted-foreground font-medium">Autenticando…</p>
      </div>
    </div>
  );
}
