import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Plug, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { can } from "@/lib/permissions";
import { actionGuard } from "@/lib/routeGuard";
import {
  obterConfigCredito,
  salvarConfigCredito,
  salvarCreditoInput,
  testarConexaoCredito,
  type CreditoConfigView,
} from "@/lib/credito.functions";
import {
  PROVEDORES_CREDITO,
  PROVEDOR_CREDITO_NOME,
  type ProvedorCredito,
} from "@/integrations/credito/types";
import type { AmbienteCredito } from "@/integrations/credito/types";

export const Route = createFileRoute("/app/configuracoes/integracoes/credito")({
  beforeLoad: actionGuard("ajustes", "config"),
  head: () => ({ meta: [{ title: "Consulta de crédito — imob365" }] }),
  component: CreditoSettingsPage,
});

type FormState = {
  provedor: ProvedorCredito;
  ambiente: AmbienteCredito;
  apiKey: string;
  nomeExibicao: string;
  ativo: boolean;
};

const FORM_PADRAO: FormState = {
  provedor: "simulacao",
  ambiente: "sandbox",
  apiKey: "",
  nomeExibicao: PROVEDOR_CREDITO_NOME.simulacao,
  ativo: false,
};

function paraFormulario(view: CreditoConfigView): FormState {
  return {
    provedor: view.provedor,
    ambiente: view.ambiente,
    apiKey: "",
    nomeExibicao: view.nomeExibicao,
    ativo: view.ativo,
  };
}

// Provedores que exigem chave de API.
const PRECISA_CHAVE = (p: ProvedorCredito) => p !== "simulacao";

type TesteResultado = { conectado: boolean; mensagem: string };

function CreditoSettingsPage() {
  const { roles } = useAuth();
  const podeGerenciar = can(roles, "ajustes", "config");

  const fetchConfig = useServerFn(obterConfigCredito);
  const salvarFn = useServerFn(salvarConfigCredito);
  const testarFn = useServerFn(testarConexaoCredito);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["credito-config"],
    queryFn: () => fetchConfig(),
    enabled: podeGerenciar,
  });

  const [form, setForm] = useState<FormState>(FORM_PADRAO);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [teste, setTeste] = useState<TesteResultado | null>(null);

  useEffect(() => {
    if (data) setForm(paraFormulario(data));
  }, [data]);

  if (!podeGerenciar) {
    return <div className="p-8 text-sm text-muted-foreground">Apenas administradores.</div>;
  }

  const temChaveSalva = !!data?.apiKeyMascarada;
  const trocandoChave = form.apiKey.trim().length > 0;
  const precisaChave = PRECISA_CHAVE(form.provedor);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function escolherProvedor(p: ProvedorCredito) {
    setForm((f) => ({
      ...f,
      provedor: p,
      nomeExibicao: PROVEDOR_CREDITO_NOME[p],
    }));
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const parsed = salvarCreditoInput.safeParse({
      provedor: form.provedor,
      ambiente: form.ambiente,
      apiKey: form.apiKey.trim(),
      nomeExibicao: form.nomeExibicao,
      ativo: form.ativo,
    });
    if (!parsed.success) {
      return toast.error(parsed.error.issues[0]?.message ?? "Verifique os campos");
    }
    setSaving(true);
    try {
      await salvarFn({ data: parsed.data });
      toast.success("Configuração de crédito salva");
      setTeste(null);
      refetch();
    } catch (err: any) {
      toast.error(err?.message ?? "Não foi possível salvar a configuração");
    } finally {
      setSaving(false);
    }
  }

  async function testar() {
    setTesting(true);
    setTeste(null);
    try {
      setTeste(await testarFn());
    } catch (err: any) {
      setTeste({ conectado: false, mensagem: err?.message ?? "Falha ao testar a conexão" });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="p-8">
      <Link
        to="/app/configuracoes/integracoes"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Integrações
      </Link>

      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight">Consulta de crédito</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Escolha quem analisa o crédito dos locatários. Enquanto nenhum provedor real estiver
          ativo, as análises são apenas uma simulação derivada do CPF, sem consulta a bureau.
        </p>
      </header>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Carregando…</div>
      ) : (
        <form onSubmit={salvar} className="max-w-2xl space-y-6">
          <section className="space-y-5 rounded-xl border border-border bg-card p-6">
            <h2 className="text-base font-semibold">Provedor</h2>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="credito-provedor">Provedor de crédito</Label>
                <Select
                  value={form.provedor}
                  onValueChange={(v) => escolherProvedor(v as ProvedorCredito)}
                >
                  <SelectTrigger id="credito-provedor">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVEDORES_CREDITO.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PROVEDOR_CREDITO_NOME[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="credito-nome">Nome de exibição</Label>
                <Input
                  id="credito-nome"
                  value={form.nomeExibicao}
                  maxLength={80}
                  onChange={(e) => set("nomeExibicao", e.target.value)}
                />
              </div>
            </div>

            {form.provedor === "asaas_serasa" && (
              <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                Requer conta Asaas liberada para Consultas Serasa via API (pedido ao gerente de
                contas Asaas). Cada consulta é emitida na sua conta: o relatório PDF chega ao e-mail
                cadastrado no Asaas e a API não retorna score estruturado.
              </p>
            )}

            {(form.provedor === "locacheck" || form.provedor === "outro") && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                Provedor não implementado nesta versão: a integração ainda não foi confirmada com o
                fornecedor. Salvar a configuração não faz consultas.
              </p>
            )}

            {precisaChave && (
              <>
                {form.provedor === "asaas_serasa" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="credito-ambiente">Ambiente</Label>
                    <Select
                      value={form.ambiente}
                      onValueChange={(v) => set("ambiente", v as AmbienteCredito)}
                    >
                      <SelectTrigger id="credito-ambiente">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sandbox">Sandbox (testes)</SelectItem>
                        <SelectItem value="producao">Produção</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Use a chave do mesmo ambiente. Chaves de sandbox não funcionam em produção.
                    </p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="credito-chave">Chave de API</Label>
                  <Input
                    id="credito-chave"
                    type="password"
                    autoComplete="new-password"
                    spellCheck={false}
                    placeholder={
                      temChaveSalva ? (data?.apiKeyMascarada ?? "") : "Cole a chave de API"
                    }
                    value={form.apiKey}
                    onChange={(e) => set("apiKey", e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {temChaveSalva
                      ? `Chave salva: ${data?.apiKeyMascarada}. Deixe em branco para mantê-la; digite uma nova para substituí-la.`
                      : "Nenhuma chave salva ainda. Obrigatória para ativar este provedor."}
                  </p>
                </div>
              </>
            )}
          </section>

          <section className="rounded-xl border border-border bg-card p-6">
            <div className="flex items-center justify-between rounded-lg border border-input bg-background px-4 py-3">
              <div>
                <Label htmlFor="credito-ativo" className="text-sm">
                  Provedor ativo
                </Label>
                <p className="text-xs text-muted-foreground">
                  Desativado, as consultas usam a simulação. Provedores reais exigem chave salva.
                </p>
              </div>
              <Switch
                id="credito-ativo"
                checked={form.ativo}
                onCheckedChange={(v) => set("ativo", v)}
              />
            </div>
          </section>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving}>
                {saving ? "Salvando…" : "Salvar configuração"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={testar}
                disabled={testing || (precisaChave && (!temChaveSalva || trocandoChave))}
              >
                <Plug className="mr-2 h-4 w-4" />
                {testing ? "Testando…" : "Testar conexão"}
              </Button>
            </div>
            {precisaChave && trocandoChave && (
              <p className="text-xs text-muted-foreground">
                Salve a nova chave antes de testar a conexão.
              </p>
            )}

            {teste && (
              <div
                role="status"
                className={
                  teste.conectado
                    ? "flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm"
                    : "flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm"
                }
              >
                {teste.conectado ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                )}
                <span>{teste.mensagem}</span>
              </div>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
