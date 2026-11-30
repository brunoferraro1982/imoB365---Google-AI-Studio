import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Heart,
  Bookmark,
  Calendar,
  MessageCircle,
  User,
  FileSignature,
  Headset,
  Home,
  Activity,
  Menu,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { SiteHeader, SiteFooter } from "@/components/site-layout";
import { ContaIcone, type TomConta } from "@/components/conta/ContaVisual";
import { useAuth } from "@/hooks/useAuth";
import { useAnunciante } from "@/hooks/useAnunciante";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export const Route = createFileRoute("/conta")({
  beforeLoad: async ({ location }) => {
    // A sessão do Supabase fica no localStorage: no SSR não há usuário, então o
    // redirect só vale no cliente (mesmo padrão de routeGuard.ts). Sem isso, todo
    // carregamento direto de /conta/* caía no login.
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      throw redirect({ to: "/login", search: { redirect: location.href } as any });
    }
  },
  component: ContaLayout,
  // Sem isto um erro de render dentro da área da conta deixava a tela em branco, sem
  // mensagem nem saída. Agora mostra a falha e deixa tentar de novo.
  errorComponent: ContaErro,
});

function ContaErro({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  console.error("[conta] Erro ao renderizar a área da conta:", error);
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <div role="alert" className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight">Não foi possível abrir sua conta</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ocorreu um problema ao carregar esta página. Tente novamente; se continuar, entre em
          contato com a imob365.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              reset();
              void router.invalidate();
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Tentar de novo
          </button>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

type NavItem = {
  to: string;
  label: string;
  /** Rótulo curto para a barra inferior do celular. */
  curto?: string;
  icon: LucideIcon;
  /** Cor de apoio do tile do ícone (cada seção tem a sua). */
  tom: TomConta;
  exact?: boolean;
};
type NavGroup = { titulo: string; itens: NavItem[] };

const PAINEL: NavItem = {
  to: "/conta",
  label: "Painel",
  curto: "Painel",
  icon: LayoutDashboard,
  tom: "primary",
  exact: true,
};

// Proprietário PF (anunciante): só o que se aplica a quem tem imóvel administrado
// pela imob365. Favoritos, buscas, visitas do cliente final e chamados ficam de fora.
const GRUPOS_PROPRIETARIO: NavGroup[] = [
  {
    titulo: "Anúncios",
    itens: [
      {
        to: "/conta/meus-imoveis",
        label: "Meus imóveis",
        curto: "Imóveis",
        icon: Home,
        tom: "primary",
      },
      {
        to: "/conta/interacoes",
        label: "Interações",
        curto: "Interações",
        icon: Activity,
        tom: "azul",
      },
      // Canal único com a imob365 (conversas por imóvel + chamados). Substitui os
      // antigos itens "Mensagens" e "Conversas" do anunciante.
      {
        to: "/conta/mensagens",
        label: "Fale com a imob365",
        curto: "Fale com a imob365",
        icon: MessageCircle,
        tom: "azul",
      },
    ],
  },
  {
    titulo: "Minha conta",
    itens: [{ to: "/conta/perfil", label: "Perfil", icon: User, tom: "neutro" }],
  },
  {
    titulo: "Negócios",
    itens: [{ to: "/conta/contratos", label: "Contratos", icon: FileSignature, tom: "ambar" }],
  },
];

// Cliente comum: busca, favoritos e suporte.
const GRUPOS_CLIENTE: NavGroup[] = [
  {
    titulo: "Minha conta",
    itens: [
      {
        to: "/conta/favoritos",
        label: "Favoritos",
        curto: "Favoritos",
        icon: Heart,
        tom: "primary",
      },
      {
        to: "/conta/buscas",
        label: "Buscas salvas",
        curto: "Buscas",
        icon: Bookmark,
        tom: "azul",
      },
      { to: "/conta/visitas", label: "Visitas", curto: "Visitas", icon: Calendar, tom: "ambar" },
      { to: "/conta/perfil", label: "Perfil", icon: User, tom: "neutro" },
    ],
  },
  {
    titulo: "Negócios",
    itens: [
      {
        to: "/conta/meus-imoveis",
        label: "Meus imóveis",
        curto: "Imóveis",
        icon: Home,
        tom: "primary",
      },
      { to: "/conta/contratos", label: "Meus contratos", icon: FileSignature, tom: "ambar" },
    ],
  },
  {
    titulo: "Suporte",
    itens: [
      { to: "/conta/atendimento", label: "Meus chamados", icon: Headset, tom: "neutro" },
      {
        to: "/conta/chat",
        label: "Conversas",
        curto: "Conversas",
        icon: MessageCircle,
        tom: "azul",
      },
    ],
  },
];

/** Atalhos fixos da barra inferior do celular (o resto fica no botão "Menu"). */
/** Base enquanto a checagem de anunciante carrega: só o que vale para os dois lados. */
const GRUPOS_BASE: NavGroup[] = [
  {
    titulo: "Minha conta",
    itens: [{ to: "/conta/perfil", label: "Perfil", icon: User, tom: "neutro" }],
  },
];

const ATALHOS_PROPRIETARIO = ["/conta/meus-imoveis", "/conta/interacoes", "/conta/mensagens"];
const ATALHOS_CLIENTE = [
  "/conta/favoritos",
  "/conta/visitas",
  "/conta/chat",
  "/conta/meus-imoveis",
];

function estaAtivo(item: NavItem, pathname: string) {
  if (item.exact) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + "/");
}

function ContaLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { profile, user } = useAuth();
  const { anunciante, carregando: checandoAnunciante } = useAnunciante();
  const [menuAberto, setMenuAberto] = useState(false);

  // Enquanto a checagem carrega, mostra a base comum; nunca o menu de um dos lados.
  const grupos = checandoAnunciante
    ? GRUPOS_BASE
    : anunciante
      ? GRUPOS_PROPRIETARIO
      : GRUPOS_CLIENTE;
  const atalhos = checandoAnunciante ? [] : anunciante ? ATALHOS_PROPRIETARIO : ATALHOS_CLIENTE;
  const todosItens = grupos.flatMap((g) => g.itens);
  const barra: NavItem[] = [
    PAINEL,
    ...atalhos
      .map((to) => todosItens.find((i) => i.to === to))
      .filter((i): i is NavItem => Boolean(i)),
  ];

  const nome = profile?.nome ?? user?.email ?? "";
  const iniciais = nome
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const navegacao = (onNavigate?: () => void): ReactNode => (
    <nav aria-label="Menu da conta" className="space-y-6">
      <NavLinkSimples item={PAINEL} pathname={pathname} onNavigate={onNavigate} />
      {grupos.map((g) => (
        <div key={g.titulo}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {g.titulo}
          </p>
          <ul className="mt-2 space-y-0.5">
            {g.itens.map((item) => (
              <li key={item.to}>
                <NavLinkSimples item={item} pathname={pathname} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="conta-fundo min-h-screen">
      <SiteHeader />
      <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-28 pt-6 sm:px-6 lg:grid-cols-[232px_1fr] lg:gap-10 lg:pb-12 lg:pt-10">
        {/* Desktop: sidebar fixa em vidro, com perfil e navegação agrupada por intenção */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-6">
            <div className="conta-vidro flex items-center gap-3 rounded-2xl p-4">
              <span
                aria-hidden
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary"
              >
                {iniciais || "•"}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{nome || "Minha conta"}</p>
                <p className="text-xs text-muted-foreground">
                  {checandoAnunciante ? "Minha conta" : anunciante ? "Proprietário" : "Cliente"}
                </p>
              </div>
            </div>
            <div className="conta-vidro rounded-2xl p-3">{navegacao()}</div>
          </div>
        </aside>

        <main id="conta-conteudo" className="min-w-0">
          <Outlet />
        </main>
      </div>

      {/* Mobile: barra inferior com os atalhos principais + "Menu" com tudo */}
      <nav
        aria-label="Navegação da conta"
        className="conta-vidro pb-safe fixed inset-x-0 bottom-0 z-40 rounded-none rounded-t-2xl border-x-0 border-b-0 lg:hidden"
      >
        <ul
          className="grid"
          style={{ gridTemplateColumns: `repeat(${barra.length + 1}, minmax(0, 1fr))` }}
        >
          {barra.map((item) => {
            const ativo = estaAtivo(item, pathname);
            return (
              <li key={item.to}>
                <Link
                  to={item.to as any}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                    ativo ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-7 w-12 place-items-center rounded-full transition-colors",
                      ativo && "bg-primary/15",
                    )}
                  >
                    <item.icon className={cn("h-5 w-5", ativo && "stroke-[2.25px]")} />
                  </span>
                  <span className="max-w-full truncate">{item.curto ?? item.label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMenuAberto(true)}
              aria-haspopup="dialog"
              className="flex min-h-[56px] w-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
            >
              <span className="grid h-7 w-12 place-items-center rounded-full">
                <Menu className="h-5 w-5" />
              </span>
              <span>Menu</span>
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={menuAberto} onOpenChange={setMenuAberto}>
        <SheetContent
          side="bottom"
          className="max-h-[85vh] overflow-y-auto rounded-t-2xl border-white/60 bg-background/85 pb-safe backdrop-blur-xl dark:border-white/10"
        >
          <SheetHeader className="text-left">
            <SheetTitle>Minha conta</SheetTitle>
            <SheetDescription>
              {nome ||
                (checandoAnunciante ? "Minha conta" : anunciante ? "Proprietário" : "Cliente")}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-6 px-1">{navegacao(() => setMenuAberto(false))}</div>
        </SheetContent>
      </Sheet>

      <SiteFooter />
    </div>
  );
}

function NavLinkSimples({
  item,
  pathname,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  onNavigate?: () => void;
}) {
  const ativo = estaAtivo(item, pathname);
  return (
    <Link
      to={item.to as any}
      onClick={onNavigate}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "group relative flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        ativo
          ? "bg-primary/10 font-semibold text-primary"
          : "text-muted-foreground hover:bg-white/40 dark:hover:bg-white/5 hover:text-foreground",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-2 left-0 w-[3px] rounded-full bg-primary transition-opacity",
          ativo ? "opacity-100" : "opacity-0",
        )}
      />
      <ContaIcone icon={item.icon} tom={item.tom} tamanho="sm" ativo={ativo} />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}
