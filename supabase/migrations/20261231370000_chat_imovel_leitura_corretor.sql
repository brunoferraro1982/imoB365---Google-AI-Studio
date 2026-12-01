-- Chat: corretor do Tenant 0 precisa ler o imóvel de pessoa física (origem='proprietario')
-- quando existe uma conversa de chat desse imóvel no Tenant 0.
--
-- Causa do "Imóvel indisponível." na barra lateral do chat: a consulta de conversas faz join
-- com public.imoveis, e a RLS de imoveis oculta imóvel de proprietário de membros do tenant
-- (imoveis_members_read e imoveis_public_read_auth excluem origem='proprietario' para
-- não super_admin). O join volta vazio e conv.imovel fica null.
--
-- Esta migração adiciona UMA policy de SELECT, restrita: membro do Tenant 0 lê apenas imóvel
-- de proprietário que tenha conversa de chat no Tenant 0. Não libera listagem geral de imóveis
-- de pessoa física. Demais policies permanecem inalteradas (são permissivas e somam-se).
--
-- A checagem fica numa função SECURITY DEFINER para não depender da RLS de chat_conversations
-- dentro da avaliação da policy de imoveis.

CREATE OR REPLACE FUNCTION public.chat_imovel_pf_visivel_corretor_t0(p_imovel_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenants t
    JOIN public.chat_conversations c ON c.tenant_id = t.id
    WHERE t.slug = 'imob365'
      AND c.imovel_id = p_imovel_id
      AND public.is_member_of_tenant(auth.uid(), t.id)
  );
$$;

REVOKE ALL ON FUNCTION public.chat_imovel_pf_visivel_corretor_t0(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.chat_imovel_pf_visivel_corretor_t0(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.chat_imovel_pf_visivel_corretor_t0(uuid) TO authenticated;

DROP POLICY IF EXISTS imoveis_chat_corretor_t0_read ON public.imoveis;
CREATE POLICY imoveis_chat_corretor_t0_read ON public.imoveis
  FOR SELECT TO authenticated
  USING (
    origem = 'proprietario'
    AND public.chat_imovel_pf_visivel_corretor_t0(id)
  );
