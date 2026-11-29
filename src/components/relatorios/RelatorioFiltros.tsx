import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  periodoAtalho,
  periodoValido,
  type AtalhoPeriodo,
  type Periodo,
} from "@/lib/relatoriosPeriodo";
import type { CorretorOpcao } from "@/lib/relatoriosAbas.functions";
import { downloadCsv } from "@/lib/csv";

const ATALHOS: { id: AtalhoPeriodo; label: string }[] = [
  { id: "mes_atual", label: "Mês atual" },
  { id: "ultimos_3_meses", label: "Últimos 3 meses" },
  { id: "ano", label: "Ano atual" },
];

export function PeriodoFiltro({
  periodo,
  onChange,
  corretores,
  corretorId,
  onCorretorChange,
}: {
  periodo: Periodo;
  onChange: (p: Periodo) => void;
  /** Quando informado, mostra o filtro por corretor. */
  corretores?: CorretorOpcao[];
  corretorId?: string | null;
  onCorretorChange?: (id: string | null) => void;
}) {
  const valido = periodoValido(periodo);
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor="rel-ini" className="text-xs">
            Data inicial
          </Label>
          <Input
            id="rel-ini"
            type="date"
            className="w-44"
            value={periodo.dataInicio}
            max={periodo.dataFim}
            onChange={(e) => onChange({ ...periodo, dataInicio: e.target.value })}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="rel-fim" className="text-xs">
            Data final
          </Label>
          <Input
            id="rel-fim"
            type="date"
            className="w-44"
            value={periodo.dataFim}
            min={periodo.dataInicio}
            onChange={(e) => onChange({ ...periodo, dataFim: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {ATALHOS.map((a) => (
            <Button
              key={a.id}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange(periodoAtalho(a.id))}
            >
              {a.label}
            </Button>
          ))}
        </div>
        {corretores && onCorretorChange && (
          <div className="grid gap-1">
            <Label className="text-xs">Corretor</Label>
            <Select
              value={corretorId ?? "todos"}
              onValueChange={(v) => onCorretorChange(v === "todos" ? null : v)}
            >
              <SelectTrigger className="w-56">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os corretores</SelectItem>
                {corretores.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      {!valido && (
        <p className="mt-2 text-xs text-destructive">
          A data final deve ser igual ou posterior à data inicial.
        </p>
      )}
    </div>
  );
}

export function ExportarCsvButton({
  nomeBase,
  periodo,
  gerar,
  disabled,
}: {
  nomeBase: string;
  periodo: Periodo;
  gerar: () => string;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled}
      onClick={() =>
        downloadCsv(`${nomeBase}_${periodo.dataInicio}_${periodo.dataFim}.csv`, gerar())
      }
    >
      <Download className="mr-2 h-4 w-4" />
      Exportar CSV
    </Button>
  );
}

export function EstadoVazio({ texto }: { texto: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
      {texto}
    </div>
  );
}
