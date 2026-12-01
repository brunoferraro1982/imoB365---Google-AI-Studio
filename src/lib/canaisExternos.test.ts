// Teste de contrato do filtro de canais externos.
// Execução (sem framework de teste no projeto):
//   npx esbuild src/lib/canaisExternos.test.ts --bundle --platform=node --outfile=<scratchpad>/canais.test.mjs && node <scratchpad>/canais.test.mjs
import assert from "node:assert/strict";
import { FILTRO_CANAL_EXTERNO_OR, imovelPermitidoEmCanalExterno } from "./canaisExternos";

assert.equal(FILTRO_CANAL_EXTERNO_OR, "origem.neq.proprietario,moderacao_status.eq.aprovado");

const ativo = { publicado: true, status: "ativo" };

// Proprietário PF: só sai quando aprovado (e publicado/ativo)
for (const moderacao of ["rascunho", "em_analise", "rejeitado", "pausado"]) {
  assert.equal(
    imovelPermitidoEmCanalExterno({
      ...ativo,
      origem: "proprietario",
      moderacao_status: moderacao,
    }),
    false,
    `proprietário com moderacao_status=${moderacao} não deve sair`,
  );
}
assert.equal(
  imovelPermitidoEmCanalExterno({ ...ativo, origem: "proprietario", moderacao_status: "aprovado" }),
  true,
  "proprietário aprovado sai",
);
assert.equal(
  imovelPermitidoEmCanalExterno({
    publicado: false,
    status: "ativo",
    origem: "proprietario",
    moderacao_status: "aprovado",
  }),
  false,
  "proprietário aprovado mas não publicado não sai",
);

// Tenant: comportamento inalterado (moderacao_status nulo não bloqueia)
assert.equal(
  imovelPermitidoEmCanalExterno({ ...ativo, origem: "tenant", moderacao_status: null }),
  true,
  "anúncio de tenant aparece como antes",
);
assert.equal(
  imovelPermitidoEmCanalExterno({
    publicado: false,
    status: "ativo",
    origem: "tenant",
    moderacao_status: null,
  }),
  false,
  "anúncio de tenant não publicado continua fora",
);
assert.equal(
  imovelPermitidoEmCanalExterno({
    publicado: true,
    status: "vendido",
    origem: "tenant",
    moderacao_status: null,
  }),
  false,
  "anúncio de tenant com status diferente de ativo continua fora",
);

console.log("canaisExternos: todos os asserts passaram");
