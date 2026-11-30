import type { TermoVigente } from "@/lib/termosVigentes";

// Texto dos termos (vindo de termos_vigentes) em caixa rolável, com a versão e o hash.
export function TermoTextoRolavel({
  termo,
  carregando,
  erro,
  rotulo,
}: {
  termo: TermoVigente | null;
  carregando: boolean;
  erro: string | null;
  rotulo: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{rotulo}</p>
      <div
        className="max-h-44 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed whitespace-pre-line text-muted-foreground"
        tabIndex={0}
        aria-label={rotulo}
      >
        {carregando ? "Carregando termos…" : termo ? termo.texto : erro}
      </div>
    </div>
  );
}
