// Cliente: resolve a URL de foto para exibição pública.
// Tenant: URL pública do bucket imovel-fotos (inalterada).
// PF aprovado: URL assinada de 15 min vinda do servidor.
// PF não aprovado: '' (nenhuma imagem, nenhum link).
import { useEffect, useState } from "react";
import { imovelFotoUrl } from "@/lib/format";
import { obterFotosPublicasImoveis } from "@/lib/fotosPrivadas.functions";
import type { MapaFotosPublicas } from "@/lib/fotosPublicas.server";

export type { MapaFotosPublicas };

export async function buscarFotosPublicas(imovelIds: string[]): Promise<MapaFotosPublicas> {
  const ids = [...new Set(imovelIds)].filter(Boolean);
  const mapa: MapaFotosPublicas = {};
  for (let i = 0; i < ids.length; i += 200) {
    const parte = await obterFotosPublicasImoveis({ data: { imovelIds: ids.slice(i, i + 200) } });
    Object.assign(mapa, parte);
  }
  return mapa;
}

/**
 * Mapa de fotos públicas para a lista de imóveis exibida. Devolve null enquanto carrega:
 * nesse intervalo `urlFotoPublica` não gera link, para nunca cair na URL pública de um PF.
 */
export function useFotosPublicas(imovelIds: string[]): MapaFotosPublicas | null {
  const chave = [...new Set(imovelIds)].sort().join(",");
  const [mapa, setMapa] = useState<MapaFotosPublicas | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!chave) {
      setMapa({});
      return;
    }
    buscarFotosPublicas(chave.split(","))
      .then((m) => vivo && setMapa(m))
      .catch(() => vivo && setMapa({}));
    return () => {
      vivo = false;
    };
  }, [chave]);
  return mapa;
}

/** URL de exibição de uma foto. '' quando o mapa ainda carrega, o anúncio PF não está aprovado ou a foto não foi assinada. */
export function urlFotoPublica(
  mapa: MapaFotosPublicas | null,
  imovelId: string,
  storagePath: string | null | undefined,
): string {
  if (!storagePath || !mapa) return "";
  const r = mapa[imovelId];
  if (r === undefined) return imovelFotoUrl(storagePath);
  if (r === null) return "";
  return r.find((f) => f.storage_path === storagePath)?.url ?? "";
}
