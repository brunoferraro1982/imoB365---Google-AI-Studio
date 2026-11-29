import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { podeCadastrarImovelNovo } from "./locacaoImovelModo";

describe("podeCadastrarImovelNovo", () => {
  it("permite imóvel novo na criação", () => {
    assert.equal(podeCadastrarImovelNovo("novo"), true);
  });

  it("NÃO permite imóvel novo na edição (só troca por imóvel existente)", () => {
    assert.equal(podeCadastrarImovelNovo("editar"), false);
  });
});
