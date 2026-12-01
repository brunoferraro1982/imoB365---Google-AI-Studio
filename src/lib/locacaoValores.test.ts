import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { valorMensalCobrado } from "./locacaoValores";

const base = {
  aluguel: 2000,
  valor_iptu: 300,
  valor_condominio: 150,
  valor_seguro: 500,
};

describe("valorMensalCobrado", () => {
  it("seguro desmarcado fica fora do total (aluguel + IPTU + condomínio = 2.450)", () => {
    assert.equal(
      valorMensalCobrado({
        ...base,
        encargos_na_cobranca: { valor_iptu: true, valor_condominio: true, valor_seguro: false },
      }),
      2450,
    );
  });

  it("seguro marcado entra no total (2.950)", () => {
    assert.equal(
      valorMensalCobrado({
        ...base,
        encargos_na_cobranca: { valor_iptu: true, valor_condominio: true, valor_seguro: true },
      }),
      2950,
    );
  });

  it("nenhum encargo marcado: só o aluguel", () => {
    assert.equal(valorMensalCobrado({ ...base, encargos_na_cobranca: {} }), 2000);
    assert.equal(valorMensalCobrado({ ...base, encargos_na_cobranca: null }), 2000);
  });

  it("taxa adicional entra só quando incluir_na_cobranca é true", () => {
    const taxas = [
      { descricao: "Água", valor: 80, incluir_na_cobranca: true },
      { descricao: "Gás", valor: 40, incluir_na_cobranca: false },
    ];
    assert.equal(valorMensalCobrado({ aluguel: 1000, taxas_adicionais: taxas }), 1080);
  });

  it("aluguel ausente vira zero, sem NaN", () => {
    assert.equal(valorMensalCobrado({ aluguel: null, encargos_na_cobranca: {} }), 0);
  });

  it("soma em centavos (sem erro de ponto flutuante)", () => {
    assert.equal(
      valorMensalCobrado({
        aluguel: 0.1,
        valor_iptu: 0.2,
        encargos_na_cobranca: { valor_iptu: true },
      }),
      0.3,
    );
  });
});
