import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Camera, ImagePlus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { comprimirImagem } from "@/lib/imageCompress";
import { obterFotosAnuncioProprietario } from "@/lib/fotosPrivadas.functions";
import { mensagemErroAnuncio } from "@/lib/proprietarioPublicacao";
import {
  BUCKET_FOTOS_PF,
  caminhoFoto,
  fotosFaltando,
  novaFotoSchema,
  validarArquivoFoto,
} from "@/lib/proprietarioFotos";

type Foto = { id: string; storage_path: string; capa: boolean; ordem: number };

type Props = {
  imovelId: string;
  tenantId: string;
  donoUid: string;
  /** Fotos só podem mudar com o anúncio em rascunho ou recusado. */
  editavel: boolean;
  minFotos: number;
  /** Teto de fotos por anúncio (proprietario_config.max_fotos). */
  maxFotos: number;
  /** Avisa o pai sempre que a contagem de fotos muda (ex.: revisão antes do envio). */
  onTotalChange?: (total: number) => void;
};

export function FotosAnuncioSection({
  imovelId,
  tenantId,
  donoUid,
  editavel,
  minFotos,
  maxFotos,
  onTotalChange,
}: Props) {
  const [fotos, setFotos] = useState<Foto[]>([]);
  // URLs assinadas (15 min) geradas no servidor: o bucket é privado.
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [arrastando, setArrastando] = useState(false);

  async function carregar() {
    const { data, error } = await supabase
      .from("imovel_fotos")
      .select("id,storage_path,capa,ordem,created_at")
      .eq("imovel_id", imovelId)
      .order("ordem")
      .order("created_at");
    if (error) {
      toast.error("Não foi possível carregar as fotos agora. Tente novamente em instantes.");
    }
    const lista = (data as Foto[] | null) ?? [];
    setFotos(lista);
    onTotalChange?.(lista.length);
    setCarregando(false);
    if (lista.length > 0) {
      try {
        const assinadas = await obterFotosAnuncioProprietario({ data: { imovelId } });
        setUrls(Object.fromEntries(assinadas.map((f) => [f.id, f.url])));
      } catch {
        toast.error("Não foi possível carregar a prévia das fotos agora.");
      }
    } else {
      setUrls({});
    }
  }

  useEffect(() => {
    setCarregando(true);
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imovelId]);

  const restante = maxFotos - fotos.length;
  const faltam = fotosFaltando(fotos.length, minFotos);

  async function enviar(arquivos: File[]) {
    if (!editavel || arquivos.length === 0) return;
    if (restante <= 0) {
      toast.error(
        `Limite de ${maxFotos} fotos por imóvel atingido. Remova alguma foto para adicionar outra.`,
      );
      return;
    }
    if (arquivos.length > restante) {
      toast.error(
        `Só cabem mais ${restante} foto(s), o limite é ${maxFotos} por imóvel. ${arquivos.length - restante} foi(ram) ignorada(s).`,
      );
    }

    setOcupado(true);
    let ordem = fotos.length;
    let temCapa = fotos.some((f) => f.capa);
    try {
      for (const original of arquivos.slice(0, restante)) {
        const erro = validarArquivoFoto(original);
        if (erro) {
          toast.error(`${original.name}: ${erro}`);
          continue;
        }

        // Comprime no cliente (máx. 1920px, WebP). Se o navegador não decodifica, devolve o original.
        const arquivo = await comprimirImagem(original);
        if (arquivo.type !== "image/webp") {
          toast.error(`${original.name}: não foi possível processar esta imagem.`);
          continue;
        }

        const path = caminhoFoto(donoUid, imovelId, crypto.randomUUID());
        const payload = {
          imovel_id: imovelId,
          tenant_id: tenantId,
          storage_path: path,
          ordem,
          capa: !temCapa,
        };
        const valido = novaFotoSchema.safeParse(payload);
        if (!valido.success) {
          toast.error(`${original.name}: ${valido.error.issues[0]?.message ?? "dados inválidos"}`);
          continue;
        }

        const { error: upErr } = await supabase.storage
          .from(BUCKET_FOTOS_PF)
          .upload(path, arquivo, { cacheControl: "3600", contentType: "image/webp" });
        if (upErr) {
          toast.error(`${original.name}: falha no envio. Tente novamente`);
          continue;
        }

        const { error: insErr } = await supabase.from("imovel_fotos").insert(valido.data);
        if (insErr) {
          await supabase.storage.from(BUCKET_FOTOS_PF).remove([path]);
          const msg =
            insErr.code === "42501"
              ? "Não é possível alterar as fotos deste anúncio agora."
              : mensagemErroAnuncio(insErr.message);
          toast.error(msg);
          break;
        }
        ordem += 1;
        temCapa = true;
      }
    } finally {
      setOcupado(false);
      await carregar();
    }
  }

  function onEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    void enviar(arquivos);
  }

  function onSoltar(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setArrastando(false);
    void enviar(Array.from(e.dataTransfer.files ?? []));
  }

  // Grava uma linha e confere se o banco aceitou (RLS pode bloquear sem erro).
  async function atualizarFoto(id: string, patch: Partial<Pick<Foto, "ordem" | "capa">>) {
    const { data, error } = await supabase
      .from("imovel_fotos")
      .update(patch)
      .eq("id", id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) throw new Error("Foto não atualizada.");
  }

  async function mover(index: number, direcao: -1 | 1) {
    const alvo = index + direcao;
    if (alvo < 0 || alvo >= fotos.length) return;
    const nova = [...fotos];
    [nova[index], nova[alvo]] = [nova[alvo], nova[index]];
    setOcupado(true);
    try {
      await Promise.all(
        nova.map((f, i) => (f.ordem !== i ? atualizarFoto(f.id, { ordem: i }) : null)),
      );
    } catch (e) {
      toast.error(mensagemErroAnuncio(e));
    } finally {
      setOcupado(false);
      await carregar();
    }
  }

  async function definirCapa(id: string) {
    setOcupado(true);
    try {
      const { error } = await supabase
        .from("imovel_fotos")
        .update({ capa: false })
        .eq("imovel_id", imovelId)
        .eq("capa", true);
      if (error) throw new Error(error.message);
      await atualizarFoto(id, { capa: true });
    } catch (e) {
      toast.error(mensagemErroAnuncio(e));
    } finally {
      setOcupado(false);
      await carregar();
    }
  }

  async function remover(foto: Foto) {
    setOcupado(true);
    try {
      const { data, error } = await supabase
        .from("imovel_fotos")
        .delete()
        .eq("id", foto.id)
        .select("id");
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) throw new Error("Foto não removida.");
      await supabase.storage.from(BUCKET_FOTOS_PF).remove([foto.storage_path]);

      const restantes = fotos.filter((f) => f.id !== foto.id);
      if (foto.capa && restantes.length > 0) {
        await atualizarFoto(restantes[0].id, { capa: true });
      }
    } catch (e) {
      toast.error(mensagemErroAnuncio(e));
    } finally {
      setOcupado(false);
      await carregar();
    }
  }

  const podeAdicionar = editavel && restante > 0 && !ocupado;

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          <Camera className="mr-2 inline h-5 w-5 text-primary" />
          Fotos do anúncio
        </h2>
        {editavel ? (
          <label
            className={`inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground ${
              podeAdicionar ? "cursor-pointer hover:opacity-90" : "cursor-not-allowed opacity-60"
            }`}
          >
            <ImagePlus className="h-4 w-4" />
            {ocupado ? "Enviando…" : "Adicionar fotos"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={onEscolher}
              disabled={!podeAdicionar}
            />
          </label>
        ) : null}
      </div>

      <p className="text-sm text-muted-foreground">
        {fotos.length} enviada(s). Você pode enviar até {maxFotos} fotos.{" "}
        {faltam > 0
          ? `Para enviar para análise, faltam ${faltam} foto(s) (mínimo de ${minFotos}).`
          : `Mínimo de ${minFotos} foto(s) atingido.`}{" "}
        JPEG, PNG ou WebP, até 5 MB cada.
      </p>

      {!editavel ? (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          As fotos ficam travadas enquanto o anúncio está em análise ou publicado. Para trocar fotos
          de um anúncio publicado, use o reenvio para análise.
        </p>
      ) : null}

      {editavel ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setArrastando(true);
          }}
          onDragLeave={() => setArrastando(false)}
          onDrop={onSoltar}
          className={`rounded-lg border-2 border-dashed py-6 text-center text-sm text-muted-foreground transition-colors ${
            arrastando ? "border-primary bg-primary/5" : "border-border"
          }`}
        >
          Arraste fotos aqui ou use o botão acima.
        </div>
      ) : null}

      {carregando ? (
        <p className="text-sm text-muted-foreground">Carregando fotos…</p>
      ) : fotos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma foto enviada ainda.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {fotos.map((foto, index) => (
            <li key={foto.id} className="space-y-2 rounded-lg border border-border p-2">
              <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-muted">
                <img
                  src={urls[foto.id] ?? ""}
                  alt={`Foto ${index + 1} do anúncio`}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
                {foto.capa ? (
                  <span className="absolute left-2 top-2 rounded bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                    Capa
                  </span>
                ) : null}
              </div>
              {editavel ? (
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Mover para cima"
                    onClick={() => mover(index, -1)}
                    disabled={ocupado || index === 0}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Mover para baixo"
                    onClick={() => mover(index, 1)}
                    disabled={ocupado || index === fotos.length - 1}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Definir como capa"
                    onClick={() => definirCapa(foto.id)}
                    disabled={ocupado || foto.capa}
                  >
                    <Star className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label="Remover foto"
                    onClick={() => remover(foto)}
                    disabled={ocupado}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
