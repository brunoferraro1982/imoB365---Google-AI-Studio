import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/conta/meus-imoveis")({
  head: () => ({
    meta: [{ title: "Meus imóveis — imob365" }, { name: "robots", content: "noindex, follow" }],
  }),
  component: MeusImoveisPage,
});

// Destino do cadastro de proprietário. A listagem, o envio e a moderação
// chegam nas próximas fases; por ora a página só informa a administração.
function MeusImoveisPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Meus imóveis</h1>
        <p className="mt-1 text-sm text-muted-foreground">Seus anúncios aparecem aqui.</p>
      </div>

      <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm leading-relaxed">
        <strong>Administrado pela imob365.</strong> A imob365 cuida do anúncio, do atendimento e da
        negociação dos imóveis que você cadastrar.
      </div>

      <p className="text-sm text-muted-foreground">
        O cadastro e o acompanhamento dos seus anúncios estão em breve.
      </p>
    </div>
  );
}
