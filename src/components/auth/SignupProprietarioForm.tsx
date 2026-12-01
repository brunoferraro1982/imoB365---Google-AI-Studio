import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Building2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/brand/Logo";
import { TurnstileWidget } from "@/components/auth/TurnstileWidget";
import { turnstileHabilitado } from "@/lib/turnstile";
import { registerAsClient } from "@/lib/onboarding.functions";
import { markProprietarioSignupIntent } from "@/lib/signupIntent";
import {
  contaJaExisteNoCadastro,
  mensagemContaJaExiste,
  mensagemErroCadastro,
} from "@/lib/authErrors";

// Terceiro caminho do /signup: pessoa física com imóvel para anunciar. Cadastro
// mínimo (nome, e-mail, senha e telefone), sem CPF e sem aceite de termos. Essas
// duas coisas são pedidas só no envio do anúncio para análise, em
// /conta/meus-imoveis (ver conta.imovel.$id.tsx).
export function SignupProprietarioForm({ onBack }: { onBack: () => void }) {
  const navigate = useNavigate();
  const registerAsClientFn = useServerFn(registerAsClient);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // Turnstile: token é de uso único. Após erro, o widget é remontado para gerar outro.
  const [captchaKey, setCaptchaKey] = useState(0);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    const telDigitos = telefone.replace(/\D/g, "");
    if (!nome.trim() || !email || !password || !telDigitos) {
      toast.error("Preencha todos os campos.");
      return;
    }
    if (telDigitos.length < 10 || telDigitos.length > 11) {
      toast.error("Informe um telefone com DDD.");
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
        data: { nome: nome.trim(), telefone: telDigitos, intencao_cadastro: "proprietario" },
        captchaToken: captchaToken ?? undefined,
      },
    });

    if (error) {
      setLoading(false);
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
      toast.error(mensagemErroCadastro(error));
      return;
    }

    if (contaJaExisteNoCadastro(data)) {
      setLoading(false);
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
      toast.info(mensagemContaJaExiste(), { duration: 8000 });
      return;
    }

    if (data.session) {
      // Sessão imediata (confirmação de e-mail desligada): segue sem esperar o callback.
      try {
        await registerAsClientFn({ data: { nome: nome.trim(), telefone: telDigitos } });
      } catch (err) {
        console.error("Erro ao concluir cadastro de cliente:", err);
      }
      setLoading(false);
      navigate({ to: "/conta/meus-imoveis" });
      return;
    }

    // Confirmação de e-mail pendente: o /auth/callback lê este marcador e leva
    // o usuário direto para anunciar o imóvel.
    markProprietarioSignupIntent();
    setLoading(false);
    toast.success("Cadastro realizado! Confirme seu e-mail para começar a anunciar.");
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
          existe só quando há locação ou venda concretizada. Para enviar um anúncio para análise,
          pediremos seu CPF e o aceite dos termos.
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

        {turnstileHabilitado && (
          <TurnstileWidget key={captchaKey} onToken={(token) => setCaptchaToken(token)} />
        )}

        <Button type="submit" className="w-full font-bold" disabled={loading}>
          {loading ? "Criando conta…" : "Criar conta e anunciar"}
        </Button>
      </form>
    </div>
  );
}
