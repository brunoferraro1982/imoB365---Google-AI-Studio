// Testes do contrato de entrada da criação atômica de locação (src/lib/locacaoCriacao.ts).
// Puros (sem banco). A atomicidade no banco é validada à parte, por SQL no dev (ver PR).
//
// Execução:
//   npx esbuild scripts/test-locacao-criacao.ts --bundle --platform=node --outfile=<tmp>/t.cjs && node <tmp>/t.cjs
import assert from "node:assert/strict";
import { criarLocacaoSchema } from "../src/lib/locacaoCriacao";

const parteLocador = {
  papel: "locador",
  nome: "Locador Teste",
  documento: "52998224725",
  email: "l@teste.invalid",
  telefone: "11999999999",
  conjuge: null,
};
const parteLocatario = {
  papel: "locatario",
  nome: "Locatario Teste",
  documento: "52998224725",
  email: "t@teste.invalid",
  telefone: "11988888888",
  conjuge: { nome: "Conjuge Teste" },
};

const imovel = {
  titulo: "Apartamento Teste",
  slug: "apartamento-teste-123",
  tipo: "apartamento",
  endereco_logradouro: "Rua Teste",
  endereco_numero: "10",
  endereco_complemento: null,
  endereco_bairro: "Bairro Teste",
  endereco_cidade: "Cidade Teste",
  endereco_uf: "SP",
  endereco_cep: "11111111",
  quartos: 2,
  banheiros: 1,
  caracteristicas: ["Sala"],
};

const contrato = {
  valor: 2500.5,
  valor_iptu: 120,
  valor_condominio: null,
  valor_seguro: null,
  taxas_adicionais: [{ descricao: "Taxa", valor: 50, incluir_na_cobranca: true }],
  encargos_na_cobranca: { valor_iptu: true },
  deduzir_encargos_do_locador: false,
  dia_vencimento: 10,
  data_inicio: "2026-12-01",
  data_fim: "2029-11-30",
  numero_parcelas: 2,
  renovacao_automatica: true,
  observacoes: null,
  taxa_administracao_percentual: 10,
  indice_reajuste: "IPCA",
  comissao_primeiro_aluguel_retida: false,
  comissao_percentual: null,
  comissao_valor: null,
};

const parcela = (numero: number, data_vencimento: string) => ({
  numero,
  valor: 2620.5,
  valor_base: 2500.5,
  encargos_incluidos: 120,
  encargos_detalhe: [{ rotulo: "IPTU", centavos: 12000 }],
  data_vencimento,
});

const base = () => ({
  tenantId: "83b5c170-d8d5-426f-8c8a-214ce8ce6844",
  imovel,
  contrato,
  partes: [parteLocador, parteLocatario],
  garantia: { tipo: "seguro_incendio", dados: { apolice: "123" }, vencimento: "2027-12-01" },
  parcelas: [parcela(1, "2026-12-10"), parcela(2, "2027-01-10")],
});

let falhas = 0;
function caso(nome: string, fn: () => void) {
  try {
    fn();
    console.log(`ok   ${nome}`);
  } catch (e) {
    falhas++;
    console.log(`FAIL ${nome}\n     ${(e as Error).message}`);
  }
}

caso("payload completo com imóvel novo é aceito", () => {
  const r = criarLocacaoSchema.safeParse(base());
  assert.equal(r.success, true, JSON.stringify(r.success ? null : r.error.issues));
});

caso("imóvel existente (sem imóvel novo) é aceito", () => {
  const { imovel: _i, ...sem } = base();
  const r = criarLocacaoSchema.safeParse({
    ...sem,
    imovelId: "11111111-2222-4333-8444-555555555555",
  });
  assert.equal(r.success, true);
});

caso("informar imóvel novo E existente é recusado", () => {
  const r = criarLocacaoSchema.safeParse({
    ...base(),
    imovelId: "11111111-2222-4333-8444-555555555555",
  });
  assert.equal(r.success, false);
});

caso("sem nenhum imóvel é recusado", () => {
  const { imovel: _i, ...sem } = base();
  assert.equal(criarLocacaoSchema.safeParse(sem).success, false);
});

caso("sem locatário é recusado", () => {
  const r = criarLocacaoSchema.safeParse({ ...base(), partes: [parteLocador] });
  assert.equal(r.success, false);
});

caso("parcela com data inexistente (2026-13-45) é recusada antes de gravar", () => {
  const r = criarLocacaoSchema.safeParse({
    ...base(),
    parcelas: [parcela(1, "2026-12-10"), parcela(2, "2026-13-45")],
  });
  assert.equal(r.success, false);
});

caso("data de 30/02 é recusada (ano bissexto não ajuda)", () => {
  const r = criarLocacaoSchema.safeParse({
    ...base(),
    contrato: { ...contrato, data_inicio: "2026-02-30" },
  });
  assert.equal(r.success, false);
});

caso("quantidade de parcelas diferente do prazo é recusada", () => {
  const r = criarLocacaoSchema.safeParse({ ...base(), parcelas: [parcela(1, "2026-12-10")] });
  assert.equal(r.success, false);
});

caso("campo fora do schema é descartado (não chega à RPC)", () => {
  const r = criarLocacaoSchema.safeParse({ ...base(), tenant_id: "x", status: "ativo" });
  assert.equal(r.success, true);
  if (r.success) assert.equal("status" in r.data, false);
});

caso("tenantId que não é UUID é recusado", () => {
  assert.equal(criarLocacaoSchema.safeParse({ ...base(), tenantId: "abc" }).success, false);
});

if (falhas > 0) {
  console.log(`\n${falhas} teste(s) falharam`);
  process.exit(1);
}
console.log("\nTodos os testes passaram");
