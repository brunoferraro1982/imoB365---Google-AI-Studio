import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

/**
 * Quem é anunciante (proprietário PF) não depende só de `profile.tipo_usuario`.
 * O perfil pode não ter carregado ou estar com outro tipo, e um anúncio já
 * cadastrado não pode sumir do menu por causa disso.
 *
 * Anunciante = tipo_usuario 'proprietario', OU linha própria em
 * `proprietarios_perfil`, OU imóvel próprio com origem 'proprietario'.
 * As duas consultas usam RLS que já libera só o próprio dono
 * (proprietarios_perfil_read: user_id = auth.uid(); imoveis_proprietario_owner_read:
 * proprietario_user_id = auth.uid()). Nada disso amplia acesso a outros usuários.
 *
 * `carregando` fica true enquanto a checagem não terminou: quem consome deve
 * mostrar a versão base da tela, nunca o menu de um dos dois lados.
 */
export function useAnunciante(opts: { enabled?: boolean } = {}): {
  anunciante: boolean;
  carregando: boolean;
} {
  const enabled = opts.enabled ?? true;
  const { user, profile, loading } = useAuth();
  const uid = user?.id ?? null;
  const tipo = profile?.tipo_usuario ?? null;
  const tipoProprietario = tipo === "proprietario";
  // null = ainda não consultado; boolean = resultado da consulta ao banco.
  const [consultado, setConsultado] = useState<{ uid: string; dono: boolean } | null>(null);

  useEffect(() => {
    if (!enabled || loading || !uid || tipoProprietario) return;
    let ativo = true;
    Promise.all([
      supabase.from("proprietarios_perfil").select("user_id").eq("user_id", uid).maybeSingle(),
      supabase
        .from("imoveis")
        .select("id")
        .eq("origem", "proprietario")
        .eq("proprietario_user_id", uid)
        .limit(1)
        .maybeSingle(),
    ])
      .then(([perfil, imovel]) => {
        if (!ativo) return;
        setConsultado({ uid, dono: Boolean(perfil.data) || Boolean(imovel.data) });
      })
      .catch(() => {
        if (ativo) setConsultado({ uid, dono: false });
      });
    return () => {
      ativo = false;
    };
  }, [enabled, loading, uid, tipoProprietario]);

  if (!enabled || !uid || tipoProprietario) {
    return { anunciante: tipoProprietario, carregando: loading && !tipoProprietario };
  }
  const resultado = consultado && consultado.uid === uid ? consultado : null;
  return {
    anunciante: tipoProprietario || (resultado?.dono ?? false),
    carregando: loading || resultado === null,
  };
}
