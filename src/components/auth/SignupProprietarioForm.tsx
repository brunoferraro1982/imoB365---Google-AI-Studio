import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Building2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Logo } from "@/components/brand/Logo";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { turnstileHabilitado } from "@/lib/turnstile";
import { registerAsClient } from "@/lib/onboarding.functions";
import { markProprietarioSignupIntent } from "@/lib/signupIntent";
import { useTermoVigente } from "@/lib/termosVigentes";
import { TermoTextoRolavel } from "@/components/termos/TermoTextoRolavel";

// Terceiro caminho do /signup: pessoa física com imóvel para anunciar. Sem
// CRECI/CNPJ. A imob365 administra o imóvel anunciado; o aviso fica explícito
// antes do aceite. O vínculo com o perfil (CPF, aceite com IP e become_proprietario)
// é concluído em /conta/concluir-proprietario, depois da confirmação de e-mail.
export function SignupProprietarioForm({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const registerAsClientFn = useServerFn(registerAsClient);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [aceite, setAceite] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // Turnstile: token é de uso único. Após erro, o widget é remontado para gerar outro.
  const [captchaKey, setCaptchaKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const termos = useTermoVigente("proprietario");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!termos.termo) {
      toast.error("Os termos estão indisponíveis no momento. Tente mais tarde.");
      return;
    }
    if (!nome.trim() || !email || !password) {
      toast.error("Preencha todos os campos.");
      return;
    }
    if (password.length < 8) {
      toast.error("A senha deve ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("As senhas não conferem.");
      return;
    }
    if (!aceite) {
      toast.error("Leia e aceite os Termos do Proprietário para continuar.");
      return;
    }
    if (turnstileHabilitado && !captchaToken) {
      toast.error("Confirme que você não é um robô.");
      return;
    }

    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { nome: nome.trim() },
        captchaToken: captchaToken ?? undefined,
      },
    });

    if (error) {
      setLoading(false);
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
      toast.error(error.message);
      return;
    }

    if (data.session) {
      // Sessão imediata (confirmação de e-mail desligada): segue sem esperar o callback.
      try {
        await registerAsClientFn({ data: { nome: nome.trim() } });
      } catch (err) {
        console.error("Erro ao concluir cadastro de cliente:", err);
      }
      setLoading(false);
      navigate({ to: "/conta/concluir-proprietario" });
      return;
    }

    // Confirmação de e-mail pendente: o /auth/callback lê este marcador e leva
    // o usuário a concluir o cadastro de proprietário.
    markProprietarioSignupIntent();
    setLoading(false);
    toast.success("Cadastro realizado! Confirme seu e-mail para concluir o anúncio do seu imóvel.");
    navigate({ to: "/login" });
  }

  return (
    <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 shadow-sm">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-3 w-3" /> Voltar
      </button>

      <div className="text-center mb-6">
        <Link to="/" className="inline-block">
          <Logo className="h-8 w-auto" />
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Anunciar meu imóvel</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cadastro gratuito, sem CRECI. Você publica até 2 imóveis por vez.
        </p>
      </div>

      <div className="mb-5 flex gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <Building2 className="h-5 w-5 shrink-0 text-primary mt-0.5" />
        <p className="text-xs leading-relaxed text-foreground">
          <strong>A imob365 administra o imóvel que você anunciar.</strong> Ela cuida do anúncio, do
          atendimento e da negociação. Você não paga nada para anunciar: a remuneração da imob365
          existe só quando há locação ou venda concretizada, nas condições exibidas no envio de cada
          imóvel.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="propNome">Nome completo</Label>
          <Input
            id="propNome"
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Seu nome"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="propEmail">E-mail</Label>
          <Input
            id="propEmail"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome@exemplo.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="propPassword">Senha</Label>
          <Input
            id="propPassword"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="propConfirmPassword">Confirmar senha</Label>
          <Input
            id="propConfirmPassword"
            type="password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repita a senha"
            className={
              confirmPassword && password !== confirmPassword
                ? "border-red-500 focus-visible:ring-red-500"
                : ""
            }
          />
          {confirmPassword && password !== confirmPassword && (
            <p className="text-xs text-red-500">As senhas não conferem</p>
          )}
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

        {turnstileHabilitado && (
          <TurnstileWidget key={captchaKey} onToken={(token) => setCaptchaToken(token)} />
        )}

        <Button
          type="submit"
          className="w-full font-bold"
          disabled={loading || !aceite || !termos.termo}
        >
          {loading ? "Criando conta…" : "Criar conta e anunciar"}
        </Button>
      </form>
    </div>
  );
}
