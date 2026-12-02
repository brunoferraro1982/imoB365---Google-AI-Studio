import { createFileRoute } from "@tanstack/react-router";
import { BadgeCheck, Calculator, FileDown, KeyRound, RefreshCw, Send } from "lucide-react";
import { PaginaFluxograma } from "@/components/plataforma/PaginaFluxograma";
import { seoHead, getSeoConfig } from "@/lib/seo";

export const Route = createFileRoute("/plataforma/nota-fiscal")({
  head: async () =>
    seoHead({
      seo: await getSeoConfig(),
      path: "/plataforma/nota-fiscal",
      title: "Nota fiscal de serviço (NFS-e) — imob365",
      description:
        "Emita NFS-e a partir da comissão pelo Focus NFe, com a sua própria conta: acompanhe o status e baixe o PDF (DANFSE).",
    }),
  component: PaginaPage,
});

const PASSOS = [
  {
    icon: Calculator,
    titulo: "Comissão",
    texto: "Escolha a comissão do negócio fechado em Financeiro, na tela de comissões.",
  },
  {
    icon: KeyRound,
    titulo: "Conta Focus NFe",
    texto: "Você conecta a sua própria conta com o token de API, CNPJ, Inscrição Municipal e IBGE.",
    decisao: {
      pergunta: "Já validou uma nota de teste?",
      sim: "Pode ligar o ambiente de produção, com valor fiscal real.",
      nao: "Emita uma nota de teste antes. O ambiente de teste não tem valor fiscal.",
    },
  },
  {
    icon: Send,
    titulo: "Emissão",
    texto: "Informe nome e CPF ou CNPJ de quem recebe a nota e envie para emissão.",
  },
  {
    icon: RefreshCw,
    titulo: "Acompanhamento do status",
    texto: "A nota fica em processamento até a prefeitura autorizar. Atualize para ver o status.",
    decisao: {
      pergunta: "A nota já foi emitida?",
      sim: "Mostra o status atual: processando, autorizada ou com erro.",
      nao: "A emissão é enviada e a nota aparece na lista da comissão.",
    },
  },
  {
    icon: BadgeCheck,
    titulo: "Nota autorizada",
    texto: "Com a autorização, o número da nota fica registrado na comissão.",
  },
  {
    icon: FileDown,
    titulo: "PDF (DANFSE)",
    texto: "Baixe o PDF da nota pelo link da lista de notas da comissão.",
  },
];

const PERGUNTAS = [
  {
    pergunta: "Preciso de certificado digital?",
    resposta:
      "Sim. A emissão exige certificado digital ICP-Brasil (e-CNPJ, modelo A1 ou A3). Você o cadastra direto no painel do Focus NFe, e o imob365 não guarda o certificado.",
  },
  {
    pergunta: "A nota sai na hora?",
    resposta:
      "Não. A emissão é assíncrona: a nota fica em processamento até a prefeitura autorizar. Alguns municípios demoram mais, então vale atualizar o status depois de alguns minutos.",
  },
  {
    pergunta: "Como sei que a nota foi aceita?",
    resposta:
      "Quando o status vira autorizada, o número da nota e o link do PDF (DANFSE) aparecem na própria nota.",
  },
];

function PaginaPage() {
  return (
    <PaginaFluxograma
      selo="Nota fiscal de serviço"
      titulo="NFS-e a partir da comissão,"
      destaque="na sua própria conta."
      subtitulo="Emita a nota pelo Focus NFe com o seu token, acompanhe o status e baixe o PDF direto do sistema."
      resultado="NFS-e autorizada e disponível em PDF na comissão"
      ctaPrimaria={{ label: "Comece grátis", to: "/signup" }}
      ctaSecundaria={{ label: "Voltar à plataforma", to: "/plataforma" }}
      guia={{ label: "Guia completo", to: "/ajuda/nota-fiscal" }}
      passos={PASSOS}
      perguntas={PERGUNTAS}
    />
  );
}
