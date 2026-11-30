import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Mail, Send } from "lucide-react";
import { ContaCabecalho } from "@/components/conta/ContaVisual";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useAnunciante } from "@/hooks/useAnunciante";
import { ChatModule } from "@/components/chat/ChatModule";
import { iniciarConversaProprietario } from "@/lib/chat.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/conta/mensagens")({
  head: () => ({ meta: [{ title: "Mensagens com a imob365 — imob365" }] }),
  component: MensagensProprietario,
});

type ImovelOpcao = { id: string; titulo: string };

function MensagensProprietario() {
  const { loading } = useAuth();
  const { anunciante } = useAnunciante();
  const iniciar = useServerFn(iniciarConversaProprietario);
  const navigate = useNavigate();
  const [imoveis, setImoveis] = useState<ImovelOpcao[]>([]);
  const [imovelId, setImovelId] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (loading) return;
    supabase
      .from("imoveis")
      .select("id,titulo")
      .eq("origem", "proprietario")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => {
        const lista = (data ?? []) as ImovelOpcao[];
        setImoveis(lista);
        setImovelId((atual) => atual || lista[0]?.id || "");
      });
  }, [loading]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!imovelId) return toast.error("Escolha um dos seus imóveis");
    if (mensagem.trim().length < 2) return toast.error("Escreva sua mensagem");
    setEnviando(true);
    try {
      const { id } = await iniciar({ data: { imovelId, mensagem: mensagem.trim() } });
      setMensagem("");
      toast.success("Mensagem enviada para a imob365");
      navigate({ to: "/conta/chat/$id", params: { id } as any });
    } catch (err: any) {
      toast.error(err.message ?? "Não foi possível enviar a mensagem");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <Mail className="h-6 w-6 text-primary" />
        <ContaCabecalho icon={Mail} tom="azul" titulo="Mensagens" />
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Fale com a imob365 sobre seus imóveis. Suas mensagens entram na fila de atendimento da
        imob365 e serão respondidas por nossa equipe.
      </p>

      {!loading && anunciante && imoveis.length > 0 && (
        <form onSubmit={enviar} className="mt-8 max-w-2xl space-y-4 conta-vidro rounded-2xl p-6">
          <div>
            <label className="text-xs font-medium" htmlFor="imovel-msg">
              Sobre qual imóvel?
            </label>
            <select
              id="imovel-msg"
              value={imovelId}
              onChange={(e) => setImovelId(e.target.value)}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {imoveis.map((im) => (
                <option key={im.id} value={im.id}>
                  {im.titulo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium" htmlFor="mensagem-msg">
              Sua mensagem
            </label>
            <Textarea
              id="mensagem-msg"
              value={mensagem}
              onChange={(e) => setMensagem(e.target.value)}
              maxLength={4000}
              rows={4}
              placeholder="Ex.: Gostaria de tirar uma dúvida sobre o contrato deste imóvel."
            />
          </div>
          <Button type="submit" disabled={enviando}>
            <Send className="mr-2 h-4 w-4" />
            {enviando ? "Enviando…" : "Enviar para a imob365"}
          </Button>
        </form>
      )}

      <div className="mt-8">
        <ChatModule role="interessado" basePath="/conta/chat" />
      </div>
    </div>
  );
}
