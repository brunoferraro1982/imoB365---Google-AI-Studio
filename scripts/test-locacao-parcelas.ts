// Testes unitários do recálculo de parcelas e da renovação (módulo puro).
// Execução: ver CLAUDE.md / PR (esbuild bundle + node). Não há runner configurado no projeto.
import assert from "node:assert/strict";
import {
  calcularEncargosRenovacao,
  elegiveisRecalculo,
  exigeConfirmacao,
  montarParcelasRenovacao,
  planejarRecalculo,
  planejarRenovacaoValores,
  quantidadeComBoleto,
  type OpcaoEncargosRenovacao,
  type ParcelaParaRecalculo,
} from "../src/lib/locacaoParcelasRecalculo";
import { addMeses } from "../src/lib/locacaoDatas";
import { calcularCobranca } from "../src/lib/locacaoEncargos";

const HOJE = "2026-06-10";
let ok = 0;
function teste(nome: string, fn: () => void) {
  fn();
  ok++;
  console.log("ok -", nome);
}

const p = (over: Partial<ParcelaParaRecalculo>): ParcelaParaRecalculo => ({
  id: "p1",
  numero: 1,
  data_vencimento: "2026-07-05",
  status: "pendente",
  valor: 1000,
  valor_base: 1000,
  encargos_incluidos: 0,
  asaas_payment_id: null,
  ...over,
});

teste("ponto flutuante: 0.1 + 0.2 soma exata em centavos", () => {
  const c = calcularCobranca(0.1, [{ rotulo: "IPTU", valor: 0.2 }]);
  assert.equal(c.valor_cobrado, 0.3);
  assert.equal(c.valor_base, 0.1);
  assert.equal(c.encargos_incluidos, 0.2);
});

teste("arredondamento: encargo com 3 casas vai ao centavo mais próximo", () => {
  // 10.006 -> 1000.6 centavos -> Math.round = 1001 (regra documentada)
  const c = calcularCobranca(1000, [{ rotulo: "Taxa", valor: 10.006 }]);
  assert.equal(c.encargos_incluidos, 10.01);
  assert.equal(c.valor_cobrado, 1010.01);
});

teste("parcela paga e atrasada nunca entram no recálculo", () => {
  const parcelas = [
    p({ id: "paga", status: "pago", data_vencimento: "2026-07-05" }),
    p({ id: "atrasada", status: "atrasado", data_vencimento: "2026-07-05" }),
    p({ id: "vencida", status: "pendente", data_vencimento: "2026-06-01" }),
    p({ id: "aVencer", status: "pendente", data_vencimento: "2026-07-05" }),
  ];
  const plano = planejarRecalculo(parcelas, { valor_base: 1200, encargos: [] }, HOJE);
  assert.deepEqual(
    plano.map((i) => i.id),
    ["aVencer"],
  );
  assert.equal(elegiveisRecalculo(parcelas, HOJE).length, 1);
});

teste("aluguel novo recalcula base e total das pendentes a vencer", () => {
  const plano = planejarRecalculo(
    [p({ id: "a", valor: 1000, valor_base: 1000 })],
    { valor_base: 1100, encargos: [{ rotulo: "IPTU", valor: 150 }] },
    HOJE,
  );
  assert.equal(plano.length, 1);
  assert.equal(plano[0]!.valor_antigo, 1000);
  assert.equal(plano[0]!.valor_novo, 1250);
  assert.equal(plano[0]!.valor_base_novo, 1100);
  assert.equal(plano[0]!.encargos_incluidos_novo, 150);
  assert.equal(plano[0]!.boleto, false);
});

teste("parcela legada (valor_base nulo) usa o valor gravado como base", () => {
  const plano = planejarRecalculo(
    [p({ valor: 900, valor_base: null, encargos_incluidos: 0 })],
    { valor_base: 900, encargos: [] },
    HOJE,
  );
  assert.equal(plano.length, 0, "sem mudança real, não entra no plano");
});

teste("parcela sem mudança não entra no plano (idempotente)", () => {
  const plano = planejarRecalculo(
    [p({ valor: 1150, valor_base: 1000, encargos_incluidos: 150 })],
    { valor_base: 1000, encargos: [{ rotulo: "IPTU", valor: 150 }] },
    HOJE,
  );
  assert.equal(plano.length, 0);
});

teste("parcela com boleto aparece marcada e exige confirmação", () => {
  const plano = planejarRecalculo(
    [
      p({ id: "com", asaas_payment_id: "pay_1" }),
      p({ id: "sem", numero: 2, asaas_payment_id: null }),
    ],
    { valor_base: 1300, encargos: [] },
    HOJE,
  );
  assert.equal(plano.length, 2);
  assert.equal(quantidadeComBoleto(plano), 1);
  assert.equal(plano.find((i) => i.id === "com")!.boleto, true);
  assert.equal(exigeConfirmacao(plano), true);
});

teste("sem mudanças não exige confirmação", () => {
  assert.equal(exigeConfirmacao([]), false);
});

// ---------- Renovação ----------

const contratoBase = {
  valor_iptu: 100,
  valor_condominio: 300,
  valor_seguro: 50,
  encargos_na_cobranca: { valor_iptu: true, valor_condominio: false, valor_seguro: true },
  taxas_adicionais: [{ descricao: "Taxa X", valor: 40, incluir_na_cobranca: true }],
};
const atualParcela = [
  { rotulo: "IPTU", valor: 100 },
  { rotulo: "Seguro", valor: 50 },
];

teste("renovação repassar: encargos da parcela sem reajuste e contrato intocado", () => {
  const r = calcularEncargosRenovacao({
    opcao: "repassar",
    percentual: 10,
    encargosParcelaAtual: atualParcela,
    contrato: contratoBase,
  });
  assert.deepEqual(r.encargosParcela, atualParcela);
  assert.equal(r.contratoPatch, null);
});

teste("renovação reajustar: encargos incluídos reajustados ao centavo, informativos não", () => {
  const r = calcularEncargosRenovacao({
    opcao: "reajustar",
    percentual: 5.5,
    encargosParcelaAtual: atualParcela,
    contrato: contratoBase,
  });
  assert.deepEqual(r.encargosParcela, [
    { rotulo: "IPTU", valor: 105.5 },
    { rotulo: "Seguro", valor: 52.75 },
  ]);
  assert.ok(r.contratoPatch);
  assert.equal(r.contratoPatch!.valor_iptu, 105.5);
  // Condomínio não é incluído: valor informativo fica igual.
  assert.equal(r.contratoPatch!.valor_condominio, 300);
  assert.equal(r.contratoPatch!.taxas_adicionais![0]!.valor, 42.2);
});

teste("renovação informar: incluídos zerados e apenas os informados cobrados", () => {
  const r = calcularEncargosRenovacao({
    opcao: "informar",
    percentual: 5,
    encargosParcelaAtual: atualParcela,
    contrato: contratoBase,
    informados: { valor_iptu: 120, valor_condominio: null, valor_seguro: 0 },
  });
  assert.deepEqual(r.encargosParcela, [{ rotulo: "IPTU", valor: 120 }]);
  assert.equal(r.contratoPatch!.encargos_na_cobranca.valor_iptu, true);
  assert.equal(r.contratoPatch!.encargos_na_cobranca.valor_seguro, false);
  assert.equal(r.contratoPatch!.taxas_adicionais![0]!.incluir_na_cobranca, false);
});

teste("renovação: reajuste incide só no aluguel quando encargos não são reajustados", () => {
  const base = 1000;
  const novoBase = Math.round(base * 1.1 * 100) / 100; // 1100
  const r = calcularEncargosRenovacao({
    opcao: "repassar",
    percentual: 10,
    encargosParcelaAtual: atualParcela,
    contrato: contratoBase,
  });
  const comp = calcularCobranca(novoBase, r.encargosParcela);
  assert.equal(comp.valor_base, 1100);
  assert.equal(comp.encargos_incluidos, 150);
  assert.equal(comp.valor_cobrado, 1250);
});

// ---------- Renovação: contratos.valor, edição posterior e parcelas existentes ----------

const ALUGUEL_ANTIGO = 1000;
const ENCARGOS_ANTERIORES = [
  { rotulo: "IPTU", valor: 100 },
  { rotulo: "Seguro", valor: 50 },
];

// Mesmo cálculo que o diálogo grava no contrato (contratos.valor + encargos vigentes).
function renovar(
  opcao: OpcaoEncargosRenovacao,
  percentual: number,
  informados?: {
    valor_iptu?: number | null;
    valor_condominio?: number | null;
    valor_seguro?: number | null;
  },
) {
  return planejarRenovacaoValores({
    aluguelAtual: ALUGUEL_ANTIGO,
    percentual,
    opcao,
    encargosParcelaAtual: ENCARGOS_ANTERIORES,
    contrato: contratoBase,
    informados,
  });
}

teste("renovação grava contratos.valor com o reajuste em cada opção de encargos", () => {
  for (const opcao of ["repassar", "reajustar", "informar"] as OpcaoEncargosRenovacao[]) {
    const r = renovar(opcao, 10, { valor_iptu: 120 });
    assert.equal(r.novoAluguel, 1100, opcao);
    assert.equal(r.contratoPatch.valor, 1100, opcao);
  }
});

teste("renovação repassar: contrato recebe só o aluguel novo, encargos intactos", () => {
  const r = renovar("repassar", 10);
  assert.deepEqual(r.contratoPatch, { valor: 1100 });
  assert.deepEqual(r.encargosParcela, ENCARGOS_ANTERIORES);
});

teste("renovação reajustar: aluguel e encargos marcados reajustados, informativos não", () => {
  const r = renovar("reajustar", 10);
  assert.equal(r.contratoPatch.valor, 1100);
  assert.equal(r.contratoPatch.valor_iptu, 110);
  assert.equal(r.contratoPatch.valor_condominio, 300); // não marcado: continua informativo
  assert.equal(r.contratoPatch.taxas_adicionais![0]!.valor, 44);
  assert.deepEqual(r.encargosParcela, [
    { rotulo: "IPTU", valor: 110 },
    { rotulo: "Seguro", valor: 55 },
  ]);
});

teste("renovação informar: aluguel reajustado, encargos só os informados (sem reajuste)", () => {
  const r = renovar("informar", 10, { valor_iptu: 120, valor_condominio: null, valor_seguro: 0 });
  assert.equal(r.contratoPatch.valor, 1100);
  assert.deepEqual(r.encargosParcela, [{ rotulo: "IPTU", valor: 120 }]);
  assert.equal(r.contratoPatch.valor_iptu, 120);
  // Seguro não informado: valor informativo preservado, mas deixa de ser cobrado.
  assert.equal(r.contratoPatch.valor_seguro, 50);
  assert.equal(r.contratoPatch.encargos_na_cobranca.valor_seguro, false);
});

teste("edição posterior parte do aluguel renovado, não do valor antigo", () => {
  const renovado = renovar("repassar", 10);
  const novasParcelas = montarParcelasRenovacao({
    contratoId: "c1",
    tenantId: "t1",
    ultimaParcela: { numero: 12, data_vencimento: "2026-12-05" },
    meses: 2,
    valorBaseNovo: renovado.novoAluguel,
    encargos: renovado.encargosParcela,
    indice: "IPCA",
    percentual: 10,
    addMesesFn: addMeses,
  }).map((l, i) => ({
    id: `nova-${i}`,
    numero: l.numero,
    data_vencimento: l.data_vencimento,
    status: "pendente",
    valor: l.valor,
    valor_base: l.valor_base,
    encargos_incluidos: l.encargos_incluidos,
    asaas_payment_id: null,
  }));
  // Com a base renovada (contratos.valor = 1100), nada precisa ser recalculado.
  const semMudanca = planejarRecalculo(
    novasParcelas,
    { valor_base: renovado.contratoPatch.valor, encargos: renovado.encargosParcela },
    HOJE,
  );
  assert.equal(semMudanca.length, 0);
  // Se a base fosse o aluguel antigo, as parcelas renovadas voltariam ao valor anterior (o bug).
  const comBaseAntiga = planejarRecalculo(
    novasParcelas,
    { valor_base: ALUGUEL_ANTIGO, encargos: renovado.encargosParcela },
    HOJE,
  );
  assert.equal(comBaseAntiga.length, 2);
  // Uma edição real (aluguel 1200) recalcula as parcelas renovadas a partir do novo valor.
  const editado = planejarRecalculo(
    novasParcelas,
    { valor_base: 1200, encargos: renovado.encargosParcela },
    HOJE,
  );
  assert.equal(editado.length, 2);
  assert.equal(editado[0]!.valor_novo, 1350);
});

teste("renovação não altera parcelas existentes: numeração continua e pagas ficam fora", () => {
  const existentes = [
    p({
      id: "paga",
      numero: 11,
      data_vencimento: "2026-05-05",
      status: "paga",
      valor: 1000,
      valor_base: 1000,
    }),
    p({
      id: "ultima",
      numero: 12,
      data_vencimento: "2026-12-05",
      status: "pendente",
      valor: 1000,
      valor_base: 1000,
    }),
  ];
  const novas = montarParcelasRenovacao({
    contratoId: "c1",
    tenantId: "t1",
    ultimaParcela: { numero: 12, data_vencimento: "2026-12-05" },
    meses: 2,
    valorBaseNovo: 1100,
    encargos: [],
    indice: "IPCA",
    percentual: 10,
    addMesesFn: addMeses,
  });
  assert.deepEqual(
    novas.map((n) => n.numero),
    [13, 14],
  );
  assert.deepEqual(
    novas.map((n) => n.data_vencimento),
    ["2027-01-05", "2027-02-05"],
  );
  assert.ok(novas.every((n) => n.valor === 1100 && n.status === "pendente"));
  // Recálculo posterior nunca toca a parcela paga.
  assert.deepEqual(
    elegiveisRecalculo(existentes, HOJE).map((e) => e.id),
    ["ultima"],
  );
});

console.log(`\n${ok} testes passaram`);
