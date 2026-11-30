import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  erroCpfProprietario,
  exigeCpfProprietario,
  papelProprietarioDoTipo,
  validarCpfProprietarioNasPartes,
} from "./proprietarioCpfContrato";

// CPF de teste com DV válido (fictício).
const CPF_VALIDO = "529.982.247-25";

describe("papelProprietarioDoTipo", () => {
  it("mapeia venda/permuta/exclusividade/captacao para vendedor", () => {
    for (const t of ["venda", "permuta", "exclusividade", "captacao"]) {
      assert.equal(papelProprietarioDoTipo(t), "vendedor");
    }
  });

  it("mapeia locacao/administracao para locador", () => {
    assert.equal(papelProprietarioDoTipo("locacao"), "locador");
    assert.equal(papelProprietarioDoTipo("administracao"), "locador");
  });

  it("tipos sem contraparte de proprietário não entram na regra", () => {
    assert.equal(papelProprietarioDoTipo("parceria"), null);
    assert.equal(papelProprietarioDoTipo("prestacao_servico"), null);
    assert.equal(papelProprietarioDoTipo("outro"), null);
  });
});

describe("erroCpfProprietario", () => {
  it("aceita CPF com DV válido, com ou sem máscara", () => {
    assert.equal(erroCpfProprietario(CPF_VALIDO), null);
    assert.equal(erroCpfProprietario("52998224725"), null);
  });

  it("exige CPF quando vazio ou nulo", () => {
    assert.match(erroCpfProprietario("") ?? "", /Informe o CPF/);
    assert.match(erroCpfProprietario(null) ?? "", /Informe o CPF/);
  });

  it("bloqueia CPF com DV errado", () => {
    assert.match(erroCpfProprietario("529.982.247-26") ?? "", /inválido/);
  });

  it("bloqueia CPF com todos os dígitos iguais", () => {
    assert.match(erroCpfProprietario("111.111.111-11") ?? "", /inválido/);
  });

  it("bloqueia CNPJ (proprietário do perfil é pessoa física)", () => {
    assert.ok(erroCpfProprietario("11.222.333/0001-81") !== null);
  });
});

describe("exigeCpfProprietario", () => {
  it("só vale com imóvel de proprietário e tipo com papel de proprietário", () => {
    assert.equal(exigeCpfProprietario({ tipo: "venda", imovelTemProprietario: true }), true);
    assert.equal(exigeCpfProprietario({ tipo: "locacao", imovelTemProprietario: true }), true);
    assert.equal(exigeCpfProprietario({ tipo: "venda", imovelTemProprietario: false }), false);
    assert.equal(exigeCpfProprietario({ tipo: "parceria", imovelTemProprietario: true }), false);
  });
});

describe("validarCpfProprietarioNasPartes (gate de ativação)", () => {
  it("bloqueia ativação de locação com proprietário sem CPF", () => {
    const erro = validarCpfProprietarioNasPartes({
      tipo: "locacao",
      imovelTemProprietario: true,
      partes: [
        { papel: "locador", documento: null },
        { papel: "locatario", documento: "52998224725" },
      ],
    });
    assert.match(erro ?? "", /Informe o CPF/);
  });

  it("bloqueia ativação de venda com CPF inválido do vendedor", () => {
    const erro = validarCpfProprietarioNasPartes({
      tipo: "venda",
      imovelTemProprietario: true,
      partes: [{ papel: "vendedor", documento: "529.982.247-26" }],
    });
    assert.match(erro ?? "", /inválido/);
  });

  it("libera ativação quando o CPF do proprietário é válido", () => {
    const erro = validarCpfProprietarioNasPartes({
      tipo: "locacao",
      imovelTemProprietario: true,
      partes: [
        { papel: "locador", documento: CPF_VALIDO },
        { papel: "locatario", documento: null },
      ],
    });
    assert.equal(erro, null);
  });

  it("não se aplica a imóvel sem proprietário cadastrado", () => {
    const erro = validarCpfProprietarioNasPartes({
      tipo: "locacao",
      imovelTemProprietario: false,
      partes: [{ papel: "locador", documento: null }],
    });
    assert.equal(erro, null);
  });

  it("não se aplica a tipo sem papel de proprietário", () => {
    const erro = validarCpfProprietarioNasPartes({
      tipo: "parceria",
      imovelTemProprietario: true,
      partes: [{ papel: "outro", documento: null }],
    });
    assert.equal(erro, null);
  });
});
