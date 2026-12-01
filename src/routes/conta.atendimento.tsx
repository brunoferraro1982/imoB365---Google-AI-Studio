import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Headset, Plus } from "lucide-react";
import { ContaCabecalho, ContaIcone } from "@/components/conta/ContaVisual";
import { NovoChamadoForm } from "@/components/conta/NovoChamadoForm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { STATUS_LABEL, STATUS_VARIANT, CATEGORIA_LABEL } from "@/lib/chamadosLabels";

export const Route = createFileRoute("/conta/atendimento")({
  head: () => ({ meta: [{ title: "Meus chamados — imob365" }] }),
  component: MeusChamadosPage,
});

type MeuChamado = {
  id: string;
  numero: string;
  assunto: string;
  categoria: string;
  status: string;
  created_at: string;
};

function MeusChamadosPage() {
  const [itens, setItens] = useState<MeuChamado[]>([]);
  const [loading, setLoading] = useState(true);
  const [formAberto, setFormAberto] = useState(false);
  const [ultimoNumero, setUltimoNumero] = useState<string | null>(null);

  const carregar = useCallback(() => {
    // RLS (chamados_solicitante_read) já restringe aos chamados do próprio
    // usuário logado — não precisa de RPC nem filtro extra aqui.
    return supabase
      .from("chamados")
      .select("id,numero,assunto,categoria,status,created_at")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setItens((data ?? []) as MeuChamado[]);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function aoCriarChamado(numero: string) {
    setFormAberto(false);
    setUltimoNumero(numero);
    setLoading(true);
    carregar();
  }

  const abrirFormulario = (
    <Button onClick={() => setFormAberto(true)} className="rounded-full">
      <Plus className="mr-1 h-4 w-4" />
      Abrir um chamado
    </Button>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Headset className="h-6 w-6 text-primary" />
          <ContaCabecalho icon={Headset} tom="neutro" titulo="Meus chamados" />
        </div>
        {!loading && itens.length > 0 && !formAberto && abrirFormulario}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Chamados que você abriu com a imoB365 ou com uma imobiliária parceira.
      </p>

      {ultimoNumero && !formAberto && (
        <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          Chamado {ultimoNumero} aberto. Você acompanha a resposta por aqui.
        </p>
      )}

      {formAberto && (
        <div className="mt-6">
          <NovoChamadoForm onCriado={aoCriarChamado} onCancelar={() => setFormAberto(false)} />
        </div>
      )}

      <div className="mt-8">
        {loading ? (
          <p className="text-center text-sm text-muted-foreground">Carregando…</p>
        ) : itens.length === 0 ? (
          !formAberto && (
            <div className="conta-vidro flex flex-col items-center gap-4 rounded-2xl border-dashed px-6 py-14 text-center">
              <ContaIcone icon={Headset} tom="neutro" tamanho="xl" />
              <p className="text-sm text-muted-foreground">Você ainda não abriu nenhum chamado.</p>
              <Button
                variant="link"
                onClick={() => setFormAberto(true)}
                className="h-auto p-0 text-primary"
              >
                Abrir um chamado agora
              </Button>
            </div>
          )
        ) : (
          <div className="space-y-3">
            {itens.map((c) => (
              <div key={c.id} className="conta-vidro rounded-2xl p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{c.numero}</span>
                      <Badge variant="secondary">{CATEGORIA_LABEL[c.categoria]}</Badge>
                      <Badge variant={STATUS_VARIANT[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{c.assunto}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(c.created_at).toLocaleString("pt-BR")}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
