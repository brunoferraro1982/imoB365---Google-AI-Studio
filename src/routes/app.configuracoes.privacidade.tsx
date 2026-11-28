import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { exportarDadosTenant } from "@/lib/exportacaoTenant.functions";
import { toast } from "sonner";
import { Download, Trash2, ShieldCheck, Building2 } from "lucide-react";

export const Route = createFileRoute("/app/configuracoes/privacidade")({
  component: PrivacidadePage,
});

function PrivacidadePage() {
  const { user, isAdmin } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [exportingTenant, setExportingTenant] = useState(false);
  const [confirmTenantOpen, setConfirmTenantOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const exportarTenant = useServerFn(exportarDadosTenant);

  async function exportarImobiliaria() {
    setExportingTenant(true);
    try {
      const res = await exportarTenant();
      const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.nomeArquivo;
      a.click();
      URL.revokeObjectURL(url);
      setConfirmTenantOpen(false);
      toast.success(`Exportação concluída (${res.linhas} registros)`);
      for (const aviso of res.avisos) toast.warning(aviso);
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao exportar os dados da imobiliária");
    } finally {
      setExportingTenant(false);
    }
  }

  async function exportar() {
    if (!user) return;
    setExporting(true);
    try {
      // Somente dados do próprio titular: leads atribuídos ao usuário, suas interações e mensagens.
      const consultas: Array<[string, any]> = [
        ["profiles", (supabase as any).from("profiles").select("*").eq("id", user.id)],
        ["leads", (supabase as any).from("leads").select("*").eq("corretor_id", user.id)],
        [
          "lead_interacoes",
          (supabase as any).from("lead_interacoes").select("*").eq("user_id", user.id),
        ],
        [
          "lead_mensagens",
          (supabase as any).from("lead_mensagens").select("*").eq("autor_user_id", user.id),
        ],
        [
          "notifications",
          (supabase as any).from("notifications").select("*").eq("user_id", user.id),
        ],
        [
          "notification_prefs",
          (supabase as any).from("notification_prefs").select("*").eq("user_id", user.id),
        ],
      ];
      const dump: Record<string, unknown> = {
        exported_at: new Date().toISOString(),
        user_id: user.id,
        email: user.email,
      };
      for (const [t, q] of consultas) {
        const { data, error } = await q;
        if (error) throw new Error(`Falha ao ler ${t}: ${error.message}`);
        dump[t] = data ?? [];
      }
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `meus-dados-${user.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Exportação concluída");
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao exportar");
    } finally {
      setExporting(false);
    }
  }

  async function excluir() {
    if (!user || confirm !== "EXCLUIR") return;
    setDeleting(true);
    try {
      // Anonimiza dados pessoais nas tabelas com RLS do próprio usuário
      await (supabase as any)
        .from("profiles")
        .update({ nome: "Usuário removido", telefone: null, avatar_url: null })
        .eq("id", user.id);
      await (supabase as any).from("notifications").delete().eq("user_id", user.id);
      await supabase.auth.signOut();
      toast.success("Conta encerrada. Solicite a exclusão completa pelo suporte.");
      window.location.href = "/";
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao excluir");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-8 max-w-3xl">
      <section className="rounded-xl border bg-card p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-primary mt-0.5" />
          <div>
            <h2 className="text-lg font-semibold">Direitos do titular (LGPD)</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Você pode exportar uma cópia dos seus dados pessoais ou solicitar a exclusão da sua
              conta a qualquer momento, conforme a Lei Geral de Proteção de Dados.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card p-6">
        <h3 className="font-semibold">Exportar meus dados</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Baixe um arquivo JSON com seu perfil, leads, mensagens, notificações e interações.
        </p>
        <Button className="mt-4" onClick={exportar} disabled={exporting}>
          <Download className="mr-2 h-4 w-4" /> {exporting ? "Exportando…" : "Exportar JSON"}
        </Button>
      </section>

      {isAdmin && (
        <section className="rounded-xl border bg-card p-6">
          <div className="flex items-start gap-3">
            <Building2 className="h-5 w-5 text-primary mt-0.5" />
            <div>
              <h3 className="font-semibold">Exportar dados da imobiliária</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Baixe um ZIP com um CSV por tabela (imóveis, leads, contratos, financeiro, locação e
                empreendimentos) e um manifesto. Credenciais e chaves de integração não são
                incluídas.
              </p>
            </div>
          </div>
          <AlertDialog open={confirmTenantOpen} onOpenChange={setConfirmTenantOpen}>
            <AlertDialogTrigger asChild>
              <Button className="mt-4" variant="outline">
                <Download className="mr-2 h-4 w-4" /> Exportar todos os dados da imobiliária
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirmar exportação?</AlertDialogTitle>
                <AlertDialogDescription>
                  O arquivo contém dados pessoais de clientes e leads. Guarde-o em local seguro e
                  não o compartilhe por canais não controlados. Cada exportação fica registrada no
                  histórico da imobiliária.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={exportingTenant}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  disabled={exportingTenant}
                  onClick={(e) => {
                    e.preventDefault();
                    void exportarImobiliaria();
                  }}
                >
                  {exportingTenant ? "Gerando arquivo…" : "Gerar exportação"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </section>
      )}

      <section className="rounded-xl border bg-card p-6">
        <h3 className="font-semibold text-destructive">Encerrar conta</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Esta ação anonimiza seu perfil e desconecta sua sessão. Para exclusão definitiva dos
          registros, fale com o suporte.
        </p>
        <div className="mt-4 flex items-center gap-2">
          <Input
            placeholder="Digite EXCLUIR para confirmar"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="max-w-xs"
          />
          <Button
            variant="destructive"
            onClick={excluir}
            disabled={confirm !== "EXCLUIR" || deleting}
          >
            <Trash2 className="mr-2 h-4 w-4" /> {deleting ? "Encerrando…" : "Encerrar conta"}
          </Button>
        </div>
      </section>
    </div>
  );
}
