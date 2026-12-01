// Testes do módulo puro de moderação do anúncio do proprietário PF.
// Dados fictícios apenas: nenhum CPF/telefone/nome real.
//
// Execução (sem runner no projeto, mesmo padrão de test-dimob.ts):
//   npx esbuild scripts/test-proprietario-moderacao.ts --bundle --platform=node --outfile=<SCRATCHPAD>/test-moderacao.cjs --log-level=warning && node <SCRATCHPAD>/test-moderacao.cjs

import assert from "node:assert/strict";
import {
  avaliarAnuncio,
  buscarFaixaPreco,
  cpfDvValido,
  detectarContato,
  regraCadastro,
  regraCep,
  regraContato,
  regraDenuncias,
  regraDuplicidade,
  regraFotos,
  regraIa,
  regraPreco,
  type AnuncioModeracao,
  type ConfigModeracao,
  type EntradaModeracao,
} from "../src/lib/proprietarioModeracao";

const FAIXAS = {
  venda: {
    default: { min: 50000, max: 200000000 },
    apartamento: {
      default: { min: 100000, max: 50000000 },
      "santos/sp": { min: 300000, max: 30000000 },
    },
  },
  aluguel: { default: { min: 300, max: 100000 } },
};

const CONFIG: ConfigModeracao = {
  minFotos: 3,
  denunciasParaPausar: 3,
  faixasPreco: FAIXAS,
};

// CPF fictício com DV válido (gerado pela regra; não corresponde a pessoa real).
const CPF_VALIDO = "52998224725";
const CPF_INVALIDO = "52998224724";

function anuncioOk(over: Partial<AnuncioModeracao> = {}): AnuncioModeracao {
  return {
    titulo: "Apartamento 2 quartos com vista para o mar",
    descricao:
      "Apartamento ensolarado com varanda gourmet, dois quartos, uma suíte e vaga coberta no condomínio.",
    tipo: "apartamento",
    finalidade: "venda",
    preco: 650000,
    cep: "11015-001",
    logradouro: "Rua Exemplo",
    numero: "120",
    complemento: "Apto 101",
    bairro: "Gonzaga",
    cidade: "Santos",
    uf: "SP",
    fotos: 5,
    ...over,
  };
}

function entradaOk(over: Partial<EntradaModeracao> = {}): EntradaModeracao {
  return {
    anuncio: anuncioOk(),
    proprietario: { telefone: "(13) 99999-1234", cpfHashCadastrado: true, cpfDuplicado: false },
    cep: {
      status: "encontrado",
      endereco: { logradouro: "Rua Exemplo", bairro: "Gonzaga", cidade: "Santos", uf: "SP" },
    },
    enderecoDuplicado: false,
    denuncias: 0,
    ia: { status: "ok", aprovado: true, motivos: [] },
    ...over,
  };
}

let total = 0;
function caso(nome: string, fn: () => void): void {
  fn();
  total++;
  console.log(`ok - ${nome}`);
}

// ---- Cadastro -----------------------------------------------------------
caso("cadastro completo é aprovado", () => {
  assert.equal(regraCadastro(entradaOk()).aprovado, true);
});

caso("cadastro incompleto aponta cada campo obrigatório faltante", () => {
  const r = regraCadastro(
    entradaOk({
      anuncio: anuncioOk({
        titulo: "",
        descricao: "curta",
        tipo: null,
        preco: 0,
        bairro: null,
        uf: "S",
      }),
      proprietario: { telefone: null, cpfHashCadastrado: true, cpfDuplicado: false },
    }),
  );
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, false);
  const txt = r.motivos.join(" | ");
  assert.match(txt, /Título/);
  assert.match(txt, /Descrição/);
  assert.match(txt, /Tipo do imóvel/);
  assert.match(txt, /Preço/);
  assert.match(txt, /Bairro/);
  assert.match(txt, /UF/);
  assert.match(txt, /Telefone/);
});

caso("finalidade fora de venda/aluguel é reprovada", () => {
  const r = regraCadastro(entradaOk({ anuncio: anuncioOk({ finalidade: "temporada" }) }));
  assert.equal(r.aprovado, false);
  assert.match(r.motivos.join(), /venda ou aluguel/);
});

// ---- CEP ------------------------------------------------------------------
caso("CEP genérico (terminado em 000) é reprovado sem consultar", () => {
  const r = regraCep(entradaOk({ anuncio: anuncioOk({ cep: "11015000" }), cep: null }));
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, false);
  assert.match(r.motivos.join(), /genérico/);
});

caso("CEP 00000-000 é genérico", () => {
  const r = regraCep(entradaOk({ anuncio: anuncioOk({ cep: "00000-000" }), cep: null }));
  assert.equal(r.aprovado, false);
});

caso("CEP com formato errado é reprovado", () => {
  const r = regraCep(entradaOk({ anuncio: anuncioOk({ cep: "1101" }), cep: null }));
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, false);
});

caso("CEP inexistente na base oficial é reprovado", () => {
  const r = regraCep(entradaOk({ cep: { status: "inexistente" } }));
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, false);
  assert.match(r.motivos.join(), /inexistente/);
});

caso("CEP de outra cidade/UF é reprovado", () => {
  const r = regraCep(
    entradaOk({
      cep: {
        status: "encontrado",
        endereco: { logradouro: "X", bairro: "Y", cidade: "Campinas", uf: "SP" },
      },
    }),
  );
  assert.equal(r.aprovado, false);
  assert.match(r.motivos.join(), /Campinas/);
});

caso("cidade com acento confere com CEP sem acento", () => {
  const r = regraCep(
    entradaOk({
      anuncio: anuncioOk({ cidade: "São Vicente", uf: "sp" }),
      cep: {
        status: "encontrado",
        endereco: { logradouro: "X", bairro: "Y", cidade: "Sao Vicente", uf: "SP" },
      },
    }),
  );
  assert.equal(r.aprovado, true);
});

caso("CEP indisponível é falha técnica (não reprova, não aprova)", () => {
  const r = regraCep(entradaOk({ cep: { status: "indisponivel", motivo: "tempo esgotado" } }));
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, true);
});

// ---- CPF ------------------------------------------------------------------
caso("DV do CPF: válido passa, inválido e sequência repetida falham", () => {
  assert.equal(cpfDvValido(CPF_VALIDO), true);
  assert.equal(cpfDvValido(CPF_INVALIDO), false);
  assert.equal(cpfDvValido("11111111111"), false);
  assert.equal(cpfDvValido("123"), false);
});

caso("CPF inválido em claro é reprovado", () => {
  const r = avaliarAnuncio(
    entradaOk({
      proprietario: {
        telefone: "(13) 99999-1234",
        cpfHashCadastrado: true,
        cpfDigitos: CPF_INVALIDO,
        cpfDuplicado: false,
      },
    }),
    CONFIG,
  );
  assert.equal(r.status, "rejeitado");
  assert.match(r.motivos.join(), /CPF inválido/);
});

caso("CPF válido e único passa", () => {
  const r = regraCep(entradaOk());
  assert.equal(r.aprovado, true);
  const cpf = entradaOk({
    proprietario: {
      telefone: "(13) 99999-1234",
      cpfHashCadastrado: true,
      cpfDigitos: CPF_VALIDO,
      cpfDuplicado: false,
    },
  });
  assert.equal(avaliarAnuncio(cpf, CONFIG).status, "aprovado");
});

caso("CPF já usado por outra conta é reprovado", () => {
  const r = avaliarAnuncio(
    entradaOk({
      proprietario: { telefone: "(13) 99999-1234", cpfHashCadastrado: true, cpfDuplicado: true },
    }),
    CONFIG,
  );
  assert.equal(r.status, "rejeitado");
  assert.match(r.motivos.join(), /outra conta/);
});

caso("sem CPF cadastrado é reprovado", () => {
  const r = avaliarAnuncio(
    entradaOk({
      proprietario: { telefone: "(13) 99999-1234", cpfHashCadastrado: false, cpfDuplicado: false },
    }),
    CONFIG,
  );
  assert.equal(r.status, "rejeitado");
});

// ---- Qualidade: fotos -----------------------------------------------------
caso("poucas fotos (2 de 3) é reprovado", () => {
  const r = regraFotos(entradaOk({ anuncio: anuncioOk({ fotos: 2 }) }), 3);
  assert.equal(r.aprovado, false);
  assert.match(r.motivos.join(), /pelo menos 3/);
});

caso("exatamente o mínimo de fotos passa", () => {
  assert.equal(regraFotos(entradaOk({ anuncio: anuncioOk({ fotos: 3 }) }), 3).aprovado, true);
});

// ---- Qualidade: preço ----------------------------------------------------
caso("faixa de preço vem da config, com cidade mais específica vencendo", () => {
  const santos = buscarFaixaPreco(FAIXAS, "venda", "apartamento", "Santos", "SP");
  assert.deepEqual(santos, { min: 300000, max: 30000000 });
  const outra = buscarFaixaPreco(FAIXAS, "venda", "apartamento", "Curitiba", "PR");
  assert.deepEqual(outra, { min: 100000, max: 50000000 });
  const tipoSemFaixa = buscarFaixaPreco(FAIXAS, "venda", "casa", "Santos", "SP");
  assert.deepEqual(tipoSemFaixa, { min: 50000, max: 200000000 });
});

caso("preço fora da faixa é reprovado", () => {
  const r = regraPreco(entradaOk({ anuncio: anuncioOk({ preco: 5000 }) }), FAIXAS);
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, false);
  assert.match(r.motivos.join(), /fora da faixa/);
});

caso("preço dentro da faixa passa", () => {
  assert.equal(regraPreco(entradaOk(), FAIXAS).aprovado, true);
});

caso("sem faixa configurada é falha técnica (não aprova)", () => {
  const r = regraPreco(entradaOk(), {});
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, true);
});

// ---- Antifraude: duplicidade ---------------------------------------------
caso("endereço duplicado é reprovado", () => {
  const r = regraDuplicidade(entradaOk({ enderecoDuplicado: true }));
  assert.equal(r.aprovado, false);
  assert.match(r.motivos.join(), /endereço/);
});

caso("endereço sem duplicidade passa", () => {
  assert.equal(regraDuplicidade(entradaOk({ enderecoDuplicado: false })).aprovado, true);
});

// ---- Antifraude: contato --------------------------------------------------
caso("telefone, e-mail, link e app de mensagem na descrição são detectados", () => {
  assert.deepEqual(detectarContato("ligue (13) 99999-1234"), ["telefone"]);
  assert.deepEqual(detectarContato("escreva para fulano@mail.com"), ["e-mail"]);
  assert.deepEqual(detectarContato("veja em www.exemplo.com.br"), ["link"]);
  assert.deepEqual(detectarContato("chama no WhatsApp"), ["aplicativo de mensagem"]);
  assert.deepEqual(detectarContato("me chame no @corretor_x"), ["aplicativo de mensagem"]);
});

caso("texto sem contato e com CEP, preço e metragem passa", () => {
  const texto =
    "Imóvel com 120 m², 3 quartos, CEP 11015-001, por R$ 650.000 em 360x. Entrada de 30%.";
  assert.deepEqual(detectarContato(texto), []);
});

caso("contato na descrição é reprovado", () => {
  const r = regraContato(
    entradaOk({
      anuncio: anuncioOk({ descricao: "Apartamento lindo, me chame no WhatsApp (13) 99999-1234." }),
    }),
  );
  assert.equal(r.aprovado, false);
  assert.match(r.motivos.join(), /Contato na descrição/);
});

// ---- IA ---------------------------------------------------------------------
caso("IA indisponível não aprova: fica em análise", () => {
  const e = entradaOk({ ia: { status: "indisponivel", motivo: "timeout" } });
  const r = regraIa(e);
  assert.equal(r.aprovado, false);
  assert.equal(r.falhaTecnica, true);
  const av = avaliarAnuncio(e, CONFIG);
  assert.equal(av.status, "em_analise");
  assert.equal(av.aprovado, false);
});

caso("IA reprova conteúdo impróprio com o motivo dela", () => {
  const e = entradaOk({
    ia: { status: "ok", aprovado: false, motivos: ["Foto mostra documento pessoal legível"] },
  });
  const av = avaliarAnuncio(e, CONFIG);
  assert.equal(av.status, "rejeitado");
  assert.match(av.motivos.join(), /documento pessoal/);
});

caso("IA reprova sem motivo: motivo padrão", () => {
  const r = regraIa(entradaOk({ ia: { status: "ok", aprovado: false, motivos: [] } }));
  assert.equal(r.aprovado, false);
  assert.match(r.motivos.join(), /impróprio ou suspeito/);
});

// ---- Denúncias ----------------------------------------------------------------
caso("denúncias abaixo do limiar não reprovam", () => {
  assert.equal(regraDenuncias(2, 3).aprovado, true);
});

caso("denúncias no limiar ou acima reprovam", () => {
  assert.equal(regraDenuncias(3, 3).aprovado, false);
  assert.equal(regraDenuncias(5, 3).aprovado, false);
  assert.match(regraDenuncias(5, 3).motivos.join(), /5 denúncia/);
});

// ---- Decisão final ------------------------------------------------------------
caso("anúncio completo e sem problemas é aprovado", () => {
  const av = avaliarAnuncio(entradaOk(), CONFIG);
  assert.equal(av.status, "aprovado");
  assert.equal(av.aprovado, true);
  assert.deepEqual(av.motivos, []);
});

caso("rejeição concreta prevalece sobre falha técnica (nunca vira aprovação)", () => {
  const av = avaliarAnuncio(
    entradaOk({
      anuncio: anuncioOk({ fotos: 1 }),
      ia: { status: "indisponivel", motivo: "timeout" },
    }),
    CONFIG,
  );
  assert.equal(av.status, "rejeitado");
  assert.equal(av.aprovado, false);
});

caso("falha técnica do CEP sem outros problemas: em análise, nunca aprovado", () => {
  const av = avaliarAnuncio(
    entradaOk({ cep: { status: "indisponivel", motivo: "HTTP 503" } }),
    CONFIG,
  );
  assert.equal(av.status, "em_analise");
  assert.equal(av.aprovado, false);
});

caso("sem nenhuma falha técnica e com todas as diretrizes ok, a IA aprova", () => {
  const av = avaliarAnuncio(
    entradaOk({ ia: { status: "ok", aprovado: true, motivos: [] } }),
    CONFIG,
  );
  assert.equal(av.status, "aprovado");
});

console.log(`\n${total} casos passaram.`);
