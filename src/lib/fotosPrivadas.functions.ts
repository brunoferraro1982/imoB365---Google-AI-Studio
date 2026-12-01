import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { BUCKET_FOTOS_PF, TTL_URL_FOTO_PF_SEGUNDOS } from "@/lib/proprietarioFotos";
import { resolverFotosPublicas, type MapaFotosPublicas } from "@/lib/fotosPublicas.server";

const uuid = z.string().uuid();

export type FotoAnuncioPf = {
  id: string;
  storage_path: string;
  capa: boolean;
  ordem: number;
  url: string;
};

/**
 * Tela do dono (/conta/imovel/$id): fotos do PRÓPRIO anúncio com URL assinada de 15 min.
 * A RLS de imovel_fotos e do bucket proprietario-fotos devolve só fotos do próprio dono
 * (ou do super_admin), então a checagem de propriedade fica no banco, não só aqui.
 */
export const obterFotosAnuncioProprietario = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: { imovelId: string }) => z.object({ imovelId: uuid }).parse(d))
  .handler(async ({ context, data }): Promise<FotoAnuncioPf[]> => {
    const { data: fotos, error } = await context.supabase
      .from("imovel_fotos")
      .select("id, storage_path, capa, ordem")
      .eq("imovel_id", data.imovelId)
      .order("capa", { ascending: false })
      .order("ordem", { ascending: true });
    if (error) throw new Error(error.message);
    const lista = fotos ?? [];
    if (lista.length === 0) return [];

    const { data: assinadas, error: errAssina } = await context.supabase.storage
      .from(BUCKET_FOTOS_PF)
      .createSignedUrls(
        lista.map((f) => f.storage_path),
        TTL_URL_FOTO_PF_SEGUNDOS,
      );
    if (errAssina) throw new Error(errAssina.message);
    const urlPorCaminho = new Map(
      (assinadas ?? []).filter((a) => a.signedUrl && !a.error).map((a) => [a.path, a.signedUrl]),
    );
    return lista.flatMap((f) => {
      const url = urlPorCaminho.get(f.storage_path);
      return url ? [{ ...f, url }] : [];
    });
  });

/**
 * Exibição pública: para imóveis PF aprovados devolve URLs assinadas (15 min);
 * para PF não aprovado devolve null (nunca gera link); imóvel de tenant fica fora do mapa.
 * Sem login (vitrine pública). Os IDs são conferidos no banco, não confiados ao cliente.
 */
export const obterFotosPublicasImoveis = createServerFn({ method: "POST" })
  .validator((d: { imovelIds: string[] }) =>
    z.object({ imovelIds: z.array(uuid).max(200) }).parse(d),
  )
  .handler(async ({ data }): Promise<MapaFotosPublicas> => {
    return resolverFotosPublicas(data.imovelIds);
  });
