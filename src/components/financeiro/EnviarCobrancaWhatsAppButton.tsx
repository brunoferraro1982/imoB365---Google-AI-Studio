import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enviarCobrancaParcelaAgora } from "@/lib/reguaCobranca.functions";

// Envio manual de cobrança por WhatsApp para uma parcela em aberto. A regra de
// quem pode enviar (admin/financeiro) é validada no servidor.
export function EnviarCobrancaWhatsAppButton({ parcelaId }: { parcelaId: string }) {
  const enviar = useServerFn(enviarCobrancaParcelaAgora);
  const [enviando, setEnviando] = useState(false);

  async function onClick() {
    setEnviando(true);
    try {
      await enviar({ data: { parcelaId } });
      toast.success("Cobrança enviada pelo WhatsApp");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao enviar a cobrança");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Button variant="ghost" size="sm" onClick={onClick} disabled={enviando}>
      <MessageCircle className="mr-1 h-4 w-4" />
      {enviando ? "Enviando…" : "Enviar cobrança"}
    </Button>
  );
}
