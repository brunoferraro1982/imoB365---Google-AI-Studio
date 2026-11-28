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
import { fmtDataBR, isoValido } from "@/lib/locacaoDatas";
import { STATUS_ENCERRADOS } from "@/components/locacao/tipos";
import type { ContratoLocacao } from "@/components/locacao/tipos";

const ROTULO_TIPO: Record<string, string> = {
  termino_regular: "Término regular",
  distrato: "Distrato contratual",
};

const encerrarSchema = z
  .object({
    tipo: z.enum(["termino_regular", "distrato"], {
      errorMap: () => ({ message: "Escolha o tipo de encerramento" }),
    }),
    data: z.string().refine(isoValido, "Data de encerramento inválida"),
    motivo: z.string().trim().max(1000, "Motivo muito longo (máx. 1000 caracteres)"),
    apagarParcelas: z.boolean(),
    liberarImovel: z.boolean(),
    chavesData: z
      .string()
      .refine((v) => v === "" || isoValido(v), "Data de entrega das chaves inválida"),
    chavesObs: z.string().trim().max(1000, "Observação muito longa (máx. 1000 caracteres)"),
  })
  .superRefine((v, ctx) => {
    if (v.tipo === "distrato" && v.motivo.length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["motivo"],
        message: "Informe o motivo do distrato (mín. 3 caracteres)",
      });
    }
  });

type EncerrarForm = {
  tipo: "termino_regular" | "distrato";
  data: string;
  motivo: string;
  apagarParcelas: boolean;
  liberarImovel: boolean;
  chavesData: string;
  chavesObs: string;
};

function formInicial(): EncerrarForm {
  const hoje = new Date();
  const iso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-${String(
    hoje.getDate(),
  ).padStart(2, "0")}`;
  return {
    tipo: "termino_regular",
    data: iso,
    motivo: "",
    apagarParcelas: true,
    liberarImovel: false,
    chavesData: "",
    chavesObs: "",
  };
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string | null;
  contrato: ContratoLocacao | null;
  /** Chamado após qualquer etapa concluída (inclusive em caso de erro parcial). */
  onDone: () => void;
};

export function EncerrarLocacaoDialog({ open, onOpenChange, tenantId, contrato, onDone }: Props) {
  const [form, setForm] = useState<EncerrarForm>(formInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function atualizar<K extends keyof EncerrarForm>(campo: K, valor: EncerrarForm[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  function resumo(): string[] {
    if (!contrato) return [];
    const linhas = [
      `O contrato ${contrato.numero ?? ""} será marcado como Encerrado em ${fmtDataBR(form.data)} (${ROTULO_TIPO[form.tipo]}).`,
    ];
    if (form.apagarParcelas)
      linhas.push(
        "As parcelas com status pendente e vencimento após a data de encerramento serão apagadas.",
      );
    if (form.liberarImovel)
      linhas.push(
        `O imóvel ${contrato.titulo ?? ""} voltará ao status Ativo, finalidade Aluguel (disponível).`,
      );
    if (form.chavesData)
      linhas.push(`Entrega de chaves registrada em ${fmtDataBR(form.chavesData)}.`);
    return linhas;
  }

  async function confirmar() {
    if (!tenantId || !contrato) return;
    setErro(null);
    const nome = contrato.numero ?? contrato.id.slice(0, 8);

    if (STATUS_ENCERRADOS.includes(contrato.status)) {
      setErro(`A locação ${nome} já está com status ${contrato.status}.`);
      return;
    }
    const parsed = encerrarSchema.safeParse(form);
    if (!parsed.success) {
      setErro(parsed.error.issues[0]?.message ?? "Dados inválidos");
      return;
    }
    const v = parsed.data;

    setSalvando(true);
    const concluidos: string[] = [];
    const falha = (etapa: string, motivo: string) => {
      setErro(
        `${etapa}: ${motivo}. Concluído até aqui: ${concluidos.length ? concluidos.join("; ") : "nada"}.`,
      );
      if (concluidos.length) onDone();
    };

    try {
      // 1) Contrato: tipo, data, motivo, entrega de chaves e status.
      const { data: contratoAtualizado, error: errContrato } = await (supabase as any)
        .from("contratos")
        .update({
          encerramento_tipo: v.tipo,
          encerrado_em: v.data,
          encerramento_motivo: v.motivo || null,
          chaves_entregues_em: v.chavesData || null,
          chaves_observacoes: v.chavesObs || null,
          status: "encerrado",
        })
        .eq("id", contrato.id)
        .eq("tenant_id", tenantId)
        .select("id");
      if (errContrato) return falha("Atualizar contrato", errContrato.message);
      if (!contratoAtualizado || contratoAtualizado.length === 0)
        return falha("Atualizar contrato", "não encontrado ou sem permissão");
      concluidos.push("contrato encerrado");

      // 2) Parcelas futuras em aberto (status pendente, vencimento após o encerramento).
      if (v.apagarParcelas) {
        const { data: apagadas, error: errParcelas } = await (supabase as any)
          .from("contrato_parcelas")
          .delete()
          .eq("contrato_id", contrato.id)
          .eq("tenant_id", tenantId)
          .eq("status", "pendente")
          .gt("data_vencimento", v.data)
          .select("id");
        if (errParcelas) return falha("Apagar parcelas futuras", errParcelas.message);
        concluidos.push(`${apagadas?.length ?? 0} parcela(s) futura(s) em aberto apagada(s)`);
      }

      // 3) Imóvel: volta a ficar disponível para locação.
      if (v.liberarImovel) {
        if (!contrato.imovel_id)
          return falha("Liberar imóvel", "o contrato não tem imóvel vinculado");
        const { data: imovelAtualizado, error: errImovel } = await (supabase as any)
          .from("imoveis")
          .update({ status: "ativo", finalidade: "aluguel" })
          .eq("id", contrato.imovel_id)
          .eq("tenant_id", tenantId)
          .select("id");
        if (errImovel) return falha("Liberar imóvel", errImovel.message);
        if (!imovelAtualizado || imovelAtualizado.length === 0)
          return falha("Liberar imóvel", "não encontrado ou sem permissão");
        concluidos.push("imóvel liberado para locação");
      }

      toast.success(`Locação ${nome} encerrada`);
      onDone();
      onOpenChange(false);
      setForm(formInicial());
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
          <DialogTitle>Encerrar locação {contrato?.numero ?? ""}</DialogTitle>
          <DialogDescription>
            Registre o encerramento, a entrega das chaves e o tratamento das parcelas e do imóvel.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="enc-tipo">
              Tipo de encerramento
            </label>
            <select
              id="enc-tipo"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={form.tipo}
              onChange={(e) => atualizar("tipo", e.target.value as EncerrarForm["tipo"])}
            >
              <option value="termino_regular">Término regular</option>
              <option value="distrato">Distrato contratual</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="enc-data">
              Data de encerramento
            </label>
            <Input
              id="enc-data"
              type="date"
              value={form.data}
              onChange={(e) => atualizar("data", e.target.value)}
            />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <label className="text-sm font-medium" htmlFor="enc-motivo">
              Motivo {form.tipo === "distrato" ? "(obrigatório)" : "(opcional)"}
            </label>
            <Textarea
              id="enc-motivo"
              rows={2}
              maxLength={1000}
              value={form.motivo}
              onChange={(e) => atualizar("motivo", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="enc-chaves-data">
              Entrega das chaves (data)
            </label>
            <Input
              id="enc-chaves-data"
              type="date"
              value={form.chavesData}
              onChange={(e) => atualizar("chavesData", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium" htmlFor="enc-chaves-obs">
              Observação sobre as chaves
            </label>
            <Input
              id="enc-chaves-obs"
              maxLength={1000}
              value={form.chavesObs}
              onChange={(e) => atualizar("chavesObs", e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={form.apagarParcelas}
              onChange={(e) => atualizar("apagarParcelas", e.target.checked)}
            />
            Apagar parcelas futuras em aberto
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={form.liberarImovel}
              onChange={(e) => atualizar("liberarImovel", e.target.checked)}
            />
            Liberar imóvel para locação (status Ativo, finalidade Aluguel)
          </label>
        </div>

        <div className="rounded-md border bg-muted/40 p-3 text-xs">
          <p className="mb-1 font-medium">Resumo do que será feito</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {resumo().map((linha) => (
              <li key={linha}>{linha}</li>
            ))}
          </ul>
        </div>

        {erro && <p className="text-sm text-destructive">{erro}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={salvando}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={confirmar} disabled={salvando}>
            {salvando ? "Encerrando…" : "Confirmar encerramento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
