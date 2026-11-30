import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cor de apoio da seção. Usa só tokens/cores já presentes na marca. */
export type TomConta = "primary" | "azul" | "ambar" | "neutro";

const TOM: Record<TomConta, string> = {
  primary: "conta-tom-primary",
  azul: "conta-tom-azul",
  ambar: "conta-tom-ambar",
  neutro: "conta-tom-neutro",
};

const TAMANHO = {
  sm: { caixa: "h-7 w-7 rounded-lg", icone: "h-3.5 w-3.5" },
  md: { caixa: "h-10 w-10 rounded-xl", icone: "h-5 w-5" },
  lg: { caixa: "h-14 w-14 rounded-2xl", icone: "h-7 w-7" },
  xl: { caixa: "h-20 w-20 rounded-3xl", icone: "h-9 w-9" },
} as const;

/**
 * Ícone de seção em tile arredondado de vidro. É decorativo (aria-hidden):
 * o rótulo da seção vem sempre ao lado, em texto.
 */
export function ContaIcone({
  icon: Icon,
  tom = "primary",
  tamanho = "md",
  ativo = false,
  className,
}: {
  icon: LucideIcon;
  tom?: TomConta;
  tamanho?: keyof typeof TAMANHO;
  /** Estado selecionado da navegação: tile cheio na cor primária. */
  ativo?: boolean;
  className?: string;
}) {
  const t = TAMANHO[tamanho];
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center shadow-sm transition-colors",
        t.caixa,
        ativo ? "bg-primary text-primary-foreground" : TOM[tom],
        className,
      )}
    >
      <Icon className={cn(t.icone, "stroke-[2.25px]")} />
    </span>
  );
}

/** Cabeçalho de página da área /conta: ícone da seção + título + apoio. */
export function ContaCabecalho({
  icon,
  tom,
  titulo,
  children,
}: {
  icon: LucideIcon;
  tom?: TomConta;
  titulo: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <ContaIcone icon={icon} tom={tom} tamanho="lg" />
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{titulo}</h1>
        {children && <div className="mt-0.5 text-sm text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}

/** Estado vazio: ícone grande em tile de vidro, texto e ação opcional. */
export function ContaVazio({
  icon,
  tom = "primary",
  titulo,
  texto,
  children,
  className,
}: {
  icon: LucideIcon;
  tom?: TomConta;
  titulo?: string;
  texto: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "conta-vidro flex flex-col items-center gap-4 rounded-2xl border-dashed px-6 py-12 text-center sm:py-16",
        className,
      )}
    >
      <ContaIcone icon={icon} tom={tom} tamanho="xl" />
      <div className="max-w-sm space-y-1">
        {titulo && <p className="font-display text-lg font-semibold">{titulo}</p>}
        <p className="text-sm text-muted-foreground">{texto}</p>
      </div>
      {children}
    </div>
  );
}
