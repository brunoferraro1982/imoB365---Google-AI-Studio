import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MSG_CRIACAO_CONTRATO_BLOQUEADA, motivoBloqueioCriacaoContrato } from "./planosContratos";
import {
  DIAS_GRACA_INADIMPLENCIA,
  deveRebaixarPorInadimplencia,
  executarRebaixamentos,
  type TenantInadimplente,
} from "./planosInadimplencia";

const DIA_MS = 24 * 60 * 60 * 1000;
const AGORA = new Date("2026-12-01T12:00:00.000Z");
const ha = (dias: number, extraMs = 0) => new Date(AGORA.getTime() - dias * DIA_MS - extraMs);

describe("bloqueio de criação de contrato por plano", () => {
  it("permite criar quando o tenant tem o módulo de contratos e o trial está vigente", () => {
    const motivo = motivoBloqueioCriacaoContrato(
      {
        status: "trial",
        trialEndsAt: new Date(AGORA.getTime() + DIA_MS).toISOString(),
        moduloContratos: true,
      },
      AGORA,
    );
    assert.equal(motivo, null);
  });

  it("permite criar para tenant ativo com o módulo de contratos", () => {
    const motivo = motivoBloqueioCriacaoContrato(
      { status: "active", trialEndsAt: null, moduloContratos: true },
      AGORA,
    );
    assert.equal(motivo, null);
  });

  it("bloqueia com a mensagem de upgrade quando o plano não tem o módulo de contratos", () => {
    const motivo = motivoBloqueioCriacaoContrato(
      { status: "active", trialEndsAt: null, moduloContratos: false },
      AGORA,
    );
    assert.equal(motivo, MSG_CRIACAO_CONTRATO_BLOQUEADA);
    assert.equal(
      motivo,
      "Seu plano não inclui novos contratos. Faça upgrade para criar contratos.",
    );
  });

  it("bloqueia quando o trial expirou, mesmo com o módulo ainda habilitado", () => {
    const motivo = motivoBloqueioCriacaoContrato(
      {
        status: "trial",
        trialEndsAt: ha(1).toISOString(),
        moduloContratos: true,
      },
      AGORA,
    );
    assert.equal(motivo, MSG_CRIACAO_CONTRATO_BLOQUEADA);
  });

  it("trial com data inválida não bloqueia por expiração (cai na regra do módulo)", () => {
    const motivo = motivoBloqueioCriacaoContrato(
      { status: "trial", trialEndsAt: "não-é-data", moduloContratos: true },
      AGORA,
    );
    assert.equal(motivo, null);
  });
});

describe("rebaixamento automático por inadimplência", () => {
  const base = {
    planoSlug: "pro",
    paymentStatus: "paused",
  };

  it("não rebaixa dentro da graça de N dias", () => {
    assert.equal(
      deveRebaixarPorInadimplencia({ ...base, pendenciaDesde: ha(3).toISOString() }, AGORA),
      false,
    );
  });

  it("não rebaixa exatamente no limite de N dias (regra: mais de N dias)", () => {
    assert.equal(
      deveRebaixarPorInadimplencia(
        { ...base, pendenciaDesde: ha(DIAS_GRACA_INADIMPLENCIA).toISOString() },
        AGORA,
      ),
      false,
    );
  });

  it("rebaixa passado o limite de N dias", () => {
    assert.equal(
      deveRebaixarPorInadimplencia(
        { ...base, pendenciaDesde: ha(DIAS_GRACA_INADIMPLENCIA, 1).toISOString() },
        AGORA,
      ),
      true,
    );
  });

  it("vale para cancelado também", () => {
    assert.equal(
      deveRebaixarPorInadimplencia(
        { planoSlug: "standard", paymentStatus: "cancelled", pendenciaDesde: ha(30).toISOString() },
        AGORA,
      ),
      true,
    );
  });

  it("nunca rebaixa quem já está no Free", () => {
    assert.equal(
      deveRebaixarPorInadimplencia(
        { planoSlug: "free", paymentStatus: "paused", pendenciaDesde: ha(30).toISOString() },
        AGORA,
      ),
      false,
    );
  });

  it("nunca rebaixa pagamento autorizado ou pendente", () => {
    for (const paymentStatus of ["authorized", "pending", "none"]) {
      assert.equal(
        deveRebaixarPorInadimplencia(
          { ...base, paymentStatus, pendenciaDesde: ha(30).toISOString() },
          AGORA,
        ),
        false,
      );
    }
  });

  it("sem marco de início conhecido não rebaixa", () => {
    assert.equal(deveRebaixarPorInadimplencia({ ...base, pendenciaDesde: null }, AGORA), false);
  });
});

describe("executarRebaixamentos", () => {
  const elegivel: TenantInadimplente = {
    id: "t-1",
    planoSlug: "pro",
    paymentStatus: "paused",
    pendenciaDesde: ha(10).toISOString(),
  };
  const naGraca: TenantInadimplente = {
    id: "t-2",
    planoSlug: "pro",
    paymentStatus: "paused",
    pendenciaDesde: ha(2).toISOString(),
  };

  function fakes(jaRebaixados = new Set<string>()) {
    const rebaixados = new Set<string>(jaRebaixados);
    const auditoria: string[] = [];
    const emails: string[] = [];
    return {
      rebaixados,
      auditoria,
      emails,
      deps: {
        aplicarRebaixamento: async (t: TenantInadimplente) => {
          if (rebaixados.has(t.id)) return false;
          rebaixados.add(t.id);
          return true;
        },
        registrarAuditoria: async (t: TenantInadimplente) => {
          auditoria.push(t.id);
        },
        notificarAdmins: async (t: TenantInadimplente) => {
          emails.push(t.id);
          return 1;
        },
      },
    };
  }

  it("rebaixa só o elegível, audita e notifica", async () => {
    const f = fakes();
    const r = await executarRebaixamentos([elegivel, naGraca], AGORA, f.deps);
    assert.equal(r.rebaixados, 1);
    assert.equal(r.emailsEnviados, 1);
    assert.deepEqual(f.auditoria, ["t-1"]);
    assert.deepEqual(f.emails, ["t-1"]);
    assert.equal(f.rebaixados.has("t-2"), false);
  });

  it("é idempotente: uma segunda execução não rebaixa, não audita e não envia e-mail", async () => {
    const f = fakes();
    await executarRebaixamentos([elegivel, naGraca], AGORA, f.deps);
    const segunda = await executarRebaixamentos([elegivel, naGraca], AGORA, f.deps);
    assert.equal(segunda.rebaixados, 0);
    assert.equal(segunda.emailsEnviados, 0);
    assert.deepEqual(f.auditoria, ["t-1"]);
    assert.deepEqual(f.emails, ["t-1"]);
  });

  it("não notifica quando o UPDATE condicionado não alterou nenhuma linha", async () => {
    const f = fakes(new Set(["t-1"]));
    const r = await executarRebaixamentos([elegivel], AGORA, f.deps);
    assert.equal(r.rebaixados, 0);
    assert.equal(r.jaProcessados, 1);
    assert.deepEqual(f.emails, []);
  });

  it("conta falhas sem interromper o lote", async () => {
    const outro: TenantInadimplente = { ...elegivel, id: "t-3" };
    const f = fakes();
    const deps = {
      ...f.deps,
      notificarAdmins: async (t: TenantInadimplente) => {
        if (t.id === "t-1") throw new Error("smtp");
        return 1;
      },
    };
    const r = await executarRebaixamentos([elegivel, outro], AGORA, deps);
    assert.equal(r.falhas, 1);
    assert.equal(r.rebaixados, 2);
    assert.equal(r.emailsEnviados, 1);
  });
});
