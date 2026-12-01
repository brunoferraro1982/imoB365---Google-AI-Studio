// Lógica PURA (sem I/O) da notificação da fila de proprietários PF do Tenant 0.
// Quando o proprietário escreve numa conversa do Tenant 0 que ainda não tem
// corretor atribuído, todos os corretores/admins ativos do Tenant 0 são avisados.
// O I/O (consulta de membros, insert em notifications) fica em chat.functions.ts.

export const LIMITE_FANOUT_FILA_PROPRIETARIO = 50;
export const TIPO_NOTIF_FILA_PROPRIETARIO = "chat_fila_proprietario";
export const TITULO_NOTIF_FILA_PROPRIETARIO = "Nova mensagem de proprietário";

export interface ConversaFilaInput {
  tenant_id: string;
  corretor_user_id: string | null;
  /** origem do imóvel da conversa: só 'proprietario' entra na fila de proprietários */
  origem_imovel?: string | null;
}

/**
 * Remove e-mails e CPFs do texto antes de ir para a notificação.
 * A mascara é aplicada ao conteúdo COMPLETO, antes do corte de tamanho,
 * para não deixar um e-mail ou CPF pela metade no fim do texto.
 */
export function mascararDadosSensiveis(texto: string): string {
  return texto
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]")
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[documento]");
}

/**
 * Nome abreviado para exibir na notificação: "Maria Silva" -> "Maria S.".
 * Nunca devolve sobrenome completo, e-mail ou documento.
 */
export function abreviarNomeProprietario(nome: string | null | undefined): string {
  // Perfil sem nome cadastrado costuma ter o e-mail como "nome" (fallback do cadastro):
  // nunca expor isso na notificação.
  if ((nome ?? "").includes("@")) return "Proprietário";
  const partes = (nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "Proprietário";
  const primeiro = partes[0].slice(0, 30);
  if (partes.length === 1) return primeiro;
  const inicialUltimo = partes[partes.length - 1].charAt(0).toUpperCase();
  return `${primeiro} ${inicialUltimo}.`;
}

/**
 * Decide quem recebe a notificação da fila.
 * - Só mensagens do proprietário (remetente "interessado") disparam o fan-out.
 * - Só conversas do Tenant 0 sem corretor atribuído.
 * - Sem duplicatas, sem o próprio remetente, no máximo `limite` destinatários
 *   (mantém a ordem recebida, ou seja, a ordem de antiguidade do membro).
 */
export function destinatariosFilaProprietario(p: {
  conversa: ConversaFilaInput;
  tenant0Id: string | null;
  remetenteRole: "interessado" | "corretor";
  remetenteId: string;
  membrosTenant0: string[];
  limite?: number;
}): string[] {
  if (p.remetenteRole !== "interessado") return [];
  if (!p.tenant0Id || p.conversa.tenant_id !== p.tenant0Id) return [];
  if (p.conversa.corretor_user_id) return [];
  // Cliente comum (ex.: conversa de imóvel da vitrine sem corretor) não entra na fila.
  if (p.conversa.origem_imovel !== "proprietario") return [];

  const limite = p.limite ?? LIMITE_FANOUT_FILA_PROPRIETARIO;
  if (limite <= 0) return [];

  const vistos = new Set<string>();
  const out: string[] = [];
  for (const id of p.membrosTenant0) {
    if (!id || id === p.remetenteId || vistos.has(id)) continue;
    vistos.add(id);
    out.push(id);
    if (out.length >= limite) break;
  }
  return out;
}

/** Monta as linhas (uma por destinatário) para um único insert em lote. */
export function montarNotificacoesFila(p: {
  destinatarios: string[];
  tenantId: string;
  conversationId: string;
  nomeProprietario: string | null | undefined;
  /** conteúdo completo da mensagem (a máscara e o corte são aplicados aqui) */
  conteudo: string;
  link: string;
}) {
  const nome = abreviarNomeProprietario(p.nomeProprietario);
  const trecho = mascararDadosSensiveis(p.conteudo).slice(0, 140);
  const mensagem = `${nome}: ${trecho}`.slice(0, 200);
  return p.destinatarios.map((userId) => ({
    tenant_id: p.tenantId,
    user_id: userId,
    tipo: TIPO_NOTIF_FILA_PROPRIETARIO,
    titulo: TITULO_NOTIF_FILA_PROPRIETARIO,
    mensagem,
    link: p.link,
    metadata: { conversation_id: p.conversationId, origem: "proprietario" },
  }));
}
