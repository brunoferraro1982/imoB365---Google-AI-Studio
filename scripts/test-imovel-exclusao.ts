// Testes da regra de exclusão de imóvel.
//
// 1) Puros (sem banco): regra de contratos impeditivos, mensagens e matriz RBAC (quem exclui).
// 2) Banco (opt-in, `--db`): roda contra o projeto de DEV (rqwljbqvyiyajvrdpzao) um bloco
//    DO que faz TODOS os cenários de RLS/função e termina com RAISE EXCEPTION, então a transação
//    inteira é revertida. Nada persiste. Nunca roda contra produção.
//
// Execução:
//   npx esbuild scripts/test-imovel-exclusao.ts --bundle --platform=node --outfile=<tmp>/t.cjs && node <tmp>/t.cjs
//   node <tmp>/t.cjs --db     (exige CLI do Supabase logado no projeto de dev)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  contratosImpeditivosExclusao,
  mensagemBloqueioExclusaoImovel,
  type ContratoVinculadoImovel,
} from "../src/lib/imovelExclusao";
import { can } from "../src/lib/permissions";
import type { AppRole } from "../src/hooks/useAuth";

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

// Papel bloqueado: só admin e super_admin excluem imóvel (matriz usada pela UI e pela server fn).
const TODOS_PAPEIS: AppRole[] = [
  "super_admin",
  "admin",
  "broker",
  "juridico",
  "financeiro",
  "atendente",
];
teste("só admin e super_admin excluem imóvel (matriz RBAC)", () => {
  const quemExclui = TODOS_PAPEIS.filter((p) => can([p], "imobiliario", "delete"));
  assert.deepEqual(quemExclui.sort(), ["admin", "super_admin"]);
});

teste("corretor (broker) não exclui imóvel mesmo podendo escrever", () => {
  assert.equal(can(["broker"], "imobiliario", "write"), true);
  assert.equal(can(["broker"], "imobiliario", "delete"), false);
});

// ---------------------------------------------------------------------------
// Suíte de banco (opt-in). Fixtures do DEV. Cada cenário registra um resumo curto;
// o bloco termina com RAISE EXCEPTION, que reverte tudo.
// ---------------------------------------------------------------------------
const DEV_REF = "rqwljbqvyiyajvrdpzao";

const SUITE_SQL = `
DO $test$
DECLARE
  v_t uuid := '83b5c170-d8d5-426f-8c8a-214ce8ce6844';
  v_t2 uuid := '82bc96b4-fcfd-41a9-af83-b9d042c5b39c';
  v_admin uuid := '78598bb0-03c5-433a-8854-befde4b05c95';
  v_broker uuid := 'df9267ad-c162-415f-875b-bb02b8b652b2';
  v_super uuid := 'a6ed2fdb-2c84-40af-8ce8-6fd4b8d6dba6';
  v_imov_contrato uuid := 'b59a0a88-b4d8-4fb7-8ae6-c0b1b5fe36f1';
  v_imov_outro uuid := 'e8ccd1eb-7b33-4edf-860b-970f88cb2214';
  v_imov_livre uuid := 'd2454988-ea5f-451f-a1ce-f58105afc6fd';
  v_contrato uuid := '2bb7dadb-3be0-4cf0-9191-b744b9b07b01';
  v_out text := '';
  v_res jsonb;
  v_n integer;
  v_cnt bigint;
BEGIN
  INSERT INTO public.user_roles (user_id, tenant_id, role) VALUES (v_broker, v_t, 'broker');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_broker, 'role', 'authenticated')::text, true);
  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_contrato);
    v_out := v_out || 'S1 broker fn: ok=' || (v_res->>'ok') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S1 broker fn: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  SET ROLE authenticated;
  DELETE FROM public.imoveis WHERE id = v_imov_contrato;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RESET ROLE;
  v_out := v_out || 'S2 broker DELETE direto: linhas=' || v_n || E'\\n';

  SET ROLE authenticated;
  UPDATE public.imoveis SET updated_at = now() WHERE id = v_imov_contrato;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RESET ROLE;
  v_out := v_out || 'S3 broker UPDATE: linhas=' || v_n || E'\\n';

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_contrato);
    v_out := v_out || 'S4 admin contrato: ok=' || (v_res->>'ok') || ' n=' || coalesce(translate(v_res->>'contratos', '[]"', ''), '-') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S4 admin contrato: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_livre);
    v_out := v_out || 'S5 admin livre: ok=' || (v_res->>'ok') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S5 admin livre: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;
  SELECT count(*) INTO v_cnt FROM public.imoveis WHERE id = v_imov_livre;
  v_out := v_out || 'S5 linhas restantes=' || v_cnt || E'\\n';

  UPDATE public.contratos SET tenant_id = v_t2 WHERE id = v_contrato;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_broker, 'role', 'authenticated')::text, true);
  SET ROLE authenticated;
  SELECT count(*) INTO v_cnt FROM public.contratos WHERE id = v_contrato;
  RESET ROLE;
  v_out := v_out || 'S6 corretor ve contrato oculto=' || v_cnt || E'\\n';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_contrato);
    v_out := v_out || 'S6 fn acha oculto: ok=' || (v_res->>'ok') || ' n=' || coalesce(translate(v_res->>'contratos', '[]"', ''), '-') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S6 fn acha oculto: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  BEGIN
    SET ROLE authenticated;
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_outro);
    v_out := v_out || 'S7 admin outro tenant: ok=' || (v_res->>'ok') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S7 admin outro tenant: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_super, 'role', 'authenticated')::text, true);
  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_contrato);
    v_out := v_out || 'S8 super_admin: ok=' || (v_res->>'ok') || ' n=' || coalesce(translate(v_res->>'contratos', '[]"', ''), '-') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S8 super_admin: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', '{}', true);
  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(v_imov_contrato);
    v_out := v_out || 'S9 sem uid: ok=' || (v_res->>'ok') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S9 sem uid: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  SET ROLE authenticated;
  BEGIN
    v_res := public.excluir_imovel_se_sem_locacao(gen_random_uuid());
    v_out := v_out || 'S10 inexistente: ok=' || (v_res->>'ok') || E'\\n';
  EXCEPTION WHEN OTHERS THEN
    v_out := v_out || 'S10 inexistente: ERR ' || SQLSTATE || E'\\n';
  END;
  RESET ROLE;

  RAISE EXCEPTION 'SUITE_RESULTADOS %', E'\\n' || v_out;
END;
$test$;
`;

// Valores esperados por cenário (prefixo -> trecho que precisa aparecer na saída).
const ESPERADO_BANCO: [string, string][] = [
  ["S1 broker fn", "ERR 42501"],
  ["S2 broker DELETE direto", "linhas=0"],
  ["S3 broker UPDATE", "linhas=1"],
  ["S4 admin contrato", "ok=false n=CT-2026-0006"],
  ["S5 admin livre", "ok=true"],
  ["S5 linhas restantes", "linhas restantes=0"],
  ["S6 corretor ve contrato oculto", "oculto=0"],
  ["S6 fn acha oculto", "ok=false n=CT-2026-0006"],
  ["S7 admin outro tenant", "ERR 42501"],
  ["S8 super_admin", "ok=false n=CT-2026-0006"],
  ["S9 sem uid", "ERR 42501"],
  ["S10 inexistente", "ERR P0002"],
];

function rodarSuiteBanco() {
  // spawnSync sem shell: o SQL vai como um único argumento.
  const r = spawnSync(
    "npx",
    ["--yes", "supabase@latest", "db", "query", `--remote=${DEV_REF}`, "--yes", SUITE_SQL],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  const saida = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  assert.ok(saida.includes("SUITE_RESULTADOS"), `suíte não executou:\n${saida.slice(0, 800)}`);
  for (const [prefixo, esperado] of ESPERADO_BANCO) {
    assert.ok(
      saida.includes(prefixo) && saida.includes(esperado),
      `falhou: ${prefixo} -> ${esperado}`,
    );
    ok++;
    console.log("ok - banco:", prefixo, "->", esperado);
  }
}

if (process.argv.includes("--db")) {
  rodarSuiteBanco();
}

console.log(`\n${ok} testes passaram`);
