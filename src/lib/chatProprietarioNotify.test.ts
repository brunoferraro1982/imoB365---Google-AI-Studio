import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { abreviarNomeProprietario } from "./chatProprietarioNotify";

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
