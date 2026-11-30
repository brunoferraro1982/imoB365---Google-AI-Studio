import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { FileSignature } from "lucide-react";
import { ContaCabecalho, ContaIcone } from "@/components/conta/ContaVisual";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { formatBRL } from "@/lib/format";
import { TIPO_LABEL, STATUS_LABEL, STATUS_VARIANT } from "@/lib/contratosLabels";
import { listarMeusContratosLocacao } from "@/lib/locacaoCliente.functions";

export const Route = createFileRoute("/conta/contratos")({
  head: () => ({ meta: [{ title: "Meus contratos — imob365" }] }),
  component: MeusContratosPage,
});

// CLM Sprint 15 — Portal do Proprietário: hoje /conta/* só atende
// comprador/locatário-cliente, nenhum proprietário (vendedor/locador)
// consegue ver o próprio contrato. Reaproveita o mesmo padrão de
// public_minhas_visitas() — RPC SECURITY DEFINER casando por e-mail (não
// existe FK real de contrato_partes pra auth.users), só leitura.
// Contratos de LOCAÇÃO não entram nesta lista: têm área própria (parcelas,
// recibos e comprovante), abaixo, via listarMeusContratosLocacao().
type MeuContrato = {
  id: string;
  numero: string | null;
  tipo: string;
  status: string;
  etapa_atual: string | null;
  valor: number | null;
  data_inicio: string | null;
  data_fim: string | null;
  papel: string;
  imovel_titulo: string | null;
  imovel_slug: string | null;
  tenant_nome: string | null;
};

function fmtData(d: string | null) {
  if (!d) return "—";
  return new Date(`${d}T00:00:00`).toLocaleDateString("pt-BR");
}

function MeusContratosPage() {
  const buscarLocacao = useServerFn(listarMeusContratosLocacao);

  const { data: venda, isLoading: loadingVenda } = useQuery({
    queryKey: ["conta-contratos-venda"],
    queryFn: async (): Promise<MeuContrato[]> => {
      const { data, error } = await (supabase.rpc as any)("public_meus_contratos");
      if (error) return [];
      return ((data ?? []) as MeuContrato[]).filter((c) => c.tipo !== "locacao");
    },
  });

  const { data: locacao, isLoading: loadingLocacao } = useQuery({
    queryKey: ["conta-contratos-locacao"],
    queryFn: () => buscarLocacao(),
  });

  const loading = loadingVenda || loadingLocacao;
  const itensVenda = venda ?? [];
  const itensLocacao = locacao ?? [];

  return (
    <div>
      <div className="flex items-center gap-2">
        <FileSignature className="h-6 w-6 text-primary" />
        <ContaCabecalho icon={FileSignature} tom="ambar" titulo="Meus contratos" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Contratos de venda ou locação em que você aparece como parte.
      </p>

      {loading ? (
        <p className="mt-8 text-center text-sm text-muted-foreground">Carregando…</p>
      ) : itensVenda.length === 0 && itensLocacao.length === 0 ? (
        <div className="mt-8 conta-vidro flex flex-col items-center gap-4 rounded-2xl border-dashed px-6 py-14 text-center">
          <ContaIcone icon={FileSignature} tom="ambar" tamanho="xl" />
          <p className="text-sm text-muted-foreground">
            Nenhum contrato encontrado com o e-mail desta conta. Se você é proprietário de um imóvel
            anunciado, confirme com a imobiliária que este e-mail foi cadastrado no contrato.
          </p>
        </div>
      ) : null}

      {itensLocacao.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Locação</h2>
          <div className="space-y-3">
            {itensLocacao.map((c) => (
              <div key={c.id} className="conta-vidro rounded-2xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{c.numero ? `#${c.numero}` : "Contrato"}</span>
                      <Badge variant="secondary">
                        {c.papel === "locador"
                          ? "Locador"
                          : c.papel === "fiador"
                            ? "Fiador"
                            : "Locatário"}
                      </Badge>
                      <Badge variant={STATUS_VARIANT[c.status] ?? "outline"}>
                        {STATUS_LABEL[c.status] ?? c.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {c.imovel_titulo ?? "Imóvel"} · {c.tenant_nome ?? "Imobiliária"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Vigência: {fmtData(c.data_inicio)} a {fmtData(c.data_fim)}
                      {c.valor != null && ` · Aluguel: ${formatBRL(c.valor)}`}
                    </p>
                  </div>
                  <Link
                    to="/conta/contratos/locacao/$id"
                    params={{ id: c.id }}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    Ver parcelas e recibos
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {itensVenda.length > 0 && (
        <section className="mt-8">
          {itensLocacao.length > 0 && <h2 className="mb-3 text-lg font-semibold">Venda</h2>}
          <div className="space-y-3">
            {itensVenda.map((c) => (
              <div key={c.id} className="conta-vidro rounded-2xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{c.numero ? `#${c.numero}` : "Contrato"}</span>
                      <Badge variant="secondary">{TIPO_LABEL[c.tipo] ?? c.tipo}</Badge>
                      <Badge variant={STATUS_VARIANT[c.status] ?? "outline"}>
                        {STATUS_LABEL[c.status] ?? c.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {c.imovel_titulo ?? "Imóvel"} · {c.tenant_nome ?? "Imobiliária"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Vigência: {fmtData(c.data_inicio)} a {fmtData(c.data_fim)}
                      {c.valor != null && ` · Valor: ${formatBRL(c.valor)}`}
                    </p>
                  </div>
                  {c.imovel_slug && (
                    <Link
                      to="/imovel/$slug"
                      params={{ slug: c.imovel_slug }}
                      className="text-sm text-primary hover:underline"
                    >
                      Ver imóvel
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
