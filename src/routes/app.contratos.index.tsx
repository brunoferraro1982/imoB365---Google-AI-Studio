import { moduleGuard } from "@/lib/routeGuard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Plus, FileText, Pencil, Trash2, LayoutTemplate } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  buscarSituacaoChecklist,
  type SituacaoChecklist,
} from "@/components/checklist/checklistData";
import { useAuth } from "@/hooks/useAuth";
import { useBloqueioCriacaoContrato } from "@/hooks/useBloqueioCriacaoContrato";
import { AvisoCriacaoContratoBloqueada } from "@/components/contratos/AvisoCriacaoContratoBloqueada";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatBRL } from "@/lib/format";
import { useConfirm } from "@/hooks/useConfirm";
import { TIPO_LABEL, STATUS_LABEL, STATUS_VARIANT, ASSINATURA_INFO } from "@/lib/contratosLabels";

export const Route = createFileRoute("/app/contratos/")({
  beforeLoad: moduleGuard("juridico"),
  component: ContratosList,
});

type Contrato = {
  id: string;
  etapa_atual: string;
  numero: string | null;
  tipo: string;
  status: string;
  valor: number;
  data_inicio: string | null;
  assinatura_status: string | null;
  updated_at: string;
  imovel: {
    titulo: string | null;
    endereco_logradouro: string | null;
    endereco_numero: string | null;
    endereco_bairro: string | null;
    endereco_cidade: string | null;
  } | null;
  partes: { nome: string | null; papel: string }[] | null;
};

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Texto pesquisável do contrato: número, tipo, status, imóvel, endereço e nomes das partes. */
function textoBusca(c: Contrato): string {
  return normalizar(
    [
      c.numero,
      TIPO_LABEL[c.tipo] ?? c.tipo,
      STATUS_LABEL[c.status] ?? c.status,
      c.imovel?.titulo,
      c.imovel?.endereco_logradouro,
      c.imovel?.endereco_numero,
      c.imovel?.endereco_bairro,
      c.imovel?.endereco_cidade,
      ...(c.partes ?? []).map((p) => p.nome),
    ]
      .filter(Boolean)
      .join(" "),
  );
}

/** Nomes do locador e do locatário, para identificar o contrato nas sugestões. */
function resumoPartes(c: Contrato): string {
  const nomes = (papel: string) =>
    (c.partes ?? [])
      .filter((p) => p.papel === papel && p.nome)
      .map((p) => p.nome)
      .join(", ");
  const loc = nomes("locador");
  const lat = nomes("locatario");
  return [loc && `Locador: ${loc}`, lat && `Locatário: ${lat}`].filter(Boolean).join(" · ");
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="glass-fosco rounded-3xl border border-white/40 p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function ContratosList() {
  const [items, setItems] = useState<Contrato[]>([]);
  const [situacao, setSituacao] = useState<Map<string, SituacaoChecklist>>(new Map());
  const { tenantId } = useAuth();
  const bloqueioCriacao = useBloqueioCriacaoContrato(tenantId);
  const { confirmDialog, ConfirmDialog } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [buscaFocada, setBuscaFocada] = useState(false);
  const [filterTipo, setFilterTipo] = useState("");

  async function load() {
    setLoading(true);
    if (!tenantId) {
      setLoading(false);
      return;
    }
    const { data, error } = await (supabase as any)
      .from("contratos")
      .select(
        "id,numero,tipo,status,valor,data_inicio,assinatura_status,updated_at,etapa_atual,imovel:imoveis(titulo,endereco_logradouro,endereco_numero,endereco_bairro,endereco_cidade),partes:contrato_partes(nome,papel)",
      )
      .eq("tenant_id", tenantId)
      .order("updated_at", { ascending: false });
    if (error) toast.error(error.message);
    setItems((data ?? []) as Contrato[]);
    setSituacao(
      await buscarSituacaoChecklist(
        ((data ?? []) as Contrato[]).map((c) => ({ id: c.id, etapa_atual: c.etapa_atual })),
      ),
    );
    setLoading(false);
  }

  useEffect(() => {
    if (tenantId) load();
  }, [tenantId]);

  async function remove(id: string) {
    if (!(await confirmDialog("Excluir este contrato? Esta ação não pode ser desfeita."))) return;
    const { error } = await supabase
      .from("contratos")
      .delete()
      .eq("id", id)
      .eq("tenant_id", tenantId ?? "");
    if (error) return toast.error(error.message);
    toast.success("Contrato excluído");
    load();
  }

  // KPIs
  const ativos = items.filter((c) => c.status === "ativo").length;
  const rascunhos = items.filter((c) => c.status === "rascunho").length;
  const valorAtivo = items
    .filter((c) => c.status === "ativo")
    .reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const assinados = items.filter((c) => c.assinatura_status === "assinado_total").length;

  // Filtering
  const termos = normalizar(search).split(/\s+/).filter(Boolean);
  const filtered = items.filter((c) => {
    const texto = textoBusca(c);
    const matchSearch = termos.every((t) => texto.includes(t));
    const matchStatus = !filterStatus || c.status === filterStatus;
    const matchTipo = !filterTipo || c.tipo === filterTipo;
    return matchSearch && matchStatus && matchTipo;
  });

  const hasFilters = search || filterStatus || filterTipo;

  return (
    <div className="mesh-brand-claro min-h-full p-4 md:p-8">
      <header className="glass-fosco rounded-3xl border border-white/40 p-6 md:p-8 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-brand-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            Jurídico
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Contratos, modelos jurídicos e assinaturas digitais.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/app/contratos/modelos">
            <Button variant="outline">
              <LayoutTemplate className="mr-2 h-4 w-4" /> Modelos
            </Button>
          </Link>
          {bloqueioCriacao.bloqueado ? (
            <Button disabled title={bloqueioCriacao.motivo ?? undefined}>
              <Plus className="mr-2 h-4 w-4" /> Novo contrato
            </Button>
          ) : (
            <Link to="/app/contratos/novo">
              <Button>
                <Plus className="mr-2 h-4 w-4" /> Novo contrato
              </Button>
            </Link>
          )}
        </div>
      </header>
      {bloqueioCriacao.motivo && <AvisoCriacaoContratoBloqueada motivo={bloqueioCriacao.motivo} />}

      {/* KPI Cards */}
      {!loading && (
        <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Total" value={items.length} sub="contratos cadastrados" />
          <StatCard label="Ativos" value={ativos} sub="em vigência" />
          <StatCard label="Rascunhos" value={rascunhos} sub="pendentes de ativação" />
          <StatCard
            label="Valor total ativo"
            value={formatBRL(valorAtivo)}
            sub={`${assinados} assinado${assinados !== 1 ? "s" : ""}`}
          />
        </div>
      )}

      {/* Filtros */}
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative w-full max-w-md">
          <Input
            placeholder="Buscar por número, nome do locador ou locatário, imóvel ou endereço…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onFocus={() => setBuscaFocada(true)}
            onBlur={() => setBuscaFocada(false)}
            aria-label="Buscar contratos"
          />
          {buscaFocada && termos.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-md border bg-popover shadow-lg">
              {filtered.length === 0 ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">
                  Nenhum contrato encontrado para &quot;{search}&quot;.
                </p>
              ) : (
                <>
                  <p className="px-3 pt-2 text-xs text-muted-foreground">
                    {filtered.length} resultado(s) — clique para abrir
                  </p>
                  {filtered.slice(0, 8).map((c) => (
                    <Link
                      key={c.id}
                      to="/app/contratos/$id"
                      params={{ id: c.id }}
                      onMouseDown={(e) => e.preventDefault()}
                      className="block border-t px-3 py-2 text-sm hover:bg-muted/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {c.numero ?? "Sem número"} · {TIPO_LABEL[c.tipo] ?? c.tipo}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {STATUS_LABEL[c.status] ?? c.status}
                        </span>
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {c.imovel?.titulo ?? "Sem imóvel"}
                        {resumoPartes(c) && ` · ${resumoPartes(c)}`}
                      </div>
                    </Link>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
        <select
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
        >
          <option value="">Todos os status</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={filterTipo}
          onChange={(e) => setFilterTipo(e.target.value)}
        >
          <option value="">Todos os tipos</option>
          {Object.entries(TIPO_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch("");
              setFilterStatus("");
              setFilterTipo("");
            }}
            className="text-muted-foreground"
          >
            Limpar filtros
          </Button>
        )}
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground">Carregando…</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-muted-foreground/60" />
          <p className="mt-3 text-sm text-muted-foreground">
            {items.length === 0
              ? "Nenhum contrato cadastrado ainda."
              : "Nenhum contrato para os filtros selecionados."}
          </p>
          {items.length === 0 && !bloqueioCriacao.bloqueado && (
            <Link to="/app/contratos/novo" className="mt-4 inline-block">
              <Button size="sm">Criar primeiro contrato</Button>
            </Link>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto glass-fosco rounded-3xl border border-white/40">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-left">Número</th>
                <th className="px-4 py-3 text-left">Tipo</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Valor</th>
                <th className="px-4 py-3 text-left">Início</th>
                <th className="px-4 py-3 text-left">Assinatura</th>
                <th className="px-4 py-3 text-left">Checklist</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const assInfo =
                  ASSINATURA_INFO[c.assinatura_status ?? "rascunho"] ?? ASSINATURA_INFO.rascunho;
                return (
                  <tr
                    key={c.id}
                    className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                  >
                    <td className="px-4 py-3 font-medium">{c.numero ?? `#${c.id.slice(0, 8)}`}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {TIPO_LABEL[c.tipo] ?? c.tipo}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[c.status] ?? "secondary"}>
                        {STATUS_LABEL[c.status] ?? c.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatBRL(c.valor)}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {c.data_inicio
                        ? new Date(c.data_inicio + "T00:00:00").toLocaleDateString("pt-BR")
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <ChecklistSelo situacao={situacao.get(c.id)} />
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-medium ${assInfo.className}`}
                      >
                        {assInfo.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to="/app/contratos/$id" params={{ id: c.id }}>
                        <Button variant="ghost" size="icon">
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </Link>
                      <Button variant="ghost" size="icon" onClick={() => remove(c.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog />
    </div>
  );
}

function ChecklistSelo({ situacao }: { situacao?: SituacaoChecklist }) {
  if (!situacao) return <span className="text-xs text-muted-foreground">—</span>;
  if (situacao.semChecklist) {
    return (
      <span className="inline-block rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
        sem checklist
      </span>
    );
  }
  if (situacao.pendentesObrigatorios > 0) {
    return (
      <span className="inline-block rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
        {situacao.pendentesObrigatorios} pendente(s)
      </span>
    );
  }
  if (situacao.etapasSemDocumento.length > 0) {
    return (
      <span className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
        etapa sem docs
      </span>
    );
  }
  return (
    <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
      em dia
    </span>
  );
}
