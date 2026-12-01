import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useBloqueioCriacaoContrato } from "@/hooks/useBloqueioCriacaoContrato";
import { AvisoCriacaoContratoBloqueada } from "@/components/contratos/AvisoCriacaoContratoBloqueada";
import { useConfirm } from "@/hooks/useConfirm";
import { moduleGuard } from "@/lib/routeGuard";
import { formatBRL } from "@/lib/format";
import { valorMensalCobrado } from "@/lib/locacaoValores";
import { STATUS_LABEL, STATUS_VARIANT } from "@/lib/contratosLabels";
import {
  FILTROS_ALERTA,
  obterAlertasLocacao,
  type AlertasLocacao,
  type FiltroAlerta,
} from "@/lib/alertasLocacao.functions";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  Archive,
  Ban,
  CalendarClock,
  ChevronDown,
  CircleCheck,
  ClipboardCheck,
  Download,
  FilePen,
  FileText,
  Home,
  Landmark,
  Pencil,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { EncerrarLocacaoDialog } from "@/components/locacao/EncerrarLocacaoDialog";
import { RenovarLocacaoDialog } from "@/components/locacao/RenovarLocacaoDialog";
import type { ContratoLocacao } from "@/components/locacao/tipos";
import { STATUS_ENCERRADOS } from "@/components/locacao/tipos";
import { baixarCsv, montarCsv } from "@/lib/locacaoCsv";
import { fmtDataBR, proximoAniversario } from "@/lib/locacaoDatas";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const Route = createFileRoute("/app/locacao/")({
  // Mesma permissão das sub-rotas de locação (repasses e prestação de contas).
  beforeLoad: moduleGuard("financeiro"),
  // ?filtro= aplica um filtro da listagem (vindo dos cards de alerta). Valor desconhecido é ignorado.
  validateSearch: (raw: Record<string, unknown>): { filtro?: FiltroAlerta } => {
    const valor = raw.filtro;
    return (FILTROS_ALERTA as readonly string[]).includes(valor as string)
      ? { filtro: valor as FiltroAlerta }
      : {};
  },
  component: LocacaoIndex,
});

const ROTULO_FILTRO: Record<FiltroAlerta, string> = {
  atrasadas: "Com recebimento atrasado",
  aReceberMes: "Com recebimento a vencer neste mês",
  reajusteAtrasado: "Com reajuste atrasado",
  reajuste60: "Com reajuste em 60 dias",
  renovacaoVencida: "Com renovação vencida",
  venc60: "Vencendo em 60 dias",
};

const ROTULO_GARANTIA: Record<string, string> = {
  caucao: "Caução",
  fiador: "Fiador",
  seguro_fianca: "Seguro fiança",
  titulo_capitalizacao: "Título de capitalização",
  seguro_incendio: "Seguro incêndio",
};

const LIMITE_RELATIVO = 60;

/** Card de alerta: contagem principal, detalhe e link opcional para a listagem filtrada. */
function CardAlerta({
  titulo,
  valor,
  detalhe,
  icone: Icone,
  destaque,
  link,
}: {
  titulo: string;
  valor: string;
  detalhe: ReactNode;
  icone: LucideIcon;
  destaque?: boolean;
  link?: {
    to: "/app/locacao" | "/app/locacao/repasses" | "/app/locacao/prestacao-contas";
    filtro?: FiltroAlerta;
    rotulo: string;
  };
}) {
  return (
    <div
      className={`flex flex-col rounded-xl border bg-card p-5 ${
        destaque ? "border-destructive/50" : ""
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {titulo}
        </p>
        <Icone
          className={`h-4 w-4 ${destaque ? "text-destructive" : "text-muted-foreground"}`}
          aria-hidden
        />
      </div>
      <p className={`mt-2 text-2xl font-bold ${destaque ? "text-destructive" : ""}`}>{valor}</p>
      <div className="mt-1 text-xs text-muted-foreground">{detalhe}</div>
      {link && (
        <Link
          to={link.to}
          search={link.filtro ? { filtro: link.filtro } : undefined}
          className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
        >
          {link.rotulo}
        </Link>
      )}
    </div>
  );
}

type ContratoRow = {
  id: string;
  numero: string | null;
  valor: number | null;
  status: string;
  data_inicio: string | null;
  data_fim: string | null;
  dia_vencimento: number | null;
  indice_reajuste: string | null;
  taxa_administracao_percentual: number | null;
  valor_iptu: number | null;
  valor_condominio: number | null;
  valor_seguro: number | null;
  encargos_na_cobranca: unknown;
  taxas_adicionais: unknown;
  imovel_id: string | null;
  numero_parcelas: number | null;
  imovel: { titulo: string | null } | null;
};

type LinhaLocacao = ContratoRow & {
  locadores: string;
  locatarios: string;
  /** Vindos de consulta separada: colunas da migração de encerramento (podem não existir ainda). */
  encerrado_em: string | null;
  encerramento_tipo: string | null;
};

/** Campos do contrato que os diálogos de encerramento/renovação precisam. */
function paraContratoLocacao(l: LinhaLocacao): ContratoLocacao {
  return {
    id: l.id,
    numero: l.numero,
    status: l.status,
    imovel_id: l.imovel_id,
    titulo: l.imovel?.titulo ?? null,
    data_fim: l.data_fim,
    numero_parcelas: l.numero_parcelas,
  };
}

function fmtNumeroCsv(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return Number(n).toFixed(2).replace(".", ",");
}

type Vinculos = {
  parcelas: number;
  repasses: number;
  lancamentos: number;
  comissoes: number;
  outros: number;
};

type Bloqueio = Vinculos & { nome: string };

type ResumoLote = {
  total: number;
  atualizadas: number;
  erros: string[];
};

type LoteForm = {
  dia: string;
  indice: string;
  taxa: string;
  renovacao: string;
  status: string;
};

const LOTE_VAZIO: LoteForm = { dia: "", indice: "", taxa: "", renovacao: "", status: "" };

const INDICES_REAJUSTE = ["IPCA", "IGP-M", "INPC"] as const;

// Validação do lote antes de qualquer UPDATE (só campos que o usuário alterou).
const loteSchema = z
  .object({
    dia_vencimento: z
      .number()
      .int("Dia inválido")
      .min(1, "Dia deve ser entre 1 e 31")
      .max(31, "Dia deve ser entre 1 e 31")
      .optional(),
    indice_reajuste: z
      .enum(INDICES_REAJUSTE, { errorMap: () => ({ message: "Índice inválido" }) })
      .optional(),
    taxa_administracao_percentual: z
      .number({ invalid_type_error: "Taxa inválida" })
      .min(0, "Taxa não pode ser negativa")
      .max(100, "Taxa não pode passar de 100%")
      .optional(),
    renovacao_automatica: z.boolean().optional(),
    status: z.enum(["rascunho", "ativo"]).optional(),
  })
  .strict();

type LotePatch = z.infer<typeof loteSchema>;

const ROTULO_CAMPO: Record<keyof LotePatch, string> = {
  dia_vencimento: "dia de vencimento",
  indice_reajuste: "índice de reajuste",
  taxa_administracao_percentual: "taxa de administração",
  renovacao_automatica: "renovação automática",
  status: "status",
};

function fmtValorLote(campo: keyof LotePatch, valor: unknown): string {
  if (campo === "dia_vencimento") return `dia ${valor}`;
  if (campo === "taxa_administracao_percentual") return `${valor}%`;
  if (campo === "renovacao_automatica") return valor ? "sim" : "não";
  if (campo === "status") return STATUS_LABEL[String(valor)] ?? String(valor);
  return String(valor);
}

/** Data local no formato YYYY-MM-DD (comparável como string). */
function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function fmtData(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

// Total mensal = aluguel + só os encargos marcados para entrar na cobrança (mesma regra do Resumo do wizard).
function totalMensal(l: ContratoRow): number {
  return valorMensalCobrado({
    aluguel: l.valor,
    valor_iptu: l.valor_iptu,
    valor_condominio: l.valor_condominio,
    valor_seguro: l.valor_seguro,
    taxas_adicionais: l.taxas_adicionais,
    encargos_na_cobranca: l.encargos_na_cobranca,
  });
}

function plural(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** Status em ícone (coluna compacta); o rótulo completo fica no title/aria-label. */
const ICONE_STATUS: Record<
  "default" | "secondary" | "outline" | "destructive",
  { Icon: LucideIcon; className: string }
> = {
  default: { Icon: CircleCheck, className: "text-primary" },
  secondary: { Icon: FilePen, className: "text-muted-foreground" },
  outline: { Icon: Archive, className: "text-muted-foreground" },
  destructive: { Icon: Ban, className: "text-destructive" },
};

function LocacaoIndex() {
  const { tenantId } = useAuth();
  const bloqueioCriacao = useBloqueioCriacaoContrato(tenantId);
  const { confirmDialog, ConfirmDialog } = useConfirm();
  const [linhas, setLinhas] = useState<LinhaLocacao[]>([]);
  const [osAbertas, setOsAbertas] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState("");
  // Filtro de alerta vem da URL (?filtro=); os checkboxes "Vencendo em 60 dias" e
  // "Com próximo reajuste em 60 dias" usam o mesmo parâmetro.
  const { filtro } = Route.useSearch();
  const navigate = useNavigate();
  const buscarAlertas = useServerFn(obterAlertasLocacao);
  const [alertas, setAlertas] = useState<AlertasLocacao | null>(null);
  const [erroAlertas, setErroAlertas] = useState<string | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [loteAberto, setLoteAberto] = useState(false);
  const [loteForm, setLoteForm] = useState<LoteForm>(LOTE_VAZIO);
  const [resumoLote, setResumoLote] = useState<ResumoLote | null>(null);
  const [bloqueio, setBloqueio] = useState<Bloqueio | null>(null);
  const [encerrarAlvo, setEncerrarAlvo] = useState<ContratoLocacao | null>(null);
  const [renovarAlvo, setRenovarAlvo] = useState<ContratoLocacao | null>(null);

  async function carregarAlertas() {
    try {
      setAlertas(await buscarAlertas());
      setErroAlertas(null);
    } catch (e) {
      setErroAlertas(e instanceof Error ? e.message : "Não foi possível carregar os alertas.");
    }
  }

  async function load() {
    if (!tenantId) return;
    setLoading(true);
    void carregarAlertas();
    const [contratosRes, encerramentoRes, partesRes, osRes] = await Promise.all([
      (supabase as any)
        .from("contratos")
        .select(
          "id,numero,valor,status,data_inicio,data_fim,dia_vencimento,indice_reajuste,taxa_administracao_percentual,valor_iptu,valor_condominio,valor_seguro,encargos_na_cobranca,taxas_adicionais,imovel_id,numero_parcelas,imovel:imoveis(titulo)",
        )
        .eq("tenant_id", tenantId)
        .eq("tipo", "locacao")
        .order("created_at", { ascending: false }),
      // Consulta separada: se a migração de encerramento ainda não foi aplicada,
      // só esta consulta falha e a listagem continua funcionando.
      (supabase as any)
        .from("contratos")
        .select("id,encerrado_em,encerramento_tipo")
        .eq("tenant_id", tenantId)
        .eq("tipo", "locacao"),
      (supabase as any)
        .from("contrato_partes")
        .select("contrato_id,nome,papel")
        .eq("tenant_id", tenantId)
        .in("papel", ["locador", "locatario"]),
      (supabase as any)
        .from("locacao_ordens_servico")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .neq("status", "concluida"),
    ]);

    if (contratosRes.error) toast.error(contratosRes.error.message);
    if (encerramentoRes.error)
      toast.warning(
        `Datas de encerramento indisponíveis (verifique a migração): ${encerramentoRes.error.message}`,
      );
    const encerramento = new Map<
      string,
      { encerrado_em: string | null; encerramento_tipo: string | null }
    >();
    for (const e of (encerramentoRes.data ?? []) as {
      id: string;
      encerrado_em: string | null;
      encerramento_tipo: string | null;
    }[]) {
      encerramento.set(e.id, e);
    }

    const locadores = new Map<string, string[]>();
    const locatarios = new Map<string, string[]>();
    for (const p of (partesRes.data ?? []) as {
      contrato_id: string;
      nome: string;
      papel: string;
    }[]) {
      const alvo = p.papel === "locador" ? locadores : locatarios;
      alvo.set(p.contrato_id, [...(alvo.get(p.contrato_id) ?? []), p.nome]);
    }

    const rows = (contratosRes.data ?? []) as ContratoRow[];
    setLinhas(
      rows.map((c) => ({
        ...c,
        locadores: (locadores.get(c.id) ?? []).join(", "),
        locatarios: (locatarios.get(c.id) ?? []).join(", "),
        encerrado_em: encerramento.get(c.id)?.encerrado_em ?? null,
        encerramento_tipo: encerramento.get(c.id)?.encerramento_tipo ?? null,
      })),
    );
    // Mantém apenas seleções que ainda existem na listagem.
    const ids = new Set(rows.map((r) => r.id));
    setSelecionados((prev) => new Set([...prev].filter((id) => ids.has(id))));
    setOsAbertas(osRes.count ?? 0);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, [tenantId]);

  const hoje = isoLocal(new Date());

  const linhasCalc = useMemo(
    () =>
      linhas.map((l) => ({
        ...l,
        proxReajuste: proximoAniversario(l.data_inicio, hoje),
      })),
    [linhas, hoje],
  );

  // Conjunto de contratos do filtro de alerta, calculado no servidor (mesma regra dos cards).
  const idsDoFiltro = useMemo(
    () => (filtro && alertas ? new Set(alertas.contratosPorFiltro[filtro]) : null),
    [filtro, alertas],
  );

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return linhasCalc.filter((l) => {
      if (filtroStatus && l.status !== filtroStatus) return false;
      if (filtro && !idsDoFiltro?.has(l.id)) return false;
      if (termo) {
        const texto = `${l.numero ?? ""} ${l.imovel?.titulo ?? ""} ${l.locatarios}`.toLowerCase();
        if (!texto.includes(termo)) return false;
      }
      return true;
    });
  }, [linhasCalc, busca, filtroStatus, filtro, idsDoFiltro]);

  const hasFiltros = busca !== "" || filtroStatus !== "" || filtro !== undefined;
  const todasMarcadas = filtradas.length > 0 && filtradas.every((l) => selecionados.has(l.id));
  const qtdSelecionados = selecionados.size;

  function toggleSelecao(id: string) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleTodas() {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (todasMarcadas) filtradas.forEach((l) => next.delete(l.id));
      else filtradas.forEach((l) => next.add(l.id));
      return next;
    });
  }

  /**
   * Tabelas com FK para contratos que bloqueiam a exclusão quando têm registros.
   * contrato_partes não entra: a própria exclusão a remove antes do contrato.
   */
  const TABELAS_VINCULADAS = [
    "contrato_parcelas",
    "locacao_repasses",
    "lancamentos_financeiros",
    "comissoes",
    "locacao_reajustes",
    "locacao_ordens_servico",
    "locacao_garantias",
    "locacao_vistorias",
    "contrato_checklist",
    "contrato_documentos",
    "contrato_etapas",
    "contrato_modelos",
    "contrato_dados_pagamento",
    "cartorio_registros",
    "lead_tarefas",
  ] as const;

  /** Conta os vínculos que impedem a exclusão. Retorna null se alguma consulta falhar. */
  async function contarVinculos(contratoId: string): Promise<Vinculos | null> {
    if (!tenantId) return null;
    const contar = (tabela: string) =>
      (supabase as any)
        .from(tabela)
        .select("id", { count: "exact", head: true })
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId);
    const resultados = await Promise.all(TABELAS_VINCULADAS.map((t) => contar(t)));
    const erro = resultados.find((r) => r.error);
    if (erro) {
      toast.error(`Não foi possível verificar os vínculos da locação: ${erro.error.message}`);
      return null;
    }
    const total = (tabela: string) =>
      resultados[TABELAS_VINCULADAS.indexOf(tabela as (typeof TABELAS_VINCULADAS)[number])].count ??
      0;
    const outros = resultados.reduce((soma, r) => soma + (r.count ?? 0), 0);
    return {
      parcelas: total("contrato_parcelas"),
      repasses: total("locacao_repasses"),
      lancamentos: total("lancamentos_financeiros"),
      comissoes: total("comissoes"),
      outros:
        outros -
        total("contrato_parcelas") -
        total("locacao_repasses") -
        total("lancamentos_financeiros") -
        total("comissoes"),
    };
  }

  async function excluirLocacao(l: LinhaLocacao) {
    if (!tenantId) return;
    const nome = l.numero ?? l.id.slice(0, 8);

    const vinculos = await contarVinculos(l.id);
    if (!vinculos) return;
    const totalVinculos =
      vinculos.parcelas +
      vinculos.repasses +
      vinculos.lancamentos +
      vinculos.comissoes +
      vinculos.outros;
    if (totalVinculos > 0) {
      setBloqueio({ nome, ...vinculos });
      return;
    }

    const imovel = l.imovel?.titulo ? ` (${l.imovel.titulo})` : "";
    const ok = await confirmDialog(
      `Excluir a locação ${nome}${imovel}? Serão apagados o contrato e as partes vinculadas (locador e locatário). Essa ação não pode ser desfeita.`,
      { title: "Excluir locação" },
    );
    if (!ok) return;

    // Ordem: primeiro as partes, depois o contrato. Cada passo é verificado.
    const { error: errPartes } = await (supabase as any)
      .from("contrato_partes")
      .delete()
      .eq("contrato_id", l.id)
      .eq("tenant_id", tenantId);
    if (errPartes) {
      toast.error(`Falha ao apagar as partes: ${errPartes.message}. A locação não foi excluída.`);
      return;
    }

    const { data, error } = await (supabase as any)
      .from("contratos")
      .delete()
      .eq("id", l.id)
      .eq("tenant_id", tenantId)
      .select("id");
    if (error) {
      toast.error(
        `As partes foram apagadas, mas o contrato não pôde ser excluído: ${error.message}. Verifique a locação ${nome}.`,
      );
      load();
      return;
    }
    if (!data || data.length === 0) {
      toast.error(
        `A locação ${nome} não foi excluída (não encontrada ou sem permissão). As partes já foram removidas: verifique.`,
      );
      load();
      return;
    }
    toast.success(`Locação ${nome} excluída`);
    load();
  }

  function montarPatch(): LotePatch | null {
    const raw: Record<string, unknown> = {};
    if (loteForm.dia) raw.dia_vencimento = Number(loteForm.dia);
    if (loteForm.indice) raw.indice_reajuste = loteForm.indice;
    if (loteForm.taxa !== "") raw.taxa_administracao_percentual = Number(loteForm.taxa);
    if (loteForm.renovacao) raw.renovacao_automatica = loteForm.renovacao === "sim";
    if (loteForm.status) raw.status = loteForm.status;

    const parsed = loteSchema.safeParse(raw);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Valores inválidos");
      return null;
    }
    if (Object.keys(parsed.data).length === 0) {
      toast.error("Escolha ao menos um campo para alterar");
      return null;
    }
    return parsed.data;
  }

  async function aplicarLote(patch: LotePatch) {
    if (!tenantId) return;
    const alvo = linhas.filter((l) => selecionados.has(l.id));
    const resumoCampos = (Object.keys(patch) as (keyof LotePatch)[])
      .map((k) => `${ROTULO_CAMPO[k]}: ${fmtValorLote(k, patch[k])}`)
      .join("; ");
    const ok = await confirmDialog(
      `Alterar ${plural(alvo.length, "locação", "locações")}? ${resumoCampos}.`,
      { title: "Confirmar edição em massa", confirmLabel: "Aplicar", variant: "default" },
    );
    if (!ok) return;

    let atualizadas = 0;
    const erros: string[] = [];
    const falhas: string[] = [];
    // Um UPDATE por locação, filtrado por id e tenant; cada resultado é verificado.
    for (const l of alvo) {
      const nome = l.numero ?? l.id.slice(0, 8);
      const { data, error } = await (supabase as any)
        .from("contratos")
        .update(patch)
        .eq("id", l.id)
        .eq("tenant_id", tenantId)
        .select("id");
      if (error) {
        erros.push(`${nome}: ${error.message}`);
        falhas.push(l.id);
      } else if (!data || data.length === 0) {
        erros.push(`${nome}: não atualizada (sem permissão ou não encontrada)`);
        falhas.push(l.id);
      } else {
        atualizadas++;
      }
    }

    setResumoLote({ total: alvo.length, atualizadas, erros });
    // Mantém selecionadas só as que falharam, para nova tentativa.
    setSelecionados(new Set(falhas));
    if (erros.length === 0) toast.success(`${atualizadas} locação(ões) atualizada(s)`);
    else toast.error(`${atualizadas} atualizadas, ${erros.length} com erro`);
    load();
  }

  async function prepararLote() {
    const patch = montarPatch();
    if (!patch) return;
    // Fecha o diálogo antes da confirmação para não empilhar dois modais.
    setLoteAberto(false);
    await aplicarLote(patch);
  }

  /** Exporta as locações visíveis (após filtros) em CSV, gerado no navegador. */
  function exportarCsv() {
    const cabecalho = [
      "Contrato",
      "Imóvel",
      "Locador",
      "Locatário",
      "Aluguel (R$)",
      "Total mensal (R$)",
      "Vencimento (dia)",
      "Status",
      "Vigência",
      "Próximo reajuste",
      "Taxa adm. (%)",
      "Encerrado em",
    ];
    const corpo = filtradas.map((l) => [
      l.numero ?? l.id.slice(0, 8),
      l.imovel?.titulo ?? "",
      l.locadores,
      l.locatarios,
      fmtNumeroCsv(l.valor),
      fmtNumeroCsv(totalMensal(l)),
      l.dia_vencimento ?? "",
      STATUS_LABEL[l.status] ?? l.status,
      `${fmtData(l.data_inicio)} a ${fmtData(l.data_fim)}`,
      l.proxReajuste ? fmtData(l.proxReajuste) : "",
      l.taxa_administracao_percentual === null || l.taxa_administracao_percentual === undefined
        ? ""
        : String(l.taxa_administracao_percentual).replace(".", ","),
      l.encerrado_em ? fmtDataBR(l.encerrado_em) : "",
    ]);
    baixarCsv(`locacoes-${hoje}.csv`, montarCsv(cabecalho, corpo));
    toast.success(`${plural(corpo.length, "locação exportada", "locações exportadas")}`);
  }

  const linkEditar = { to: "/app/locacao/$id/editar" } as const;

  return (
    <div className="w-full min-w-0 space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Home className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Locação / Administração</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={exportarCsv}
            disabled={filtradas.length === 0}
          >
            <Download className="mr-1 h-4 w-4" /> Exportar
          </Button>
          {bloqueioCriacao.bloqueado ? (
            <Button size="sm" disabled title={bloqueioCriacao.motivo ?? undefined}>
              Nova locação
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link to="/app/locacao/novo">Nova locação</Link>
            </Button>
          )}
        </div>
      </header>
      {bloqueioCriacao.motivo && <AvisoCriacaoContratoBloqueada motivo={bloqueioCriacao.motivo} />}

      <section aria-label="Alertas da locação" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Alertas da locação</h2>
          {alertas && (
            <span className="text-xs text-muted-foreground">
              Situação em {fmtData(alertas.hoje)}
            </span>
          )}
        </div>
        {erroAlertas && <p className="text-sm text-destructive">{erroAlertas}</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CardAlerta
            titulo="Recebimentos atrasados"
            icone={AlertTriangle}
            valor={alertas ? `${alertas.recebimentos.atrasadas.quantidade}` : "—"}
            destaque={(alertas?.recebimentos.atrasadas.quantidade ?? 0) > 0}
            detalhe={
              alertas
                ? `${plural(alertas.recebimentos.atrasadas.quantidade, "parcela", "parcelas")} · ${formatBRL(alertas.recebimentos.atrasadas.valor)} em atraso · ${plural(alertas.recebimentos.atrasadas.contratos, "contrato", "contratos")}`
                : "Carregando…"
            }
            link={{ to: "/app/locacao", filtro: "atrasadas", rotulo: "Ver contratos atrasados" }}
          />
          <CardAlerta
            titulo="A receber neste mês"
            icone={Wallet}
            valor={alertas ? `${alertas.recebimentos.aReceberMes.quantidade}` : "—"}
            detalhe={
              alertas
                ? `${plural(alertas.recebimentos.aReceberMes.quantidade, "parcela", "parcelas")} · ${formatBRL(alertas.recebimentos.aReceberMes.valor)} ainda não vencidas`
                : "Carregando…"
            }
            link={{ to: "/app/locacao", filtro: "aReceberMes", rotulo: "Ver contratos do mês" }}
          />
          <CardAlerta
            titulo="Repasses pendentes"
            icone={Landmark}
            valor={alertas ? `${alertas.repasses.pendentes}` : "—"}
            destaque={(alertas?.repasses.atrasados ?? 0) > 0}
            detalhe={
              alertas
                ? `${plural(alertas.repasses.atrasados, "atrasado", "atrasados")} de meses anteriores`
                : "Carregando…"
            }
            link={{ to: "/app/locacao/repasses", rotulo: "Ver repasses" }}
          />
          <CardAlerta
            titulo="Reajustes"
            icone={RefreshCw}
            valor={alertas ? `${alertas.reajustes.atrasados}` : "—"}
            destaque={(alertas?.reajustes.atrasados ?? 0) > 0}
            detalhe={
              alertas
                ? `atrasados · ${alertas.reajustes.em60} com reajuste em até ${LIMITE_RELATIVO} dias`
                : "Carregando…"
            }
            link={{
              to: "/app/locacao",
              filtro: "reajusteAtrasado",
              rotulo: "Ver reajustes atrasados",
            }}
          />
          <CardAlerta
            titulo="Renovações"
            icone={CalendarClock}
            valor={alertas ? `${alertas.renovacoes.vencidas}` : "—"}
            destaque={(alertas?.renovacoes.vencidas ?? 0) > 0}
            detalhe={
              alertas
                ? `vencidas · ${alertas.renovacoes.em60} vencem em até ${LIMITE_RELATIVO} dias`
                : "Carregando…"
            }
            link={{
              to: "/app/locacao",
              filtro: "renovacaoVencida",
              rotulo: "Ver renovações vencidas",
            }}
          />
          <CardAlerta
            titulo="Garantias ativas"
            icone={ShieldCheck}
            valor={alertas ? `${alertas.garantias.ativas}` : "—"}
            detalhe={
              alertas
                ? [
                    Object.entries(alertas.garantias.porTipo)
                      .map(([tipo, qtd]) => `${ROTULO_GARANTIA[tipo] ?? tipo}: ${qtd}`)
                      .join(" · ") || "Nenhuma garantia cadastrada",
                    `${alertas.garantias.vencidas} vencida(s)`,
                  ].join(" · ")
                : "Carregando…"
            }
          />
          <CardAlerta
            titulo="Ordens de serviço abertas"
            icone={Receipt}
            valor={`${osAbertas}`}
            detalhe="Manutenções ainda não concluídas"
            link={{ to: "/app/locacao/prestacao-contas", rotulo: "Ver prestação de contas" }}
          />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Buscar por imóvel, locatário ou número…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
          >
            <option value="">Todos os status</option>
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={filtro === "venc60"}
              onChange={(e) =>
                navigate({
                  to: "/app/locacao",
                  search: e.target.checked ? { filtro: "venc60" } : {},
                })
              }
              className="h-4 w-4"
            />
            Vencendo em 60 dias
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={filtro === "reajuste60"}
              onChange={(e) =>
                navigate({
                  to: "/app/locacao",
                  search: e.target.checked ? { filtro: "reajuste60" } : {},
                })
              }
              className="h-4 w-4"
            />
            Com próximo reajuste em 60 dias
          </label>
          {filtro && (
            <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              {ROTULO_FILTRO[filtro]}
            </span>
          )}
          {hasFiltros && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => {
                setBusca("");
                setFiltroStatus("");
                navigate({ to: "/app/locacao", search: {} });
              }}
            >
              Limpar filtros
            </Button>
          )}
        </div>

        {qtdSelecionados > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 px-4 py-2 text-sm">
            <span className="font-medium">
              {plural(qtdSelecionados, "selecionada", "selecionadas")}
            </span>
            <Button
              size="sm"
              onClick={() => {
                setLoteForm(LOTE_VAZIO);
                setLoteAberto(true);
              }}
            >
              Editar em massa
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelecionados(new Set())}>
              Limpar seleção
            </Button>
          </div>
        )}

        {resumoLote && (
          <Alert>
            <AlertTitle>Edição em massa concluída</AlertTitle>
            <AlertDescription>
              <p>
                {resumoLote.atualizadas} atualizada(s), {resumoLote.erros.length} com erro (de{" "}
                {resumoLote.total}).
              </p>
              {resumoLote.erros.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-xs">
                  {resumoLote.erros.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="mt-2 h-7 px-2"
                onClick={() => setResumoLote(null)}
              >
                Fechar resumo
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {loading ? (
          <p className="text-sm text-muted-foreground">Carregando locações…</p>
        ) : filtradas.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
            <Wallet className="h-8 w-8" />
            {linhas.length === 0
              ? "Nenhum contrato de locação cadastrado."
              : "Nenhuma locação encontrada com os filtros atuais."}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full table-fixed text-xs">
              <thead className="bg-muted/50 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-7 px-1.5 py-1.5">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      aria-label="Selecionar todas"
                      checked={todasMarcadas}
                      onChange={toggleTodas}
                    />
                  </th>
                  <th className="w-[72px] px-1.5 py-1.5">Contrato</th>
                  <th className="px-1.5 py-1.5">Imóvel</th>
                  <th className="w-[120px] px-1.5 py-1.5 xl:w-[150px]">Partes</th>
                  <th className="w-[96px] px-1.5 py-1.5 text-right">Aluguel</th>
                  <th className="w-[96px] px-1.5 py-1.5">Vigência</th>
                  <th className="hidden w-[84px] px-1.5 py-1.5 xl:table-cell">Próx. reajuste</th>
                  <th className="hidden w-[48px] px-1.5 py-1.5 xl:table-cell">Taxa</th>
                  <th className="w-9 px-1 py-1.5">
                    <span className="sr-only">Status</span>
                  </th>
                  <th className="w-[176px] px-1.5 py-1.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((l) => {
                  const nomeContrato = l.numero ?? l.id.slice(0, 8);
                  const statusVariant = STATUS_VARIANT[l.status] ?? "outline";
                  const { Icon: IconeStatus, className: classeIconeStatus } =
                    ICONE_STATUS[statusVariant];
                  const rotuloStatus = `${STATUS_LABEL[l.status] ?? l.status}${
                    l.encerrado_em ? ` (encerrada em ${fmtData(l.encerrado_em)})` : ""
                  }`;
                  return (
                    <tr key={l.id} className="border-t align-middle hover:bg-muted/30">
                      <td className="px-1.5 py-1.5">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          aria-label={`Selecionar locação ${nomeContrato}`}
                          checked={selecionados.has(l.id)}
                          onChange={() => toggleSelecao(l.id)}
                        />
                      </td>
                      <td className="truncate px-1.5 py-1.5 font-medium" title={nomeContrato}>
                        {nomeContrato}
                      </td>
                      <td className="truncate px-1.5 py-1.5" title={l.imovel?.titulo ?? ""}>
                        {l.imovel?.titulo ?? "—"}
                      </td>
                      <td className="px-1.5 py-1.5">
                        <div
                          className="truncate"
                          title={l.locadores ? `Locador: ${l.locadores}` : ""}
                        >
                          {l.locadores || "—"}
                        </div>
                        <div
                          className="truncate text-muted-foreground"
                          title={l.locatarios ? `Locatário: ${l.locatarios}` : ""}
                        >
                          {l.locatarios || "—"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-1.5 py-1.5 text-right">
                        <div>{formatBRL(l.valor)}</div>
                        <div className="text-muted-foreground">
                          {l.dia_vencimento ? `venc. dia ${l.dia_vencimento}` : "venc. —"}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          total {formatBRL(totalMensal(l))}
                        </div>
                      </td>
                      <td className="px-1.5 py-1.5 whitespace-nowrap">
                        <div className="leading-tight">{fmtData(l.data_inicio)}</div>
                        <div className="leading-tight text-muted-foreground">
                          até {fmtData(l.data_fim)}
                        </div>
                        {l.encerrado_em && (
                          <div className="text-[10px] leading-tight text-muted-foreground">
                            encerrada em {fmtData(l.encerrado_em)}
                          </div>
                        )}
                      </td>
                      <td className="hidden px-1.5 py-1.5 whitespace-nowrap xl:table-cell">
                        {l.proxReajuste ? (
                          <>
                            <div className="leading-tight">{fmtData(l.proxReajuste)}</div>
                            {l.indice_reajuste && (
                              <div className="leading-tight text-muted-foreground">
                                {l.indice_reajuste}
                              </div>
                            )}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="hidden px-1.5 py-1.5 whitespace-nowrap xl:table-cell">
                        {fmtPct(l.taxa_administracao_percentual)}
                      </td>
                      <td className="px-1 py-1.5 text-center">
                        <span
                          role="img"
                          aria-label={rotuloStatus}
                          title={rotuloStatus}
                          className="inline-flex"
                        >
                          <IconeStatus className={`h-4 w-4 ${classeIconeStatus}`} />
                        </span>
                      </td>
                      <td className="px-1.5 py-1.5 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs">
                              Ações <ChevronDown className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-64">
                            <DropdownMenuLabel className="text-xs text-muted-foreground">
                              Locação {l.numero ?? l.id.slice(0, 8)}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                              <Link {...linkEditar} params={{ id: l.id }}>
                                <Pencil className="mr-2 h-4 w-4" /> Editar dados da locação
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link to="/app/locacao/parcelas/$id" params={{ id: l.id }}>
                                <Receipt className="mr-2 h-4 w-4" /> Parcelas, cobrança e recibos
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link
                                to="/app/locacao/comprovante/$contratoId"
                                params={{ contratoId: l.id }}
                                search={{ ano: new Date().getFullYear() }}
                              >
                                <FileText className="mr-2 h-4 w-4" /> Comprovante anual de
                                rendimentos
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link to="/app/contratos/$id" params={{ id: l.id }}>
                                <FileText className="mr-2 h-4 w-4" /> Abrir contrato no Jurídico
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link to="/app/locacao/repasses">
                                <Landmark className="mr-2 h-4 w-4" /> Repasses ao proprietário
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link to="/app/locacao/prestacao-contas">
                                <Receipt className="mr-2 h-4 w-4" /> Prestação de contas
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link to="/app/locacao/vistorias/$id" params={{ id: l.id }}>
                                <ClipboardCheck className="mr-2 h-4 w-4" /> Vistorias
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={STATUS_ENCERRADOS.includes(l.status)}
                              onSelect={() => setRenovarAlvo(paraContratoLocacao(l))}
                            >
                              <RefreshCw className="mr-2 h-4 w-4" /> Renovar locação (prazo e
                              reajuste)
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={STATUS_ENCERRADOS.includes(l.status)}
                              onSelect={() => setEncerrarAlvo(paraContratoLocacao(l))}
                            >
                              <XCircle className="mr-2 h-4 w-4" /> Encerrar locação (distrato ou
                              término)
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() => excluirLocacao(l)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Excluir locação
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={loteAberto} onOpenChange={setLoteAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Editar {plural(qtdSelecionados, "locação", "locações")} em massa
            </DialogTitle>
            <DialogDescription>
              Preencha só os campos que deseja alterar. Campos em &quot;Não alterar&quot; ficam como
              estão em cada locação.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-sm font-medium">Dia de vencimento</label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={loteForm.dia}
                onChange={(e) => setLoteForm({ ...loteForm, dia: e.target.value })}
              >
                <option value="">Não alterar</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    Dia {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Índice de reajuste</label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={loteForm.indice}
                onChange={(e) => setLoteForm({ ...loteForm, indice: e.target.value })}
              >
                <option value="">Não alterar</option>
                {INDICES_REAJUSTE.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Taxa de administração (%)</label>
              <Input
                type="number"
                min={0}
                max={100}
                step="0.01"
                placeholder="Não alterar"
                value={loteForm.taxa}
                onChange={(e) => setLoteForm({ ...loteForm, taxa: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Renovação automática</label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={loteForm.renovacao}
                onChange={(e) => setLoteForm({ ...loteForm, renovacao: e.target.value })}
              >
                <option value="">Não alterar</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="text-sm font-medium">Status</label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={loteForm.status}
                onChange={(e) => setLoteForm({ ...loteForm, status: e.target.value })}
              >
                <option value="">Não alterar</option>
                <option value="rascunho">Rascunho</option>
                <option value="ativo">Ativo</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLoteAberto(false)}>
              Cancelar
            </Button>
            <Button onClick={prepararLote}>Revisar e aplicar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={bloqueio !== null} onOpenChange={(v) => !v && setBloqueio(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Não é possível excluir a locação</AlertDialogTitle>
            <AlertDialogDescription>
              {bloqueio && (
                <>
                  A locação {bloqueio.nome} já tem vínculos:{" "}
                  {[
                    bloqueio.parcelas > 0 && plural(bloqueio.parcelas, "parcela", "parcelas"),
                    bloqueio.repasses > 0 && plural(bloqueio.repasses, "repasse", "repasses"),
                    bloqueio.lancamentos > 0 &&
                      plural(
                        bloqueio.lancamentos,
                        "lançamento financeiro",
                        "lançamentos financeiros",
                      ),
                    bloqueio.comissoes > 0 && plural(bloqueio.comissoes, "comissão", "comissões"),
                    bloqueio.outros > 0 &&
                      plural(bloqueio.outros, "outro registro", "outros registros"),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  . Para não perder o histórico financeiro, use &quot;Cancelar&quot; na locação em
                  vez de excluir.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setBloqueio(null)}>Entendi</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <RenovarLocacaoDialog
        open={renovarAlvo !== null}
        onOpenChange={(o) => !o && setRenovarAlvo(null)}
        tenantId={tenantId}
        contrato={renovarAlvo}
        onDone={load}
      />
      <EncerrarLocacaoDialog
        open={encerrarAlvo !== null}
        onOpenChange={(o) => !o && setEncerrarAlvo(null)}
        tenantId={tenantId}
        contrato={encerrarAlvo}
        onDone={load}
      />

      <ConfirmDialog />
    </div>
  );
}
