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
      <p className="text-sm font-medium">
        {rotulo}
        {termo ? ` (versão ${termo.versao})` : ""}
      </p>
      <div
        className="max-h-44 overflow-y-auto rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed whitespace-pre-line text-muted-foreground"
        tabIndex={0}
        aria-label={rotulo}
      >
        {carregando ? "Carregando termos…" : termo ? termo.texto : erro}
      </div>
      {termo ? (
        <p className="break-all font-mono text-[10px] text-muted-foreground">
          Versão {termo.versao} · SHA-256 do texto: {termo.hash_texto}
        </p>
      ) : null}
    </div>
  );
}
