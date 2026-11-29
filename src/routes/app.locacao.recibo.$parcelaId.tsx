import { Fragment } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBRL } from "@/lib/format";
import { moduleGuard } from "@/lib/routeGuard";
import { getReciboParcela } from "@/lib/recibosLocacao.functions";

export const Route = createFileRoute("/app/locacao/recibo/$parcelaId")({
  beforeLoad: moduleGuard("financeiro"),
  head: () => ({ meta: [{ title: "Recibo de aluguel — imob365" }] }),
  component: ReciboAluguelPage,
});

function formatData(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

function formatCompetencia(ym: string) {
  const [ano, mes] = ym.split("-").map(Number);
  return new Date(ano, mes - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

function ReciboAluguelPage() {
  const { parcelaId } = Route.useParams();
  const buscar = useServerFn(getReciboParcela);

  const { data, isLoading, error } = useQuery({
    queryKey: ["recibo-locacao", parcelaId],
    queryFn: () => buscar({ data: { parcelaId } }),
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

      {data && (
        <article className="mx-auto max-w-2xl rounded-xl border border-border bg-card p-8 text-sm print:border-0 print:bg-white print:p-0 print:text-black">
          <header className="mb-6 flex items-start justify-between gap-4 border-b border-border pb-4">
            <div>
              <h1 className="text-xl font-bold tracking-tight">Recibo de aluguel</h1>
              <p className="text-xs text-muted-foreground print:text-gray-600">
                Emitido em {formatData(data.emitido_em)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase text-muted-foreground print:text-gray-600">Nº</p>
              <p className="font-mono font-semibold">{data.numero}</p>
            </div>
          </header>

          <p className="mb-6 leading-relaxed">
            Recebi de <strong>{data.locatario.nome}</strong>
            {data.locatario.documento ? <> (CPF/CNPJ {data.locatario.documento})</> : null} a
            quantia de <strong>{formatBRL(data.valor_pago)}</strong>, referente ao aluguel de{" "}
            <strong className="capitalize">{formatCompetencia(data.competencia)}</strong> do imóvel{" "}
            {data.imovel.titulo ?? "—"}
            {data.imovel.endereco ? ` (${data.imovel.endereco})` : ""}.
          </p>

          <dl className="mb-6 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
            <dt className="text-muted-foreground print:text-gray-600">Locador</dt>
            <dd>
              {data.locador.nome}
              {data.locador.documento ? ` · CPF/CNPJ ${data.locador.documento}` : ""}
              {data.locador.endereco ? (
                <span className="block text-xs text-muted-foreground print:text-gray-600">
                  {data.locador.endereco}
                </span>
              ) : null}
            </dd>
            <dt className="text-muted-foreground print:text-gray-600">Locatário</dt>
            <dd>{data.locatario.nome}</dd>
            <dt className="text-muted-foreground print:text-gray-600">Imóvel</dt>
            <dd>
              {data.imovel.titulo ?? "—"}
              {data.imovel.endereco ? (
                <span className="block text-xs text-muted-foreground print:text-gray-600">
                  {data.imovel.endereco}
                </span>
              ) : null}
            </dd>
            <dt className="text-muted-foreground print:text-gray-600">Competência</dt>
            <dd className="capitalize">{formatCompetencia(data.competencia)}</dd>
            <dt className="text-muted-foreground print:text-gray-600">Valor do aluguel</dt>
            <dd>{formatBRL(data.valor_aluguel)}</dd>
            {data.encargos_incluidos.map((e) => (
              <Fragment key={`incluido-${e.rotulo}`}>
                <dt className="text-muted-foreground print:text-gray-600">
                  Encargo incluído: {e.rotulo}
                </dt>
                <dd>{formatBRL(e.valor)}</dd>
              </Fragment>
            ))}
            <dt className="font-semibold">Total recebido</dt>
            <dd className="font-semibold">{formatBRL(data.valor_pago)}</dd>
            <dt className="text-muted-foreground print:text-gray-600">Data do pagamento</dt>
            <dd>{formatData(data.data_pagamento)}</dd>
            <dt className="text-muted-foreground print:text-gray-600">Forma de pagamento</dt>
            <dd>{data.forma_pagamento}</dd>
          </dl>

          {data.encargos_informativos.length > 0 && (
            <section className="mb-6 rounded-lg border border-dashed border-border p-4 print:border-gray-400">
              <h2 className="mb-2 text-xs font-semibold uppercase text-muted-foreground print:text-gray-600">
                Encargos previstos no contrato (informativo, não incluídos no valor pago)
              </h2>
              <ul className="space-y-1">
                {data.encargos_informativos.map((e) => (
                  <li key={e.rotulo} className="flex justify-between">
                    <span>{e.rotulo}</span>
                    <span>{formatBRL(e.valor)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-12 flex items-end justify-between gap-6 print:mt-16">
            <p className="text-xs text-muted-foreground print:text-gray-600">
              Documento emitido eletronicamente pela plataforma imob365.
            </p>
            <div className="w-64 text-center">
              <div className="mb-1 border-t border-foreground print:border-black" />
              <p className="font-medium">{data.locador.nome}</p>
              <p className="text-xs text-muted-foreground print:text-gray-600">
                Assinatura do locador
              </p>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
