import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { concluirCadastroProprietario } from "@/lib/proprietario.functions";
import { isValidCPF, maskCPF } from "@/lib/format";
import { useTermoVigente } from "@/lib/termosVigentes";
import { TermoTextoRolavel } from "@/components/termos/TermoTextoRolavel";

export const Route = createFileRoute("/conta/concluir-proprietario")({
  head: () => ({
    meta: [
      { title: "Anunciar meu imóvel — imob365" },
      { name: "robots", content: "noindex, follow" },
    ],
  }),
  component: ConcluirProprietarioPage,
});

type Estado =
  | { carregando: true }
  | { carregando: false; tipo: string | null; profissional: boolean; emailConfirmado: boolean };

// Última etapa do cadastro de proprietário PF: CPF, telefone e aceite dos
// termos (registrado no servidor com IP), depois become_proprietario. Só
// funciona com sessão e e-mail confirmado; as RPCs revalidam tudo.
function ConcluirProprietarioPage() {
  const navigate = useNavigate();
  const concluirFn = useServerFn(concluirCadastroProprietario);
  const [estado, setEstado] = useState<Estado>({ carregando: true });
  const [cpf, setCpf] = useState("");
  const [telefone, setTelefone] = useState("");
  const [aceite, setAceite] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const termos = useTermoVigente("proprietario");

  useEffect(() => {
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        void navigate({ to: "/login", replace: true });
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("tipo_usuario, tenant_id")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.tipo_usuario === "proprietario") {
        void navigate({ to: "/conta/meus-imoveis", replace: true });
        return;
      }

      setEstado({
        carregando: false,
        tipo: profile?.tipo_usuario ?? null,
        profissional:
          Boolean(profile?.tenant_id) || (profile?.tipo_usuario ?? "cliente") !== "cliente",
        emailConfirmado: Boolean(user.email_confirmed_at),
      });
    })();
  }, [navigate]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cpfDigitos = cpf.replace(/\D/g, "");
    const telDigitos = telefone.replace(/\D/g, "");

    if (!isValidCPF(cpfDigitos)) {
      toast.error("CPF inválido. Confira os números.");
      return;
    }
    if (telDigitos.length < 10 || telDigitos.length > 11) {
      toast.error("Informe um telefone com DDD.");
      return;
    }
    if (!termos.termo) {
      toast.error("Os termos estão indisponíveis no momento. Tente mais tarde.");
      return;
    }
    if (!aceite) {
      toast.error("Leia e aceite os Termos do Proprietário para continuar.");
      return;
    }

    setEnviando(true);
    try {
      await concluirFn({
        data: {
          cpf: cpfDigitos,
          telefone: telDigitos,
          aceiteTermos: true,
          versaoTermos: termos.termo.versao,
        },
      });
      toast.success("Pronto! Agora você pode anunciar seus imóveis.");
      void navigate({ to: "/conta/meus-imoveis", replace: true });
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : "Não foi possível concluir o cadastro.";
      toast.error(mensagem);
    } finally {
      setEnviando(false);
    }
  }

  if (estado.carregando) {
    return (
      <div className="flex justify-center py-16">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!estado.emailConfirmado) {
    return (
      <Aviso titulo="Confirme seu e-mail">
        Enviamos um link de confirmação para o seu e-mail. Depois de confirmar, volte aqui para
        concluir o anúncio do seu imóvel.
      </Aviso>
    );
  }

  if (estado.profissional) {
    return (
      <Aviso titulo="Esta conta é profissional">
        Contas de corretor ou imobiliária não anunciam como proprietário. Use o painel profissional
        para cadastrar seus imóveis.
        <div className="mt-4">
          <Link to="/app" className="text-primary font-semibold hover:underline">
            Ir para o painel
          </Link>
        </div>
      </Aviso>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Concluir cadastro de proprietário</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Precisamos do seu CPF para o repasse e para validar o anúncio. Ele é guardado de forma
          protegida e não é exibido no anúncio.
        </p>
      </div>

      <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm leading-relaxed">
        <strong>A imob365 administra os imóveis que você anunciar.</strong> Você não paga para
        anunciar. A remuneração da imob365 existe só quando há locação ou venda concretizada.
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="propCpf">CPF</Label>
          <Input
            id="propCpf"
            inputMode="numeric"
            autoComplete="off"
            required
            value={cpf}
            onChange={(e) => setCpf(maskCPF(e.target.value))}
            placeholder="000.000.000-00"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="propTelefone">Telefone com DDD</Label>
          <Input
            id="propTelefone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            value={telefone}
            onChange={(e) => setTelefone(e.target.value)}
            placeholder="(11) 99999-9999"
          />
        </div>

        <div className="space-y-2">
          <TermoTextoRolavel
            termo={termos.termo}
            carregando={termos.carregando}
            erro={termos.erro}
            rotulo="Termos do Proprietário"
          />
          <label className="flex items-start gap-2 pt-1 text-xs cursor-pointer">
            <Checkbox
              checked={aceite}
              onCheckedChange={(v) => setAceite(v === true)}
              className="mt-0.5"
              aria-label="Aceitar os Termos do Proprietário"
            />
            <span>
              Li e aceito os Termos do Proprietário, incluindo a administração do imóvel pela
              imob365.
            </span>
          </label>
        </div>

        <Button
          type="submit"
          className="w-full font-bold"
          disabled={enviando || !aceite || !termos.termo}
        >
          {enviando ? "Concluindo…" : "Concluir e ir para Meus imóveis"}
        </Button>
      </form>
    </div>
  );
}

function Aviso({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-border bg-card p-8 shadow-sm">
      <h1 className="text-xl font-bold tracking-tight">{titulo}</h1>
      <div className="mt-2 text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
