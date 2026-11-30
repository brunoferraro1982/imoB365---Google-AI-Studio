import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// Texto vigente dos termos, lido do banco (RPC pública termos_vigentes).
// Nunca usar texto fixo no código: a versão exibida e a gravada no aceite vêm daqui.
export type TipoTermo = "proprietario" | "imovel";

export type TermoVigente = {
  versao: number;
  texto: string;
  hash_texto: string;
};

export async function buscarTermoVigente(tipo: TipoTermo): Promise<TermoVigente | null> {
  const { data, error } = await supabase.rpc("termos_vigentes", { p_tipo: tipo });
  if (error) throw new Error(error.message);
  const linha = Array.isArray(data) ? data[0] : undefined;
  if (!linha) return null;
  return { versao: linha.versao, texto: linha.texto ?? "", hash_texto: linha.hash_texto };
}

export function useTermoVigente(tipo: TipoTermo) {
  const [termo, setTermo] = useState<TermoVigente | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    buscarTermoVigente(tipo)
      .then((t) => {
        if (!ativo) return;
        setTermo(t);
        setErro(t ? null : "Termos indisponíveis no momento.");
      })
      .catch((e: unknown) => {
        if (!ativo) return;
        setTermo(null);
        setErro(e instanceof Error ? e.message : "Não foi possível carregar os termos.");
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [tipo]);

  return { termo, carregando, erro };
}
