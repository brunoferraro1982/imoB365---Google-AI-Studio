import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { slugify } from "@/lib/format";
import { emptyImovel, type ImovelFormData } from "@/components/imoveis/ImovelForm";
import { toast } from "sonner";

const TITULO_PLACEHOLDER = "Novo imóvel (rascunho)";

function chaveRascunho(tenantId: string, userId: string) {
  return `imob365:imovel-rascunho:${tenantId}:${userId}`;
}

function lerIdRascunho(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function gravarIdRascunho(key: string, id: string) {
  try {
    sessionStorage.setItem(key, id);
  } catch {
    /* sessionStorage indisponível: sem reaproveitamento entre remontagens */
  }
}

/**
 * Garante UM único rascunho de imóvel por usuário enquanto ele não publica.
 *
 * Antes, cada montagem da tela inseria uma linha nova em `imoveis`. Qualquer
 * remontagem ou recarga criava outro rascunho vazio, e as fotos já enviadas
 * ficavam presas no anterior, o que levava a reenviar tudo (27/32 fotos e
 * rascunhos com preço 0 no banco).
 *
 * Agora o id do rascunho fica em sessionStorage e é reaproveitado enquanto a
 * linha continuar sendo um rascunho não publicado deste usuário. Os dados já
 * salvos voltam em `initialData`, então o formulário não reabre vazio. Ao
 * publicar, a linha deixa de ser rascunho e a próxima abertura cria outra.
 */
export function useImovelDraft(tenantId: string | null | undefined, userId: string | undefined) {
  const [savedId, setSavedId] = useState<string | null>(null);
  const [initialData, setInitialData] = useState<ImovelFormData | null>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasUserSaved, setHasUserSaved] = useState(false);
  const ensuring = useRef(false);

  useEffect(() => {
    if (!tenantId || !userId || savedId || ensuring.current) return;
    ensuring.current = true;
    const key = chaveRascunho(tenantId, userId);

    (async () => {
      const idGuardado = lerIdRascunho(key);
      if (idGuardado) {
        const { data: existente } = await supabase
          .from("imoveis")
          .select("*")
          .eq("id", idGuardado)
          .eq("tenant_id", tenantId)
          .eq("created_by", userId)
          .eq("status", "rascunho")
          .eq("publicado", false)
          .maybeSingle();
        if (existente) {
          const row = existente as Record<string, unknown>;
          const restaurado: Record<string, unknown> = { ...emptyImovel };
          for (const k of Object.keys(emptyImovel)) {
            if (row[k] === null || row[k] === undefined) continue;
            // O título do placeholder inicial não é conteúdo do corretor: o campo volta vazio.
            if (k === "titulo" && row[k] === TITULO_PLACEHOLDER) continue;
            restaurado[k] = row[k];
          }
          ensuring.current = false;
          setInitialData(restaurado as unknown as ImovelFormData);
          setHasUserSaved(row.titulo !== TITULO_PLACEHOLDER);
          setSavedId(idGuardado);
          setReady(true);
          return;
        }
      }

      const slug = `rascunho-${Date.now().toString(36)}`;
      const { data: inserted, error } = await supabase
        .from("imoveis")
        .insert({
          tenant_id: tenantId,
          created_by: userId,
          titulo: TITULO_PLACEHOLDER,
          slug,
        } as any)
        .select("id")
        .single();
      ensuring.current = false;
      if (error) {
        toast.error("Erro ao iniciar o cadastro: " + error.message);
        return;
      }
      gravarIdRascunho(key, inserted!.id);
      setInitialData(null);
      setSavedId(inserted!.id);
      setReady(true);
    })();
  }, [tenantId, userId, savedId]);

  async function save(data: ImovelFormData, action: "save" | "publish" | "unpublish" = "save") {
    if (!savedId) {
      toast.error("Aguarde a inicialização do cadastro e tente novamente.");
      return;
    }
    setSaving(true);
    const slug = data.slug || slugify(data.titulo);
    const { error } = await supabase
      .from("imoveis")
      .update({
        ...data,
        finalidade: data.finalidade as "venda" | "aluguel" | "temporada",
        tipo: data.tipo as never,
        status: data.status as never,
        slug,
        publicado_em: data.publicado ? new Date().toISOString() : null,
      } as any)
      .eq("id", savedId);
    setSaving(false);
    if (error) {
      toast.error("Erro ao salvar: " + error.message);
      return;
    }
    setHasUserSaved(true);
    toast.success(action === "publish" ? "Imóvel publicado no site" : "Imóvel salvo");
  }

  return { savedId, initialData, ready, saving, hasUserSaved, save };
}
