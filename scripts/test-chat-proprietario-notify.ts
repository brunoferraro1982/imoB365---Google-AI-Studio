// Testes do módulo puro de notificação da fila de proprietários (Tenant 0).
// Dados fictícios apenas.
//
// Execução: npx --yes tsx scripts/test-chat-proprietario-notify.ts

import assert from "node:assert/strict";
import {
  LIMITE_FANOUT_FILA_PROPRIETARIO,
  abreviarNomeProprietario,
  destinatariosFilaProprietario,
  montarNotificacoesFila,
} from "../src/lib/chatProprietarioNotify";

const T0 = "tenant-0";
const OUTRO = "tenant-x";
const membros = Array.from({ length: 73 }, (_, i) => `user-${i + 1}`);

let passou = 0;
function caso(nome: string, fn: () => void) {
  fn();
  passou++;
  console.log(`ok - ${nome}`);
}

caso("sem corretor atribuído no Tenant 0: notifica todos os membros", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: T0, corretor_user_id: null },
    tenant0Id: T0,
    remetenteRole: "interessado",
    remetenteId: "proprietario-1",
    membrosTenant0: ["ana", "bruno", "carla"],
  });
  assert.deepEqual(dest, ["ana", "bruno", "carla"]);
});

caso("com corretor atribuído: ninguém da fila é notificado", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: T0, corretor_user_id: "ana" },
    tenant0Id: T0,
    remetenteRole: "interessado",
    remetenteId: "proprietario-1",
    membrosTenant0: ["ana", "bruno"],
  });
  assert.deepEqual(dest, []);
});

caso("mensagem do corretor (assumindo a conversa) não dispara fan-out", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: T0, corretor_user_id: null },
    tenant0Id: T0,
    remetenteRole: "corretor",
    remetenteId: "ana",
    membrosTenant0: ["ana", "bruno"],
  });
  assert.deepEqual(dest, []);
});

caso("conversa de outro tenant (não é a fila do Tenant 0): não notifica", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: OUTRO, corretor_user_id: null },
    tenant0Id: T0,
    remetenteRole: "interessado",
    remetenteId: "comprador-1",
    membrosTenant0: ["ana"],
  });
  assert.deepEqual(dest, []);
});

caso("limite de 50 destinatários no fan-out (73 membros)", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: T0, corretor_user_id: null },
    tenant0Id: T0,
    remetenteRole: "interessado",
    remetenteId: "proprietario-1",
    membrosTenant0: membros,
  });
  assert.equal(LIMITE_FANOUT_FILA_PROPRIETARIO, 50);
  assert.equal(dest.length, 50);
  assert.equal(dest[0], "user-1");
  assert.equal(dest[49], "user-50");
});

caso("remove duplicatas e o próprio remetente", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: T0, corretor_user_id: null },
    tenant0Id: T0,
    remetenteRole: "interessado",
    remetenteId: "ana",
    membrosTenant0: ["ana", "bruno", "bruno", "", "carla"],
  });
  assert.deepEqual(dest, ["bruno", "carla"]);
});

caso("limite customizado respeitado e limite 0 não notifica", () => {
  const base = {
    conversa: { tenant_id: T0, corretor_user_id: null },
    tenant0Id: T0,
    remetenteRole: "interessado" as const,
    remetenteId: "p",
    membrosTenant0: membros,
  };
  assert.equal(destinatariosFilaProprietario({ ...base, limite: 3 }).length, 3);
  assert.deepEqual(destinatariosFilaProprietario({ ...base, limite: 0 }), []);
});

caso("sem tenant0Id resolvido: não notifica", () => {
  const dest = destinatariosFilaProprietario({
    conversa: { tenant_id: T0, corretor_user_id: null },
    tenant0Id: null,
    remetenteRole: "interessado",
    remetenteId: "p",
    membrosTenant0: ["ana"],
  });
  assert.deepEqual(dest, []);
});

caso("nome abreviado: sem sobrenome completo", () => {
  assert.equal(abreviarNomeProprietario("Maria da Silva Souza"), "Maria S.");
  assert.equal(abreviarNomeProprietario("joão pereira"), "joão P.");
  assert.equal(abreviarNomeProprietario("Carlos"), "Carlos");
  assert.equal(abreviarNomeProprietario("   "), "Proprietário");
  assert.equal(abreviarNomeProprietario(null), "Proprietário");
});

caso("linhas em lote: título fixo, link da conversa, sem e-mail nem CPF", () => {
  const rows = montarNotificacoesFila({
    destinatarios: ["ana", "bruno"],
    tenantId: T0,
    conversationId: "conv-1",
    nomeProprietario: "Maria da Silva Souza",
    preview: "Oi, tenho interesse no imóvel",
    link: "/app/chat/conv-1",
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => r.user_id),
    ["ana", "bruno"],
  );
  for (const r of rows) {
    assert.equal(r.titulo, "Nova mensagem de proprietário");
    assert.equal(r.link, "/app/chat/conv-1");
    assert.equal(r.tenant_id, T0);
    assert.equal(r.mensagem, "Maria S.: Oi, tenho interesse no imóvel");
    assert.ok(!/@|\d{3}\.\d{3}\.\d{3}-\d{2}/.test(r.mensagem), "sem e-mail/CPF na mensagem");
    assert.equal((r.metadata as { conversation_id: string }).conversation_id, "conv-1");
  }
});

caso("sem destinatários: nenhuma linha (insert não deve ser feito)", () => {
  const rows = montarNotificacoesFila({
    destinatarios: [],
    tenantId: T0,
    conversationId: "c",
    nomeProprietario: "A",
    preview: "x",
    link: "/app/chat/c",
  });
  assert.equal(rows.length, 0);
});

console.log(`\n${passou} casos passaram.`);
