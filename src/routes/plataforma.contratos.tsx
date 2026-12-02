import { createFileRoute } from "@tanstack/react-router";
import {
  BadgeCheck,
  ClipboardCheck,
  FileSignature,
  LayoutDashboard,
  PenLine,
  ShieldCheck,
} from "lucide-react";
import { PaginaFluxograma } from "@/components/plataforma/PaginaFluxograma";
import { seoHead, getSeoConfig } from "@/lib/seo";

export const Route = createFileRoute("/plataforma/contratos")({
  head: async () =>
    seoHead({
      seo: await getSeoConfig(),
      path: "/plataforma/contratos",
      title: "Contratos com garantias e assinatura — imob365",
      description:
        "Do cadastro do contrato à ativação: uma garantia por contrato, checklist de documentos, assinatura digital e acompanhamento no painel.",
    }),
  component: PaginaPage,
});

const PASSOS = [
  {
    icon: FileSignature,
    titulo: "Criação do contrato",
    texto: "Locador, locatário e imóvel vinculados ao contrato, com os dados do negócio.",
  },
  {
    icon: ShieldCheck,
    titulo: "Garantia escolhida",
    texto: "Fiador, seguro-fiança, caução ou título de capitalização, registrado no contrato.",
    decisao: {
      pergunta: "Cumular mais de uma garantia?",
      sim: "Não é permitido: a lei veda mais de uma garantia no mesmo contrato, e o sistema bloqueia a segunda.",
      nao: "Garantia única registrada. Siga para o checklist.",
    },
  },
  {
    icon: ClipboardCheck,
    titulo: "Checklist de documentos",
    texto: "Documentação e análise de garantia conferidas item a item, antes da assinatura.",
    decisao: {
      pergunta: "Itens obrigatórios concluídos?",
      sim: "Segue para a assinatura.",
      nao: "A ativação fica bloqueada até concluir o checklist.",
    },
  },
  {
    icon: PenLine,
    titulo: "Assinatura digital",
    texto: "Enviada pelo provedor que a sua imobiliária conecta: DocuSign, Clicksign ou ZapSign.",
    decisao: {
      pergunta: "Todas as partes assinaram?",
      sim: "Contrato liberado para ativação.",
      nao: "O status de assinatura de cada parte fica visível no contrato.",
    },
  },
  {
    icon: BadgeCheck,
    titulo: "Ativação",
    texto: "Garantia, checklist e assinatura conferidos juntos. Só então o contrato fica ativo.",
  },
  {
    icon: LayoutDashboard,
    titulo: "Painel",
    texto: "Vencimentos de garantia e de reajuste aparecem em alertas e no painel de contratos.",
  },
];

const PERGUNTAS = [
  {
    pergunta: "Posso cadastrar duas garantias no mesmo contrato?",
    resposta:
      "Não. A lei não permite cumular garantias locatícias no mesmo contrato, e o sistema bloqueia uma segunda garantia ativa. O seguro incêndio do imóvel não conta como garantia.",
  },
  {
    pergunta: "A assinatura é obrigatória para ativar o contrato?",
    resposta:
      "Quando a imobiliária tem a assinatura eletrônica configurada, a ativação exige que todas as partes tenham assinado. Sem provedor configurado, esse passo não é exigido.",
  },
  {
    pergunta: "De quem é a conta do provedor de assinatura?",
    resposta:
      "Da própria imobiliária. Ela conecta a sua conta de DocuSign, Clicksign ou ZapSign, e a imoB365 não usa uma conta compartilhada.",
  },
];

function PaginaPage() {
  return (
    <PaginaFluxograma
      selo="Contratos e garantias"
      titulo="Contrato com garantia única,"
      destaque="assinado e rastreado do início ao fim."
      subtitulo="Crie o contrato, escolha a garantia, confira os documentos e colha a assinatura digital, tudo até a ativação."
      resultado="Contrato ativo, com garantia e documentos registrados"
      ctaPrimaria={{ label: "Comece grátis", to: "/signup" }}
      ctaSecundaria={{ label: "Voltar à plataforma", to: "/plataforma" }}
      passos={PASSOS}
      perguntas={PERGUNTAS}
    />
  );
}
