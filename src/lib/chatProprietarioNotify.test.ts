import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  abreviarNomeProprietario,
  destinatariosFilaProprietario,
  montarNotificacoesFila,
} from "./chatProprietarioNotify";

describe("abreviarNomeProprietario", () => {
  it("abrevia nome completo e nunca expõe sobrenome", () => {
    assert.equal(abreviarNomeProprietario("Maria Silva"), "Maria S.");
  });

  it("nome vazio ou ausente vira rótulo genérico", () => {
    assert.equal(abreviarNomeProprietario(""), "Proprietário");
    assert.equal(abreviarNomeProprietario(null), "Proprietário");
  });

  it("nunca devolve e-mail (perfil sem nome usa o e-mail como fallback)", () => {
    assert.equal(abreviarNomeProprietario("qa-prop@example.com"), "Proprietário");
    assert.equal(abreviarNomeProprietario("Joao qa@example.com"), "Proprietário");
  });
});

describe("destinatariosFilaProprietario", () => {
  const base = {
    tenant0Id: "t0",
    remetenteRole: "interessado" as const,
    remetenteId: "remetente",
    membrosTenant0: ["c1", "c2", "remetente"],
  };

  it("proprietário sem corretor: notifica corretores/admins do Tenant 0, sem o remetente", () => {
    const out = destinatariosFilaProprietario({
      ...base,
      conversa: { tenant_id: "t0", corretor_user_id: null, origem_imovel: "proprietario" },
    });
    assert.deepEqual(out, ["c1", "c2"]);
  });

  it("conversa com corretor atribuído não entra na fila", () => {
    const out = destinatariosFilaProprietario({
      ...base,
      conversa: { tenant_id: "t0", corretor_user_id: "c1", origem_imovel: "proprietario" },
    });
    assert.deepEqual(out, []);
  });

  it("cliente comum (imóvel da vitrine ou sem imóvel) não gera notificação de fila", () => {
    const vitrine = destinatariosFilaProprietario({
      ...base,
      conversa: { tenant_id: "t0", corretor_user_id: null, origem_imovel: "vitrine" },
    });
    const semImovel = destinatariosFilaProprietario({
      ...base,
      conversa: { tenant_id: "t0", corretor_user_id: null, origem_imovel: null },
    });
    assert.deepEqual(vitrine, []);
    assert.deepEqual(semImovel, []);
  });

  it("mesma pessoa com dois papéis (broker + super_admin) recebe uma única vez", () => {
    const out = destinatariosFilaProprietario({
      ...base,
      membrosTenant0: ["sa", "c1", "sa"],
      conversa: { tenant_id: "t0", corretor_user_id: null, origem_imovel: "proprietario" },
    });
    assert.deepEqual(out, ["sa", "c1"]);
  });

  it("outro tenant não recebe fila", () => {
    const out = destinatariosFilaProprietario({
      ...base,
      conversa: { tenant_id: "outro", corretor_user_id: null, origem_imovel: "proprietario" },
    });
    assert.deepEqual(out, []);
  });
});

describe("montarNotificacoesFila", () => {
  it("texto da notificação não contém CPF nem e-mail completo", () => {
    const rows = montarNotificacoesFila({
      destinatarios: ["c1"],
      tenantId: "t0",
      conversationId: "conv",
      nomeProprietario: "Maria Silva",
      conteudo: "Oi, meu CPF é 123.456.789-09 e e-mail maria.silva@exemplo.com.br",
      link: "/app/chat/conv",
    });
    const texto = `${rows[0].titulo} ${rows[0].mensagem}`;
    assert.ok(!texto.includes("123.456.789-09"));
    assert.ok(!texto.includes("12345678909"));
    assert.ok(!texto.includes("maria.silva@exemplo.com.br"));
    assert.equal(rows[0].mensagem, "Maria S.: Oi, meu CPF é [documento] e e-mail [e-mail]");
    assert.equal(rows[0].link, "/app/chat/conv");
  });

  it("CPF no limite de 140 caracteres continua mascarado (máscara antes do corte)", () => {
    const rows = montarNotificacoesFila({
      destinatarios: ["c1"],
      tenantId: "t0",
      conversationId: "conv",
      nomeProprietario: null,
      conteudo: "a".repeat(130) + " 12345678909",
      link: "/app/chat/conv",
    });
    assert.ok(!rows[0].mensagem.includes("12345678909"));
    assert.ok(!rows[0].mensagem.includes("123456789"));
  });
});
