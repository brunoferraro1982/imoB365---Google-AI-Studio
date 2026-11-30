-- Chat: congela campos sensíveis no UPDATE.
--
-- As policies chat_msg_update e chat_conv_update deixavam o interessado (e também
-- qualquer membro) reescrever a linha inteira. Os RLS atuais continuam valendo
-- (quem pode atualizar); estas triggers restringem O QUE pode mudar:
--
-- chat_messages: conteúdo e autoria são imutáveis para todos (exceto service_role e
--   sessão direta de DBA). Só read_at pode ser alterado (marcar como lida), uma
--   única vez. É exatamente o uso de markRead() em src/lib/chat.functions.ts.
--
-- chat_conversations:
--   * id, tenant_id, imovel_id, interessado_user_id e created_at são imutáveis para
--     todos (nenhum fluxo do app altera esses campos depois da criação);
--   * corretor_user_id só pode ser alterado por membro do tenant (o corretor assume
--     a conversa; o interessado não escolhe nem troca o corretor).
--   * contadores e prévia (last_*, unread_*) continuam livres para ambos os lados,
--     pois deliverMessage() e markRead() os atualizam.
--
-- INSERT de mensagens e de conversas não é afetado.

CREATE OR REPLACE FUNCTION public.tg_chat_messages_update_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF session_user IN ('postgres', 'supabase_admin') OR coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
    RAISE EXCEPTION 'Mensagem do chat não pode ser editada (apenas marcar como lida)'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.read_at IS NOT NULL AND NEW.read_at IS DISTINCT FROM OLD.read_at THEN
    RAISE EXCEPTION 'Leitura da mensagem já registrada'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS tg_chat_messages_update_guard ON public.chat_messages;
CREATE TRIGGER tg_chat_messages_update_guard
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.tg_chat_messages_update_guard();

CREATE OR REPLACE FUNCTION public.tg_chat_conversations_update_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF session_user IN ('postgres', 'supabase_admin') OR coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.imovel_id IS DISTINCT FROM OLD.imovel_id
     OR NEW.interessado_user_id IS DISTINCT FROM OLD.interessado_user_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Dados de identificação da conversa não podem ser alterados'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.corretor_user_id IS DISTINCT FROM OLD.corretor_user_id
     AND NOT public.is_member_of_tenant(auth.uid(), OLD.tenant_id) THEN
    RAISE EXCEPTION 'Apenas a equipe do corretor pode atribuir a conversa'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS tg_chat_conversations_update_guard ON public.chat_conversations;
CREATE TRIGGER tg_chat_conversations_update_guard
  BEFORE UPDATE ON public.chat_conversations
  FOR EACH ROW EXECUTE FUNCTION public.tg_chat_conversations_update_guard();
