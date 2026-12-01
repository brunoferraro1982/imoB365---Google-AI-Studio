import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Briefcase, Building2, Home, Search, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/brand/Logo";
import { registerAsClient } from "@/lib/onboarding.functions";
import { markProfessionalSignupIntent } from "@/lib/signupIntent";
import { dadosClienteDoUsuario } from "@/lib/clienteDados";
import { IntencaoClienteField } from "@/components/auth/IntencaoClienteField";
import type { IntencaoCliente } from "@/lib/clienteIntencao";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/escolher-perfil")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, follow" }] }),
  component: EscolherPerfil,
});

type OpcaoPerfil = {
  id: "corretor" | "imobiliaria" | "cliente" | "proprietario";
  titulo: string;
  descricao: string;
  icon: LucideIcon;
};

const OPCOES: OpcaoPerfil[] = [
  {
    id: "corretor",
    titulo: "Corretor",
    descricao: "Sou corretor de imóveis autônomo e quero gerenciar minha carteira.",
    icon: Briefcase,
  },
  {
    id: "imobiliaria",
    titulo: "Imobiliária",
    descricao: "Tenho uma imobiliária e quero gerenciar equipe, imóveis e leads.",
    icon: Building2,
  },
  {
    id: "cliente",
    titulo: "Cliente",
    descricao: "Quero comprar ou alugar um imóvel. Salvo favoritos e converso com corretores.",
    icon: Search,
  },
  {
    id: "proprietario",
    titulo: "Proprietário",
    descricao: "Quero anunciar o meu imóvel diretamente, sem intermediários.",
    icon: Home,
  },
];

// Escolha obrigatória do tipo de conta para quem entrou sem cadastro profissional
// e sem intenção registrada (ex.: login com Google). Cada opção usa o caminho já
// existente: profissional segue para /onboarding; cliente e proprietário registram
// o perfil de cliente via registerAsClient (proprietário conclui CPF e termos só
// no envio do anúncio, como no cadastro atual).
function EscolherPerfil() {
  const navigate = useNavigate();
  const registerAsClientFn = useServerFn(registerAsClient);
  const [usuario, setUsuario] = useState<User | null>(null);
  const [nomePerfil, setNomePerfil] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<OpcaoPerfil["id"] | null>(null);
  // Cliente: antes de registrar, pergunta o que a pessoa procura (opcional).
  const [etapaCliente, setEtapaCliente] = useState(false);
  const [intencao, setIntencao] = useState<IntencaoCliente | null>(null);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!ativo) return;
        if (!user) {
          void navigate({ to: "/login", replace: true });
          return;
        }

        const { data: profile, error } = await supabase
          .from("profiles")
          .select("nome, tipo_usuario")
          .eq("id", user.id)
          .maybeSingle();
        if (error) throw error;
        if (!ativo) return;

        // Já tem tipo definido: não há o que escolher. O callback leva ao destino certo.
        if (profile?.tipo_usuario) {
          void navigate({ to: "/auth/callback", replace: true });
          return;
        }

        setUsuario(user);
        setNomePerfil(profile?.nome ?? null);
        setCarregando(false);
      } catch (err) {
        if (!ativo) return;
        toast.error(err instanceof Error ? err.message : "Não foi possível carregar sua conta.");
        void navigate({ to: "/login", replace: true });
      }
    })();
    return () => {
      ativo = false;
    };
  }, [navigate]);

  async function escolher(opcao: OpcaoPerfil["id"]) {
    if (opcao === "corretor" || opcao === "imobiliaria") {
      markProfessionalSignupIntent();
      void navigate({ to: "/onboarding", replace: true });
      return;
    }
    if (!usuario) return;
    if (opcao === "cliente") {
      setEtapaCliente(true);
      return;
    }

    setOcupado(opcao);
    try {
      await registerAsClientFn({ data: dadosClienteDoUsuario(usuario, nomePerfil) });
      void navigate({
        to: opcao === "proprietario" ? "/conta/meus-imoveis" : "/conta",
        replace: true,
      });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Não foi possível concluir seu cadastro. Tente de novo.",
      );
      setOcupado(null);
    }
  }

  if (carregando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  async function concluirCliente() {
    if (!usuario) return;
    setOcupado("cliente");
    try {
      await registerAsClientFn({
        data: {
          ...dadosClienteDoUsuario(usuario, nomePerfil),
          ...(intencao ? { intencao_cliente: intencao } : {}),
        },
      });
      void navigate({ to: "/conta", replace: true });
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Não foi possível concluir seu cadastro. Tente de novo.",
      );
      setOcupado(null);
    }
  }

  if (etapaCliente) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/40 px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
          <div className="text-center mb-6">
            <Logo className="h-8 w-auto mx-auto" />
            <h1 className="mt-4 text-2xl font-bold tracking-tight">O que você procura?</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Isso ajuda a mostrar os imóveis certos. É opcional: se preferir, pule e veja tudo.
            </p>
          </div>
          <IntencaoClienteField
            value={intencao}
            onChange={setIntencao}
            disabled={ocupado !== null}
            name="escolher-perfil-intencao"
          />
          <div className="mt-6 flex flex-col gap-2">
            <Button
              type="button"
              onClick={() => void concluirCliente()}
              disabled={ocupado !== null}
            >
              {ocupado === "cliente" ? "Aguarde…" : "Continuar"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEtapaCliente(false)}
              disabled={ocupado !== null}
            >
              Voltar
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/40 px-4 py-12">
      <div className="w-full max-w-2xl rounded-2xl border border-border bg-card p-8 shadow-sm">
        <div className="text-center mb-8">
          <Logo className="h-8 w-auto mx-auto" />
          <h1 className="mt-4 text-2xl font-bold tracking-tight">Qual é o seu perfil?</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Escolha como você vai usar o imob365. Você pode mudar depois.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {OPCOES.map((opcao) => {
            const Icone = opcao.icon;
            const desabilitado = ocupado !== null;
            return (
              <button
                key={opcao.id}
                type="button"
                disabled={desabilitado}
                onClick={() => void escolher(opcao.id)}
                className="group flex flex-col items-start gap-3 rounded-xl border border-border bg-background p-5 text-left transition hover:border-primary hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icone className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-semibold">
                  {ocupado === opcao.id ? "Aguarde…" : opcao.titulo}
                </span>
                <span className="text-sm text-muted-foreground">{opcao.descricao}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
