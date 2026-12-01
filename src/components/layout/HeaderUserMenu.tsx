import { Link, useNavigate } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
import {
  LogOut,
  LayoutDashboard,
  Heart,
  Bookmark,
  User,
  PlusCircle,
  ChevronDown,
  Lock,
  Sparkles,
  ShieldCheck,
  Calculator,
  Globe2,
  FileCheck,
  Terminal,
  Settings2,
  Headset,
  Info,
  X,
  UserCheck,
  ArrowRight,
  ShieldAlert,
  MenuSquare,
  Home,
  type LucideIcon,
} from "lucide-react";
import { useAnunciante } from "@/hooks/useAnunciante";
import { useAuth, AppRole } from "@/hooks/useAuth";
import { ROLE_LABEL } from "@/lib/roles";
import { destinoAnunciar } from "@/lib/anunciarDestino";
import { mensagemErroLogin } from "@/lib/authErrors";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SocialLoginButtons } from "@/components/auth/SocialLoginButtons";
import { toast } from "sonner";
import { motion, AnimatePresence } from "motion/react";

function initials(nome: string | null | undefined, email: string | null | undefined) {
  const base = (nome && nome.trim()) || (email ?? "");
  if (!base) return "U";
  const parts = base.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "U";
}

function ItemMenuPessoaFisica({
  to,
  icone: Icone,
  classeIcone,
  titulo,
  descricao,
  onNavigate,
}: {
  to: string;
  icone: LucideIcon;
  classeIcone: string;
  titulo: string;
  descricao: string;
  onNavigate: () => void;
}) {
  return (
    <Link
      to={to}
      onClick={onNavigate}
      className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted text-xs font-bold text-foreground transition-all border border-transparent hover:border-border/30"
    >
      <Icone className={`h-4 w-4 ${classeIcone}`} />
      <div className="flex-1">
        <span className="block font-bold">{titulo}</span>
        <span className="text-[9.5px] text-muted-foreground/85 block font-normal leading-normal">
          {descricao}
        </span>
      </div>
    </Link>
  );
}

export function HeaderUserMenu() {
  const { user, profile, roles, tenantId, loading, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  // Pessoa física (cliente ou anunciante) sem tenant: menu reduzido, sem áreas internas.
  const { anunciante, carregando: checandoAnunciante } = useAnunciante({
    enabled: !!user && !tenantId,
  });
  const pessoaFisica =
    !!user &&
    !tenantId &&
    !isSuperAdmin &&
    roles.length === 0 &&
    (profile?.tipo_usuario === "cliente" || anunciante);
  // Papel exibido quando não há role profissional (pessoa física ou cadastro incompleto).
  const rotuloSemPapel = anunciante
    ? "Anunciante"
    : profile?.tipo_usuario === "cliente"
      ? "Cliente"
      : checandoAnunciante
        ? "Verificando…"
        : "Cadastro incompleto";

  // Menu visibility states
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Authentication forms states
  const [authTab, setAuthTab] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nome, setNome] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Close mega menu on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Close mega menu on ESC key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  if (loading) {
    return <div className="h-9 w-24 animate-pulse rounded-full bg-muted" />;
  }

  // Handle credentials login submission inside the mega menu
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setAuthLoading(false);
    if (error) {
      toast.error(mensagemErroLogin(error), { duration: 8000 });
      return;
    }
    toast.success("Bem-vindo de volta ao portal imob365!");
    setIsOpen(false);
    // Passa pelo callback, que decide o destino (/app para profissionais, /conta para pessoa física).
    navigate({ to: "/auth/callback" });
  }

  // Handle credentials signup submission inside the mega menu
  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    const redirectUrl = `${window.location.origin}/app`;
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: { nome },
      },
    });
    setAuthLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Conta imobiliária criada! Verifique seu e-mail para confirmar.");
    setAuthTab("login");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setIsOpen(false);
    toast.success("Desconectado com sucesso.");
    navigate({ to: "/" });
  }

  const nomeExibicao = profile?.nome ?? user?.email ?? "Seja bem-vindo";
  const avatar = profile?.avatar_url ?? (user?.user_metadata as any)?.avatar_url ?? null;

  return (
    <div className="relative font-sans" ref={menuRef}>
      {/* TRIGGER BUTTON (Unified trigger for both states) */}
      {!user ? (
        <button
          id="btn-login-megamenu-trigger"
          onClick={() => setIsOpen(!isOpen)}
          className={`flex items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-bold transition-all duration-200 cursor-pointer shadow-sm ${
            isOpen
              ? "border-primary bg-primary/5 text-primary"
              : "border-border/80 bg-card text-foreground/90 hover:border-primary/45 hover:text-primary hover:bg-muted/30"
          }`}
        >
          <Lock className="h-3.5 w-3.5 stroke-[2.2px]" />
          <span>Acessar Portal</span>
          <ChevronDown
            className={`h-3 w-3 stroke-[2.2px] transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </button>
      ) : (
        <button
          id="btn-user-megamenu-trigger"
          onClick={() => setIsOpen(!isOpen)}
          className={`flex items-center gap-2.5 rounded-full border pl-1.5 pr-3 py-1.5 transition-all duration-200 cursor-pointer shadow-sm ${
            isOpen
              ? "border-primary bg-primary/5 ring-1 ring-primary/25"
              : "border-border/85 bg-card/90 hover:bg-muted/70 hover:border-primary/25"
          }`}
        >
          <Avatar className="h-6.5 w-6.5 ring-2 ring-primary/10">
            {avatar && <AvatarImage src={avatar} alt={nomeExibicao} />}
            <AvatarFallback className="text-[10px] bg-primary/10 text-primary font-bold">
              {initials(profile?.nome, user.email)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-[120px] truncate text-xs font-bold tracking-tight text-foreground md:inline">
            {profile?.nome ?? user.email?.split("@")[0] ?? "Minha Conta"}
          </span>
          <ChevronDown
            className={`h-3 w-3 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          />
        </button>
      )}

      {/* UNIFIED MEGA MENU DROPDOWN PORTAL */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="megamenu-dropdown-portal"
            initial={{ opacity: 0, y: 15, scale: 0.98 }}
            animate={{ opacity: 1, y: 4, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="fixed inset-x-3 top-16 z-50 w-auto md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-[760px] md:max-w-[820px] max-h-[calc(100vh-5rem)] overflow-y-auto rounded-2xl border border-border/80 bg-background/98 p-6 shadow-2xl backdrop-blur-md"
          >
            {/* GRID COLUMNS */}
            <div className="grid gap-6 md:grid-cols-12">
              {/* LEFT COLUMN: PUBLIC INTEGRATIONS AND UTILITIES (Always readable in both sessions) */}
              <div className="md:col-span-12 lg:col-span-5 space-y-4 border-b pb-5 md:border-b-0 md:pb-0 lg:border-r lg:pr-5 border-border/60">
                <div className="space-y-1">
                  <span className="bg-primary/10 text-primary text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded">
                    Central Imob365
                  </span>
                  <h4 className="text-xs font-extrabold text-foreground mt-1.5 flex items-center gap-1 font-sans">
                    Área de Serviços
                  </h4>
                  <p className="text-[10px] text-muted-foreground/90 font-sans leading-relaxed">
                    Acesse simulações, planos de assinatura e nosso catálogo de imóveis ativos.
                  </p>
                </div>

                <div className="space-y-2 pt-1">
                  {/* CALCULATORS */}
                  <Link
                    to="/calculadoras"
                    onClick={() => setIsOpen(false)}
                    className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-muted/70 transition-all group border border-transparent hover:border-border/40"
                  >
                    <div className="bg-blue-500/10 text-blue-500 p-1.5 rounded-lg group-hover:scale-105 transition-transform shrink-0">
                      <Calculator className="h-4 w-4" />
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors block font-sans">
                        Calculadoras de Financiamento
                      </span>
                      <span className="text-[9.5px] text-muted-foreground/80 leading-normal block font-sans">
                        Simule parcelas SAC e Price com índices de inflação atualizados e taxas
                        reais.
                      </span>
                    </div>
                  </Link>

                  {/* ANNOUNCE PROPERTY (só para quem está no fluxo de anúncio) */}
                  {(!pessoaFisica || anunciante) && (
                    <Link
                      to={destinoAnunciar({
                        user,
                        tenantId,
                        tipoUsuario: profile?.tipo_usuario ?? null,
                      })}
                      onClick={() => setIsOpen(false)}
                      className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-muted/70 transition-all group border border-transparent hover:border-border/40"
                    >
                      <div className="bg-emerald-500/10 text-emerald-600 p-1.5 rounded-lg group-hover:scale-105 transition-transform shrink-0">
                        <PlusCircle className="h-4 w-4" />
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors block font-sans">
                          Quero Anunciar Grátis
                        </span>
                        <span className="text-[9.5px] text-muted-foreground/80 leading-normal block font-sans">
                          Insira seu portfólio de imóveis e anuncie no maior portal imobiliário
                          parceiro em segundos.
                        </span>
                      </div>
                    </Link>
                  )}

                  {/* EXPLORAR IMÓVEIS */}
                  <Link
                    to="/buscar"
                    onClick={() => setIsOpen(false)}
                    className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-muted/70 transition-all group border border-transparent hover:border-border/40"
                  >
                    <div className="bg-purple-500/10 text-purple-600 p-1.5 rounded-lg group-hover:scale-105 transition-transform shrink-0">
                      <Globe2 className="h-4 w-4" />
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors block font-sans">
                        Encontrar Imóveis
                      </span>
                      <span className="text-[9.5px] text-muted-foreground/80 leading-normal block font-sans">
                        Pesquise casas, apartamentos e terrenos prontos para morar ou investir.
                      </span>
                    </div>
                  </Link>

                  {/* PLANOS E ASSINATURAS */}
                  <Link
                    to="/planos"
                    onClick={() => setIsOpen(false)}
                    className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-muted/70 transition-all group border border-transparent hover:border-border/40"
                  >
                    <div className="bg-amber-500/10 text-amber-600 p-1.5 rounded-lg group-hover:scale-105 transition-transform shrink-0">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors block font-sans">
                        Nossos Planos Standard & Pro
                      </span>
                      <span className="text-[9.5px] text-muted-foreground/80 leading-normal block font-sans">
                        Escolha o pacote perfeito para o seu crescimento como corretor ou
                        imobiliária.
                      </span>
                    </div>
                  </Link>
                </div>
              </div>

              {/* RIGHT COLUMN: STATE DRIVEN SPACE (MD: 7/12 cols) */}
              <div className="md:col-span-12 lg:col-span-7 space-y-4">
                {/* STATE A: NOT AUTHENTICATED USER (Embedded Form + Social simulators inside the mega menu) */}
                {!user ? (
                  <div className="space-y-3.5">
                    {/* Inline Tab selectors */}
                    <div className="flex border-b border-border p-0.5 bg-muted/60 rounded-lg">
                      <button
                        onClick={() => setAuthTab("login")}
                        className={`flex-1 py-1.5 rounded-md text-[10px] font-extrabold transition-all text-center uppercase cursor-pointer tracking-wider ${
                          authTab === "login"
                            ? "bg-background text-foreground shadow-2xs border border-border/60"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Login
                      </button>
                      <button
                        onClick={() => setAuthTab("signup")}
                        className={`flex-1 py-1.5 rounded-md text-[10px] font-extrabold transition-all text-center uppercase cursor-pointer tracking-wider ${
                          authTab === "signup"
                            ? "bg-background text-foreground shadow-2xs border border-border/60"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Criar conta
                      </button>
                    </div>

                    {authTab === "login" ? (
                      <form onSubmit={handleLogin} className="space-y-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label
                              htmlFor="menu-email"
                              className="text-[10px] font-bold text-muted-foreground uppercase"
                            >
                              E-mail
                            </Label>
                            <Input
                              id="menu-email"
                              type="email"
                              placeholder="exemplo@imob365.com"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              className="text-[11px] h-8.5"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label
                              htmlFor="menu-pass"
                              className="text-[10px] font-bold text-muted-foreground uppercase"
                            >
                              Senha de acesso
                            </Label>
                            <Input
                              id="menu-pass"
                              type="password"
                              placeholder="Sua senha secreta"
                              required
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="text-[11px] h-8.5"
                            />
                          </div>
                        </div>

                        <Button
                          type="submit"
                          disabled={authLoading}
                          className="w-full text-xs font-bold h-8.5 bg-primary hover:bg-primary/95 text-white"
                        >
                          {authLoading ? "Autenticando..." : "Login"}
                        </Button>
                      </form>
                    ) : (
                      <form onSubmit={handleSignup} className="space-y-3">
                        <div className="space-y-2">
                          <div className="grid gap-2 sm:grid-cols-3">
                            <div className="space-y-1 sm:col-span-1">
                              <Label
                                htmlFor="menu-reg-name"
                                className="text-[10px] font-bold text-muted-foreground uppercase"
                              >
                                Seu Nome
                              </Label>
                              <Input
                                id="menu-reg-name"
                                placeholder="Nome"
                                required
                                value={nome}
                                onChange={(e) => setNome(e.target.value)}
                                className="text-[11px] h-8.5"
                              />
                            </div>
                            <div className="space-y-1 sm:col-span-1">
                              <Label
                                htmlFor="menu-reg-email"
                                className="text-[10px] font-bold text-muted-foreground uppercase"
                              >
                                E-mail
                              </Label>
                              <Input
                                id="menu-reg-email"
                                type="email"
                                placeholder="exemplo@email.com"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="text-[11px] h-8.5"
                              />
                            </div>
                            <div className="space-y-1 sm:col-span-1">
                              <Label
                                htmlFor="menu-reg-pass"
                                className="text-[10px] font-bold text-muted-foreground uppercase"
                              >
                                Criar Senha
                              </Label>
                              <Input
                                id="menu-reg-pass"
                                type="password"
                                minLength={8}
                                placeholder="Mínimo 8 dígitos"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="text-[11px] h-8.5"
                              />
                            </div>
                          </div>
                        </div>

                        <Button
                          type="submit"
                          disabled={authLoading}
                          className="w-full text-xs font-bold h-8.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          {authLoading ? "Enviando registro..." : "Efetuar Cadastro"}
                        </Button>
                      </form>
                    )}

                    {/* SOCIAL LOGINS — Real OAuth */}
                    <div className="pt-3 border-t border-border/50">
                      <p className="text-[9px] text-muted-foreground uppercase font-bold tracking-wider mb-2">
                        Ou acesse com
                      </p>
                      <SocialLoginButtons />
                    </div>
                  </div>
                ) : (
                  /* STATE B: AUTHENTICATED USER IN PORTAL */
                  <div className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-12">
                      {/* LEFT PANEL: MAIN LINKS */}
                      <div className="md:col-span-7 space-y-2">
                        <span className="bg-primary/10 text-primary text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded inline-block">
                          Acesso Fácil
                        </span>

                        {pessoaFisica ? (
                          <>
                            <ItemMenuPessoaFisica
                              to="/conta"
                              icone={User}
                              classeIcone="text-emerald-600"
                              titulo="Minha área"
                              descricao="Seu resumo, propostas e atividade na conta."
                              onNavigate={() => setIsOpen(false)}
                            />
                            <ItemMenuPessoaFisica
                              to="/conta/meus-imoveis"
                              icone={Home}
                              classeIcone="text-primary"
                              titulo="Meus imóveis"
                              descricao="Anúncios enviados, em análise e publicados."
                              onNavigate={() => setIsOpen(false)}
                            />
                            <ItemMenuPessoaFisica
                              to="/conta/perfil"
                              icone={UserCheck}
                              classeIcone="text-slate-600"
                              titulo="Perfil"
                              descricao="Dados pessoais e segurança da sua conta."
                              onNavigate={() => setIsOpen(false)}
                            />
                            <ItemMenuPessoaFisica
                              to="/conta/atendimento"
                              icone={Headset}
                              classeIcone="text-primary"
                              titulo="Meus chamados"
                              descricao="Acompanhe seus pedidos de atendimento."
                              onNavigate={() => setIsOpen(false)}
                            />
                          </>
                        ) : (
                          <>
                            {/* PAINEL (APP / HOME) */}
                            <Link
                              to="/app"
                              onClick={() => setIsOpen(false)}
                              className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted text-xs font-bold text-foreground transition-all border border-transparent hover:border-border/30"
                            >
                              <LayoutDashboard className="h-4 w-4 text-primary" />
                              <div className="flex-1">
                                <span className="block font-bold">Painel Imobiliário</span>
                                <span className="text-[9.5px] text-muted-foreground/85 block font-normal leading-normal">
                                  Seus imóveis, leads coletados, CRECI e propostas.
                                </span>
                              </div>
                            </Link>

                            {/* CONFIGS */}
                            <Link
                              to="/app/configuracoes"
                              onClick={() => setIsOpen(false)}
                              className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted text-xs font-bold text-foreground transition-all border border-transparent hover:border-border/30"
                            >
                              <Settings2 className="h-4 w-4 text-slate-600" />
                              <div className="flex-1">
                                <span className="block font-bold">Configurar Sistema</span>
                                <span className="text-[9.5px] text-muted-foreground/85 block font-normal leading-normal">
                                  Definição de canais, domínios, equipe e taxas.
                                </span>
                              </div>
                            </Link>

                            {/* CENTRAL DE ATENDIMENTO */}
                            <Link
                              to={tenantId ? "/app/atendimento" : "/conta/atendimento"}
                              onClick={() => setIsOpen(false)}
                              className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted text-xs font-bold text-foreground transition-all border border-transparent hover:border-border/30"
                            >
                              <Headset className="h-4 w-4 text-primary" />
                              <div className="flex-1">
                                <span className="block font-bold">Central de Atendimento</span>
                                <span className="text-[9.5px] text-muted-foreground/85 block font-normal leading-normal">
                                  Chamados abertos com a equipe imoB365.
                                </span>
                              </div>
                            </Link>

                            {/* MINHA CONTA */}
                            <Link
                              to="/conta"
                              onClick={() => setIsOpen(false)}
                              className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted text-xs font-bold text-foreground transition-all border border-transparent hover:border-border/30"
                            >
                              <User className="h-4 w-4 text-emerald-600" />
                              <div className="flex-1">
                                <span className="block font-bold">Perfil & Perfil Geral</span>
                                <span className="text-[9.5px] text-muted-foreground/85 block font-normal leading-normal">
                                  Ajuste de cadastro pessoal e segurança securitária.
                                </span>
                              </div>
                            </Link>

                            {/* ASSISTENTE DE IA */}
                            <Link
                              to="/"
                              hash="assistente-ia"
                              onClick={() => setIsOpen(false)}
                              className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-muted text-xs font-bold text-foreground transition-all border border-transparent hover:border-border/30"
                            >
                              <Sparkles className="h-4 w-4 text-primary" />
                              <div className="flex-1">
                                <span className="flex items-center gap-1.5 font-bold">
                                  Assistente de IA
                                  <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-primary">
                                    Novo
                                  </span>
                                </span>
                                <span className="text-[9.5px] text-muted-foreground/85 block font-normal leading-normal">
                                  Pergunte sobre financiamento, ITBI e mercado imobiliário.
                                </span>
                              </div>
                            </Link>

                            {/* MEUS FAVORITOS */}
                            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/65">
                              <Link
                                to="/conta/favoritos"
                                onClick={() => setIsOpen(false)}
                                className="flex items-center gap-2 p-2 rounded-lg hover:bg-muted text-[11px] font-extrabold text-foreground"
                              >
                                <Heart className="h-3.5 w-3.5 text-rose-500 fill-rose-55 animate-pulse" />
                                <span>Meus Favoritos</span>
                              </Link>
                              <Link
                                to="/conta/buscas"
                                onClick={() => setIsOpen(false)}
                                className="flex items-center gap-2 p-2 rounded-lg hover:bg-muted text-[11px] font-extrabold text-foreground"
                              >
                                <Bookmark className="h-3.5 w-3.5 text-amber-500" />
                                <span>Minhas Buscas</span>
                              </Link>
                            </div>
                          </>
                        )}
                      </div>

                      {/* RIGHT CARD: GLASSMORPHIC PROFILE OVERVIEW */}
                      <div className="md:col-span-5 min-w-0 bg-muted/60 p-4 rounded-xl border border-border/80 space-y-3">
                        <div className="flex items-center gap-2">
                          <Avatar className="h-10 w-10 ring-2 ring-primary/20 shrink-0">
                            {avatar && <AvatarImage src={avatar} alt={nomeExibicao} />}
                            <AvatarFallback className="text-xs bg-primary/10 text-primary font-bold">
                              {initials(profile?.nome, user.email)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <h5 className="text-xs font-bold text-foreground leading-tight break-words line-clamp-2">
                              {nomeExibicao}
                            </h5>
                            <span className="text-[10px] text-muted-foreground truncate block font-mono mt-0.5">
                              {user.email}
                            </span>
                          </div>
                        </div>

                        {/* ROLES BADGES */}
                        <div className="space-y-1">
                          <span className="text-[8px] uppercase tracking-wider text-muted-foreground block font-bold">
                            Função
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {roles.length > 0 ? (
                              [...new Set(roles)].map((r) => (
                                <Badge
                                  key={r}
                                  variant="outline"
                                  className="text-[9px] font-bold px-1.5 py-0 uppercase bg-blue-50/5 text-primary border-primary/20"
                                >
                                  {ROLE_LABEL[r] ?? r}
                                </Badge>
                              ))
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[9px] font-bold px-1.5 py-0 uppercase bg-amber-50/10 text-amber-800 border-amber-300"
                              >
                                {rotuloSemPapel}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* FULL-WIDTH ACTIONS — fora da coluna estreita pra não truncar "Anunciar novo imóvel" */}
                    <div className="space-y-2 border-t border-border/80 pt-3">
                      {(!pessoaFisica || anunciante) && (
                        <Link
                          // Roteamento por perfil (ver destinoAnunciar): proprietário → meus
                          // imóveis; cliente → concluir cadastro de proprietário; corretor e
                          // imobiliária → cadastro de imóvel; sem tipo → onboarding.
                          to={destinoAnunciar({
                            user,
                            tenantId,
                            tipoUsuario: profile?.tipo_usuario ?? null,
                          })}
                          onClick={() => setIsOpen(false)}
                          className="block"
                        >
                          <Button
                            size="sm"
                            className="w-full rounded-lg font-bold text-[11px] h-8.5 bg-gradient-to-r from-primary via-[#e86620] to-orange-500 text-white shadow-sm hover:opacity-90 transition-opacity"
                          >
                            <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                            <span>Anunciar novo imóvel</span>
                          </Button>
                        </Link>
                      )}

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleSignOut}
                        className="w-full text-destructive hover:bg-red-50 hover:text-destructive h-8.5 text-[11px] font-extrabold flex items-center justify-center gap-1.5"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sair</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
