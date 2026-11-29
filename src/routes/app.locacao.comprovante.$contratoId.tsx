import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComprovanteDocumento } from "@/components/locacao/ComprovanteDocumento";
import { moduleGuard } from "@/lib/routeGuard";
import { getComprovanteAnual } from "@/lib/recibosLocacao.functions";

// O ano vai na query string (não é dado sensível). CPF/CNPJ nunca entra na URL:
// a leitura é feita por server function (POST) a partir do contrato.
export const Route = createFileRoute("/app/locacao/comprovante/$contratoId")({
  beforeLoad: moduleGuard("financeiro"),
  validateSearch: (search: Record<string, unknown>) => {
    const atual = new Date().getFullYear();
    const ano = Number(search.ano);
    return {
      ano: Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? ano : atual,
    };
  },
  head: () => ({ meta: [{ title: "Comprovante anual de rendimentos — imob365" }] }),
  component: ComprovanteAnualPage,
});

function ComprovanteAnualPage() {
  const { contratoId } = Route.useParams();
  const { ano } = Route.useSearch();
  const navigate = useNavigate();
  const buscar = useServerFn(getComprovanteAnual);

  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, i) => anoAtual - i);

  const { data, isLoading, error } = useQuery({
    queryKey: ["comprovante-anual", contratoId, ano],
    queryFn: () => buscar({ data: { contratoId, ano } }),
  });

  return (
    <div className="p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link
          to="/app/locacao"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar
        </Link>
        <div className="flex items-center gap-2">
          <select
            aria-label="Ano-calendário"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={ano}
            onChange={(e) =>
              navigate({
                to: "/app/locacao/comprovante/$contratoId",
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
          Nenhum locador identificado neste contrato. Cadastre o locador nas partes do contrato.
        </div>
      )}

      {data && <ComprovanteDocumento data={data} />}
    </div>
  );
}
