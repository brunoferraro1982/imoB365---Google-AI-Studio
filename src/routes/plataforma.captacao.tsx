import { createFileRoute } from "@tanstack/react-router";
import { Inbox, Kanban, Radar, SlidersHorizontal, UserCheck } from "lucide-react";
import { PaginaFluxograma } from "@/components/plataforma/PaginaFluxograma";
import { seoHead, getSeoConfig } from "@/lib/seo";

export const Route = createFileRoute("/plataforma/captacao")({
  head: async () =>
    seoHead({
      seo: await getSeoConfig(),
      path: "/plataforma/captacao",
      title: "Captação automática de leads — imob365",
      description:
        "Como funciona a captação automática: o robô busca anúncios pelos seus filtros, cria leads no funil sem duplicar e o corretor atende.",
    }),
  component: PaginaPage,
});

const PASSOS = [
  {
    icon: Radar,
    titulo: "Robô varre os anúncios",
    texto:
      "Confere portais de anúncios imobiliários no intervalo que você escolher: 8, 12, 24 ou 48 horas.",
  },
  {
    icon: SlidersHorizontal,
    titulo: "Filtros da busca",
    texto:
      "Cidade, UF, bairro, tipo, finalidade e faixa de preço, definidos uma vez na configuração.",
  },
  {
    icon: Inbox,
    titulo: "Novo lead no funil",
    texto: "Anúncio que combina com a busca vira lead, com o link do anúncio no histórico.",
    decisao: {
      pergunta: "Já existe no funil?",
      sim: "Não duplica: o registro apenas é atualizado.",
      nao: "Lead criado com a origem captação automática.",
    },
  },
  {
    icon: Kanban,
    titulo: "Funil de leads",
    texto: "O lead entra no Kanban com o restante dos canais, pronto para distribuição.",
  },
  {
    icon: UserCheck,
    titulo: "Corretor atende",
    texto: "Contato, visita agendada e tudo registrado na linha do tempo do lead.",
  },
];

const PERGUNTAS = [
  {
    pergunta: "Em quais planos a captação está disponível?",
    resposta:
      "Nos planos Pro e Business. Os demais planos seguem com a importação manual assistida.",
  },
  {
    pergunta: "O que preciso configurar?",
    resposta:
      "Uma busca com cidade e UF, e opcionalmente bairro, tipo, finalidade, faixa de preço e intervalo de atualização.",
  },
  {
    pergunta: "E se o anúncio sair do ar?",
    resposta:
      "O robô percebe, marca o anúncio como indisponível e, se o lead já existia, ele passa para perdido.",
  },
];

function PaginaPage() {
  return (
    <PaginaFluxograma
      selo="Captação automática"
      titulo="Imóveis novos no seu funil,"
      destaque="sem garimpar."
      subtitulo="Defina a busca uma vez. O robô traz os anúncios que combinam, e o corretor só precisa atender."
      resultado="Mais oportunidades no funil, sem leads duplicados"
      ctaPrimaria={{ label: "Ver planos e preços", to: "/planos" }}
      ctaSecundaria={{ label: "Voltar à plataforma", to: "/plataforma" }}
      passos={PASSOS}
      perguntas={PERGUNTAS}
    />
  );
}
