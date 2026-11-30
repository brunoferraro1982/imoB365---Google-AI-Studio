import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  Building,
  MapPin,
  Calendar,
  Landmark,
  Search,
  FileText,
  Handshake,
  KeyRound,
  ClipboardList,
} from "lucide-react";
import {
  BLOCO_BRANCO,
  BLOCO_CINZA,
  CARD_GLASS,
  FaixaEtapas,
  HeroGlass,
  PaginaGlass,
  SELO,
  TITULO_SECAO,
} from "@/components/portal/PaginaGlass";
import { Fluxograma, type Etapa } from "@/components/portal/Fluxograma";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader, SiteFooter } from "@/components/site-layout";

export const Route = createFileRoute("/empreendimentos")({
  head: () => ({
    meta: [
      { title: "Empreendimentos e lançamentos — imob365" },
      {
        name: "description",
        content:
          "Lançamentos e empreendimentos em fase de obras ou pré-lançamento das imobiliárias parceiras do imob365.",
      },
      { property: "og:title", content: "Empreendimentos e lançamentos — imob365" },
      {
        property: "og:description",
        content: "Conheça os novos empreendimentos das imobiliárias parceiras do imob365.",
      },
    ],
  }),
  component: EmpreendimentosPublic,
});

type Empreend = {
  id: string;
  slug: string;
  nome: string;
  construtora: string | null;
  construtora_ref: { nome: string; logo_url: string | null; slug: string } | null;
  fase: string;
  endereco_bairro: string | null;
  endereco_cidade: string | null;
  endereco_uf: string | null;
  entrega_prevista: string | null;
  unidades_total: number | null;
  fotos_urls: string[];
  descricao: string | null;
};

const FASE_LABEL: Record<string, string> = {
  lancamento: "Lançamento",
  em_obras: "Em obras",
  pronto: "Pronto",
  pre_lancamento: "Pré-lançamento",
};

const FLUXO_PLANTA: Etapa[] = [
  { icon: Search, titulo: "Escolha", texto: "Empreendimento e planta" },
  { icon: ClipboardList, titulo: "Tabela", texto: "Condições da construtora" },
  { icon: Handshake, titulo: "Reserva", texto: "Proposta e sinal" },
  { icon: FileText, titulo: "Contrato", texto: "Assinatura e financiamento" },
  { icon: KeyRound, titulo: "Entrega", texto: "Chaves na data prevista" },
];

const ETAPAS_TOPO = [
  { icon: Search, titulo: "Escolha" },
  { icon: Handshake, titulo: "Reserve" },
  { icon: KeyRound, titulo: "Receba as chaves" },
];

const FASE_COLOR: Record<string, string> = {
  lancamento: "bg-emerald-500",
  pre_lancamento: "bg-amber-500",
  em_obras: "bg-blue-500",
  pronto: "bg-primary",
};

function EmpreendimentosPublic() {
  const [items, setItems] = useState<Empreend[] | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await (supabase as any)
        .from("empreendimentos")
        .select(
          "id,slug,nome,construtora,fase,endereco_bairro,endereco_cidade,endereco_uf,entrega_prevista,unidades_total,fotos_urls,descricao,construtora_ref:construtoras(nome,logo_url,slug)",
        )
        .eq("publicado", true)
        .order("created_at", { ascending: false });
      setItems((data as Empreend[]) ?? []);
    })();
  }, []);

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "/" },
      { "@type": "ListItem", position: 2, name: "Empreendimentos", item: "/empreendimentos" },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <SiteHeader />
      <PaginaGlass>
        <HeroGlass
          selo="Empreendimentos"
          seloIcon={Landmark}
          titulo="Empreendimentos e lançamentos"
          destaque="das imobiliárias parceiras."
          subtitulo="Novos empreendimentos em obras, lançamento ou pré-lançamento, com tabela e condições direto com a construtora."
        >
          <FaixaEtapas etapas={ETAPAS_TOPO} rotulo="Como comprar na planta" />
        </HeroGlass>

        <section className={BLOCO_CINZA}>
          <div className="mx-auto max-w-6xl">
            <div className="mb-6 space-y-2">
              <span className={SELO}>Vitrine</span>
              <h2 className={TITULO_SECAO}>Lançamentos e obras em andamento</h2>
            </div>

            {items === null ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-72 animate-pulse rounded-3xl bg-white/70" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div
                className={`${CARD_GLASS} flex flex-col items-center justify-center py-16 text-center`}
              >
                <Landmark className="mb-4 h-12 w-12 text-muted-foreground/40" />
                <h2 className="text-xl font-semibold">Nenhum empreendimento publicado</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Em breve novos lançamentos estarão disponíveis.
                </p>
                <Link to="/" className="mt-4 text-sm font-bold text-primary hover:underline">
                  Voltar para a home
                </Link>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((e) => {
                  const foto = e.fotos_urls?.[0] ?? null;
                  return (
                    <Link
                      key={e.id}
                      to="/empreendimento/$slug"
                      params={{ slug: e.slug }}
                      className={`${CARD_GLASS} group overflow-hidden transition hover:-translate-y-1`}
                    >
                      <div className="relative aspect-[16/9] overflow-hidden bg-muted">
                        {foto ? (
                          <img
                            decoding="async"
                            src={foto}
                            alt={e.nome}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-muted-foreground">
                            <Landmark className="h-10 w-10" />
                          </div>
                        )}
                        <span
                          className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold text-white shadow ${FASE_COLOR[e.fase] ?? "bg-primary"}`}
                        >
                          {FASE_LABEL[e.fase] ?? e.fase}
                        </span>
                      </div>
                      <div className="p-4">
                        <h3 className="line-clamp-1 font-brand-display text-base font-extrabold">
                          {e.nome}
                        </h3>
                        {e.construtora_ref ? (
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                            {e.construtora_ref.logo_url && (
                              <img
                                loading="lazy"
                                decoding="async"
                                src={e.construtora_ref.logo_url}
                                alt={e.construtora_ref.nome}
                                className="h-4 w-auto max-w-[72px] object-contain"
                              />
                            )}
                            por {e.construtora_ref.nome}
                          </p>
                        ) : (
                          e.construtora && (
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              por {e.construtora}
                            </p>
                          )
                        )}
                        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="h-3 w-3" />
                          {[e.endereco_bairro, e.endereco_cidade, e.endereco_uf]
                            .filter(Boolean)
                            .join(", ") || "Localização a definir"}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
                          {e.unidades_total != null && (
                            <span className="flex items-center gap-1">
                              <Building className="h-3 w-3" />
                              {e.unidades_total} unidades
                            </span>
                          )}
                          {e.entrega_prevista && (
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {new Date(e.entrega_prevista).toLocaleDateString("pt-BR", {
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                          )}
                        </div>
                        {e.descricao && (
                          <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">
                            {e.descricao}
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className={BLOCO_BRANCO}>
          <div className="mx-auto grid max-w-6xl items-center gap-5 md:grid-cols-2">
            <div className={`${CARD_GLASS} space-y-3 p-6 md:p-8`}>
              <span className={SELO}>Compra na planta</span>
              <h2 className={TITULO_SECAO}>Do primeiro contato à entrega</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Na planta, você compra com a tabela da construtora e acompanha a obra até as chaves.
                Confira as condições, reserve a unidade e formalize em contrato.
              </p>
            </div>
            <Fluxograma
              titulo="Compra na planta"
              legenda="Fluxo da compra"
              etapas={FLUXO_PLANTA}
              resultado="Imóvel entregue na data prevista"
            />
          </div>
        </section>
      </PaginaGlass>
      <SiteFooter />
    </div>
  );
}
