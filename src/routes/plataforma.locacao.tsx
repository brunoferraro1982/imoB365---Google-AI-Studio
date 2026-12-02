import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, FileSignature, Send, ReceiptText, ShieldCheck, Wallet } from "lucide-react";
import { PaginaFluxograma } from "@/components/plataforma/PaginaFluxograma";
import { seoHead, getSeoConfig } from "@/lib/seo";

export const Route = createFileRoute("/plataforma/locacao")({
  head: async () =>
    seoHead({
      seo: await getSeoConfig(),
      path: "/plataforma/locacao",
      title: "Administração de locação — imob365",
      description:
        "Do cadastro do contrato ao repasse ao proprietário: parcelas, garantias, recibos e comprovante anual, num fluxo só.",
    }),
  component: PaginaPage,
});

const PASSOS = [
  {
    icon: FileSignature,
    titulo: "Cadastro do contrato",
    texto: "Locatário, imóvel, valor, vencimento e taxa de administração, num único cadastro.",
  },
  {
    icon: ShieldCheck,
    titulo: "Garantia escolhida",
    texto: "Fiador, seguro-fiança, caução ou título de capitalização, registrado no contrato.",
  },
  {
    icon: CalendarDays,
    titulo: "Parcelas mensais",
    texto: "Geradas todo mês no dia de vencimento, com o valor do aluguel e os encargos.",
  },
  {
    icon: Wallet,
    titulo: "Pagamento",
    texto: "Baixa registrada na parcela, com acompanhamento de cada vencimento.",
    decisao: {
      pergunta: "Pagamento em dia?",
      sim: "Recibo emitido para o locatário.",
      nao: "Atraso aparece em Recebimentos atrasados.",
    },
  },
  {
    icon: ReceiptText,
    titulo: "Recibo e comprovante anual",
    texto: "Recibo por parcela paga e comprovante anual de rendimentos para impressão.",
  },
  {
    icon: Send,
    titulo: "Repasse ao proprietário",
    texto: "Valor líquido, descontada a taxa de administração, gerado mês a mês.",
  },
];

const PERGUNTAS = [
  {
    pergunta: "Preciso cadastrar garantia em todo contrato?",
    resposta:
      "Cada locação tem uma garantia principal, escolhida entre fiador, seguro-fiança, caução ou título de capitalização.",
  },
  {
    pergunta: "O repasse ao proprietário é automático?",
    resposta:
      "Sim. Ele é gerado mês a mês a partir dos contratos de locação ativos e acompanhado na tela de repasses, com pendentes e atrasados.",
  },
  {
    pergunta: "Recibo e comprovante anual saem do sistema?",
    resposta:
      "Sim. O recibo sai por parcela paga, e o comprovante anual de rendimentos do proprietário fica pronto para impressão.",
  },
];

function PaginaPage() {
  return (
    <PaginaFluxograma
      selo="Administração de locação"
      titulo="Do contrato ao repasse,"
      destaque="sem planilha."
      subtitulo="Cadastre o contrato, acompanhe as parcelas e repasse ao proprietário com recibo e comprovante anual."
      resultado="Proprietário recebe com transparência, e a imobiliária controla cada etapa"
      ctaPrimaria={{ label: "Comece grátis", to: "/signup" }}
      ctaSecundaria={{ label: "Voltar à plataforma", to: "/plataforma" }}
      passos={PASSOS}
      perguntas={PERGUNTAS}
    />
  );
}
