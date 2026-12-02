import { Fragment } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowRight,
  ArrowRightCircle,
  CheckCircle2,
  GitBranch,
  type LucideIcon,
} from "lucide-react";
import { SiteHeader, SiteFooter } from "@/components/site-layout";
import {
  BLOCO_BRANCO,
  BLOCO_CINZA,
  CARD_GLASS,
  HeroGlass,
  PaginaGlass,
} from "@/components/portal/PaginaGlass";

// Modelo único das páginas que explicam uma funcionalidade (/plataforma/*):
// fluxo horizontal em desktop e vertical no celular, com ramificações de
// decisão opcionais, CTA primária/secundária e "Perguntas rápidas".
// Fundo e tipografia são os do site (PaginaGlass); os passos são cartões de vidro.

export type Decisao = { pergunta: string; sim: string; nao: string };

export type Passo = {
  icon: LucideIcon;
  titulo: string;
  texto: string;
  decisao?: Decisao;
};

export type Cta = { label: string; to: string };

export type Pergunta = { pergunta: string; resposta: string };

export type PaginaFluxogramaProps = {
  selo: string;
  titulo: string;
  destaque?: string;
  subtitulo: string;
  passos: Passo[];
  resultado?: string;
  ctaPrimaria: Cta;
  ctaSecundaria: Cta;
  /** Link de apoio opcional (ex.: guia completo de ajuda). */
  guia?: Cta;
  perguntas?: Pergunta[];
};

const CTA_PRIMARIA =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2";
const CTA_SECUNDARIA =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-black/10 bg-white/80 px-5 py-2.5 text-sm font-bold text-foreground shadow-sm backdrop-blur transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:border-white/15 dark:bg-white/5";

function Ramificacao({ decisao }: { decisao: Decisao }) {
  return (
    <div className="mt-3 rounded-2xl border border-dashed border-primary/40 bg-primary/5 p-3 text-xs">
      <p className="flex items-start gap-1.5 font-bold text-foreground">
        <GitBranch aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        {decisao.pergunta}
      </p>
      <ul className="mt-2 space-y-1.5 text-foreground/80">
        <li className="flex gap-1.5">
          <span className="font-black text-emerald-700 dark:text-emerald-300">Sim:</span>
          {decisao.sim}
        </li>
        <li className="flex gap-1.5">
          <span className="font-black text-amber-700 dark:text-amber-300">Não:</span>
          {decisao.nao}
        </li>
      </ul>
    </div>
  );
}

function Conector() {
  return (
    <li aria-hidden="true" className="flex items-center justify-center text-primary/70 lg:px-0.5">
      <ArrowDown className="h-5 w-5 lg:hidden" />
      <ArrowRight className="hidden h-5 w-5 lg:block" />
    </li>
  );
}

function Cartao({ passo, numero }: { passo: Passo; numero: number }) {
  const Icone = passo.icon;
  return (
    <article className={`${CARD_GLASS} flex h-full flex-col p-4 md:p-5`}>
      <div className="flex items-center gap-3">
        <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary text-white shadow-md shadow-primary/30">
          <Icone aria-hidden className="h-5 w-5" />
          <span className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-white text-[10px] font-black text-primary shadow">
            {numero}
          </span>
        </span>
        <h3 className="text-sm font-extrabold leading-tight md:text-[15px]">{passo.titulo}</h3>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{passo.texto}</p>
      {passo.decisao && <Ramificacao decisao={passo.decisao} />}
    </article>
  );
}

export function PaginaFluxograma({
  selo,
  titulo,
  destaque,
  subtitulo,
  passos,
  resultado,
  ctaPrimaria,
  ctaSecundaria,
  guia,
  perguntas,
}: PaginaFluxogramaProps) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <PaginaGlass>
        <HeroGlass selo={selo} titulo={titulo} destaque={destaque} subtitulo={subtitulo}>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Link to={ctaPrimaria.to} className={CTA_PRIMARIA}>
              {ctaPrimaria.label} <ArrowRightCircle aria-hidden className="h-4 w-4" />
            </Link>
            <Link to={ctaSecundaria.to} className={CTA_SECUNDARIA}>
              {ctaSecundaria.label}
            </Link>
            {guia && (
              <Link to={guia.to} className={CTA_SECUNDARIA}>
                {guia.label}
              </Link>
            )}
          </div>
        </HeroGlass>

        <section aria-label="Fluxo do processo" className={BLOCO_CINZA}>
          <div className="mx-auto max-w-7xl">
            <p className="mb-5 text-center text-[11px] font-bold uppercase tracking-widest text-primary">
              Como funciona, passo a passo
            </p>
            <ol className="flex flex-col gap-2 lg:flex-row lg:items-stretch lg:gap-0">
              {passos.map((passo, i) => (
                <Fragment key={passo.titulo}>
                  <li className="min-w-0 lg:flex-1">
                    <Cartao passo={passo} numero={i + 1} />
                  </li>
                  {i < passos.length - 1 && <Conector />}
                </Fragment>
              ))}
            </ol>
            {resultado && (
              <div className="mt-6 flex items-center justify-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-center text-sm font-bold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 aria-hidden className="h-4 w-4 shrink-0" /> {resultado}
              </div>
            )}
          </div>
        </section>

        {perguntas && perguntas.length > 0 && (
          <section aria-labelledby="perguntas-rapidas" className={BLOCO_BRANCO}>
            <div className="mx-auto max-w-4xl">
              <h2
                id="perguntas-rapidas"
                className="mb-5 font-brand-display text-xl font-extrabold tracking-tight sm:text-2xl"
              >
                Perguntas rápidas
              </h2>
              <div className="grid gap-3">
                {perguntas.map((p) => (
                  <details
                    key={p.pergunta}
                    className={`${CARD_GLASS} group p-4 open:shadow-md md:p-5`}
                  >
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                      {p.pergunta}
                      <ArrowDown
                        aria-hidden
                        className="h-4 w-4 shrink-0 text-primary transition group-open:rotate-180"
                      />
                    </summary>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                      {p.resposta}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className={perguntas && perguntas.length > 0 ? BLOCO_CINZA : BLOCO_BRANCO}>
          <div
            className={`${CARD_GLASS} mx-auto flex max-w-4xl flex-col items-center gap-4 p-6 text-center md:p-8`}
          >
            <p className="font-brand-display text-lg font-extrabold tracking-tight">
              Pronto para começar?
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <Link to={ctaPrimaria.to} className={CTA_PRIMARIA}>
                {ctaPrimaria.label}
              </Link>
              <Link to={ctaSecundaria.to} className={CTA_SECUNDARIA}>
                {ctaSecundaria.label}
              </Link>
            </div>
          </div>
        </section>
      </PaginaGlass>
      <SiteFooter />
    </div>
  );
}
