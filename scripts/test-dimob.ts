// Testes do gerador DIMOB (módulos puros). Leiaute oficial do PGD DIMOB 2.9 (ajuda da Receita).
// Dados fictícios apenas: nenhum CPF/CNPJ/nome real.
//
// Execução (sem runner no projeto, mesmo padrão de test-locacao-parcelas.ts):
//   npx esbuild scripts/test-dimob.ts --bundle --platform=node --outfile=/tmp/test-dimob.cjs --log-level=warning && node /tmp/test-dimob.cjs
// Se preferir não usar /tmp, troque o caminho de --outfile pelo diretório de scratchpad.
//
// O arquivo fictício gerado é gravado em DIMOB_FICTICIO_PATH (abaixo) para conferência manual.
// Não grave o arquivo dentro do repositório: aponte DIMOB_FICTICIO_PATH para o scratchpad.

import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import {
  campoData,
  campoDocumento,
  campoTom,
  campoUF,
  campoValor,
  campoX,
  cnpjValido,
  cpfValido,
  DIMOB_TAMANHOS,
  ehAsciiBasico,
  montarArquivoDimob,
  novoContexto,
  registroHeader,
  registroR01,
  registroR02,
  registroR03,
  registroR04,
  registroT9,
  textoParaIso88591,
  transliterarAscii,
  precisaTransliterar,
  AVISO_TRANSLITERACAO,
} from "../src/lib/dimobLeiaute";
import { montarDimob, chaveMunicipio, type EntradaDimob } from "../src/lib/dimobArquivo";
import { ratear, calcularDimob, type ContratoDimob } from "../src/lib/dimobCalculo";
import { calcularIntermediacoes, type ContratoVendaDimob } from "../src/lib/dimobIntermediacao";
import { OPCOES_DIMOB_PADRAO, type OpcoesDimob } from "../src/lib/dimobOpcoes";
import {
  buscarCodigoTom,
  chaveMunicipio,
  indexarTomMunicipios,
  normalizarNomeMunicipio,
  parsearAnexoTomHtml,
  ufDoNomeArquivo,
} from "../src/lib/dimobMunicipios";
import {
  cepGenerico,
  parsearRespostaViaCep,
  validarCepDoRegistro,
  type ResultadoCep,
} from "../src/lib/dimobCep";
import {
  consultarCepOficial,
  consultarCepsUnicos,
  limparCacheCep,
  URL_VIACEP,
} from "../src/lib/dimobCepConsulta";
import { avisosLocalizacao, conferirLocalizacao } from "../src/lib/dimobConferencia";

const DIMOB_FICTICIO_PATH = process.env.DIMOB_FICTICIO_PATH ?? "dimob-ficticio.txt";

// --- geradores de documentos válidos (DV calculado aqui, independente da lib) ---
function cpfComDv(base9: string): string {
  const d = base9.split("").map(Number);
  const dv = (n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += d[i] * (n + 1 - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  d.push(dv(9));
  d.push(dv(10));
  return d.join("");
}
function cnpjComDv(base12: string): string {
  const d = base12.split("").map(Number);
  const dv = (pesos: number[]) => {
    let s = 0;
    pesos.forEach((p, i) => (s += d[i] * p));
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  d.push(dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  d.push(dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  return d.join("");
}

const CNPJ_DECL = cnpjComDv("123456780001");
const CPF_RESP = cpfComDv("123456789");
const CPF_LOC_A = cpfComDv("111222333");
const CPF_LOC_B = cpfComDv("444555666");
const CPF_LOCT = cpfComDv("777888999");
const CNPJ_LOCT_PJ = cnpjComDv("987654320001");

const ANO = 2025;

// --- 1) tamanhos fixos ---
{
  const ctx = novoContexto();
  assert.equal(registroHeader().length, 374);
  assert.equal(registroHeader().slice(0, 5), "DIMOB");
  assert.equal(registroHeader().slice(5).trim(), "");
  const r01 = registroR01(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      nomeEmpresarial: "IMOB TESTE LTDA",
      cpfResponsavel: CPF_RESP,
      endereco: "RUA DAS FLORES, 100 - CENTRO",
      uf: "SP",
      codigoMunicipio: "1234",
    },
    ctx,
  );
  assert.equal(r01.length, 270);
  // Retificadora (recibo de 12 dígitos): flag 1 e recibo gravado com 10 dígitos.
  {
    const ctxR = novoContexto();
    const r01R = registroR01(
      {
        cnpjDeclarante: CNPJ_DECL,
        ano: ANO,
        nomeEmpresarial: "IMOB TESTE LTDA",
        cpfResponsavel: CPF_RESP,
        endereco: "RUA TESTE, 1",
        uf: "SP",
        codigoMunicipio: "6921",
        reciboRetificadora: "123456789012",
      },
      ctxR,
    );
    assert.equal(r01R.length, 270);
    assert.equal(r01R[21], "1");
    assert.equal(r01R.slice(22, 32), "1234567890");
    assert.equal(ctxR.erros.length, 0);
  }
  assert.equal(r01.slice(0, 3), "R01");
  assert.equal(r01.slice(3, 17), CNPJ_DECL);
  assert.equal(r01.slice(17, 21), String(ANO));
  assert.equal(r01.slice(21, 22), "0"); // retificadora
  assert.equal(r01.slice(22, 32), "0000000000"); // recibo
  assert.equal(r01.slice(32, 33), "0"); // situação especial
  assert.equal(r01.slice(33, 41), "00000000"); // data evento
  assert.equal(r01.slice(41, 43), "00"); // código situação
  assert.equal(r01.slice(43, 103).trimEnd(), "IMOB TESTE LTDA");
  assert.equal(r01.slice(103, 114), CPF_RESP);
  assert.equal(r01.slice(234, 236), "SP");
  assert.equal(r01.slice(236, 240), "1234");
  assert.equal(r01.slice(240, 270).trim(), "");
  assert.deepEqual(ctx.erros, []);
  console.log("ok R01 270 posições");
}

// --- 2) R02: posições, meses e ordem Jan/Fev...Dez ---
{
  const ctx = novoContexto();
  const rend = Array.from({ length: 12 }, (_, i) => (i + 1) * 100000); // centavos
  const com = Array.from({ length: 12 }, (_, i) => (i + 1) * 1000);
  const imp = Array(12).fill(0);
  const r02 = registroR02(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      sequencial: 1,
      locadorDoc: CPF_LOC_A,
      locadorNome: "JOSE DA SILVA",
      locatarioDoc: CPF_LOCT,
      locatarioNome: "MARIA SOUZA",
      contratoNumero: "LOC001",
      dataContrato: "2024-03-15",
      rendimento: rend,
      comissao: com,
      imposto: imp,
      tipoImovel: "U",
      enderecoImovel: "AV BEIRA MAR, 10 - PRAIA",
      cep: "11700000",
      codigoMunicipio: "5678",
      uf: "SP",
    },
    ctx,
  );
  assert.equal(r02.length, 799, "R02 deve ter 799 caracteres");
  assert.equal(r02.slice(0, 3), "R02");
  assert.equal(r02.slice(3, 17), CNPJ_DECL);
  assert.equal(r02.slice(17, 21), String(ANO));
  assert.equal(r02.slice(21, 28), "0000001"); // sequencial 022-028
  assert.equal(r02.slice(28, 42), CPF_LOC_A.padEnd(14, " ")); // locador 029-042
  assert.equal(r02.slice(42, 102).trimEnd(), "JOSE DA SILVA"); // nome 043-102
  assert.equal(r02.slice(102, 116), CPF_LOCT.padEnd(14, " ")); // locatário 103-116
  assert.equal(r02.slice(116, 176).trimEnd(), "MARIA SOUZA"); // nome 117-176
  assert.equal(r02.slice(176, 182), "LOC001"); // contrato 177-182
  assert.equal(r02.slice(182, 190), "15032024"); // data 183-190
  // Janeiro: aluguel 191, comissão 205, imposto 219 (1-indexado).
  assert.equal(r02.slice(190, 204), campoValor(rend[0], "x", novoContexto()));
  assert.equal(r02.slice(204, 218), campoValor(com[0], "x", novoContexto()));
  assert.equal(r02.slice(218, 232), campoValor(imp[0], "x", novoContexto()));
  // Fevereiro: aluguel 233, comissão 247, imposto 261.
  assert.equal(r02.slice(232, 246), campoValor(rend[1], "x", novoContexto()));
  assert.equal(r02.slice(246, 260), campoValor(com[1], "x", novoContexto()));
  assert.equal(r02.slice(260, 274), campoValor(imp[1], "x", novoContexto()));
  // Dezembro: aluguel 653, comissão 667, imposto 681 (termina em 694).
  assert.equal(r02.slice(652, 666), campoValor(rend[11], "x", novoContexto()));
  assert.equal(r02.slice(666, 680), campoValor(com[11], "x", novoContexto()));
  assert.equal(r02.slice(680, 694), campoValor(imp[11], "x", novoContexto()));
  assert.equal(r02.slice(694, 695), "U"); // tipo 695
  assert.equal(r02.slice(695, 755).trimEnd(), "AV BEIRA MAR, 10 - PRAIA"); // endereço 696-755
  assert.equal(r02.slice(755, 763), "11700000"); // CEP 756-763
  assert.equal(r02.slice(763, 767), "5678"); // município 764-767
  assert.equal(r02.slice(767, 787).trim(), ""); // reservado 768-787
  assert.equal(r02.slice(787, 789), "SP"); // UF 788-789
  assert.equal(r02.slice(789, 799).trim(), ""); // reservado 790-799
  assert.deepEqual(ctx.erros, []);
  console.log("ok R02 799 posições e meses");
}

// --- 3) R03 249 e R04 323 ---
{
  const ctx = novoContexto();
  const r03 = registroR03(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      sequencial: 1,
      compradorDoc: CPF_LOCT,
      compradorNome: "COMPRADOR TESTE",
      numeroContrato: "VND001",
      dataContrato: "2025-05-10",
      valorOperacao: 50000000,
      valorPagoNoAno: 12000000,
      tipoImovel: "U",
      endereco: "RUA A, 1",
      cep: "11700000",
      codigoMunicipio: "5678",
      uf: "SP",
    },
    ctx,
  );
  assert.equal(r03.length, 249, "R03 deve ter 249 caracteres");
  assert.equal(r03.slice(0, 3), "R03");
  assert.equal(r03.slice(28, 42), CPF_LOCT.padEnd(14, " ")); // comprador 029-042
  assert.equal(r03.slice(102, 108), "VND001"); // contrato 103-108
  assert.equal(r03.slice(108, 116), "10052025"); // data 109-116
  assert.equal(r03.slice(116, 130), campoValor(50000000, "x", novoContexto())); // operação 117-130
  assert.equal(r03.slice(130, 144), campoValor(12000000, "x", novoContexto())); // pago 131-144
  assert.equal(r03.slice(144, 145), "U"); // tipo 145
  assert.equal(r03.slice(205, 213), "11700000"); // CEP 206-213
  assert.equal(r03.slice(213, 217), "5678"); // município 214-217
  assert.equal(r03.slice(217, 237).trim(), ""); // reservado 218-237
  assert.equal(r03.slice(237, 239), "SP"); // UF 238-239
  assert.equal(r03.slice(239, 249).trim(), ""); // reservado 240-249
  const r04 = registroR04(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      sequencial: 1,
      compradorDoc: CPF_LOCT,
      compradorNome: "COMPRADOR TESTE",
      vendedorDoc: CNPJ_LOCT_PJ,
      vendedorNome: "VENDEDOR PJ",
      numeroContrato: "INT001",
      dataContrato: "2025-06-01",
      valorVenda: 80000000,
      valorComissao: 2400000,
      tipoImovel: "U",
      endereco: "RUA B, 2",
      cep: "11700000",
      codigoMunicipio: "5678",
      uf: "SP",
    },
    ctx,
  );
  assert.equal(r04.length, 323, "R04 deve ter 323 caracteres");
  assert.equal(r04.slice(0, 3), "R04");
  assert.equal(r04.slice(102, 116), CNPJ_LOCT_PJ.padEnd(14, " ")); // vendedor 103-116
  assert.equal(r04.slice(176, 182), "INT001"); // contrato 177-182
  assert.equal(r04.slice(182, 190), "01062025"); // data 183-190
  assert.equal(r04.slice(190, 204), campoValor(80000000, "x", novoContexto())); // venda 191-204
  assert.equal(r04.slice(204, 218), campoValor(2400000, "x", novoContexto())); // comissão 205-218
  assert.equal(r04.slice(218, 219), "U"); // tipo 219
  assert.equal(r04.slice(279, 287), "11700000"); // CEP 280-287
  assert.equal(r04.slice(287, 291), "5678"); // município 288-291
  assert.equal(r04.slice(291, 311).trim(), ""); // reservado 292-311
  assert.equal(r04.slice(311, 313), "SP"); // UF 312-313
  assert.equal(r04.slice(313, 323).trim(), ""); // reservado 314-323
  assert.deepEqual(ctx.erros, []);
  console.log("ok R03 249 e R04 323");
}

// --- 4) T9 e validações de campos ---
{
  assert.equal(registroT9().length, 102);
  assert.equal(registroT9().slice(0, 2), "T9");
  const ctx = novoContexto();
  campoDocumento("12345678900", "x", ctx); // DV inválido
  assert.ok(ctx.erros.some((e) => e.includes("dígito verificador")));
  const ctx2 = novoContexto();
  campoData("2025-02-30", "x", ctx2);
  assert.ok(ctx2.erros.length > 0, "data inexistente deve falhar");
  const ctx3 = novoContexto();
  campoData("2024-06-01", "x", ctx3, 2025);
  assert.ok(ctx3.erros.some((e) => e.includes("ano-calendário")));
  assert.ok(!ehAsciiBasico("JOÃO"), "texto bruto com acento não é ASCII (campoX transliterado)");
  console.log("ok T9 e validações de campo");
}

// --- 4b) regras oficiais: faixas, UF, município, par valor/valor pago, NDP ---
{
  const ctx = novoContexto();
  campoData("1949-12-31", "x", ctx, undefined, { min: 1950, max: ANO });
  assert.ok(
    ctx.erros.some((e) => e.includes("intervalo 1950")),
    "data antes de 1950 deve falhar",
  );

  const ctxAno = novoContexto();
  registroR01(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: 2014,
      nomeEmpresarial: "A",
      cpfResponsavel: CPF_RESP,
      endereco: "R",
      uf: "SP",
      codigoMunicipio: "1234",
    },
    ctxAno,
  );
  assert.ok(
    ctxAno.erros.some((e) => e.includes("ano-calendário 2014")),
    "ano 2014 deve falhar",
  );

  const ctxUf = novoContexto();
  campoUF("S", "x", ctxUf);
  assert.ok(
    ctxUf.erros.some((e) => e.includes("2 letras")),
    "UF com 1 letra deve falhar",
  );

  const ctxTom = novoContexto();
  campoTom("12", "x", ctxTom);
  assert.ok(
    ctxTom.erros.some((e) => e.includes("4 dígitos")),
    "TOM com 2 dígitos deve falhar",
  );

  // R03: valor da operação e valor pago não podem ser ambos zero.
  const ctxR03 = novoContexto();
  registroR03(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      sequencial: 1,
      compradorDoc: CPF_LOCT,
      compradorNome: "C",
      numeroContrato: "VND002",
      dataContrato: "2025-05-10",
      valorOperacao: 0,
      valorPagoNoAno: 0,
      tipoImovel: "U",
      endereco: "R",
      cep: "11700000",
      codigoMunicipio: "5678",
      uf: "SP",
    },
    ctxR03,
  );
  assert.ok(ctxR03.erros.some((e) => e.includes("valor da operação zerado")));
  assert.ok(ctxR03.erros.some((e) => e.includes("valor pago no ano zerado")));

  // R04: venda e comissão não podem ser ambas zero.
  const ctxR04 = novoContexto();
  registroR04(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      sequencial: 1,
      compradorDoc: CPF_LOCT,
      compradorNome: "C",
      vendedorDoc: CPF_LOC_A,
      vendedorNome: "V",
      numeroContrato: "INT002",
      dataContrato: "2025-06-01",
      valorVenda: 0,
      valorComissao: 0,
      tipoImovel: "R",
      endereco: "R",
      cep: "11700000",
      codigoMunicipio: "5678",
      uf: "SP",
    },
    ctxR04,
  );
  assert.ok(ctxR04.erros.some((e) => e.includes("valor da venda zerado")));
  assert.ok(ctxR04.erros.some((e) => e.includes("valor da comissão zerado")));

  // Locatário não domiciliado: "NDP" ocupa 103-116 sem DV.
  const ctxNdp = novoContexto();
  const r02Ndp = registroR02(
    {
      cnpjDeclarante: CNPJ_DECL,
      ano: ANO,
      sequencial: 1,
      locadorDoc: CPF_LOC_A,
      locadorNome: "A",
      locatarioDoc: "NDP",
      locatarioNome: "ESTRANGEIRO",
      contratoNumero: "LOC009",
      dataContrato: "2024-03-15",
      rendimento: Array(12).fill(0),
      comissao: Array(12).fill(0),
      imposto: Array(12).fill(0),
      tipoImovel: "U",
      enderecoImovel: "R",
      cep: "11700000",
      codigoMunicipio: "5678",
      uf: "SP",
    },
    ctxNdp,
  );
  assert.equal(r02Ndp.slice(102, 116), "NDP".padEnd(14, " "));
  assert.deepEqual(ctxNdp.erros, []);
  console.log("ok regras oficiais: faixas, UF, TOM, par valor/valor pago, NDP");
}

// --- 5) cálculo: rateio exato e modo comissão ---
{
  assert.deepEqual(
    ratear(10001, [1n, 1n, 1n]).reduce((s, x) => s + x, 0),
    10001,
  );
  assert.deepEqual(ratear(100, [5000n, 5000n]), [50, 50]);
  assert.equal(cpfValido(CPF_LOC_A), true);
  assert.equal(cpfValido("11111111111"), false);
  assert.equal(cnpjValido(CNPJ_DECL), true);
  console.log("ok rateio e DV");
}

// --- 6) arquivo completo fictício ---
const contratos: ContratoDimob[] = [
  {
    id: "c-1",
    numero: "LOC001",
    data_inicio: "2024-03-15",
    imovel: {
      titulo: "APTO 101",
      endereco: "AV BEIRA MAR, 10 - PRAIA",
      cep: "11700000",
      cidade: "Praia Grande",
      uf: "SP",
    },
    // Dois locadores, 60% e 40%: um R02 por locador (locatário único).
    locadores: [
      { nome: "JOSE DA SILVA", documento: CPF_LOC_A, percentual: 60 },
      { nome: "ANA PEREIRA", documento: CPF_LOC_B, percentual: 40 },
    ],
    locatarios: [{ nome: "MARIA SOUZA", documento: CPF_LOCT, percentual: null }],
    parcelas: [
      { data_pagamento: `${ANO}-01-10`, valor: 1500, valor_base: 1200, encargos_incluidos: 300 },
      { data_pagamento: `${ANO}-02-10`, valor: 1500, valor_base: null, encargos_incluidos: 0 },
      {
        data_pagamento: `${ANO}-03-10`,
        valor: 1300.33,
        valor_base: 1300.33,
        encargos_incluidos: 0,
      },
      { data_pagamento: `${ANO - 1}-12-10`, valor: 999, valor_base: 999, encargos_incluidos: 0 },
    ],
    repasses: [
      { mes_referencia: `${ANO}-01-01`, taxa_admin_valor: 150 },
      { mes_referencia: `${ANO}-02-01`, taxa_admin_valor: 150 },
    ],
  },
  {
    id: "c-2",
    numero: "LOC002",
    data_inicio: "2025-01-01",
    imovel: {
      titulo: "CASA 2",
      endereco: "RUA X, 5 - CENTRO",
      cep: null,
      cidade: "Santos",
      uf: "SP",
    },
    locadores: [{ nome: "PEDRO LIMA", documento: CPF_LOC_B, percentual: null }],
    locatarios: [{ nome: "LUCAS ROCHA", documento: CNPJ_LOCT_PJ, percentual: null }],
    parcelas: [
      { data_pagamento: `${ANO}-12-05`, valor: 2000, valor_base: 2000, encargos_incluidos: 0 },
    ],
    repasses: [{ mes_referencia: `${ANO}-12-01`, taxa_admin_valor: 200 }],
  },
];

const declarante = {
  cnpj: CNPJ_DECL,
  nomeEmpresarial: "IMOB TESTE LTDA",
  cpfResponsavel: CPF_RESP,
  logradouro: "RUA DAS FLORES",
  numero: "100",
  complemento: null,
  bairro: "CENTRO",
  cep: "11700000",
  uf: "SP",
  codigoMunicipio: "1234",
};

const tom = {
  [chaveMunicipio("Praia Grande", "SP")]: "5678",
  [chaveMunicipio("Santos", "SP")]: "9012",
};

const entrada: EntradaDimob = {
  ano: ANO,
  modo: "bruto",
  declarante,
  tomMunicipios: tom,
  contratos,
};
const res = montarDimob(entrada);

assert.deepEqual(
  res.erros,
  [],
  "arquivo fictício válido não deve ter erros: " + res.erros.join(" | "),
);

const linhas = res.texto.split("\r\n").filter((l) => l.length > 0);
assert.equal(linhas[0].length, 374, "header 374");
const tipos = linhas.map((l) => l.slice(0, 3));
assert.equal(tipos[1], "R01");
assert.equal(linhas[1].length, 270, "R01 270");
const r02s = linhas.filter((l) => l.startsWith("R02"));
assert.equal(r02s.length, 3, "2 locadores no contrato 1 + 1 no contrato 2");
for (const l of r02s) assert.equal(l.length, 799, "R02 799");
assert.equal(linhas[linhas.length - 1].length, 102, "T9 102");
assert.equal(linhas[linhas.length - 1].slice(0, 2), "T9");
assert.ok(res.texto.endsWith("\r\n"), "termina em CRLF");
assert.equal(res.texto.replace(/\r\n/g, "").includes("\n"), false, "sem LF solto");

// ASCII e ISO-8859-1
assert.ok(ehAsciiBasico(res.texto.replace(/\r\n/g, "")), "só ASCII básico");
const bytes = textoParaIso88591(res.texto);
assert.equal(bytes.length, res.texto.length);

// Sequenciais por bloco
r02s.forEach((l, i) =>
  assert.equal(Number(l.slice(21, 28)), i + 1, "sequencial R02 reinicia em 1"),
);

// Soma: rendimento total do arquivo = soma dos R02 (meses) e = soma de parcelas do aluguel.
let somaArquivo = 0;
let somaComissaoArquivo = 0;
for (const l of r02s) {
  for (let m = 0; m < 12; m++) {
    const ini = 190 + m * 42;
    somaArquivo += Number(l.slice(ini, ini + 14));
    somaComissaoArquivo += Number(l.slice(ini + 14, ini + 28));
  }
}
// Aluguel: 1200 + 1500 + 1300.33 + 2000 (2025) = 6000.33 -> centavos 600033
assert.equal(
  somaArquivo,
  600033,
  "soma do rendimento = aluguel pago no ano (sem encargos incluídos)",
);
// Comissão: 150 + 150 + 200 = 500 -> 50000
assert.equal(somaComissaoArquivo, 50000, "soma da comissão = taxa retida no ano");
assert.equal(res.totais.rendimento, somaArquivo);
assert.equal(res.totais.comissao, somaComissaoArquivo);

// Rateio: contrato 1 com 60/40 -> locador A recebe 60% de cada mês.
const jose = r02s.find((l) => l.slice(28, 42).trim() === CPF_LOC_A);
const ana = r02s.find(
  (l) => l.slice(28, 42).trim() === CPF_LOC_B && l.slice(176, 182) === "LOC001",
);
assert.ok(jose && ana, "um R02 por locador");
assert.equal(
  Number(jose!.slice(190, 204)),
  Math.round(120000 * 0.6),
  "60% de janeiro (120000 centavos)",
);
assert.equal(Number(ana!.slice(190, 204)), 120000 - Math.round(120000 * 0.6), "40% de janeiro");

// DV de todos os documentos presentes no arquivo
for (const l of linhas) {
  if (l.startsWith("R01")) {
    assert.ok(cnpjValido(l.slice(3, 17)));
    assert.ok(cpfValido(l.slice(103, 114)));
  }
  if (l.startsWith("R02")) {
    const loc = l.slice(28, 42).trim();
    const lt = l.slice(102, 116).trim();
    assert.ok(loc.length === 11 ? cpfValido(loc) : cnpjValido(loc));
    assert.ok(lt.length === 11 ? cpfValido(lt) : cnpjValido(lt));
  }
}

// Totais por imóvel e por locador coerentes com o arquivo
assert.equal(
  res.porImovel.reduce((s, x) => s + x.rendimento, 0),
  somaArquivo,
);
assert.equal(
  res.porLocador.reduce((s, x) => s + x.rendimento, 0),
  somaArquivo,
);
assert.equal(res.municipios.length, 2);

// Modo "somente comissão": rendimento = comissão, campo de comissão zerado.
const comissaoModo = montarDimob({ ...entrada, modo: "comissao" });
assert.deepEqual(comissaoModo.erros, []);
assert.equal(comissaoModo.totais.comissao, 0);
assert.equal(comissaoModo.totais.rendimento, 50000);

// Erros bloqueiam o arquivo: declarante incompleto, TOM ausente, CPF inválido, caractere sem
// equivalente em ASCII (acento sozinho é transliterado, ver seção 8).
const ruim = montarDimob({
  ...entrada,
  declarante: { ...declarante, cnpj: null, nomeEmpresarial: null },
  tomMunicipios: {},
  contratos: [
    {
      ...contratos[0],
      locadores: [
        { nome: "JOÃO 中", documento: "12345678900", percentual: 60 },
        { nome: "X", documento: CPF_LOC_B, percentual: 40 },
      ],
    },
  ],
});
assert.ok(ruim.erros.some((e) => e.includes("Cadastre os dados do declarante")));
assert.ok(ruim.erros.some((e) => e.includes("TOM")));
assert.ok(ruim.erros.some((e) => e.includes("dígito verificador")));
assert.ok(ruim.erros.some((e) => e.includes("ASCII")));

// Cálculo sem divisão válida (percentuais que não somam 100) vira erro, não arquivo.
const calc = calcularDimob(
  [
    {
      ...contratos[0],
      locadores: [
        { nome: "A", documento: CPF_LOC_A, percentual: 30 },
        { nome: "B", documento: CPF_LOC_B, percentual: 30 },
      ],
    },
  ],
  ANO,
  "bruto",
);
assert.ok(calc.erros.some((e) => e.includes("somam")));

// Montagem direta: arquivo com sequencial fora de ordem é rejeitado.
const ctxSeq = novoContexto();
const fora = montarArquivoDimob(
  [
    { tipo: "header", linha: registroHeader() },
    {
      tipo: "R01",
      linha: registroR01(
        {
          cnpjDeclarante: CNPJ_DECL,
          ano: ANO,
          nomeEmpresarial: "A",
          cpfResponsavel: CPF_RESP,
          endereco: "",
          uf: "SP",
          codigoMunicipio: "1234",
        },
        ctxSeq,
      ),
    },
    {
      tipo: "R02",
      linha: registroR02(
        {
          cnpjDeclarante: CNPJ_DECL,
          ano: ANO,
          sequencial: 2,
          locadorDoc: CPF_LOC_A,
          locadorNome: "A",
          locatarioDoc: CPF_LOCT,
          locatarioNome: "B",
          contratoNumero: "1",
          dataContrato: null,
          rendimento: Array(12).fill(0),
          comissao: Array(12).fill(0),
          imposto: Array(12).fill(0),
          tipoImovel: "U",
          enderecoImovel: "",
          cep: "",
          codigoMunicipio: "1234",
          uf: "SP",
        },
        ctxSeq,
      ),
    },
    { tipo: "T9", linha: registroT9() },
  ],
  ctxSeq,
);
assert.ok(fora.texto.length > 0);
assert.ok(ctxSeq.erros.some((e) => e.includes("sequencial 2 fora da ordem")));

// --- 7) R04 intermediação de venda (contratos de venda, dados fictícios) ---
const VENDA_OK: ContratoVendaDimob = {
  id: "v-1",
  numero: "VND001",
  status: "ativo",
  data_inicio: "2025-03-15",
  valor: 500000,
  comissoes: [{ valor: 25000, status: "paga", data_pagamento: "2025-03-20" }],
  comissao_valor: null,
  imovel: {
    endereco: "RUA DAS PALMEIRAS, 200 - JARDIM",
    cep: "11700000",
    cidade: "Praia Grande",
    uf: "SP",
    tipo: "apartamento",
  },
  compradores: [{ nome: "MARIA SOUZA", documento: CPF_LOCT, percentual: null }],
  vendedores: [{ nome: "JOSE DA SILVA", documento: CPF_LOC_A, percentual: null }],
};

// 7a) Venda válida gera um R04 de 323 caracteres com cada campo na posição do leiaute.
{
  const r4 = montarDimob({
    ano: ANO,
    modo: "bruto",
    declarante,
    tomMunicipios: tom,
    contratos: [],
    vendas: [VENDA_OK],
  });
  assert.deepEqual(r4.erros, [], "venda válida não deve bloquear: " + r4.erros.join(" | "));
  const linhasR04 = r4.linhas.filter((l) => l.tipo === "R04");
  assert.equal(linhasR04.length, 1);
  const l = linhasR04[0].linha;
  assert.equal(l.length, DIMOB_TAMANHOS.R04);
  assert.equal(l.length, 323);
  assert.equal(l.slice(0, 3), "R04", "tipo");
  assert.equal(l.slice(3, 17), CNPJ_DECL, "CNPJ declarante");
  assert.equal(l.slice(17, 21), "2025", "ano-calendário");
  assert.equal(l.slice(21, 28), "0000001", "sequencial");
  assert.equal(l.slice(28, 42).trimEnd(), CPF_LOCT, "CPF comprador");
  assert.equal(l.slice(42, 102).trimEnd(), "MARIA SOUZA", "nome comprador");
  assert.equal(l.slice(102, 116).trimEnd(), CPF_LOC_A, "CPF vendedor");
  assert.equal(l.slice(116, 176).trimEnd(), "JOSE DA SILVA", "nome vendedor");
  assert.equal(l.slice(176, 182).trimEnd(), "VND001", "nº contrato");
  assert.equal(l.slice(182, 190), "15032025", "data do contrato DDMMAAAA");
  assert.equal(l.slice(190, 204), "00000050000000", "valor da venda 500000,00 em centavos");
  assert.equal(l.slice(204, 218), "00000002500000", "valor da comissão 25000,00 em centavos");
  assert.equal(l.slice(218, 219), "U", "tipo do imóvel");
  assert.equal(l.slice(219, 279).trimEnd(), "RUA DAS PALMEIRAS, 200 - JARDIM", "endereço");
  assert.equal(l.slice(279, 287), "11700000", "CEP");
  assert.equal(l.slice(287, 291), tom[chaveMunicipio("Praia Grande", "SP")], "código TOM");
  assert.equal(l.slice(311, 313), "SP", "UF");
  assert.equal(l.slice(313).trim(), "", "espaços finais");
  assert.equal(r4.intermediacao.quantidade, 1);
  assert.equal(r4.intermediacao.valorVenda, 50000000);
  assert.equal(r4.intermediacao.comissao, 2500000);
  const tipos4 = r4.linhas.map((x) => x.tipo);
  assert.deepEqual(tipos4, ["header", "R01", "R04", "T9"]);
}

// 7b) Dado obrigatório faltando bloqueia, com mensagem por contrato.
{
  const semCpf: ContratoVendaDimob = {
    ...VENDA_OK,
    id: "v-3",
    numero: "VND003",
    compradores: [{ nome: "CARLA NUNES", documento: null, percentual: null }],
  };
  const r = montarDimob({
    ano: ANO,
    modo: "bruto",
    declarante,
    tomMunicipios: tom,
    contratos: [],
    vendas: [semCpf],
  });
  assert.ok(
    r.erros.some(
      (e) => e.includes("Contrato VND003") && e.includes('comprador "CARLA NUNES" sem CPF/CNPJ'),
    ),
    "mensagem de comprador sem CPF: " + r.erros.join(" | "),
  );
  assert.equal(
    r.linhas.filter((l) => l.tipo === "R04").length,
    0,
    "não gera R04 com dado faltando",
  );
}
{
  const semComissao: ContratoVendaDimob = {
    ...VENDA_OK,
    id: "v-6",
    numero: "VND006",
    comissoes: [],
    comissao_valor: null,
  };
  const calc4 = calcularIntermediacoes({
    ano: ANO,
    cnpjDeclarante: CNPJ_DECL,
    contratos: [semComissao],
    codigoTomDe: (c, u) => tom[chaveMunicipio(c, u)],
  });
  assert.ok(
    calc4.erros.some((e) => e.includes("Contrato VND006") && e.includes("comissão não registrada")),
    calc4.erros.join(" | "),
  );
}

// 7c) Fora do ano, rascunho e sem vínculo de ano: ignorados sem erro (não são venda declarável).
{
  const outroAno: ContratoVendaDimob = {
    ...VENDA_OK,
    id: "v-4",
    numero: "VND004",
    data_inicio: "2024-12-20",
  };
  const rascunho: ContratoVendaDimob = {
    ...VENDA_OK,
    id: "v-5",
    numero: "VND005",
    status: "rascunho",
  };
  const r = montarDimob({
    ano: ANO,
    modo: "bruto",
    declarante,
    tomMunicipios: tom,
    contratos: [],
    vendas: [outroAno, rascunho],
  });
  assert.deepEqual(r.erros, [], r.erros.join(" | "));
  assert.equal(r.linhas.filter((l) => l.tipo === "R04").length, 0);
}

// 7d) Dois compradores 50/50: valor e comissão rateados em centavos exatos, sequencial 1 e 2.
{
  const dois: ContratoVendaDimob = {
    ...VENDA_OK,
    id: "v-2",
    numero: "VND002",
    valor: 1000.01,
    comissoes: [],
    comissao_valor: 100,
    compradores: [
      { nome: "COMPRADOR UM", documento: CPF_LOC_B, percentual: 50 },
      { nome: "COMPRADOR DOIS", documento: CPF_LOCT, percentual: 50 },
    ],
  };
  const r = calcularIntermediacoes({
    ano: ANO,
    cnpjDeclarante: CNPJ_DECL,
    contratos: [dois],
    codigoTomDe: (c, u) => tom[chaveMunicipio(c, u)],
  });
  assert.deepEqual(r.erros, [], r.erros.join(" | "));
  assert.equal(r.registros.length, 2);
  assert.equal(r.registros[0].valorVenda + r.registros[1].valorVenda, 100001);
  assert.equal(r.registros[0].valorComissao + r.registros[1].valorComissao, 10000);
  assert.deepEqual(
    r.registros.map((x) => x.sequencial),
    [1, 2],
  );
}

// 7e) Arquivo completo: locação (R02) + venda (R04). R04 após R02, antes do T9, sequencial próprio.
{
  const full = montarDimob({
    ...entrada,
    vendas: [
      VENDA_OK,
      {
        ...VENDA_OK,
        id: "v-7",
        numero: "VND007",
        data_inicio: "2025-06-01",
        compradores: [{ nome: "CARLA NUNES", documento: CPF_LOC_B, percentual: null }],
      },
    ],
  });
  assert.deepEqual(full.erros, [], full.erros.join(" | "));
  const tipos = full.linhas.map((x) => x.tipo);
  assert.ok(tipos.indexOf("R04") > tipos.lastIndexOf("R02"), "R04 depois dos R02");
  assert.equal(tipos[tipos.length - 1], "T9");
  assert.deepEqual(
    full.linhas.filter((x) => x.tipo === "R04").map((x) => x.linha.slice(21, 28)),
    ["0000001", "0000002"],
  );
  assert.ok(full.linhas.every((x) => x.linha.length === DIMOB_TAMANHOS[x.tipo]));
  console.log("ok R04 intermediação de venda: 323 posições, bloqueio, rateio e arquivo completo");
}

// 7f) Opções de execução do R04. Padrão = comportamento original; cada opção muda o arquivo.
{
  const base = { ano: ANO, modo: "bruto" as const, declarante, tomMunicipios: tom, contratos: [] };
  const r04 = (texto: string) => texto.split("\r\n").find((l) => l.startsWith("R04")) ?? "";
  const com = (o: Partial<OpcoesDimob>): OpcoesDimob => ({ ...OPCOES_DIMOB_PADRAO, ...o });

  // Sem opções = padrão explícito: arquivo idêntico, byte a byte.
  const semOpcoes = montarDimob({ ...base, vendas: [VENDA_OK] });
  const padraoExplicito = montarDimob({ ...base, vendas: [VENDA_OK], opcoes: OPCOES_DIMOB_PADRAO });
  assert.equal(semOpcoes.texto, padraoExplicito.texto, "padrão explícito = sem opções");

  // 7f-1) Data do R04: início (padrão) x assinatura.
  const comAssinatura = {
    ...VENDA_OK,
    id: "v-10",
    numero: "VND010",
    data_assinatura: "2025-03-20",
  };
  const dataInicio = montarDimob({ ...base, vendas: [comAssinatura] });
  const dataAss = montarDimob({
    ...base,
    vendas: [comAssinatura],
    opcoes: com({ dataR04: "assinatura" }),
  });
  assert.deepEqual(dataAss.erros, [], dataAss.erros.join(" | "));
  assert.equal(r04(dataInicio.texto).slice(182, 190), "15032025", "padrão: data de início");
  assert.equal(r04(dataAss.texto).slice(182, 190), "20032025", "assinatura: data de assinatura");
  assert.notEqual(dataInicio.texto, dataAss.texto, "opção de data muda o arquivo");
  assert.equal(r04(dataAss.texto).length, 323, "tamanho do R04 não muda");

  // Assinatura no ano errado sai do arquivo sem erro (o ano passa a ser o da assinatura).
  const assOutroAno = montarDimob({
    ...base,
    vendas: [{ ...comAssinatura, id: "v-11", numero: "VND011", data_assinatura: "2024-12-30" }],
    opcoes: com({ dataR04: "assinatura" }),
  });
  assert.deepEqual(assOutroAno.erros, [], assOutroAno.erros.join(" | "));
  assert.equal(assOutroAno.linhas.filter((x) => x.tipo === "R04").length, 0);

  // Sem data de assinatura cadastrada: bloqueia por contrato com a mensagem oficial da tela.
  const semAss = montarDimob({
    ...base,
    vendas: [VENDA_OK],
    opcoes: com({ dataR04: "assinatura" }),
  });
  assert.ok(
    semAss.erros.some(
      (e) =>
        e.includes("Contrato VND001") &&
        e.includes("não disponível: contrato sem data de assinatura cadastrada"),
    ),
    semAss.erros.join(" | "),
  );
  assert.equal(semAss.linhas.filter((x) => x.tipo === "R04").length, 0, "não gera R04 sem a data");

  // 7f-2) Comissão: todas (padrão) x somente pagas no ano.
  const mistas = {
    ...VENDA_OK,
    id: "v-12",
    numero: "VND012",
    comissoes: [
      { valor: 20000, status: "paga", data_pagamento: "2025-04-10" },
      { valor: 5000, status: "a_pagar", data_pagamento: null },
      { valor: 3000, status: "paga", data_pagamento: "2024-12-20" },
    ],
  };
  const todas = montarDimob({ ...base, vendas: [mistas] });
  const pagas = montarDimob({ ...base, vendas: [mistas], opcoes: com({ comissaoR04: "pagas" }) });
  assert.equal(r04(todas.texto).slice(204, 218), "00000002800000", "padrão soma a_pagar + paga");
  assert.equal(r04(pagas.texto).slice(204, 218), "00000002000000", "pagas: só paga em 2025");
  assert.notEqual(todas.texto, pagas.texto, "opção de comissão muda o arquivo");
  assert.equal(todas.intermediacao.comissao, 2800000);
  assert.equal(pagas.intermediacao.comissao, 2000000);

  // Pagas no ano, mas nenhuma paga: comissão 0,00 com aviso (não bloqueia).
  const nadaPago = montarDimob({
    ...base,
    vendas: [
      {
        ...VENDA_OK,
        id: "v-13",
        numero: "VND013",
        comissoes: [{ valor: 5000, status: "a_pagar", data_pagamento: null }],
      },
    ],
    opcoes: com({ comissaoR04: "pagas" }),
  });
  assert.deepEqual(nadaPago.erros, [], nadaPago.erros.join(" | "));
  assert.equal(r04(nadaPago.texto).slice(204, 218), "00000000000000");
  assert.ok(nadaPago.avisos.some((a) => a.includes("nenhuma comissão paga em 2025")));

  // Sem nenhuma comissão registrada: continua bloqueando, nos dois modos.
  const semComissao = {
    ...VENDA_OK,
    id: "v-14",
    numero: "VND014",
    comissoes: [],
    comissao_valor: 100,
  };
  const bloqPagas = montarDimob({
    ...base,
    vendas: [semComissao],
    opcoes: com({ comissaoR04: "pagas" }),
  });
  assert.ok(
    bloqPagas.erros.some(
      (e) => e.includes("Contrato VND014") && e.includes("comissão não registrada"),
    ),
  );

  // 7f-3) Sítio, chácara e fazenda: rural (padrão) x urbano. Apartamento não muda.
  for (const tipo of ["sitio", "chacara", "fazenda"]) {
    const imovelRural = { ...VENDA_OK.imovel!, tipo };
    const rural = montarDimob({
      ...base,
      vendas: [{ ...VENDA_OK, id: "v-15", numero: "VND015", imovel: imovelRural }],
    });
    const urbano = montarDimob({
      ...base,
      vendas: [{ ...VENDA_OK, id: "v-15", numero: "VND015", imovel: imovelRural }],
      opcoes: com({ tipoSitioR04: "urbano" }),
    });
    assert.equal(r04(rural.texto).slice(218, 219), "R", `${tipo} padrão = R`);
    assert.equal(r04(urbano.texto).slice(218, 219), "U", `${tipo} urbano = U`);
    assert.notEqual(rural.texto, urbano.texto, `${tipo}: opção muda o arquivo`);
  }
  const apto = montarDimob({ ...base, vendas: [VENDA_OK], opcoes: com({ tipoSitioR04: "rural" }) });
  assert.equal(r04(apto.texto).slice(218, 219), "U", "apartamento continua U");
  console.log(
    "ok opções do R04: data (início x assinatura), comissão (todas x pagas), sítio (R x U)",
  );
}

// ============================================================================
// TOM (tabela oficial de municípios) e CEP (base oficial). Dados fictícios.
// ============================================================================

// --- 8) parser do Anexo A (HTML de 3 linhas, entidades, cabeçalho, duplicado, código inválido)
{
  const html = `<HTML><BODY><TABLE>
<TR><TH>Município</TH><TH>Código</TH></TR>
<TR><TD>Município</TD><TD>Código</TD></TR>
<TR><TD class="x">Adamantina</TD><TD>6101</TD></TR>
<TR><TD>Ol&iacute;mpia &amp; Filhos</TD><TD align="right">6202</TD></TR>
<TR><TD>S&atilde;o Jo&#227;o da Serra</TD><TD>6303</TD></TR>
<TR><TD>Adamantina</TD><TD>6101</TD></TR>
<TR><TD>Sem Código</TD><TD>12</TD></TR>
</TABLE></BODY></HTML>`;
  const r = parsearAnexoTomHtml(html, "sp");
  assert.deepEqual(
    r.municipios.map((m) => [m.uf, m.nome, m.codigo]),
    [
      ["SP", "ADAMANTINA", "6101"],
      ["SP", "OLIMPIA & FILHOS", "6202"],
      ["SP", "SAO JOAO DA SERRA", "6303"],
    ],
    "3 municípios, entidades decodificadas, cabeçalho ignorado",
  );
  assert.deepEqual(r.duplicados, ["ADAMANTINA/SP"], "repetido no arquivo é reportado");
  assert.equal(r.ignoradas, 1, "código com 2 dígitos é descartado e contado");
  console.log("ok parser do Anexo A (3 linhas, entidades, cabeçalho, duplicado)");
}

// --- 9) normalização, nome do arquivo, lookup TOM
{
  assert.equal(normalizarNomeMunicipio("  São José do Rio Preto "), "SAO JOSE DO RIO PRETO");
  assert.equal(normalizarNomeMunicipio("Ilha Solteira &amp; Cia"), "ILHA SOLTEIRA & CIA");
  assert.equal(chaveMunicipio("Praia Grande", "sp"), "PRAIA GRANDE/SP");
  assert.equal(ufDoNomeArquivo("SP.htm"), "SP");
  assert.equal(ufDoNomeArquivo("/pasta/rj.HTM"), "RJ");
  assert.equal(ufDoNomeArquivo("tabela.htm"), null);
  const tom = indexarTomMunicipios(
    parsearAnexoTomHtml("<tr><td>Adamantina</td><td>6101</td></tr>", "SP").municipios,
  );
  assert.equal(buscarCodigoTom(tom, "  adamantina ", "sp"), "6101", "lookup ignora caixa/espaço");
  assert.equal(buscarCodigoTom(tom, "Inexistente", "SP"), undefined);
  assert.equal(buscarCodigoTom(tom, "Adamantina", "RJ"), undefined, "UF diferente não casa");
  assert.equal(buscarCodigoTom(tom, "", "SP"), undefined);
  console.log("ok normalização de nome, nome do arquivo e lookup de TOM");
}

// --- 10) regras de CEP (resposta do ViaCEP injetada, sem rede)
{
  assert.equal(cepGenerico("00000000"), true);
  assert.equal(cepGenerico("12345000"), true, "terminado em 000 é genérico");
  assert.equal(cepGenerico("12345678"), false);
  assert.deepEqual(parsearRespostaViaCep({ erro: true }), { status: "inexistente" });
  const ok = parsearRespostaViaCep({
    cep: "11122-233",
    logradouro: "Rua das Flores",
    bairro: "Centro",
    localidade: "Praia Grande",
    uf: "sp",
  });
  assert.equal(ok.status, "encontrado");
  if (ok.status === "encontrado") {
    assert.equal(ok.endereco.cep, "11122233");
    assert.equal(ok.endereco.uf, "SP");
  }
  assert.equal(parsearRespostaViaCep(null).status, "indisponivel");

  const achado: ResultadoCep = {
    status: "encontrado",
    endereco: {
      cep: "11122233",
      logradouro: "Rua X",
      bairro: "B",
      cidade: "Praia Grande",
      uf: "SP",
    },
  };
  const base = { cidade: "PRAIA GRANDE", uf: "SP" };
  assert.deepEqual(validarCepDoRegistro({ cep: "11122233", ...base, resultado: achado }), []);
  assert.match(validarCepDoRegistro({ cep: null, ...base, resultado: null })[0], /ausente/);
  assert.match(validarCepDoRegistro({ cep: "1112", ...base, resultado: achado })[0], /8 dígitos/);
  assert.match(
    validarCepDoRegistro({ cep: "12345000", ...base, resultado: achado })[0],
    /genérico/,
    "genérico bloqueia mesmo com resultado",
  );
  assert.match(
    validarCepDoRegistro({ cep: "11122233", ...base, resultado: { status: "inexistente" } })[0],
    /inexistente/,
  );
  assert.match(
    validarCepDoRegistro({
      cep: "11122233",
      ...base,
      resultado: { status: "indisponivel", motivo: "HTTP 500" },
    })[0],
    /não foi possível consultar/,
  );
  const semLogradouro: ResultadoCep = {
    status: "encontrado",
    endereco: { cep: "11122233", logradouro: "", bairro: "", cidade: "Praia Grande", uf: "SP" },
  };
  assert.match(
    validarCepDoRegistro({ cep: "11122233", ...base, resultado: semLogradouro })[0],
    /não tem logradouro na base oficial/,
  );
  const outroMunicipio: ResultadoCep = {
    status: "encontrado",
    endereco: { cep: "11122233", logradouro: "Rua Y", bairro: "", cidade: "Santos", uf: "SP" },
  };
  assert.match(
    validarCepDoRegistro({ cep: "11122233", ...base, resultado: outroMunicipio })[0],
    /pertence a Santos\/SP/,
    "CEP de outro município é recusado",
  );
  console.log("ok regras de CEP (genérico, inexistente, indisponível, sem logradouro, município)");
}

// --- 11) consulta oficial (fetch injetado): URL, cache, timeout não cacheado, HTTP de erro
{
  limparCacheCep();
  const chamadas: string[] = [];
  const fetchOk = (async (url: string) => {
    chamadas.push(String(url));
    return new Response(
      JSON.stringify({
        cep: "22233344",
        logradouro: "Av Z",
        bairro: "",
        localidade: "Santos",
        uf: "SP",
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  const r1 = await consultarCepOficial("22233344", { fetchImpl: fetchOk });
  const r2 = await consultarCepOficial("22233344", { fetchImpl: fetchOk });
  assert.equal(r1.status, "encontrado");
  assert.deepEqual(r1, r2);
  assert.equal(chamadas.length, 1, "segunda chamada vem do cache");
  assert.equal(chamadas[0], `${URL_VIACEP}/22233344/json/`);

  const fetchTimeout = (async () => {
    const e = new Error("abortado");
    e.name = "AbortError";
    throw e;
  }) as unknown as typeof fetch;
  const t = await consultarCepOficial("33344455", { fetchImpl: fetchTimeout });
  assert.deepEqual(t, { status: "indisponivel", motivo: "tempo esgotado" });
  let novasChamadas = 0;
  const fetchDepois = (async () => {
    novasChamadas++;
    return new Response(JSON.stringify({ erro: true }), { status: 200 });
  }) as unknown as typeof fetch;
  const apos = await consultarCepOficial("33344455", { fetchImpl: fetchDepois });
  assert.equal(apos.status, "inexistente", "indisponível não fica em cache");
  assert.equal(novasChamadas, 1);

  const fetch500 = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
  const h = await consultarCepOficial("44455566", { fetchImpl: fetch500 });
  assert.deepEqual(h, { status: "indisponivel", motivo: "HTTP 500" });

  const mapa = await consultarCepsUnicos(["22233344", "22233344"], { fetchImpl: fetchOk });
  assert.equal(mapa.size, 1, "CEPs repetidos são consultados uma vez");
  limparCacheCep();
  console.log("ok consulta oficial de CEP (URL, cache, timeout, HTTP 500)");
}

// --- 12) conferência de localização (TOM + CEP), pura
{
  const tom = indexarTomMunicipios([
    { uf: "SP", nome: "PRAIA GRANDE", codigo: "5678" },
    { uf: "SP", nome: "SANTOS", codigo: "9012" },
    { uf: "SP", nome: "ZERO", codigo: "0000" },
  ]);
  const consultas = new Map<string, ResultadoCep>([
    [
      "11122233",
      {
        status: "encontrado",
        endereco: {
          cep: "11122233",
          logradouro: "Rua X",
          bairro: "",
          cidade: "Praia Grande",
          uf: "SP",
        },
      },
    ],
  ]);
  assert.deepEqual(
    conferirLocalizacao(
      {
        origem: "Contrato LOC-1",
        cep: "11122233",
        cidade: "Praia Grande",
        uf: "SP",
        resultado: null,
      },
      tom,
      consultas,
    ),
    [],
    "item ok não gera erro",
  );
  const trocado = conferirLocalizacao(
    { origem: "Declarante", cep: "11122233", cidade: "Santos", uf: "SP", resultado: null },
    tom,
    consultas,
  );
  assert.equal(trocado.length, 1);
  assert.match(trocado[0], /^Declarante: CEP 11122233 pertence a Praia Grande\/SP/);
  const semTom = conferirLocalizacao(
    { origem: "Imóvel X", cep: "11122233", cidade: "Inexistente", uf: "SP", resultado: null },
    tom,
    consultas,
  );
  assert.ok(semTom.some((e) => /código TOM de Inexistente\/SP não encontrado/.test(e)));
  const tomZero = conferirLocalizacao(
    { origem: "Imóvel Z", cep: "11122233", cidade: "Zero", uf: "SP", resultado: null },
    tom,
    consultas,
  );
  assert.ok(tomZero.some((e) => /é zero/.test(e)));
  const genericoErro = conferirLocalizacao(
    { origem: "Imóvel G", cep: "11122000", cidade: "Santos", uf: "SP", resultado: null },
    tom,
    consultas,
  );
  assert.ok(genericoErro.some((e) => /genérico/.test(e)));
  console.log("ok conferência de localização (município trocado, TOM ausente, zero, genérico)");
}

// --- 8) Ajustes do teste ponta a ponta: acentos, rascunho fora do R04, totais de comissão ---

// 8a) Transliteração ASCII: acentos e cedilha viram letras básicas, sem perder a palavra.
assert.equal(transliterarAscii("BOQUEIRÃO").toUpperCase(), "BOQUEIRAO");
assert.equal(transliterarAscii("MENDONÇA").toUpperCase(), "MENDONCA");
assert.equal(transliterarAscii("AÇÃO").toUpperCase(), "ACAO");
assert.equal(transliterarAscii("São Vicente - Ilhéus").toUpperCase(), "SAO VICENTE - ILHEUS");
assert.equal(transliterarAscii("NOTÍCIA Ø Æ ß").toUpperCase(), "NOTICIA O AE SS");
assert.equal(precisaTransliterar("BOQUEIRÃO"), true);
assert.equal(precisaTransliterar("BOQUEIRAO"), false);
assert.equal(precisaTransliterar(null), false);
// Sem equivalente em ASCII, o caractere continua presente (e o campo continua bloqueado).
assert.ok(!ehAsciiBasico(transliterarAscii("RUA 中心")));
console.log("ok transliteração ASCII (BOQUEIRÃO, MENDONÇA, AÇÃO) e caractere sem equivalente");

// 8b) campoX: acento vira aviso (não erro) e o campo sai em caixa alta sem acento.
{
  const ctxT = novoContexto();
  const campo = campoX("Mendonça", 10, "teste bairro", ctxT);
  assert.equal(campo, "MENDONCA  ", "campo transliterado, completado com espaços");
  assert.deepEqual(ctxT.erros, [], "acento não deve gerar erro");
  assert.deepEqual(ctxT.avisos, [AVISO_TRANSLITERACAO], "acento deve gerar aviso");

  const ctxB = novoContexto();
  campoX("RUA 中心", 20, "teste endereço", ctxB);
  assert.ok(
    ctxB.erros.some((e) => e.includes("sem equivalente em ASCII")),
    "caractere sem equivalente continua bloqueado",
  );
  console.log("ok campoX: acento vira aviso, caractere sem equivalente continua erro");
}

// 8c) Arquivo completo com acento: nenhum erro de ASCII, aviso único e endereço transliterado.
{
  const r = montarDimob({
    ano: ANO,
    modo: "bruto",
    declarante,
    tomMunicipios: tom,
    contratos: [],
    vendas: [
      {
        ...VENDA_OK,
        id: "v-acento",
        numero: "VND003",
        imovel: {
          endereco: "RUA MENDONÇA, 200 - BOQUEIRÃO",
          cep: "11700000",
          cidade: "Praia Grande",
          uf: "SP",
          tipo: "apartamento",
        },
      },
    ],
  });
  assert.deepEqual(r.erros, [], "acentos não podem bloquear: " + r.erros.join(" | "));
  const l = r.linhas.find((x) => x.tipo === "R04")!.linha;
  assert.equal(l.slice(219, 279).trimEnd(), "RUA MENDONCA, 200 - BOQUEIRAO", "endereço sem acento");
  assert.equal(l.length, DIMOB_TAMANHOS.R04);
  assert.equal(r.avisos.filter((a) => a === AVISO_TRANSLITERACAO).length, 1, "aviso único");
  assert.ok(r.avisos.includes(AVISO_TRANSLITERACAO));
  console.log("ok arquivo com acentos (BOQUEIRÃO, MENDONÇA): sem erro, aviso único");
}

// 8d) Contrato de venda em rascunho/cancelado: fora do R04, listado com o motivo (não é erro).
{
  const rascunho: ContratoVendaDimob = {
    ...VENDA_OK,
    id: "v-rasc",
    numero: "VND001",
    status: "rascunho",
  };
  const r = montarDimob({
    ano: ANO,
    modo: "bruto",
    declarante,
    tomMunicipios: tom,
    contratos: [],
    vendas: [VENDA_OK],
    vendasNaoConcluidas: [
      { id: "v-rasc", numero: "VND002", status: "rascunho", data_inicio: "2025-05-10" },
      { id: "v-canc", numero: "VND004", status: "cancelado", data_inicio: null },
      { id: "v-outro", numero: "VND009", status: "rascunho", data_inicio: "2024-02-01" },
    ],
  });
  assert.deepEqual(r.erros, [], "rascunho não pode bloquear o arquivo");
  assert.equal(r.linhas.filter((x) => x.tipo === "R04").length, 1, "rascunho não entra no R04");
  assert.deepEqual(
    r.vendasIgnoradas.map((v) => v.motivo),
    [
      "Contrato VND002 está em rascunho: não entra no R04",
      "Contrato VND004 está cancelado: não entra no R04",
    ],
    "motivo por contrato; contrato de outro ano não é listado",
  );
  assert.equal(rascunho.status, "rascunho");
  console.log("ok venda em rascunho/cancelado listada com motivo, fora do R04");
}

// 8e) Totais: comissão de venda (R04) aparece separada e entra no total geral.
{
  const r = montarDimob({
    ano: ANO,
    modo: "bruto",
    declarante,
    tomMunicipios: tom,
    contratos: [],
    vendas: [VENDA_OK],
  });
  assert.equal(r.totais.comissao, 0, "sem locação, comissão de locação é zero");
  assert.equal(r.totais.comissaoVenda, 2500000, "comissão de venda vem do R04 (25000,00)");
  assert.equal(r.totais.comissaoTotal, 2500000, "total = locação + venda");
  assert.equal(r.totais.comissaoVenda, r.intermediacao.comissao, "mesma função de cálculo do R04");
  console.log("ok totais de comissão: locação, venda (R04) e total");
}

// 8f) Aviso de conferência: município com acento aparece como aviso, não como erro.
{
  const avisos = avisosLocalizacao({
    origem: "Contrato de venda VND001",
    cep: "11700000",
    cidade: "Itanhaém",
    uf: "SP",
    resultado: null,
  });
  assert.equal(avisos.length, 1);
  assert.match(avisos[0], /ITANHAEM/);
  assert.deepEqual(
    avisosLocalizacao({ origem: "X", cep: null, cidade: "Santos", uf: "SP", resultado: null }),
    [],
  );
  console.log("ok conferência: município com acento vira aviso");
}

writeFileSync(DIMOB_FICTICIO_PATH, res.texto, { encoding: "latin1" });
console.log(`ok arquivo fictício: ${linhas.length} registros, gravado em ${DIMOB_FICTICIO_PATH}`);
console.log(`tamanhos: ${JSON.stringify(DIMOB_TAMANHOS)}`);
console.log("TODOS OS TESTES DIMOB PASSARAM");
