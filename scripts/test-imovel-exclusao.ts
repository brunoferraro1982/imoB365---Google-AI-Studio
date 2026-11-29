// Testes unitários da regra de exclusão de imóvel com locação vinculada (módulo puro).
// Execução: npx esbuild scripts/test-imovel-exclusao.ts --bundle --platform=node --outfile=<tmp>/t.cjs && node <tmp>/t.cjs
import assert from "node:assert/strict";
import {
  contratosImpeditivosExclusao,
  mensagemBloqueioExclusaoImovel,
  type ContratoVinculadoImovel,
} from "../src/lib/imovelExclusao";

let ok = 0;
function teste(nome: string, fn: () => void) {
  fn();
  ok++;
  console.log("ok -", nome);
}

const c = (over: Partial<ContratoVinculadoImovel>): ContratoVinculadoImovel => ({
  id: "11111111-2222-3333-4444-555555555555",
  numero: "LOC001",
  tipo: "locacao",
  status: "ativo",
  ...over,
});

teste("status ativo bloqueia", () => {
  assert.equal(contratosImpeditivosExclusao([c({ status: "ativo" })]).length, 1);
});

teste("rascunho bloqueia", () => {
  assert.equal(contratosImpeditivosExclusao([c({ status: "rascunho" })]).length, 1);
});

teste("rescindido bloqueia (escolha conservadora)", () => {
  assert.equal(contratosImpeditivosExclusao([c({ status: "rescindido" })]).length, 1);
});

teste("cancelado e encerrado não bloqueiam", () => {
  assert.equal(
    contratosImpeditivosExclusao([c({ status: "cancelado" }), c({ status: "encerrado" })]).length,
    0,
  );
});

teste("filtra só os não-definitivos entre vários", () => {
  const r = contratosImpeditivosExclusao([
    c({ numero: "LOC001", status: "encerrado" }),
    c({ numero: "LOC002", status: "ativo" }),
  ]);
  assert.deepEqual(
    r.map((x) => x.numero),
    ["LOC002"],
  );
});

teste("sem vínculos não bloqueia", () => {
  assert.equal(contratosImpeditivosExclusao([]).length, 0);
});

teste("mensagem de uma locação (texto do exemplo)", () => {
  assert.equal(
    mensagemBloqueioExclusaoImovel([c({ numero: "LOC001" })]),
    "Este imóvel tem a locação LOC001 vinculada. Encerre ou desvincule a locação antes de excluir.",
  );
});

teste("mensagem de duas locações", () => {
  assert.equal(
    mensagemBloqueioExclusaoImovel([c({ numero: "LOC001" }), c({ numero: "LOC002" })]),
    "Este imóvel tem as locações LOC001 e LOC002 vinculadas. Encerre ou desvincule as locações antes de excluir.",
  );
});

teste("mensagem de três locações usa vírgula e e", () => {
  const m = mensagemBloqueioExclusaoImovel([
    c({ numero: "LOC001" }),
    c({ numero: "LOC002" }),
    c({ numero: "LOC003" }),
  ]);
  assert.ok(m.includes("LOC001, LOC002 e LOC003"), m);
});

teste("contrato de venda usa termo genérico", () => {
  assert.equal(
    mensagemBloqueioExclusaoImovel([c({ numero: "VEN010", tipo: "venda" })]),
    "Este imóvel tem o contrato VEN010 vinculado. Encerre ou desvincule o contrato antes de excluir.",
  );
});

teste("sem número cai no identificador curto", () => {
  const m = mensagemBloqueioExclusaoImovel([c({ numero: null })]);
  assert.ok(m.includes("sem número (11111111)"), m);
});

console.log(`\n${ok} testes passaram`);
