import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { abrirChamadoLogado, listarMeusAnunciosParaChamado } from "@/lib/atendimento.functions";

const SEM_IMOVEL = "__sem_imovel__";

// Formulário de chamado para usuário logado (/conta/atendimento). Nome e
// e-mail não aparecem: o servidor usa o perfil e a sessão. O select de imóvel
// só existe para anunciante (lista vazia = não mostra o campo).
export function NovoChamadoForm({
  onCriado,
  onCancelar,
}: {
  onCriado: (numero: string) => void;
  onCancelar: () => void;
}) {
  const [assunto, setAssunto] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [imovelId, setImovelId] = useState<string>(SEM_IMOVEL);
  const [anuncios, setAnuncios] = useState<{ id: string; titulo: string }[]>([]);
  const [enviando, setEnviando] = useState(false);

  const listarFn = useServerFn(listarMeusAnunciosParaChamado);
  const abrirFn = useServerFn(abrirChamadoLogado);

  useEffect(() => {
    listarFn()
      .then((lista) => setAnuncios(lista))
      .catch(() => setAnuncios([]));
    // listarFn é estável por render do useServerFn; roda uma vez ao montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function enviar() {
    if (assunto.trim().length < 3) {
      toast.error("Informe o assunto (mínimo 3 caracteres).");
      return;
    }
    if (mensagem.trim().length < 5) {
      toast.error("Escreva sua mensagem.");
      return;
    }
    setEnviando(true);
    try {
      const resultado = await abrirFn({
        data: {
          assunto: assunto.trim(),
          mensagem: mensagem.trim(),
          imovelId: imovelId === SEM_IMOVEL ? null : imovelId,
        },
      });
      toast.success(`Chamado ${resultado.numero} aberto!`);
      onCriado(resultado.numero);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao abrir chamado");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="conta-vidro space-y-4 rounded-2xl p-5">
      <div>
        <p className="font-semibold">Novo chamado</p>
        <p className="text-xs text-muted-foreground">
          Você já está identificado — não precisa informar nome nem e-mail.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="chamado-assunto" className="text-sm font-medium">
          Assunto
        </label>
        <Input
          id="chamado-assunto"
          maxLength={120}
          placeholder="Resumo do que você precisa"
          value={assunto}
          onChange={(e) => setAssunto(e.target.value)}
        />
      </div>

      {anuncios.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Sobre um dos seus imóveis (opcional)</span>
          <Select value={imovelId} onValueChange={setImovelId}>
            <SelectTrigger aria-label="Imóvel relacionado">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SEM_IMOVEL}>Não é sobre um imóvel</SelectItem>
              {anuncios.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.titulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="chamado-mensagem" className="text-sm font-medium">
          Mensagem
        </label>
        <Textarea
          id="chamado-mensagem"
          rows={5}
          maxLength={2000}
          placeholder="Descreva sua solicitação"
          value={mensagem}
          onChange={(e) => setMensagem(e.target.value)}
        />
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onCancelar} disabled={enviando}>
          Cancelar
        </Button>
        <Button onClick={enviar} disabled={enviando}>
          {enviando ? "Enviando…" : "Abrir chamado"}
        </Button>
      </div>
    </div>
  );
}
