import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Plus, Building2, Pencil, Copy, Trash2, GitCompare, Wand2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { formatBRL, slugify, FINALIDADE_LABEL, STATUS_LABEL, TIPO_LABEL } from "@/lib/format";
import { useConfirm } from "@/hooks/useConfirm";
import { excluirImovel } from "@/lib/imovelExclusao.functions";
import { usePermission } from "@/hooks/usePermission";

export const Route = createFileRoute("/app/imoveis/")({
  component: ImoveisList,
});

type Imovel = {
  id: string;
  origem: string;
  titulo: string;
  codigo_interno: string | null;
  finalidade: string;
  tipo: string;
  status: string;
  preco: number;
  endereco_cidade: string | null;
  endereco_uf: string | null;
  publicado: boolean;
  updated_at: string;
  tenant_id: string | null;
};

type TenantOpcao = { id: string; nome: string };

// Filtro do super_admin sem tenant: "__pf__" = anúncios de pessoa física (origem='proprietario').
// Esses anúncios ficam no Tenant 0 (imob365), então o filtro por origem é o que os isola.
const FILTRO_TODOS = "todos";
const FILTRO_PF = "__pf__";
// Teto da lista global (super_admin sem tenant) para não baixar o catálogo inteiro.
const LIMITE_LISTA_GLOBAL = 500;

const COLUNAS_IMOVEL =
  "id,origem,titulo,codigo_interno,finalidade,tipo,status,preco,endereco_cidade,endereco_uf,publicado,updated_at,tenant_id";

// Consulta que não responde nunca deixa a tela em "Carregando…": após este tempo vira erro
// com botão "Tentar de novo".
const TEMPO_LIMITE_CONSULTA_MS = 15_000;

function comTempoLimite<T>(consulta: PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("a consulta demorou demais para responder.")),
      TEMPO_LIMITE_CONSULTA_MS,
    );
  });
  return Promise.race([Promise.resolve(consulta), limite]).finally(() => clearTimeout(timer));
}

function ImoveisList() {
  const [items, setItems] = useState<Imovel[]>([]);
  const { tenantId, isSuperAdmin, loading: authLoading } = useAuth();
  // Só admin e super_admin excluem imóvel (matriz RBAC: imobiliario/delete). Servidor e RLS checam de novo.
  // Imóvel de proprietário (origem='proprietario'): excluir só super_admin.
  const podeExcluir = usePermission("imobiliario", "delete");
  const { confirmDialog, ConfirmDialog } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [duplicandoId, setDuplicandoId] = useState<string | null>(null);
  const [tenants, setTenants] = useState<TenantOpcao[]>([]);
  const [filtroTenant, setFiltroTenant] = useState<string>(FILTRO_TODOS);
  const reqRef = useRef(0);

  // Super_admin sem tenant de contexto: lista os imóveis de TODOS os tenants (a RLS
  // `imoveis_super_admin_all` já permite). Com tenant de contexto, segue o escopo do tenant.
  const modoGlobal = !tenantId && isSuperAdmin;

  async function load() {
    if (authLoading) return;
    const reqId = ++reqRef.current;
    setLoading(true);
    setErro(null);

    if (!tenantId && !isSuperAdmin) {
      setItems([]);
      setErro("Sua conta não está vinculada a uma imobiliária. Fale com o administrador.");
      setLoading(false);
      return;
    }

    try {
      let query = supabase
        .from("imoveis")
        .select(COLUNAS_IMOVEL)
        .order("updated_at", { ascending: false });
      if (tenantId) {
        query = query.eq("tenant_id", tenantId);
      } else {
        if (filtroTenant === FILTRO_PF) query = query.eq("origem", "proprietario");
        else if (filtroTenant !== FILTRO_TODOS) query = query.eq("tenant_id", filtroTenant);
        query = query.limit(LIMITE_LISTA_GLOBAL);
      }
      const { data, error } = await comTempoLimite(query);
      if (reqId !== reqRef.current) return;
      if (error) throw new Error(error.message);
      setItems((data as Imovel[]) ?? []);

      if (modoGlobal && tenants.length === 0) {
        // O filtro de tenant é opcional: se falhar, a lista de imóveis segue normal.
        try {
          const { data: lista } = await comTempoLimite(
            supabase.from("tenants").select("id,nome").order("nome"),
          );
          if (reqId === reqRef.current) setTenants((lista as TenantOpcao[]) ?? []);
        } catch (e) {
          console.warn("[imoveis] falha ao carregar lista de tenants:", e);
        }
      }
    } catch (e) {
      if (reqId !== reqRef.current) return;
      setItems([]);
      setErro(
        "Não foi possível carregar os imóveis" +
          (e instanceof Error && e.message ? `: ${e.message}` : "."),
      );
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, tenantId, isSuperAdmin, filtroTenant]);

  function rotuloOrigem(i: Imovel): string {
    if (i.origem === "proprietario") return "Anúncio de pessoa física";
    return tenants.find((t) => t.id === i.tenant_id)?.nome ?? "";
  }

  async function remove(id: string) {
    if (!(await confirmDialog("Excluir este imóvel? Esta ação não pode ser desfeita."))) return;
    // A regra (imóvel com locação vinculada não pode ser excluído) é checada no servidor.
    try {
      await excluirImovel({ data: { imovelId: id } });
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Erro ao excluir imóvel");
    }
    toast.success("Imóvel excluído");
    load();
  }

  // Duplica o imóvel como um novo rascunho (não publicado) no mesmo tenant —
  // reaproveita as fotos originais apontando pro mesmo storage_path (a
  // política de leitura do bucket não restringe por pasta, só por
  // bucket_id, então não é preciso copiar o arquivo em si).
  async function duplicar(id: string) {
    setDuplicandoId(id);
    try {
      const { data: original, error: fetchError } = await supabase
        .from("imoveis")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (fetchError || !original) {
        toast.error(fetchError?.message ?? "Imóvel não encontrado");
        return;
      }
      // Anúncio de proprietário tem dono próprio (proprietario_user_id): copiá-lo criaria
      // um anúncio PF órfão. A duplicação fica restrita a imóveis de tenant.
      if (original.origem === "proprietario" || !original.tenant_id) {
        toast.error("Anúncios de pessoa física não podem ser duplicados.");
        return;
      }

      const {
        id: _id,
        slug: _slug,
        titulo: _titulo,
        codigo_interno: _codigoInterno,
        status: _status,
        publicado: _publicado,
        publicado_em: _publicadoEm,
        destaque: _destaque,
        created_at: _createdAt,
        updated_at: _updatedAt,
        created_by: _createdBy,
        ...resto
      } = original;

      const novoTitulo = `${original.titulo} (cópia)`;
      const novoSlug = `${slugify(novoTitulo)}-${crypto.randomUUID().slice(0, 6)}`;

      const { data: novo, error: insertError } = await supabase
        .from("imoveis")
        .insert({
          ...resto,
          tenant_id: original.tenant_id,
          titulo: novoTitulo,
          slug: novoSlug,
          codigo_interno: null,
          status: "rascunho",
          publicado: false,
          publicado_em: null,
          destaque: false,
        })
        .select("id")
        .single();
      if (insertError || !novo) {
        toast.error(insertError?.message ?? "Erro ao duplicar imóvel");
        return;
      }

      const { data: fotos } = await supabase
        .from("imovel_fotos")
        .select("storage_path,ordem,capa,legenda")
        .eq("imovel_id", id);
      if (fotos && fotos.length > 0) {
        const { error: fotosError } = await supabase.from("imovel_fotos").insert(
          fotos.map((f) => ({
            imovel_id: novo.id,
            tenant_id: original.tenant_id,
            storage_path: f.storage_path,
            ordem: f.ordem,
            capa: f.capa,
            legenda: f.legenda,
          })),
        );
        if (fotosError) {
          toast.error("Imóvel duplicado, mas houve um erro ao copiar as fotos.");
        }
      }

      toast.success("Imóvel duplicado como rascunho — edite e publique quando quiser.");
      load();
    } finally {
      setDuplicandoId(null);
    }
  }

  const filtered = items.filter((i) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      i.titulo.toLowerCase().includes(q) ||
      (i.codigo_interno ?? "").toLowerCase().includes(q) ||
      (i.endereco_cidade ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Imóveis</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {modoGlobal ? "Visão de super administrador" : "Catálogo da sua imobiliária"}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link to="/app/imoveis/comparar">
              <GitCompare className="mr-2 h-4 w-4" /> Comparar
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/app/imoveis/assistente">
              <Wand2 className="mr-2 h-4 w-4" /> Cadastrar com assistente
            </Link>
          </Button>
          <Button asChild>
            <Link to="/app/imoveis/novo">
              <Plus className="mr-2 h-4 w-4" /> Novo imóvel
            </Link>
          </Button>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
        <Input
          placeholder="Buscar por título, código ou cidade…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
        {modoGlobal && (
          <select
            aria-label="Filtrar por tenant"
            value={filtroTenant}
            onChange={(e) => setFiltroTenant(e.target.value)}
            className="h-9 max-w-sm rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value={FILTRO_TODOS}>Todos os tenants</option>
            <option value={FILTRO_PF}>Anúncios de pessoa física</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
        )}
      </div>
      {modoGlobal && (
        <p className="mt-2 text-xs text-muted-foreground">
          Você não tem um tenant de contexto, então vê os imóveis de todos os tenants (até{" "}
          {LIMITE_LISTA_GLOBAL}). Use o filtro para restringir a um tenant.
        </p>
      )}

      <div className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
        {loading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">Carregando…</div>
        ) : erro ? (
          <div className="flex flex-col items-center gap-3 p-16 text-center">
            <p className="text-sm text-destructive">{erro}</p>
            <Button size="sm" variant="outline" onClick={() => load()}>
              Tentar de novo
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-16 text-center">
            <Building2 className="h-10 w-10 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {items.length === 0
                ? "Nenhum imóvel cadastrado ainda."
                : "Nenhum resultado para a busca."}
            </p>
            {items.length === 0 && !modoGlobal && (
              <Button asChild size="sm">
                <Link to="/app/imoveis/novo">Cadastrar primeiro imóvel</Link>
              </Button>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Imóvel</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Finalidade</th>
                <th className="px-4 py-3">Cidade</th>
                <th className="px-4 py-3">Preço</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((i) => (
                <tr key={i.id} className="border-t border-border hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <Link
                      to="/app/imoveis/$id"
                      params={{ id: i.id }}
                      className="font-medium hover:text-primary"
                    >
                      {i.titulo}
                    </Link>
                    {i.codigo_interno && (
                      <div className="text-xs text-muted-foreground">#{i.codigo_interno}</div>
                    )}
                    {modoGlobal && (
                      <div className="text-xs text-muted-foreground">{rotuloOrigem(i)}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {TIPO_LABEL[i.tipo] ?? i.tipo}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {FINALIDADE_LABEL[i.finalidade] ?? i.finalidade}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {i.endereco_cidade
                      ? `${i.endereco_cidade}${i.endereco_uf ? "/" + i.endereco_uf : ""}`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 font-medium">{formatBRL(i.preco)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={i.publicado && i.status === "ativo" ? "default" : "secondary"}>
                      {STATUS_LABEL[i.status] ?? i.status}
                      {i.publicado && i.status === "ativo" ? " · publicado" : ""}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" asChild title="Editar">
                        <Link to="/app/imoveis/$id" params={{ id: i.id }}>
                          <Pencil className="h-4 w-4" />
                        </Link>
                      </Button>
                      {i.origem !== "proprietario" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Duplicar anúncio"
                          disabled={duplicandoId === i.id}
                          onClick={() => duplicar(i.id)}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                      {(i.origem === "proprietario" ? isSuperAdmin : podeExcluir) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Excluir"
                          onClick={() => remove(i.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <ConfirmDialog />
    </div>
  );
}
