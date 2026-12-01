// Fotos de anúncio PF (origem='proprietario') no bucket PRIVADO proprietario-fotos.
// Regra do dono: URL só para anúncio APROVADO (publicado, ativo e moderação aprovada),
// sempre assinada no servidor (15 min nas páginas; 7 dias nos feeds e API, via
// ttlSegundos). Anúncio PF fora disso nunca gera link.
// Fotos de tenant não passam por aqui (continuam no bucket público imovel-fotos).
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { BUCKET_FOTOS_PF, TTL_URL_FOTO_PF_SEGUNDOS } from "@/lib/proprietarioFotos";

/** Divide uma lista de ids em lotes pequenos para caber na URL de consultas `in.(...)`. */
const TAMANHO_LOTE_IN = 50;
function* emLotes<T>(itens: T[]): Generator<T[]> {
  for (let i = 0; i < itens.length; i += TAMANHO_LOTE_IN) yield itens.slice(i, i + TAMANHO_LOTE_IN);
}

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

  // Consultas com `in.(...)` em lotes: uma lista grande (~180 ids) estoura o tamanho
  // da URL e o gateway devolve 502, o que derrubava a listagem inteira do site.
  const imoveis: {
    id: string;
    origem: string | null;
    publicado: boolean | null;
    status: string | null;
    moderacao_status: string | null;
  }[] = [];
  for (const lote of emLotes(ids)) {
    const { data, error } = await supabaseAdmin
      .from("imoveis")
      .select("id, origem, publicado, status, moderacao_status")
      .in("id", lote);
    if (error) throw new Error(error.message);
    imoveis.push(...(data ?? []));
  }

  const pfIds = imoveis.filter((i) => i.origem === "proprietario");
  const aprovadosIds: string[] = [];
  for (const i of pfIds) {
    const aprovado =
      i.publicado === true && i.status === "ativo" && i.moderacao_status === "aprovado";
    if (aprovado) aprovadosIds.push(i.id);
    else mapa[i.id] = null;
  }
  if (aprovadosIds.length === 0) return mapa;

  const lista: {
    imovel_id: string;
    storage_path: string;
    capa: boolean | null;
    ordem: number | null;
  }[] = [];
  for (const lote of emLotes(aprovadosIds)) {
    const { data: fotos, error: errFotos } = await supabaseAdmin
      .from("imovel_fotos")
      .select("imovel_id, storage_path, capa, ordem")
      .in("imovel_id", lote)
      .order("capa", { ascending: false })
      .order("ordem", { ascending: true });
    if (errFotos) throw new Error(errFotos.message);
    lista.push(...(fotos ?? []));
  }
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
