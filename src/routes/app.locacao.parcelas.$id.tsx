import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Copy, ExternalLink, FileText, RefreshCw, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { moduleGuard } from "@/lib/routeGuard";
import { formatBRL } from "@/lib/format";
import {
  gerarBoletosLocacao,
  consultarCobrancasLocacao,
  obterStatusAsaasLocacao,
  MENSAGEM_ASAAS_NAO_CONFIGURADO,
} from "@/lib/cobranca-locacao.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export const Route = createFileRoute("/app/locacao/parcelas/$id")({
  beforeLoad: moduleGuard("financeiro"),
  head: () => ({ meta: [{ title: "Parcelas do contrato — imob365" }] }),
  component: ParcelasLocacao,
});

type ParcelaRow = {
  id: string;
  numero: number;
  tipo: string;
  data_vencimento: string;
  valor: number;
  status: string;
  data_pagamento: string | null;
  asaas_payment_id: string | null;
  boleto_url: string | null;
  linha_digitavel: string | null;
  pix_copia_cola: string | null;
  pix_qrcode_url: string | null;
  cobranca_status: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente",
  pago: "Paga",
  atrasado: "Atrasada",
  cancelado: "Cancelada",
};
const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  pago: "default",
  pendente: "outline",
  atrasado: "destructive",
  cancelado: "secondary",
};

const COBRANCA_LABEL: Record<string, string> = {
  gerada: "Gerada",
  pendente: "Aguardando pagamento",
  recebida: "Recebida",
  vencida: "Vencida",
};

function formatData(iso: string | null) {
  if (!iso) return "—";
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

async function copiar(texto: string, rotulo: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(`${rotulo} copiado`);
  } catch {
    toast.error("Não foi possível copiar. Selecione e copie manualmente.");
  }
}

function ParcelasLocacao() {
  const { id: contratoId } = Route.useParams();
  const { tenantId } = useAuth();
  const gerar = useServerFn(gerarBoletosLocacao);
  const consultar = useServerFn(consultarCobrancasLocacao);
  const statusIntegracao = useServerFn(obterStatusAsaasLocacao);

  const [contrato, setContrato] = useState<{
    numero: string | null;
    imovel: { titulo: string | null } | null;
  } | null>(null);
  const [locatario, setLocatario] = useState<string | null>(null);
  const [parcelas, setParcelas] = useState<ParcelaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [gerando, setGerando] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [integracaoOk, setIntegracaoOk] = useState<boolean | null>(null);
  const [erroIntegracao, setErroIntegracao] = useState(false);

  async function load() {
    setLoading(true);
    if (!tenantId) {
      setLoading(false);
      return;
    }
    // Colunas de cobrança ainda não estão no schema gerado (migration pendente).
    const db = supabase as any;
    const [{ data: c }, { data: partes }, { data: ps, error }] = await Promise.all([
      supabase
        .from("contratos")
        .select("numero,imovel:imoveis(titulo)")
        .eq("id", contratoId)
        .eq("tenant_id", tenantId)
        .maybeSingle(),
      supabase
        .from("contrato_partes")
        .select("nome")
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId)
        .eq("papel", "locatario")
        .limit(1),
      db
        .from("contrato_parcelas")
        .select(
          "id,numero,tipo,data_vencimento,valor,status,data_pagamento,asaas_payment_id,boleto_url,linha_digitavel,pix_copia_cola,pix_qrcode_url,cobranca_status",
        )
        .eq("contrato_id", contratoId)
        .eq("tenant_id", tenantId)
        .order("numero", { ascending: true }),
    ]);
    if (error) toast.error(error.message);
    setContrato((c as any) ?? null);
    setLocatario(partes?.[0]?.nome ?? null);
    setParcelas((ps ?? []) as ParcelaRow[]);
    setSelecionadas(new Set());
    setLoading(false);
  }

  useEffect(() => {
    if (tenantId) load();
  }, [tenantId, contratoId]);

  useEffect(() => {
    statusIntegracao()
      .then((r) => setIntegracaoOk(r.configurada))
      .catch(() => setIntegracaoOk(false));
  }, []);

  // Só parcelas em aberto e ainda sem cobrança podem receber boleto.
  const elegiveis = useMemo(
    () =>
      parcelas.filter(
        (p) => (p.status === "pendente" || p.status === "atrasado") && !p.asaas_payment_id,
      ),
    [parcelas],
  );

  function alternar(parcelaId: string, marcado: boolean) {
    setSelecionadas((prev) => {
      const next = new Set(prev);
      if (marcado) next.add(parcelaId);
      else next.delete(parcelaId);
      return next;
    });
  }

  function alternarTodas(marcado: boolean) {
    setSelecionadas(marcado ? new Set(elegiveis.map((p) => p.id)) : new Set());
  }

  async function gerarBoletos() {
    const parcelaIds = [...selecionadas];
    if (parcelaIds.length === 0) return toast.error("Selecione ao menos uma parcela");
    setGerando(true);
    try {
      const r = await gerar({ data: { parcelaIds } });
      if (r.geradas > 0) toast.success(`${r.geradas} boleto(s) gerado(s)`);
      if (r.ignoradas > 0)
        toast.info(`${r.ignoradas} parcela(s) ignorada(s) (já paga(s) ou com cobrança)`);
      if (r.erros.length > 0) {
        toast.error(
          `${r.erros.length} parcela(s) com erro: ` +
            r.erros.map((e) => `#${e.numero} – ${e.mensagem}`).join(" | "),
        );
      }
      setErroIntegracao(false);
      await load();
    } catch (e: any) {
      const mensagem = e?.message ?? "Não foi possível gerar os boletos";
      if (mensagem === MENSAGEM_ASAAS_NAO_CONFIGURADO) setErroIntegracao(true);
      else toast.error(mensagem);
    } finally {
      setGerando(false);
    }
  }

  async function atualizarStatus() {
    setAtualizando(true);
    try {
      const r = await consultar({ data: { contratoId } });
      toast.success(`${r.atualizadas} cobrança(s) atualizada(s)`);
      if (r.erros > 0) toast.error(`${r.erros} cobrança(s) não puderam ser consultadas`);
      await load();
    } catch (e: any) {
      const mensagem = e?.message ?? "Não foi possível atualizar o status";
      if (mensagem === MENSAGEM_ASAAS_NAO_CONFIGURADO) setErroIntegracao(true);
      else toast.error(mensagem);
    } finally {
      setAtualizando(false);
    }
  }

  const mostrarAvisoIntegracao = erroIntegracao || integracaoOk === false;

  return (
    <div className="p-8">
      <Link
        to="/app/locacao"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Voltar
      </Link>

      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Parcelas do contrato</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Contrato {contrato?.numero ?? "—"}
            {contrato?.imovel?.titulo ? ` · ${contrato.imovel.titulo}` : ""}
            {locatario ? ` · Locatário: ${locatario}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link
              to="/app/locacao/comprovante/$contratoId"
              params={{ contratoId }}
              search={{ ano: new Date().getFullYear() }}
            >
              <FileText className="mr-2 h-4 w-4" />
              Comprovante anual
            </Link>
          </Button>
          <Button variant="outline" onClick={atualizarStatus} disabled={atualizando || gerando}>
            <RefreshCw className={`mr-2 h-4 w-4 ${atualizando ? "animate-spin" : ""}`} />
            Atualizar status
          </Button>
          <Button onClick={gerarBoletos} disabled={gerando || selecionadas.size === 0}>
            <FileText className="mr-2 h-4 w-4" />
            Gerar boletos (Asaas)
            {selecionadas.size > 0 ? ` (${selecionadas.size})` : ""}
          </Button>
        </div>
      </header>

      {mostrarAvisoIntegracao && (
        <Alert className="mb-6">
          <Settings className="h-4 w-4" />
          <AlertTitle>Integração com o Asaas não configurada</AlertTitle>
          <AlertDescription>
            Para gerar boletos e PIX, configure a chave de API e ative a integração em{" "}
            <Link to="/app/configuracoes/integracoes/asaas" className="font-medium underline">
              Configurações &gt; Integrações &gt; Asaas
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando parcelas…</p>
      ) : parcelas.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Este contrato não possui parcelas cadastradas.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="w-10 px-3 py-2">
                  <Checkbox
                    aria-label="Selecionar todas as parcelas elegíveis"
                    checked={elegiveis.length > 0 && selecionadas.size === elegiveis.length}
                    onCheckedChange={(v) => alternarTodas(v === true)}
                    disabled={elegiveis.length === 0}
                  />
                </th>
                <th className="px-3 py-2">Nº</th>
                <th className="px-3 py-2">Vencimento</th>
                <th className="px-3 py-2 text-right">Valor</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Cobrança</th>
                <th className="px-3 py-2">Ações</th>
              </tr>
            </thead>
            <tbody>
              {parcelas.map((p) => {
                const elegivel = elegiveis.some((e) => e.id === p.id);
                return (
                  <tr key={p.id} className="border-t align-top">
                    <td className="px-3 py-2">
                      <Checkbox
                        aria-label={`Selecionar parcela ${p.numero}`}
                        checked={selecionadas.has(p.id)}
                        onCheckedChange={(v) => alternar(p.id, v === true)}
                        disabled={!elegivel}
                      />
                    </td>
                    <td className="px-3 py-2">{p.numero}</td>
                    <td className="px-3 py-2">{formatData(p.data_vencimento)}</td>
                    <td className="px-3 py-2 text-right">{formatBRL(Number(p.valor) || 0)}</td>
                    <td className="px-3 py-2">
                      <Badge variant={STATUS_VARIANT[p.status] ?? "outline"}>
                        {STATUS_LABEL[p.status] ?? p.status}
                      </Badge>
                      {p.data_pagamento && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          Pago em {formatData(p.data_pagamento)}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {p.asaas_payment_id ? (
                        <Badge variant="secondary">
                          {COBRANCA_LABEL[p.cobranca_status ?? ""] ?? p.cobranca_status ?? "Gerada"}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">Sem cobrança</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col items-start gap-1">
                        {p.boleto_url && (
                          <a
                            href={p.boleto_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Boleto
                          </a>
                        )}
                        {p.linha_digitavel && (
                          <button
                            type="button"
                            onClick={() => copiar(p.linha_digitavel!, "Linha digitável")}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <Copy className="h-3.5 w-3.5" /> Linha digitável
                          </button>
                        )}
                        {p.pix_copia_cola && (
                          <button
                            type="button"
                            onClick={() => copiar(p.pix_copia_cola!, "Código PIX")}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <Copy className="h-3.5 w-3.5" /> Copiar PIX
                          </button>
                        )}
                        {p.pix_qrcode_url && (
                          <img
                            loading="lazy"
                            decoding="async"
                            src={p.pix_qrcode_url}
                            alt={`QR Code PIX da parcela ${p.numero}`}
                            className="mt-1 h-24 w-24 rounded border bg-white p-1"
                          />
                        )}
                        {p.status === "pago" && (
                          <Link
                            to="/app/locacao/recibo/$parcelaId"
                            params={{ parcelaId: p.id }}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" /> Recibo
                          </Link>
                        )}
                        {!p.asaas_payment_id && p.status !== "pago" && (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
