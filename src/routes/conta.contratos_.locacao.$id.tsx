import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileText, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatBRL } from "@/lib/format";
import { STATUS_LABEL, STATUS_VARIANT } from "@/lib/contratosLabels";
import { getMeuContratoLocacao } from "@/lib/locacaoCliente.functions";

// Área do cliente: um contrato de locação do PRÓPRIO usuário. O servidor confirma o
// vínculo (e-mail confirmado da conta == e-mail de uma parte de locação); o id da URL
// é só o alvo da busca, nunca a prova de acesso.
export const Route = createFileRoute("/conta/contratos_/locacao/$id")({
  head: () => ({ meta: [{ title: "Contrato de locação — imob365" }] }),
  component: ContratoLocacaoClientePage,
});

const PARTE_LABEL: Record<string, string> = {
  locador: "Locador",
  locatario: "Locatário",
  fiador: "Fiador",
};

const PARCELA_LABEL: Record<string, string> = {
  pago: "Paga",
  pendente: "A vencer",
  atrasado: "Em atraso",
  cancelado: "Cancelada",
};

function fmtData(d: string | null) {
  if (!d) return "—";
  return new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR");
}

function ContratoLocacaoClientePage() {
  const { id } = Route.useParams();
  const buscar = useServerFn(getMeuContratoLocacao);

  const { data, isLoading, error } = useQuery({
    queryKey: ["conta-contrato-locacao", id],
    queryFn: () => buscar({ data: { contratoId: id } }),
    retry: false,
  });

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Carregando contrato…</p>;
  }

  if (error || !data) {
    return (
      <div>
        <Link
          to="/conta/contratos"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Meus contratos
        </Link>
        <div className="mt-6 rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          {(error as Error | undefined)?.message ?? "Contrato não encontrado."}
        </div>
      </div>
    );
  }

  const { contrato, imovel, imobiliaria, partes, parcelas, papel } = data;
  const pagas = parcelas.filter((p) => p.status === "pago");
  const aVencer = parcelas.filter((p) => p.status !== "pago" && p.status !== "cancelado");
  const encargos = [
    contrato.valor_condominio ? { rotulo: "Condomínio", valor: contrato.valor_condominio } : null,
    contrato.valor_iptu ? { rotulo: "IPTU", valor: contrato.valor_iptu } : null,
    contrato.valor_seguro ? { rotulo: "Seguro", valor: contrato.valor_seguro } : null,
    ...(contrato.taxas_adicionais ?? []).map((t) => ({ rotulo: t.descricao, valor: t.valor })),
  ].filter((e): e is { rotulo: string; valor: number } => e !== null);

  return (
    <div className="space-y-8">
      <Link
        to="/conta/contratos"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Meus contratos
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">
              {contrato.numero ? `Contrato #${contrato.numero}` : "Contrato de locação"}
            </h1>
            <Badge variant="secondary">{PARTE_LABEL[papel] ?? papel}</Badge>
            <Badge variant={STATUS_VARIANT[contrato.status] ?? "outline"}>
              {STATUS_LABEL[contrato.status] ?? contrato.status}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {imovel.titulo ?? "Imóvel"} · {imobiliaria ?? "Imobiliária"}
          </p>
        </div>
        {papel === "locador" && (
          <Link
            to="/conta/contratos/comprovante/$contratoId"
            params={{ contratoId: contrato.id }}
            search={{ ano: new Date().getFullYear() }}
            className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm hover:bg-muted"
          >
            <FileText className="h-4 w-4" />
            Comprovante anual
          </Link>
        )}
      </header>

      <section className="grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-3">
        <div>
          <p className="text-xs uppercase text-muted-foreground">Vigência</p>
          <p className="font-medium">
            {fmtData(contrato.data_inicio)} a {fmtData(contrato.data_fim)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted-foreground">Aluguel</p>
          <p className="font-medium">{contrato.valor != null ? formatBRL(contrato.valor) : "—"}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted-foreground">Partes</p>
          <ul className="mt-1 space-y-0.5 text-sm">
            {partes.map((p) => (
              <li key={`${p.papel}-${p.nome}`}>
                {PARTE_LABEL[p.papel] ?? p.papel}: {p.nome}
                {p.documento ? ` (${p.documento})` : ""}
              </li>
            ))}
          </ul>
        </div>
        {encargos.length > 0 && (
          <div className="sm:col-span-3">
            <p className="text-xs uppercase text-muted-foreground">
              Encargos previstos no contrato (informativo, pagos à parte do aluguel)
            </p>
            <p className="mt-1 text-sm">
              {encargos.map((e) => `${e.rotulo}: ${formatBRL(e.valor)}`).join(" · ")}
            </p>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Parcelas a vencer</h2>
        <ParcelasLista itens={aVencer} vazio="Nenhuma parcela em aberto." mostrarRecibo={false} />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Pagamentos realizados</h2>
        <ParcelasLista itens={pagas} vazio="Nenhum pagamento registrado ainda." mostrarRecibo />
      </section>
    </div>
  );
}

type ParcelaItem = {
  id: string;
  numero: number;
  valor: number;
  data_vencimento: string;
  data_pagamento: string | null;
  status: string;
};

function ParcelasLista({
  itens,
  vazio,
  mostrarRecibo,
}: {
  itens: ParcelaItem[];
  vazio: string;
  mostrarRecibo: boolean;
}) {
  if (itens.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
        {vazio}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-4 py-2 text-left">Parcela</th>
            <th className="px-4 py-2 text-left">Vencimento</th>
            <th className="px-4 py-2 text-right">Valor</th>
            <th className="px-4 py-2 text-left">Situação</th>
            {mostrarRecibo && <th className="px-4 py-2 text-right">Recibo</th>}
          </tr>
        </thead>
        <tbody>
          {itens.map((p) => (
            <tr key={p.id} className="border-b border-border/60 last:border-0">
              <td className="px-4 py-2">{p.numero}</td>
              <td className="px-4 py-2">
                {fmtData(p.data_vencimento)}
                {p.data_pagamento ? (
                  <span className="block text-xs text-muted-foreground">
                    Pago em {fmtData(p.data_pagamento)}
                  </span>
                ) : null}
              </td>
              <td className="px-4 py-2 text-right">{formatBRL(p.valor)}</td>
              <td className="px-4 py-2">{PARCELA_LABEL[p.status] ?? p.status}</td>
              {mostrarRecibo && (
                <td className="px-4 py-2 text-right">
                  {p.status === "pago" && (
                    <Link
                      to="/conta/contratos/recibo/$parcelaId"
                      params={{ parcelaId: p.id }}
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <Receipt className="h-4 w-4" /> Ver recibo
                    </Link>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
