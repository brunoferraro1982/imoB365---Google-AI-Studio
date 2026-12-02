import { createFileRoute } from "@tanstack/react-router";
import { ClipboardList, FileSpreadsheet, Send, ShieldCheck, UserCheck } from "lucide-react";
import { PaginaFluxograma } from "@/components/plataforma/PaginaFluxograma";
import { seoHead, getSeoConfig } from "@/lib/seo";

export const Route = createFileRoute("/plataforma/dimob")({
  head: async () =>
    seoHead({
      seo: await getSeoConfig(),
      path: "/plataforma/dimob",
      title: "DIMOB: declaração de locação — imob365",
      description:
        "Como gerar a DIMOB no imob365: cadastro do declarante, validação, prévia e arquivo para o PGD, com transmissão pelo Receitanet.",
    }),
  component: PaginaPage,
});

const PASSOS = [
  {
    icon: UserCheck,
    titulo: "Cadastro do declarante",
    texto: "CNPJ, razão social, responsável e endereço com município do declarante.",
  },
  {
    icon: ClipboardList,
    titulo: "Locações e vendas",
    texto: "Locações e intermediações de venda do ano-calendário, lançadas no sistema.",
    decisao: {
      pergunta: "Venda ativa ou encerrada?",
      sim: "Entra na linha de intermediação de venda (R04).",
      nao: "Fica de fora, com o motivo listado na prévia.",
    },
  },
  {
    icon: ShieldCheck,
    titulo: "Validação",
    texto: "CEP de logradouro, código do município (TOM) e CPF ou CNPJ conferidos antes da prévia.",
    decisao: {
      pergunta: "Dados obrigatórios completos?",
      sim: "Prévia liberada.",
      nao: "O arquivo não é gerado até completar o cadastro.",
    },
  },
  {
    icon: FileSpreadsheet,
    titulo: "Prévia e arquivo TXT",
    texto: "Confira os totais e baixe o arquivo que será importado no programa oficial (PGD).",
  },
  {
    icon: Send,
    titulo: "Transmissão no Receitanet",
    texto: "Feita pelo responsável, com certificado digital, fora do imob365.",
  },
];

const PERGUNTAS = [
  {
    pergunta: "Qual é o prazo?",
    resposta:
      "Até o último dia útil de fevereiro do ano seguinte ao ano-calendário. Em 2027, declara-se o ano-calendário de 2026.",
  },
  {
    pergunta: "O imob365 transmite a declaração à Receita?",
    resposta:
      "Não. O imob365 gera a prévia e o arquivo TXT. A transmissão é feita pelo responsável no Receitanet, com certificado digital.",
  },
  {
    pergunta: "Vendas entram na declaração?",
    resposta:
      "Sim, quando o contrato de venda está ativo ou encerrado e tem data de início no ano-calendário. Rascunhos, cancelados e rescindidos ficam de fora.",
  },
];

function PaginaPage() {
  return (
    <PaginaFluxograma
      selo="DIMOB"
      titulo="Declaração anual à Receita,"
      destaque="com prévia antes do arquivo."
      subtitulo="O imob365 valida os dados e gera o arquivo da DIMOB. A transmissão é feita pelo responsável, no Receitanet."
      resultado="Declaração transmitida pelo responsável, com os dados conferidos"
      ctaPrimaria={{ label: "Comece grátis", to: "/signup" }}
      ctaSecundaria={{ label: "Voltar à plataforma", to: "/plataforma" }}
      guia={{ label: "Guia completo", to: "/ajuda/dimob-guia" }}
      passos={PASSOS}
      perguntas={PERGUNTAS}
    />
  );
}
