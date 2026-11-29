import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComprovanteDocumento } from "@/components/locacao/ComprovanteDocumento";
import { getComprovanteAnualCliente } from "@/lib/locacaoCliente.functions";

// Comprovante anual do PRÓPRIO locador, deste contrato. O servidor exige papel de
// locador no contrato; o ano é a única coisa que vem da URL (não é dado sensível).
export const Route = createFileRoute("/conta/contratos_/comprovante/$contratoId")({
  validateSearch: (search: Record<string, unknown>) => {
    const atual = new Date().getFullYear();
    const ano = Number(search.ano);
    return {
      ano: Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? ano : atual,
    };
  },
  head: () => ({ meta: [{ title: "Comprovante anual de rendimentos — imob365" }] }),
  component: ComprovanteClientePage,
});

function ComprovanteClientePage() {
  const { contratoId } = Route.useParams();
  const { ano } = Route.useSearch();
  const navigate = useNavigate();
  const buscar = useServerFn(getComprovanteAnualCliente);

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, i) => anoAtual - i);

  const { data, isLoading, error } = useQuery({
    queryKey: ["conta-comprovante-anual", contratoId, ano],
    queryFn: () => buscar({ data: { contratoId, ano } }),
    retry: false,
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link
          to="/conta/contratos/locacao/$id"
          params={{ id: contratoId }}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Contrato
        </Link>
        <div className="flex items-center gap-2">
          <select
            aria-label="Ano-calendário"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={ano}
            onChange={(e) =>
              navigate({
                to: "/conta/contratos/comprovante/$contratoId",
                params: { contratoId },
                search: { ano: Number(e.target.value) },
              })
            }
          >
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => window.print()}
            disabled={!data}
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive print:hidden">
          {(error as Error).message}
        </div>
      )}

      {isLoading && <p className="text-sm text-muted-foreground">Carregando comprovante…</p>}

      {data && data.locadores.length === 0 && (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          Nenhum pagamento de aluguel registrado em {ano} neste contrato.
        </div>
      )}

      {data && <ComprovanteDocumento data={data} />}
    </div>
  );
}
