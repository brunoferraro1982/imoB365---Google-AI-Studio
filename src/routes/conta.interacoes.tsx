import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Activity, Eye, Home, MessageCircle, CalendarDays, Users } from "lucide-react";
import { ContaCabecalho, ContaIcone, type TomConta } from "@/components/conta/ContaVisual";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/conta/interacoes")({
  head: () => ({ meta: [{ title: "Interações dos meus imóveis — imob365" }] }),
  component: InteracoesPage,
});

type Imovel = {
  id: string;
  titulo: string;
  slug: string;
  publicado: boolean;
  status: string;
  moderacao_status: string | null;
  visualizacoes_30d: number;
  cliques_whatsapp_30d: number;
};
type Visita = {
  id: string;
  imovel_titulo: string;
  data_hora: string;
  status: string;
  visitante_nome: string | null;
  visitante_telefone: string | null;
};
type Interessado = {
  id: string;
  imovel_titulo: string;
  created_at: string;
  nome: string | null;
  telefone: string | null;
};
type Interacoes = { imoveis: Imovel[]; visitas: Visita[]; interessados: Interessado[] };

const VISITA_STATUS: Record<string, string> = {
  agendada: "Agendada",
  confirmada: "Confirmada",
  realizada: "Realizada",
  cancelada: "Cancelada",
  nao_compareceu: "Não compareceu",
};

function formatData(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function InteracoesPage() {
  const { profile, loading } = useAuth();
  const [dados, setDados] = useState<Interacoes | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    let ativo = true;
    supabase.rpc("public_minhas_interacoes_imoveis").then(({ data, error }: any) => {
      if (!ativo) return;
      if (error) {
        setErro("Não foi possível carregar as interações agora. Tente novamente em instantes.");
        return;
      }
      setDados((data ?? { imoveis: [], visitas: [], interessados: [] }) as Interacoes);
    });
    return () => {
      ativo = false;
    };
  }, [loading, profile?.tipo_usuario]);

  return (
    <div>
      <div className="flex items-center gap-2">
        <Activity className="h-6 w-6 text-primary" />
        <ContaCabecalho icon={Activity} tom="azul" titulo="Interações" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Acompanhe as visualizações, visitas e interessados nos seus imóveis. Por privacidade, os
        dados de contato aparecem parcialmente. A imob365 cuida do contato com os interessados.
      </p>

      {erro && <p className="mt-6 text-sm text-destructive">{erro}</p>}
      {!erro && !dados && <p className="mt-6 text-sm text-muted-foreground">Carregando…</p>}

      {dados && (
        <>
          <Secao icone={Eye} titulo="Imóveis e visualizações (últimos 30 dias)">
            {dados.imoveis.length === 0 ? (
              <Vazio texto="Você ainda não tem imóveis anunciados." icon={Home} tom="primary" />
            ) : (
              <ul className="divide-y divide-border">
                {dados.imoveis.map((im) => (
                  <li
                    key={im.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <span className="min-w-0 truncate text-sm font-medium">{im.titulo}</span>
                    <span className="text-xs text-muted-foreground">
                      {im.visualizacoes_30d} visualizações · {im.cliques_whatsapp_30d} cliques no
                      WhatsApp
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Secao>

          <Secao icone={CalendarDays} titulo="Visitas agendadas">
            {dados.visitas.length === 0 ? (
              <Vazio
                texto="Nenhuma visita agendada nos seus imóveis."
                icon={CalendarDays}
                tom="ambar"
              />
            ) : (
              <Tabela
                cabecalho={["Data", "Imóvel", "Visitante", "Contato", "Situação"]}
                linhas={dados.visitas.map((v) => [
                  formatData(v.data_hora),
                  v.imovel_titulo,
                  v.visitante_nome ?? "Visitante",
                  v.visitante_telefone ?? "—",
                  VISITA_STATUS[v.status] ?? v.status,
                ])}
              />
            )}
          </Secao>

          <Secao icone={Users} titulo="Interessados">
            {dados.interessados.length === 0 ? (
              <Vazio texto="Ainda não há interessados nos seus imóveis." icon={Users} tom="azul" />
            ) : (
              <Tabela
                cabecalho={["Recebido em", "Imóvel", "Interessado", "Contato"]}
                linhas={dados.interessados.map((l) => [
                  formatData(l.created_at),
                  l.imovel_titulo,
                  l.nome ?? "Interessado",
                  l.telefone ?? "—",
                ])}
              />
            )}
          </Secao>

          <p className="mt-8 flex items-center gap-2 text-xs text-muted-foreground">
            <MessageCircle className="h-3.5 w-3.5" />
            Quer falar sobre algum interessado? Use a aba Mensagens para falar com a imob365.
          </p>
        </>
      )}
    </div>
  );
}

function Secao({
  icone: Icon,
  titulo,
  children,
}: {
  icone: typeof Eye;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8 conta-vidro rounded-2xl p-6">
      <div className="mb-4 flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">{titulo}</h2>
      </div>
      {children}
    </section>
  );
}

function Vazio({
  texto,
  icon,
  tom = "azul",
}: {
  texto: string;
  icon: typeof Activity;
  tom?: TomConta;
}) {
  return (
    <div className="conta-vidro flex flex-col items-center gap-3 rounded-2xl border-dashed px-6 py-10 text-center">
      <ContaIcone icon={icon} tom={tom} tamanho="lg" />
      <p className="max-w-sm text-sm text-muted-foreground">{texto}</p>
    </div>
  );
}

function Tabela({ cabecalho, linhas }: { cabecalho: string[]; linhas: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            {cabecalho.map((c) => (
              <th key={c} className="py-2 pr-4 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {linhas.map((celulas, i) => (
            <tr key={i}>
              {celulas.map((c, j) => (
                <td key={j} className="py-2 pr-4">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
