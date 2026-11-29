import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReciboDocumento } from "@/components/locacao/ReciboDocumento";
import { getReciboParcelaCliente } from "@/lib/locacaoCliente.functions";

// Recibo de uma parcela paga, só para quem é parte do contrato (checado no servidor).
export const Route = createFileRoute("/conta/contratos_/recibo/$parcelaId")({
  head: () => ({ meta: [{ title: "Recibo de aluguel — imob365" }] }),
  component: ReciboClientePage,
});

function ReciboClientePage() {
  const { parcelaId } = Route.useParams();
  const buscar = useServerFn(getReciboParcelaCliente);

  const { data, isLoading, error } = useQuery({
    queryKey: ["conta-recibo-locacao", parcelaId],
    queryFn: () => buscar({ data: { parcelaId } }),
    retry: false,
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link
          to="/conta/contratos"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Meus contratos
        </Link>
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

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive print:hidden">
          {(error as Error).message}
        </div>
      )}

      {isLoading && <p className="text-sm text-muted-foreground">Carregando recibo…</p>}

      {data && <ReciboDocumento data={data} />}
    </div>
  );
}
