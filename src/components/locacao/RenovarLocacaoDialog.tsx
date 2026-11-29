import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addMeses, fmtDataBR, isoValido, mesesEntre } from "@/lib/locacaoDatas";
import { detalheEncargosParcela, type EncargoItem } from "@/lib/locacaoEncargos";
import {
  montarParcelasRenovacao,
  OPCOES_ENCARGOS_RENOVACAO,
  planejarRenovacaoValores,
  type OpcaoEncargosRenovacao,
} from "@/lib/locacaoParcelasRecalculo";
import { formatBRL } from "@/lib/format";
import { STATUS_ENCERRADOS } from "@/components/locacao/tipos";
import type { ContratoLocacao } from "@/components/locacao/tipos";

const INDICES = ["IPCA", "IGP-M", "INPC"] as const;

/** Entrada gravada em contratos.renovacoes (jsonb array). */
export type RenovacaoRegistro = {
  data: string;
  prazo_meses: number;
  reajuste: { indice: string; percentual: number };
  // Tratamento dos encargos nesta renovação (ausente em renovações anteriores à escolha).
  encargos?: { opcao: OpcaoEncargosRenovacao; incluidos: EncargoItem[] };
  termo_aditivo: string | null;
  criado_em: string;
};

const renovarSchema = z
  .object({
    modo: z.enum(["prazo", "data"]),
    prazoMeses: z
      .number({ required_error: "Informe o prazo em meses", invalid_type_error: "Prazo inválido" })
      .int("Prazo deve ser um número inteiro de meses")
      .min(1, "Prazo mínimo de 1 mês")
      .max(120, "Prazo máximo de 120 meses")
      .optional(),
    novaData: z.string().refine(isoValido, "Nova data de término inválida").optional(),
    indice: z.enum(INDICES, { errorMap: () => ({ message: "Escolha o índice de reajuste" }) }),
    opcaoEncargos: z.enum(["repassar", "reajustar", "informar"], {
      errorMap: () => ({ message: "Escolha como tratar os encargos nesta renovação" }),
    }),
    informados: z.object({
      valor_iptu: z.number().min(0, "IPTU não pode ser negativo").optional(),
      valor_condominio: z.number().min(0, "Condomínio não pode ser negativo").optional(),
      valor_seguro: z.number().min(0, "Seguro não pode ser negativo").optional(),
    }),
    percentual: z
      .number({
        required_error: "Informe o percentual do reajuste",
        invalid_type_error: "Percentual inválido",
      })
      .min(0, "Percentual não pode ser negativo")
      .max(100, "Percentual não pode passar de 100%"),
    geraParcelas: z.boolean(),
    temAditivo: z.boolean(),
    termoAditivo: z.string().trim().max(5000, "Termo aditivo muito longo (máx. 5000 caracteres)"),
  })
  .superRefine((v, ctx) => {
    if (v.modo === "prazo" && v.prazoMeses === undefined)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["prazoMeses"],
        message: "Informe o prazo em meses",
      });
    if (v.modo === "data" && !v.novaData)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["novaData"],
        message: "Informe a nova data de término",
      });
    if (v.temAditivo && v.termoAditivo.length < 3)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["termoAditivo"],
        message: "Descreva o termo aditivo (mín. 3 caracteres)",
      });
  });

type RenovarForm = {
  modo: "prazo" | "data";
  prazo: string;
  novaData: string;
  indice: (typeof INDICES)[number];
  // Sem padrão: o usuário precisa escolher explicitamente como tratar os encargos.
  opcaoEncargos: OpcaoEncargosRenovacao | null;
  informIptu: string;
  informCondominio: string;
  informSeguro: string;
  percentual: string;
  geraParcelas: boolean;
  temAditivo: boolean;
  termoAditivo: string;
};

const FORM_INICIAL: RenovarForm = {
  modo: "prazo",
  prazo: "12",
  novaData: "",
  indice: "IPCA",
  opcaoEncargos: null,
  informIptu: "",
  informCondominio: "",
  informSeguro: "",
  percentual: "",
  geraParcelas: true,
  temAditivo: false,
  termoAditivo: "",
};

/** Converte texto pt-BR ("5,5") em número; vazio vira undefined. */
function numeroForm(texto: string): number | undefined {
  const limpo = texto.trim().replace(",", ".");
  if (limpo === "") return undefined;
  return Number(limpo);
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string | null;
  contrato: ContratoLocacao | null;
  onDone: () => void;
};

export function RenovarLocacaoDialog({ open, onOpenChange, tenantId, contrato, onDone }: Props) {
  const [form, setForm] = useState<RenovarForm>(FORM_INICIAL);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function atualizar<K extends keyof RenovarForm>(campo: K, valor: RenovarForm[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  /** Entrada crua do formulário, validada por renovarSchema. */
  function payload() {
    return {
      modo: form.modo,
      prazoMeses: form.modo === "prazo" ? numeroForm(form.prazo) : undefined,
      novaData: form.modo === "data" ? form.novaData : undefined,
      indice: form.indice,
      opcaoEncargos: form.opcaoEncargos ?? undefined,
      informados: {
        valor_iptu: numeroForm(form.informIptu),
        valor_condominio: numeroForm(form.informCondominio),
        valor_seguro: numeroForm(form.informSeguro),
      },
      percentual: numeroForm(form.percentual),
      geraParcelas: form.geraParcelas,
      temAditivo: form.temAditivo,
      termoAditivo: form.termoAditivo,
    };
  }

  /** Dados derivados do formulário (para o resumo e para a gravação). */
  function calcular(): { novaFim: string; meses: number } | string {
    if (!contrato?.data_fim)
      return "Contrato sem data de término cadastrada: ajuste-a na edição da locação antes de renovar.";
    const parsed = renovarSchema.safeParse(payload());
    if (!parsed.success) return parsed.error.issues[0]?.message ?? "Dados inválidos";
    const v = parsed.data;
    const fimAtual = contrato.data_fim;
    const novaFim = v.modo === "prazo" ? addMeses(fimAtual, v.prazoMeses ?? 0) : (v.novaData ?? "");
    if (novaFim <= fimAtual)
      return `A nova data de término deve ser posterior a ${fmtDataBR(fimAtual)}.`;
    const meses = v.modo === "prazo" ? (v.prazoMeses ?? 0) : mesesEntre(fimAtual, novaFim);
    if (meses < 1) return "A nova data de término deve ser pelo menos 1 mês após a atual.";
    return { novaFim, meses };
  }

  const calculo = calcular();
  const resultado = typeof calculo === "string" ? null : calculo;

  function resumo(): string[] {
    if (!resultado) return [];
    const linhas = [
      `Nova data de término: ${fmtDataBR(resultado.novaFim)} (+${resultado.meses} mês(es)).`,
      `Reajuste: ${form.indice} ${numeroForm(form.percentual) ?? 0}%.`,
    ];
    const opcao = OPCOES_ENCARGOS_RENOVACAO.find((o) => o.valor === form.opcaoEncargos);
    if (opcao) linhas.push(`Encargos: ${opcao.rotulo.toLowerCase()}.`);
    if (form.opcaoEncargos === "reajustar")
      linhas.push("O reajuste incide também sobre os encargos marcados para a cobrança.");
    if (form.opcaoEncargos && form.opcaoEncargos !== "repassar")
      linhas.push(
        "Os encargos marcados que não forem informados deixam de ser cobrados (continuam só informativos).",
      );
    if (form.temAditivo) linhas.push("O termo aditivo será registrado no histórico de renovações.");
    if (form.geraParcelas)
      linhas.push(
        `Serão geradas ${resultado.meses} parcela(s) futura(s), a partir da última parcela existente, com o valor reajustado.`,
      );
    return linhas;
  }

  async function confirmar() {
    if (!tenantId || !contrato) return;
    setErro(null);
    const nome = contrato.numero ?? contrato.id.slice(0, 8);
    if (STATUS_ENCERRADOS.includes(contrato.status)) {
      setErro(`A locação ${nome} está com status ${contrato.status} e não pode ser renovada.`);
      return;
    }
    if (typeof calculo === "string") {
      setErro(calculo);
      return;
    }
    const { novaFim, meses } = calculo;
    const validado = renovarSchema.safeParse(payload());
    if (!validado.success) {
      setErro(validado.error.issues[0]?.message ?? "Dados inválidos");
      return;
    }
    const parsed = validado.data;
    const percentual = parsed.percentual;

    setSalvando(true);
    const concluidos: string[] = [];
    const falha = (etapa: string, motivo: string) => {
      setErro(
        `${etapa}: ${motivo}. Concluído até aqui: ${concluidos.length ? concluidos.join("; ") : "nada"}.`,
      );
      if (concluidos.length) onDone();
    };

    try {
      // 0) Leitura do estado atual (número de parcelas e histórico de renovações).
      const { data: atual, error: errAtual } = await (supabase as any)
        .from("contratos")
        .select(
          "valor,numero_parcelas,renovacoes,valor_iptu,valor_condominio,valor_seguro,encargos_na_cobranca,taxas_adicionais",
        )
        .eq("id", contrato.id)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (errAtual) return falha("Ler contrato", errAtual.message);
      if (!atual) return falha("Ler contrato", "não encontrado ou sem permissão");
      const historico: RenovacaoRegistro[] = Array.isArray(atual.renovacoes)
        ? atual.renovacoes
        : [];

      // Última parcela existente: base para as parcelas futuras (número e valor).
      let ultima: {
        numero: number;
        data_vencimento: string;
        valor: number;
        valor_base: number | null;
        encargos_detalhe: unknown;
      } | null = null;
      if (parsed.geraParcelas) {
        const { data: parcelas, error: errParcelas } = await (supabase as any)
          .from("contrato_parcelas")
          .select("numero,data_vencimento,valor,valor_base,encargos_detalhe")
          .eq("contrato_id", contrato.id)
          .eq("tenant_id", tenantId)
          .order("numero", { ascending: false })
          .limit(1);
        if (errParcelas) return falha("Ler parcelas", errParcelas.message);
        ultima = parcelas?.[0] ?? null;
        if (!ultima)
          return falha(
            "Gerar parcelas",
            "não há parcelas para servir de base. Desmarque a geração automática ou gere as parcelas pelo contrato",
          );
      }

      // Aluguel base (contratos.valor) reajustado pelo índice. Vale com ou sem geração de
      // parcelas. Sem valor gravado no contrato, usa a base da última parcela (legado).
      const aluguelAtual =
        atual.valor != null
          ? Number(atual.valor)
          : ultima
            ? Number(ultima.valor_base ?? ultima.valor)
            : null;
      if (aluguelAtual == null || !Number.isFinite(aluguelAtual))
        return falha("Ler aluguel", "contrato sem valor de aluguel cadastrado");

      // Aluguel reajustado + encargos pela opção escolhida (sem padrão silencioso).
      const renovacao = planejarRenovacaoValores({
        aluguelAtual,
        percentual,
        opcao: parsed.opcaoEncargos,
        encargosParcelaAtual: ultima ? detalheEncargosParcela(ultima.encargos_detalhe) : [],
        contrato: {
          valor_iptu: atual.valor_iptu != null ? Number(atual.valor_iptu) : null,
          valor_condominio: atual.valor_condominio != null ? Number(atual.valor_condominio) : null,
          valor_seguro: atual.valor_seguro != null ? Number(atual.valor_seguro) : null,
          encargos_na_cobranca: atual.encargos_na_cobranca ?? {},
          taxas_adicionais: Array.isArray(atual.taxas_adicionais) ? atual.taxas_adicionais : null,
        },
        informados: parsed.informados,
      });

      // 1) Contrato: nova data de término, número de parcelas, aluguel base reajustado
      // (contratos.valor: a próxima edição parte deste valor), encargos (se a opção os altera)
      // e registro da renovação.
      const registro: RenovacaoRegistro = {
        data: novaFim,
        prazo_meses: meses,
        reajuste: { indice: parsed.indice, percentual },
        encargos: { opcao: parsed.opcaoEncargos, incluidos: renovacao.encargosParcela },
        termo_aditivo: parsed.temAditivo ? parsed.termoAditivo : null,
        criado_em: new Date().toISOString(),
      };
      const { data: contratoAtualizado, error: errContrato } = await (supabase as any)
        .from("contratos")
        .update({
          data_fim: novaFim,
          numero_parcelas: (atual.numero_parcelas ?? 0) + meses,
          renovacoes: [...historico, registro],
          ...renovacao.contratoPatch,
        })
        .eq("id", contrato.id)
        .eq("tenant_id", tenantId)
        .select("id");
      if (errContrato) return falha("Atualizar contrato", errContrato.message);
      if (!contratoAtualizado || contratoAtualizado.length === 0)
        return falha("Atualizar contrato", "não encontrado ou sem permissão");
      concluidos.push(`contrato renovado até ${fmtDataBR(novaFim)}`);

      // 2) Parcelas futuras: numeração continua da última existente, valor reajustado.
      if (parsed.geraParcelas && ultima) {
        // Novas parcelas partem do aluguel já reajustado (mesmo valor gravado em contratos.valor)
        // e dos encargos da opção escolhida. Parcelas existentes não são tocadas.
        const linhas = montarParcelasRenovacao({
          contratoId: contrato.id,
          tenantId,
          ultimaParcela: { numero: ultima.numero, data_vencimento: ultima.data_vencimento },
          meses,
          valorBaseNovo: renovacao.novoAluguel,
          encargos: renovacao.encargosParcela,
          indice: parsed.indice,
          percentual,
          addMesesFn: addMeses,
        });
        const { data: inseridas, error: errInsert } = await (supabase as any)
          .from("contrato_parcelas")
          .insert(linhas)
          .select("id");
        if (errInsert) return falha("Gerar parcelas futuras", errInsert.message);
        if (!inseridas || inseridas.length !== meses)
          return falha("Gerar parcelas futuras", "nem todas as parcelas foram gravadas");
        concluidos.push(
          `${meses} parcela(s) futura(s) gerada(s) de ${formatBRL(linhas[0]?.valor ?? 0)}`,
        );
      }

      toast.success(`Locação ${nome} renovada`);
      onDone();
      onOpenChange(false);
      setForm(FORM_INICIAL);
    } catch (e) {
      falha("Erro inesperado", e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !salvando && onOpenChange(o)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Renovar locação {contrato?.numero ?? ""}</DialogTitle>
          <DialogDescription>
            Término atual: {fmtDataBR(contrato?.data_fim ?? null)}. Defina o novo prazo e o reajuste
            aplicado.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <span className="text-sm font-medium">Novo término por</span>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="ren-modo"
                  checked={form.modo === "prazo"}
                  onChange={() => atualizar("modo", "prazo")}
                />
                Prazo em meses
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="ren-modo"
                  checked={form.modo === "data"}
                  onChange={() => atualizar("modo", "data")}
                />
                Nova data de término
              </label>
            </div>
          </div>
          {form.modo === "prazo" ? (
            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="ren-prazo">
                Prazo (meses)
              </label>
              <Input
                id="ren-prazo"
                type="number"
                min={1}
                max={120}
                value={form.prazo}
                onChange={(e) => atualizar("prazo", e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="ren-nova-data">
                Nova data de término
              </label>
              <Input
                id="ren-nova-data"
                type="date"
                value={form.novaData}
                onChange={(e) => atualizar("novaData", e.target.value)}
              />
            </div>
          )}
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="ren-indice">
              Índice de reajuste
            </label>
            <select
              id="ren-indice"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.indice}
              onChange={(e) => atualizar("indice", e.target.value as RenovarForm["indice"])}
            >
              {INDICES.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="ren-percentual">
              Percentual aplicado (%)
            </label>
            <Input
              id="ren-percentual"
              inputMode="decimal"
              placeholder="Ex.: 5,20"
              value={form.percentual}
              onChange={(e) => atualizar("percentual", e.target.value)}
            />
          </div>
          <fieldset className="space-y-2 text-sm sm:col-span-2">
            <legend className="mb-1 font-medium">Encargos incluídos na cobrança</legend>
            {OPCOES_ENCARGOS_RENOVACAO.map((o) => (
              <label key={o.valor} className="flex items-start gap-2">
                <input
                  type="radio"
                  name="ren-encargos"
                  className="mt-1"
                  checked={form.opcaoEncargos === o.valor}
                  onChange={() => atualizar("opcaoEncargos", o.valor)}
                />
                <span>{o.rotulo}</span>
              </label>
            ))}
            {form.opcaoEncargos === "informar" && (
              <div className="grid gap-3 pt-1 sm:grid-cols-3">
                {(
                  [
                    ["ren-iptu", "IPTU incluído (R$)", "informIptu"],
                    ["ren-condominio", "Condomínio incluído (R$)", "informCondominio"],
                    ["ren-seguro", "Seguro incluído (R$)", "informSeguro"],
                  ] as const
                ).map(([id, rotulo, campo]) => (
                  <div key={id} className="space-y-1">
                    <label className="text-xs font-medium" htmlFor={id}>
                      {rotulo}
                    </label>
                    <Input
                      id={id}
                      inputMode="decimal"
                      placeholder="Vazio = não cobrado"
                      value={form[campo]}
                      onChange={(e) => atualizar(campo, e.target.value)}
                    />
                  </div>
                ))}
              </div>
            )}
          </fieldset>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={form.geraParcelas}
              onChange={(e) => atualizar("geraParcelas", e.target.checked)}
            />
            Gerar parcelas futuras automaticamente
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={form.temAditivo}
              onChange={(e) => atualizar("temAditivo", e.target.checked)}
            />
            Há termo aditivo nesta renovação
          </label>
          {form.temAditivo && (
            <div className="space-y-1 sm:col-span-2">
              <label className="text-sm font-medium" htmlFor="ren-aditivo">
                Termo aditivo
              </label>
              <Textarea
                id="ren-aditivo"
                rows={3}
                maxLength={5000}
                value={form.termoAditivo}
                onChange={(e) => atualizar("termoAditivo", e.target.value)}
              />
            </div>
          )}
        </div>

        {resultado ? (
          <div className="rounded-md border bg-muted/40 p-3 text-xs">
            <p className="mb-1 font-medium">Resumo da renovação</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {resumo().map((linha) => (
                <li key={linha}>{linha}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{calculo as string}</p>
        )}

        {erro && <p className="text-sm text-destructive">{erro}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={salvando}>
            {salvando ? "Renovando…" : "Confirmar renovação"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
