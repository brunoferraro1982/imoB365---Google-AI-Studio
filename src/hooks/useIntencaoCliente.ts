import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { intencaoClienteValida, type IntencaoCliente } from "@/lib/clienteIntencao";

// Intenção do cliente (comprar/alugar/ambos) lida de profiles.intencao_cliente.
// Consulta própria (e não via useAuth) para que uma coluna nova nunca derrube o
// carregamento do perfil principal. `null` = não respondeu ou ainda carregando.
// `cast` porque types.ts (gerado) ainda não traz a coluna; regenerar depois.
export function useIntencaoCliente() {
  const { user, loading: authLoading } = useAuth();
  const [intencao, setIntencao] = useState<IntencaoCliente | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setCarregando(false);
      return;
    }
    let ativo = true;
    void (async () => {
      try {
        const { data } = await (supabase.from("profiles") as any)
          .select("intencao_cliente")
          .eq("id", user.id)
          .maybeSingle();
        if (ativo) setIntencao(intencaoClienteValida(data?.intencao_cliente) ?? null);
      } catch {
        if (ativo) setIntencao(null);
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [user, authLoading]);

  return { intencao, setIntencao, carregando };
}
