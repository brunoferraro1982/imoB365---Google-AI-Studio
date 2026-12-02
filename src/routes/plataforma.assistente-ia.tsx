import { createFileRoute } from "@tanstack/react-router";
import { Gauge, LayoutDashboard, MessageSquare, Search, Sparkles } from "lucide-react";
import { PaginaFluxograma } from "@/components/plataforma/PaginaFluxograma";
import { seoHead, getSeoConfig } from "@/lib/seo";

export const Route = createFileRoute("/plataforma/assistente-ia")({
  head: async () =>
    seoHead({
      seo: await getSeoConfig(),
      path: "/plataforma/assistente-ia",
      title: "Assistente de IA para imóveis — imob365",
      description:
        "Pergunte sobre imóveis e sobre a plataforma. Respostas ancoradas em base de conhecimento curada, com limite de uso por plano.",
    }),
  component: PaginaPage,
});

const PASSOS = [
  {
    icon: MessageSquare,
    titulo: "Sua pergunta",
    texto: "Escreva a dúvida em linguagem natural, no site ou dentro do painel.",
  },
  {
    icon: Gauge,
    titulo: "Limite do plano",
    texto: "Pro e Business têm uso ilimitado. Nos demais planos, são 2 perguntas a cada 2 horas.",
    decisao: {
      pergunta: "Plano Pro ou Business?",
      sim: "Perguntas ilimitadas.",
      nao: "Ao chegar ao limite, aguarde a janela de 2 horas ou assine um plano.",
    },
  },
  {
    icon: Search,
    titulo: "Busca na base de conhecimento",
    texto: "A pergunta é buscada na base curada pela imoB365 e nos artigos publicados no blog.",
    decisao: {
      pergunta: "Achou conteúdo relevante?",
      sim: "A resposta é montada só com esse conteúdo.",
      nao: "O assistente recusa com educação, em vez de inventar uma resposta.",
    },
  },
  {
    icon: Sparkles,
    titulo: "Resposta com contexto",
    texto: "O modelo responde com base no conteúdo encontrado, em streaming, conforme escreve.",
  },
  {
    icon: LayoutDashboard,
    titulo: "Contexto da tela",
    texto:
      "No painel, o assistente considera a tela em que você está e o contrato aberto, quando houver.",
  },
];

const PERGUNTAS = [
  {
    pergunta: "Quantas perguntas posso fazer?",
    resposta:
      "Pro e Business têm uso ilimitado. Nos demais planos, são 2 perguntas a cada 2 horas.",
  },
  {
    pergunta: "O assistente pode inventar respostas?",
    resposta:
      "Ele responde a partir da base de conhecimento e recusa quando o conteúdo não cobre a pergunta. Para decisões fiscais ou jurídicas, confirme com um profissional.",
  },
  {
    pergunta: "As perguntas saem para uma API de terceiros?",
    resposta:
      "Não. O modelo roda em infraestrutura própria da imoB365, sem depender de API paga de terceiro.",
  },
];

function PaginaPage() {
  return (
    <PaginaFluxograma
      selo="Assistente de IA"
      titulo="Respostas sobre imóveis,"
      destaque="ancoradas em conteúdo verificado."
      subtitulo="Pergunte sobre financiamento, ITBI, documentação e a plataforma. A resposta vem da base de conhecimento, não de suposições."
      resultado="Resposta ancorada em conteúdo curado, com o limite do seu plano"
      ctaPrimaria={{ label: "Ver planos", to: "/planos" }}
      ctaSecundaria={{ label: "Voltar à plataforma", to: "/plataforma" }}
      passos={PASSOS}
      perguntas={PERGUNTAS}
    />
  );
}
