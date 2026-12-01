import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Headset, Home, Mail, MessageCircle, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ContaCabecalho } from "@/components/conta/ContaVisual";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAnunciante } from "@/hooks/useAnunciante";
import { useChatRealtime } from "@/hooks/useChatRealtime";
import { ChatModule } from "@/components/chat/ChatModule";
import {
  getMessages,
  iniciarConversaProprietario,
  listConversations,
  markRead,
  sendMessage,
} from "@/lib/chat.functions";
import { situacaoAnuncio } from "@/lib/proprietarioPublicacao";
import { STATUS_LABEL, STATUS_VARIANT, CATEGORIA_LABEL } from "@/lib/chamadosLabels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/conta/mensagens")({
  head: () => ({ meta: [{ title: "Fale com a imob365 — imob365" }] }),
  component: MensagensPage,
});

/** Canal único do anunciante: uma página com conversas por imóvel e os chamados. */
function MensagensPage() {
  const { loading } = useAuth();
  const { anunciante, carregando } = useAnunciante();
  if (loading || carregando) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Carregando conversas">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }
  return anunciante ? <FaleComImob365 /> : <MensagensCliente />;
}

/** Cliente comum: mantém o chat de sempre, sem o canal do anunciante. */
function MensagensCliente() {
  return (
    <div>
      <div className="flex items-center gap-2">
        <Mail className="h-6 w-6 text-primary" />
        <ContaCabecalho icon={Mail} tom="azul" titulo="Mensagens" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Suas conversas com a imob365 e com corretores aparecem aqui.
      </p>
      <div className="mt-8">
        <ChatModule role="interessado" basePath="/conta/chat" />
      </div>
    </div>
  );
}

type ImovelItem = {
  id: string;
  titulo: string;
  publicado: boolean;
  status: string;
  moderacao_status: string | null;
};

type ConversaItem = {
  id: string;
  imovelId: string;
  myRole: "interessado" | "corretor";
  lastMessagePreview: string | null;
  unread: number;
};

type MeuChamado = {
  id: string;
  numero: string;
  assunto: string;
  categoria: string;
  status: string;
  created_at: string;
};

type Selecao = { tipo: "imovel"; imovelId: string } | { tipo: "chamados" } | null;

const MSG_ENVIO_FALHOU =
  "Não foi possível enviar sua mensagem agora. Tente novamente em instantes.";

function FaleComImob365() {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const qc = useQueryClient();
  const listar = useServerFn(listConversations);
  const [imoveis, setImoveis] = useState<ImovelItem[] | null>(null);
  const [erroImoveis, setErroImoveis] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [selecao, setSelecao] = useState<Selecao>(null);

  useEffect(() => {
    if (!uid) return;
    let ativo = true;
    setErroImoveis(false);
    supabase
      .from("imoveis")
      .select("id,titulo,publicado,status,moderacao_status")
      .eq("origem", "proprietario")
      .eq("proprietario_user_id", uid)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (!ativo) return;
        if (error) {
          setErroImoveis(true);
          return;
        }
        setImoveis((data ?? []) as ImovelItem[]);
      });
    return () => {
      ativo = false;
    };
  }, [uid, tentativa]);

  // Só conversas em que o próprio anunciante é o interessado (o canal dele com a imob365).
  // Filtro "todas", nunca "comprando": o anunciante não compra nada por aqui.
  const convsQuery = useQuery({
    queryKey: ["chat", "conversations", "anunciante"],
    queryFn: () => listar({ data: { filter: "todas" } }),
  });
  const conversas = ((convsQuery.data?.items ?? []) as ConversaItem[]).filter(
    (c) => c.myRole === "interessado",
  );
  const conversaPorImovel = new Map(conversas.map((c) => [c.imovelId, c] as const));

  // Em tela larga, abre o primeiro imóvel direto (no celular a lista aparece primeiro).
  useEffect(() => {
    if (selecao || !imoveis || imoveis.length === 0) return;
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches) {
      setSelecao({ tipo: "imovel", imovelId: imoveis[0].id });
    }
  }, [imoveis, selecao]);

  const imovelSelecionado =
    selecao?.tipo === "imovel" ? (imoveis ?? []).find((i) => i.id === selecao.imovelId) : null;

  return (
    <div>
      <ContaCabecalho icon={Mail} tom="azul" titulo="Fale com a imob365" />
      <p className="mt-2 text-sm text-muted-foreground">
        Fale com a imob365. Nossa equipe responde sobre o seu imóvel.
      </p>

      <div
        className={cn(
          "mt-6 grid min-h-[480px] overflow-hidden rounded-2xl border border-border bg-card md:h-[calc(100vh-16rem)] md:max-h-[680px] md:grid-cols-[300px_1fr]",
        )}
      >
        {/* Coluna 1: imóveis e assuntos */}
        <aside
          className={cn(
            "flex min-h-0 flex-col border-r border-border",
            selecao && "hidden md:flex",
          )}
        >
          <div className="border-b border-border p-4">
            <h2 className="text-sm font-semibold">Conversas por imóvel</h2>
          </div>
          <div className="flex-1 overflow-y-auto">
            {erroImoveis ? (
              <div className="space-y-3 p-4 text-center">
                <p className="text-sm text-muted-foreground">
                  Não foi possível carregar seus imóveis agora.
                </p>
                <Button variant="outline" size="sm" onClick={() => setTentativa((n) => n + 1)}>
                  Tentar de novo
                </Button>
              </div>
            ) : imoveis === null ? (
              <div className="space-y-3 p-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : imoveis.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">
                Você ainda não tem imóveis anunciados. Cadastre um imóvel para conversar com a
                imob365 sobre ele.
              </p>
            ) : (
              imoveis.map((im) => {
                const conv = conversaPorImovel.get(im.id);
                const ativo = selecao?.tipo === "imovel" && selecao.imovelId === im.id;
                return (
                  <button
                    key={im.id}
                    type="button"
                    onClick={() => setSelecao({ tipo: "imovel", imovelId: im.id })}
                    aria-current={ativo ? "true" : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 border-b border-border/60 p-3 text-left transition-colors hover:bg-muted/60",
                      ativo && "bg-muted",
                    )}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <Home className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{im.titulo}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {conv?.lastMessagePreview ?? situacaoAnuncio(im).label}
                      </span>
                    </span>
                    {conv && conv.unread > 0 ? (
                      <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                        {conv.unread}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}

            <p className="px-4 pb-2 pt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Outros assuntos
            </p>
            <button
              type="button"
              onClick={() => setSelecao({ tipo: "chamados" })}
              aria-current={selecao?.tipo === "chamados" ? "true" : undefined}
              className={cn(
                "flex w-full items-center gap-3 border-b border-border/60 p-3 text-left transition-colors hover:bg-muted/60",
                selecao?.tipo === "chamados" && "bg-muted",
              )}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <Headset className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">Chamados e suporte</span>
                <span className="block truncate text-xs text-muted-foreground">
                  Assuntos sem relação com um imóvel
                </span>
              </span>
            </button>
          </div>
        </aside>

        {/* Coluna 2: conversa ou chamados */}
        <section className={cn("flex min-h-0 min-w-0 flex-col", !selecao && "hidden md:flex")}>
          {selecao === null ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
              Escolha um imóvel ou um assunto para ver a conversa.
            </div>
          ) : selecao.tipo === "chamados" ? (
            <PainelChamados onVoltar={() => setSelecao(null)} />
          ) : imovelSelecionado ? (
            <ConversaImovel
              key={imovelSelecionado.id}
              imovel={imovelSelecionado}
              conversaId={conversaPorImovel.get(imovelSelecionado.id)?.id ?? null}
              onVoltar={() => setSelecao(null)}
              onCriada={() => qc.invalidateQueries({ queryKey: ["chat"] })}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
              Este imóvel não está disponível.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ConversaImovel({
  imovel,
  conversaId,
  onVoltar,
  onCriada,
}: {
  imovel: ImovelItem;
  conversaId: string | null;
  onVoltar: () => void;
  onCriada: () => void;
}) {
  const qc = useQueryClient();
  const getMsgs = useServerFn(getMessages);
  const enviarFn = useServerFn(sendMessage);
  const iniciar = useServerFn(iniciarConversaProprietario);
  const marcarLida = useServerFn(markRead);
  const [texto, setTexto] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  useChatRealtime(conversaId ?? undefined);

  const msgsQuery = useQuery({
    queryKey: ["chat", "messages", conversaId],
    queryFn: () => getMsgs({ data: { conversationId: conversaId! } }),
    enabled: !!conversaId,
  });

  const total = msgsQuery.data?.items?.length ?? 0;

  // Marca como lida ao abrir e a cada mensagem nova.
  useEffect(() => {
    if (!conversaId || !msgsQuery.data) return;
    marcarLida({ data: { conversationId: conversaId } })
      .then(() => {
        qc.invalidateQueries({ queryKey: ["chat", "conversations"] });
        qc.invalidateQueries({ queryKey: ["chat", "unread"] });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversaId, total]);

  useEffect(() => {
    if (scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
    }
  }, [total, conversaId]);

  const enviar = useMutation({
    mutationFn: async (content: string) => {
      if (conversaId) {
        await enviarFn({ data: { conversationId: conversaId, content, kind: "text" } });
        return null;
      }
      const { id } = await iniciar({ data: { imovelId: imovel.id, mensagem: content } });
      return id;
    },
    onSuccess: (novaId) => {
      setTexto("");
      qc.invalidateQueries({ queryKey: ["chat"] });
      if (novaId) onCriada();
    },
    onError: (e) => {
      const m = e instanceof Error ? e.message : "";
      toast.error(/muitas conversas/i.test(m) ? m : MSG_ENVIO_FALHOU);
    },
  });

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const content = texto.trim();
    if (!content) return;
    if (!conversaId && content.length < 2) {
      toast.error("Escreva sua mensagem");
      return;
    }
    enviar.mutate(content);
  }

  const situacao = situacaoAnuncio(imovel).label;

  return (
    <>
      <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-3">
        <button className="md:hidden" onClick={onVoltar} aria-label="Voltar">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{imovel.titulo}</p>
          <p className="truncate text-xs text-muted-foreground">Equipe imob365 · {situacao}</p>
        </div>
      </header>

      <div className="flex items-center gap-2 border-b border-border bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-200">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        Nunca compartilhe senhas, códigos ou dados bancários por este chat.
      </div>

      <div ref={scroller} className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
        {conversaId && msgsQuery.isLoading ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Carregando mensagens…</p>
        ) : null}
        {conversaId && msgsQuery.isError ? (
          <div className="space-y-2 py-6 text-center text-sm text-muted-foreground">
            <p>Não foi possível carregar a conversa.</p>
            <Button variant="outline" size="sm" onClick={() => msgsQuery.refetch()}>
              Tentar de novo
            </Button>
          </div>
        ) : null}
        {(msgsQuery.data?.items ?? []).map((m: any) => {
          const mine = m.sender_role === "interessado";
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-sm",
                  mine
                    ? "rounded-tr-none bg-primary text-primary-foreground"
                    : "rounded-tl-none border border-border/40 bg-muted text-foreground",
                )}
              >
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
                <div className="mt-1 flex items-center justify-end gap-1 text-[10px]">
                  <span className={mine ? "text-primary-foreground/75" : "text-muted-foreground"}>
                    {new Date(m.created_at).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
        {!conversaId || (total === 0 && !msgsQuery.isLoading) ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-muted-foreground">
            <MessageCircle className="h-8 w-8 text-muted-foreground/50" />
            <p>
              {conversaId
                ? "Nenhuma mensagem ainda."
                : `Envie sua primeira mensagem sobre ${imovel.titulo}.`}
            </p>
          </div>
        ) : null}
      </div>

      <form onSubmit={submit} className="flex items-end gap-2 border-t border-border bg-card p-3">
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Escreva para a equipe da imob365…"
          rows={1}
          maxLength={4000}
          aria-label="Mensagem para a imob365"
          className="max-h-32 min-h-[40px] resize-none"
        />
        <Button
          type="submit"
          size="icon"
          disabled={enviar.isPending || !texto.trim()}
          aria-label="Enviar mensagem"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
      <p className="bg-card px-3 pb-2 text-[11px] text-muted-foreground">
        Clique em Enviar para mandar a mensagem
      </p>
    </>
  );
}

function PainelChamados({ onVoltar }: { onVoltar: () => void }) {
  const chamadosQuery = useQuery({
    queryKey: ["chamados", "meus"],
    queryFn: async () => {
      // RLS (chamados_solicitante_read) já restringe aos chamados do próprio usuário.
      const { data, error } = await supabase
        .from("chamados")
        .select("id,numero,assunto,categoria,status,created_at")
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as MeuChamado[];
    },
  });

  return (
    <>
      <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-3">
        <button className="md:hidden" onClick={onVoltar} aria-label="Voltar">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">Chamados e suporte</p>
          <p className="truncate text-xs text-muted-foreground">
            Chamados que você abriu com a imob365 ou com uma imobiliária parceira.
          </p>
        </div>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {chamadosQuery.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : chamadosQuery.isError ? (
          <div className="space-y-2 py-6 text-center text-sm text-muted-foreground">
            <p>Não foi possível carregar seus chamados agora.</p>
            <Button variant="outline" size="sm" onClick={() => chamadosQuery.refetch()}>
              Tentar de novo
            </Button>
          </div>
        ) : (chamadosQuery.data ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Você ainda não abriu nenhum chamado.{" "}
            <a href="/atendimento" className="text-primary underline">
              Abrir um chamado agora
            </a>
            .
          </p>
        ) : (
          (chamadosQuery.data ?? []).map((c) => (
            <div key={c.id} className="rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{c.numero}</span>
                <Badge variant="secondary">{CATEGORIA_LABEL[c.categoria]}</Badge>
                <Badge variant={STATUS_VARIANT[c.status]}>{STATUS_LABEL[c.status]}</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{c.assunto}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(c.created_at).toLocaleString("pt-BR")}
              </p>
            </div>
          ))
        )}
      </div>
    </>
  );
}
