import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReciboDocumento } from "@/components/locacao/ReciboDocumento";
import { moduleGuard } from "@/lib/routeGuard";
import { getReciboParcela } from "@/lib/recibosLocacao.functions";

export const Route = createFileRoute("/app/locacao/recibo/$parcelaId")({
  beforeLoad: moduleGuard("financeiro"),
  head: () => ({ meta: [{ title: "Recibo de aluguel — imob365" }] }),
  component: ReciboAluguelPage,
});

function ReciboAluguelPage() {
  const { parcelaId } = Route.useParams();
  const buscar = useServerFn(getReciboParcela);

  const { data, isLoading, error } = useQuery({
    queryKey: ["recibo-locacao", parcelaId],
    queryFn: () => buscar({ data: { parcelaId } }),
    // Erros de regra (ex.: parcela ainda não paga) não são transitórios: sem retry,
    // a mensagem aparece na hora em vez de após ~15 s de tentativas automáticas.
    retry: false,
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
