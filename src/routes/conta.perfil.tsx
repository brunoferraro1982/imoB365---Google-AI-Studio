import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { User as UserIcon, Save, Upload } from "lucide-react";
import { ContaCabecalho } from "@/components/conta/ContaVisual";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAnunciante } from "@/hooks/useAnunciante";
import { uploadTenantBrandingImage } from "@/lib/tenantBranding";
import { useConfirm } from "@/hooks/useConfirm";
import { mensagemErroVinculo } from "@/lib/authErrors";
import { useIntencaoCliente } from "@/hooks/useIntencaoCliente";
import { IntencaoClienteField } from "@/components/auth/IntencaoClienteField";
import type { IntencaoCliente } from "@/lib/clienteIntencao";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/conta/perfil")({
  head: () => ({ meta: [{ title: "Meu perfil — imob365" }] }),
  component: PerfilPage,
});

function PerfilPage() {
  const { user, profile, tenantId, loading } = useAuth();
  const { confirmDialog, ConfirmDialog } = useConfirm();
  const temGoogle = !!user?.identities?.some((i) => i.provider === "google");
  const isCorretor = profile?.tipo_usuario === "corretor";
  // Bloco PF (telefone/PIX do anunciante): vale para quem tem anúncio, não só o tipo do perfil.
  const { anunciante: isProprietario } = useAnunciante();
  const [nome, setNome] = useState("");
  const [saving, setSaving] = useState(false);
  const [fotoUrl, setFotoUrl] = useState("");
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const [perfilPf, setPerfilPf] = useState<{
    telefone: string | null;
    chave_pix: string | null;
  } | null>(null);
  const [telefonePf, setTelefonePf] = useState("");
  const [chavePix, setChavePix] = useState("");
  const [savingPf, setSavingPf] = useState(false);
  const { intencao, setIntencao, carregando: carregandoIntencao } = useIntencaoCliente();
  const [savingIntencao, setSavingIntencao] = useState(false);
  // Clientes (e proprietários) veem a pergunta; corretor e imobiliária, não.
  const mostrarIntencao =
    !!profile && profile.tipo_usuario !== "corretor" && profile.tipo_usuario !== "imobiliaria";

  useEffect(() => {
    setNome(profile?.nome ?? "");
  }, [profile?.nome]);

  // Perfil PF do proprietário (CPF nunca sai da base: a RPC só diz que está cadastrado).
  useEffect(() => {
    if (loading || !isProprietario) return;
    supabase.rpc("proprietario_meu_perfil").then(({ data }: any) => {
      const p = (data ?? null) as { telefone: string | null; chave_pix: string | null } | null;
      setPerfilPf(p);
      setTelefonePf(p?.telefone ?? "");
      setChavePix(p?.chave_pix ?? "");
    });
  }, [loading, isProprietario]);

  async function salvarIntencao(valor: IntencaoCliente) {
    if (!user) return;
    const anterior = intencao;
    setIntencao(valor);
    setSavingIntencao(true);
    const { data, error } = await (supabase.from("profiles") as any)
      .update({ intencao_cliente: valor })
      .eq("id", user.id)
      .select("id");
    setSavingIntencao(false);
    if (error || !data || data.length === 0) {
      setIntencao(anterior);
      return toast.error(
        error?.message ?? "Não foi possível salvar o que você procura. Tente de novo.",
      );
    }
    toast.success("Preferência salva");
  }

  async function salvarPerfilPf(e: FormEvent) {
    e.preventDefault();
    setSavingPf(true);
    const { data, error } = await supabase.rpc("proprietario_atualizar_perfil", {
      p_telefone: telefonePf,
      p_chave_pix: chavePix,
    });
    setSavingPf(false);
    if (error) return toast.error(error.message);
    setPerfilPf(data as { telefone: string | null; chave_pix: string | null });
    toast.success("Dados atualizados");
  }

  useEffect(() => {
    if (!tenantId || !isCorretor) return;
    supabase
      .from("tenants")
      .select("tema")
      .eq("id", tenantId)
      .maybeSingle()
      .then(({ data }) => {
        setFotoUrl((data?.tema as { logo_url?: string } | null)?.logo_url ?? "");
      });
  }, [tenantId, isCorretor]);

  async function uploadFoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !tenantId) return;
    setUploadingFoto(true);
    try {
      const url = await uploadTenantBrandingImage(tenantId, file);
      const { data: tenantRow } = await supabase
        .from("tenants")
        .select("tema")
        .eq("id", tenantId)
        .maybeSingle();
      const tema = { ...((tenantRow?.tema as object) ?? {}), logo_url: url };
      // .select() é necessário aqui: sem ele, um UPDATE bloqueado pela RLS
      // (0 linhas afetadas) retorna error: null do mesmo jeito — a Meta/
      // Postgres não trata "0 linhas alteradas" como erro. Achado real em
      // produção: um corretor autônomo sem role admin via "Foto atualizada"
      // (falso positivo) 3 vezes seguidas, mas tenants.tema nunca mudava.
      const { data: updated, error } = await supabase
        .from("tenants")
        .update({ tema })
        .eq("id", tenantId)
        .select("id");
      if (error) throw error;
      if (!updated || updated.length === 0) {
        throw new Error(
          "Não foi possível salvar — você pode não ter permissão de administrador neste espaço.",
        );
      }
      setFotoUrl(url);
      toast.success("Foto atualizada");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setUploadingFoto(false);
    }
  }

  async function removerFoto() {
    if (!tenantId) return;
    const { data: tenantRow } = await supabase
      .from("tenants")
      .select("tema")
      .eq("id", tenantId)
      .maybeSingle();
    const tema = { ...((tenantRow?.tema as object) ?? {}), logo_url: undefined };
    const { data: updated, error } = await supabase
      .from("tenants")
      .update({ tema })
      .eq("id", tenantId)
      .select("id");
    if (error) return toast.error(error.message);
    if (!updated || updated.length === 0) {
      return toast.error(
        "Não foi possível remover — você pode não ter permissão de administrador neste espaço.",
      );
    }
    setFotoUrl("");
    toast.success("Foto removida");
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (nome.trim().length < 2) return toast.error("Informe seu nome");
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ nome: nome.trim() })
      .eq("id", user.id);
    setSaving(false);
    if (error) return toast.error("Não foi possível salvar: " + error.message);
    toast.success("Perfil atualizado");
  }

  // Vínculo Google só por ação explícita do usuário logado, nunca no login.
  async function vincularGoogle() {
    const ok = await confirmDialog(
      `Você vai vincular a conta Google a este acesso do imob365${user?.email ? ` (${user.email})` : ""}. Depois disso, você poderá entrar também com Google. Confirme somente se a conta Google é sua. Sua senha e seus dados não mudam.`,
      { title: "Vincular conta Google?", confirmLabel: "Vincular Google" },
    );
    if (!ok) return;
    const { error } = await supabase.auth.linkIdentity({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/conta/perfil` },
    });
    if (error) toast.error(mensagemErroVinculo(error));
  }

  async function pedirReset() {
    if (!user?.email) return;
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) return toast.error(error.message);
    toast.success("Enviamos um e-mail para você redefinir a senha");
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <UserIcon className="h-6 w-6 text-primary" />
        <ContaCabecalho icon={UserIcon} tom="neutro" titulo="Meu perfil" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Atualize seus dados pessoais e senha.</p>

      <form onSubmit={salvar} className="mt-8 max-w-lg space-y-4 conta-vidro rounded-2xl p-6">
        <div>
          <Label className="text-xs">Nome</Label>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={200} />
        </div>
        <div>
          <Label className="text-xs">E-mail</Label>
          <Input value={user?.email ?? ""} disabled />
          <p className="mt-1 text-xs text-muted-foreground">
            Para alterar o e-mail, entre em contato com o suporte.
          </p>
        </div>
        <Button type="submit" disabled={saving}>
          <Save className="mr-2 h-4 w-4" />
          {saving ? "Salvando…" : "Salvar alterações"}
        </Button>
      </form>

      {mostrarIntencao && (
        <div className="mt-6 max-w-lg space-y-4 conta-vidro rounded-2xl p-6">
          <div>
            <h2 className="text-sm font-semibold">O que você procura?</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Usamos essa preferência para sugerir imóveis e preencher suas buscas. Você pode mudar
              quando quiser.
            </p>
          </div>
          {carregandoIntencao ? (
            <p className="text-xs text-muted-foreground">Carregando…</p>
          ) : (
            <>
              <IntencaoClienteField
                value={intencao}
                onChange={(v) => void salvarIntencao(v)}
                disabled={savingIntencao}
                name="perfil-intencao"
              />
              <p className="text-xs text-muted-foreground">
                {intencao
                  ? ""
                  : "Você ainda não respondeu. Por enquanto, mostramos imóveis para comprar e para alugar."}
              </p>
            </>
          )}
        </div>
      )}

      {isProprietario && (
        <form
          onSubmit={salvarPerfilPf}
          className="mt-6 max-w-lg space-y-4 conta-vidro rounded-2xl p-6"
        >
          <div>
            <h2 className="text-sm font-semibold">Dados do proprietário</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Usados para contratos e repasses do seu imóvel.
            </p>
          </div>
          <div>
            <Label className="text-xs">CPF</Label>
            <Input
              value={perfilPf ? "Cadastrado (não exibido por segurança)" : "Não cadastrado"}
              disabled
            />
            <p className="mt-1 text-xs text-muted-foreground">
              O CPF é definido no cadastro. Para alterá-lo, fale com a imob365.
            </p>
          </div>
          <div>
            <Label className="text-xs" htmlFor="telefone-pf">
              Telefone
            </Label>
            <Input
              id="telefone-pf"
              value={telefonePf}
              onChange={(e) => setTelefonePf(e.target.value)}
              maxLength={20}
              placeholder="(13) 99999-9999"
            />
          </div>
          <div>
            <Label className="text-xs" htmlFor="chave-pix">
              Chave Pix para repasses
            </Label>
            <Input
              id="chave-pix"
              value={chavePix}
              onChange={(e) => setChavePix(e.target.value)}
              maxLength={77}
              placeholder="CPF, e-mail, telefone ou chave aleatória"
            />
          </div>
          <Button type="submit" disabled={savingPf || !perfilPf}>
            <Save className="mr-2 h-4 w-4" />
            {savingPf ? "Salvando…" : "Salvar dados do proprietário"}
          </Button>
        </form>
      )}

      {isCorretor && (
        <div className="mt-6 max-w-lg conta-vidro rounded-2xl p-6">
          <h2 className="text-sm font-semibold">Sua foto</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Aparece no seu site público e na home do portal.
          </p>
          <div className="mt-4 flex items-center gap-6">
            <div className="flex h-24 w-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/30">
              {fotoUrl ? (
                <img src={fotoUrl} alt="Foto" className="max-h-20 max-w-36 object-contain" />
              ) : (
                <span className="text-xs text-muted-foreground">Sem foto</span>
              )}
            </div>
            <div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm hover:bg-white/40 dark:hover:bg-white/5">
                <Upload className="h-4 w-4" />
                {uploadingFoto ? "Enviando…" : "Enviar foto"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  className="hidden"
                  onChange={uploadFoto}
                />
              </label>
              {fotoUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-2"
                  onClick={removerFoto}
                >
                  Remover
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 max-w-lg conta-vidro rounded-2xl p-6">
        <h2 className="text-sm font-semibold">Senha</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Enviaremos um link de redefinição para seu e-mail.
        </p>
        <Button type="button" variant="outline" className="mt-3" onClick={pedirReset}>
          Redefinir senha
        </Button>
      </div>

      <div className="mt-6 max-w-lg conta-vidro rounded-2xl p-6">
        <h2 className="text-sm font-semibold">Entrar com Google</h2>
        {temGoogle ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Sua conta Google já está vinculada a este acesso.
          </p>
        ) : (
          <>
            <p className="mt-1 text-xs text-muted-foreground">
              Vincule sua conta Google para entrar também com ela. Só faça isso com uma conta Google
              que seja sua.
            </p>
            <Button type="button" variant="outline" className="mt-3" onClick={vincularGoogle}>
              Vincular conta Google
            </Button>
          </>
        )}
      </div>
      <ConfirmDialog />
    </div>
  );
}
