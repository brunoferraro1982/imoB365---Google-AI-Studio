// Fotos de anúncio PF (origem='proprietario') no bucket PRIVADO proprietario-fotos.
// Regra do dono: URL só para anúncio APROVADO (publicado, ativo e moderação aprovada),
// sempre assinada no servidor (15 min nas páginas; 7 dias nos feeds e API, via
// ttlSegundos). Anúncio PF fora disso nunca gera link.
// Fotos de tenant não passam por aqui (continuam no bucket público imovel-fotos).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { BUCKET_FOTOS_PF, TTL_URL_FOTO_PF_SEGUNDOS } from "@/lib/proprietarioFotos";

export type FotoPublicaPf = { storage_path: string; url: string };
/** undefined: imóvel de tenant (use a URL pública). null: PF não aprovado (sem link). lista: PF aprovado. */
export type MapaFotosPublicas = Record<string, FotoPublicaPf[] | null>;

/**
 * Para os imóveis informados, devolve as fotos assinadas dos anúncios PF aprovados
 * e null para anúncios PF não aprovados. Imóveis de tenant ficam fora do mapa.
 * `ttlSegundos` define a validade do link: 15 min nas páginas (padrão), 7 dias nos feeds/API.
 */
export async function resolverFotosPublicas(
  imovelIds: string[],
  ttlSegundos: number = TTL_URL_FOTO_PF_SEGUNDOS,
): Promise<MapaFotosPublicas> {
  const ids = [...new Set(imovelIds)].filter(Boolean);
  const mapa: MapaFotosPublicas = {};
  if (ids.length === 0) return mapa;

  const { data: imoveis, error } = await supabaseAdmin
    .from("imoveis")
    .select("id, origem, publicado, status, moderacao_status")
    .in("id", ids);
  if (error) throw new Error(error.message);

  const pfIds = (imoveis ?? []).filter((i) => i.origem === "proprietario");
  const aprovadosIds: string[] = [];
  for (const i of pfIds) {
    const aprovado =
      i.publicado === true && i.status === "ativo" && i.moderacao_status === "aprovado";
    if (aprovado) aprovadosIds.push(i.id);
    else mapa[i.id] = null;
  }
  if (aprovadosIds.length === 0) return mapa;

  const { data: fotos, error: errFotos } = await supabaseAdmin
    .from("imovel_fotos")
    .select("imovel_id, storage_path, capa, ordem")
    .in("imovel_id", aprovadosIds)
    .order("capa", { ascending: false })
    .order("ordem", { ascending: true });
  if (errFotos) throw new Error(errFotos.message);

  const lista = fotos ?? [];
  const caminhos = [...new Set(lista.map((f) => f.storage_path))];
  const urlPorCaminho = new Map<string, string>();
  if (caminhos.length > 0) {
    const { data: assinadas, error: errAssina } = await supabaseAdmin.storage
      .from(BUCKET_FOTOS_PF)
      .createSignedUrls(caminhos, ttlSegundos);
    if (errAssina) throw new Error(errAssina.message);
    for (const a of assinadas ?? []) {
      if (a.path && a.signedUrl && !a.error) urlPorCaminho.set(a.path, a.signedUrl);
    }
  }

  for (const id of aprovadosIds) mapa[id] = [];
  for (const f of lista) {
    const url = urlPorCaminho.get(f.storage_path);
    if (url) mapa[f.imovel_id]?.push({ storage_path: f.storage_path, url });
  }
  return mapa;
}
