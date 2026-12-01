import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import {
  Mail,
  Phone,
  MessageCircle,
  MapPin,
  BadgeCheck,
  Instagram,
  Facebook,
  Linkedin,
  Globe,
  Download,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader, SiteFooter } from "@/components/site-layout";
import { formatBRL, FINALIDADE_LABEL, TIPO_LABEL } from "@/lib/format";
import { waLink } from "@/lib/whatsapp";
import { baixarVCard } from "@/lib/vcard";
import { Button } from "@/components/ui/button";
import { buscarFotosPublicas, urlFotoPublica } from "@/lib/fotosPublicas";

type Corretor = {
  id: string;
  nome: string;
  cargo: string | null;
  email: string | null;
  telefone: string | null;
  whatsapp: string | null;
  creci: string | null;
  creci_uf: string | null;
  bio: string | null;
  foto_url: string | null;
  tenant_id: string;
  instagram: string | null;
  facebook: string | null;
  linkedin: string | null;
  site: string | null;
};

type Imovel = {
  id: string;
  slug: string;
  titulo: string;
  finalidade: string;
  tipo: string;
  preco: number;
  endereco_cidade: string | null;
  endereco_uf: string | null;
};

type CorretorPageData = {
  corretor: Corretor;
  tenantNome: string;
  imoveis: Imovel[];
  capas: Record<string, string>;
};

// SSR — antes buscava tudo no client via useEffect, o que deixava a página
// sem título/description próprios (mesma categoria do bug real corrigido em
// imovel.$slug/empreendimento.$slug/blog_.$slug: toda página de corretor
// saía com o <title> genérico do root, duplicidade real em produção).
const fetchCorretorBySlug = createServerFn({ method: "GET" })
  .validator((slug: string) => slug)
  .handler(async ({ data: slug }): Promise<CorretorPageData> => {
    const { data, error } = await (supabase as any)
      .from("corretores")
      .select("*")
      .eq("slug", slug)
      .eq("ativo", true)
      .eq("publico", true)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw notFound();

    const corretor = data as Corretor;
    const [{ data: tenant }, { data: imv }] = await Promise.all([
      supabase.from("tenants").select("nome").eq("id", corretor.tenant_id).maybeSingle(),
      supabase
        .from("imoveis")
        .select("id,slug,titulo,finalidade,tipo,preco,endereco_cidade,endereco_uf")
        .eq("corretor_responsavel_id", corretor.id)
        .eq("publicado", true)
        .eq("status", "ativo")
        .order("updated_at", { ascending: false }),
    ]);

    const imoveis = (imv as Imovel[]) ?? [];
    let capas: Record<string, string> = {};
    if (imoveis.length) {
      const fotosMapa = await buscarFotosPublicas(imoveis.map((i) => i.id));
      const { data: fotos } = await supabase
        .from("imovel_fotos")
        .select("imovel_id,storage_path,capa")
        .in(
          "imovel_id",
          imoveis.map((i) => i.id),
        )
        .eq("capa", true);
      capas = Object.fromEntries(
        ((fotos ?? []) as { imovel_id: string; storage_path: string }[]).map((f) => [
          f.imovel_id,
          urlFotoPublica(fotosMapa, f.imovel_id, f.storage_path),
        ]),
      );
    }

    return { corretor, tenantNome: tenant?.nome ?? "", imoveis, capas };
  });

export const Route = createFileRoute("/corretor/$slug")({
  head: ({ loaderData }) => {
    const dados = loaderData as CorretorPageData | undefined;
    if (!dados) return { meta: [] };
    const { corretor, tenantNome, imoveis } = dados;
    const creciTxt = corretor.creci
      ? ` — CRECI ${corretor.creci}${corretor.creci_uf ? "/" + corretor.creci_uf : ""}`
      : "";
    const titulo = `${corretor.nome} | Corretor de Imóveis${creciTxt} | imob365`;
    const descricao = (
      corretor.bio ||
      `${corretor.nome}, corretor de imóveis${tenantNome ? ` na ${tenantNome}` : ""}. ${imoveis.length} imóve${imoveis.length === 1 ? "l" : "is"} disponíve${imoveis.length === 1 ? "l" : "is"} para venda e locação.`
    ).slice(0, 160);
    return {
      meta: [
        { title: titulo },
        { name: "description", content: descricao },
        { property: "og:title", content: titulo },
        { property: "og:description", content: descricao },
        ...(corretor.foto_url ? [{ property: "og:image", content: corretor.foto_url }] : []),
      ],
    };
  },
  loader: async ({ params }) => fetchCorretorBySlug({ data: params.slug }),
  notFoundComponent: () => (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="p-16 text-center">
        <h1 className="text-2xl font-bold">Corretor não encontrado</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Este perfil pode não estar ativo ou o endereço está incorreto.
        </p>
        <Link to="/" className="mt-4 inline-block text-primary hover:underline">
          Voltar
        </Link>
      </div>
      <SiteFooter />
    </div>
  ),
  errorComponent: () => (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <div className="p-16 text-center">
        <h1 className="text-2xl font-bold">Não foi possível carregar este perfil</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ocorreu um erro ao buscar os dados. Tente novamente em instantes.
        </p>
        <Link to="/" className="mt-4 inline-block text-primary hover:underline">
          Voltar
        </Link>
      </div>
      <SiteFooter />
    </div>
  ),
  component: CorretorPublic,
});

function CorretorPublic() {
  const { corretor, tenantNome, imoveis, capas } = Route.useLoaderData() as CorretorPageData;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="grid gap-10 lg:grid-cols-[280px_1fr]">
          <aside className="h-fit rounded-xl border border-border bg-card p-6 text-center">
            {corretor.foto_url ? (
              <img
                decoding="async"
                src={corretor.foto_url}
                alt={corretor.nome}
                className="mx-auto h-32 w-32 rounded-full object-cover"
              />
            ) : (
              <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full bg-muted text-3xl font-semibold text-muted-foreground">
                {corretor.nome
                  .split(" ")
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")}
              </div>
            )}
            <h1 className="mt-4 text-xl font-bold">{corretor.nome}</h1>
            {corretor.cargo && <p className="text-sm text-muted-foreground">{corretor.cargo}</p>}
            {corretor.creci && (
              <p className="mt-2 flex items-center justify-center gap-1 text-xs text-muted-foreground">
                <BadgeCheck className="h-3.5 w-3.5 text-primary" /> CRECI {corretor.creci}
                {corretor.creci_uf ? "/" + corretor.creci_uf : ""}
              </p>
            )}
            <div className="mt-6 space-y-2 text-left text-sm">
              {corretor.whatsapp && waLink(corretor.whatsapp) && (
                <a
                  href={waLink(corretor.whatsapp)!}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded-md bg-primary px-3 py-2 font-medium text-primary-foreground hover:opacity-90"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              )}
              {corretor.telefone && (
                <a
                  href={`tel:${corretor.telefone}`}
                  className="flex items-center gap-2 rounded-md border border-border px-3 py-2 hover:bg-muted"
                >
                  <Phone className="h-4 w-4" /> {corretor.telefone}
                </a>
              )}
              {corretor.email && (
                <a
                  href={`mailto:${corretor.email}`}
                  className="flex items-center gap-2 rounded-md border border-border px-3 py-2 hover:bg-muted"
                >
                  <Mail className="h-4 w-4" /> {corretor.email}
                </a>
              )}
              <Button
                variant="outline"
                className="w-full justify-center gap-2"
                onClick={() =>
                  baixarVCard(
                    {
                      nome: corretor.nome,
                      telefone: corretor.telefone,
                      whatsapp: corretor.whatsapp,
                      email: corretor.email,
                      cargo: corretor.cargo,
                      site: corretor.site,
                      creci: corretor.creci,
                      creci_uf: corretor.creci_uf,
                    },
                    tenantNome,
                  )
                }
              >
                <Download className="h-4 w-4" /> Salvar contato
              </Button>
            </div>
            {(corretor.instagram || corretor.facebook || corretor.linkedin || corretor.site) && (
              <div className="mt-4 flex items-center justify-center gap-3">
                {corretor.instagram && (
                  <a
                    href={corretor.instagram}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Instagram className="h-4 w-4" />
                  </a>
                )}
                {corretor.facebook && (
                  <a
                    href={corretor.facebook}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Facebook"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Facebook className="h-4 w-4" />
                  </a>
                )}
                {corretor.linkedin && (
                  <a
                    href={corretor.linkedin}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="LinkedIn"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Linkedin className="h-4 w-4" />
                  </a>
                )}
                {corretor.site && (
                  <a
                    href={corretor.site}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Site pessoal"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Globe className="h-4 w-4" />
                  </a>
                )}
              </div>
            )}
            {tenantNome && (
              <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
                Equipe da <span className="font-medium text-foreground">{tenantNome}</span>
              </p>
            )}
          </aside>

          <div>
            {corretor.bio && (
              <section className="mb-8">
                <h2 className="mb-2 text-lg font-semibold">Sobre</h2>
                <p className="whitespace-pre-wrap text-sm text-foreground/80">{corretor.bio}</p>
              </section>
            )}
            <section>
              <h2 className="mb-4 text-lg font-semibold">Imóveis ({imoveis.length})</h2>
              {imoveis.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  Nenhum imóvel publicado por este corretor no momento.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {imoveis.map((i) => (
                    <Link
                      key={i.id}
                      to="/imovel/$slug"
                      params={{ slug: i.slug }}
                      className="group overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-md"
                    >
                      <div className="aspect-[4/3] bg-muted">
                        {capas[i.id] && (
                          <img
                            loading="lazy"
                            decoding="async"
                            src={capas[i.id]}
                            alt={i.titulo}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                        )}
                      </div>
                      <div className="p-4">
                        <p className="text-xs uppercase tracking-wide text-primary">
                          {FINALIDADE_LABEL[i.finalidade]} · {TIPO_LABEL[i.tipo]}
                        </p>
                        <h3 className="mt-1 line-clamp-1 font-semibold">{i.titulo}</h3>
                        {i.endereco_cidade && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3" /> {i.endereco_cidade}
                            {i.endereco_uf ? "/" + i.endereco_uf : ""}
                          </p>
                        )}
                        <p className="mt-2 font-bold text-primary">{formatBRL(i.preco)}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
