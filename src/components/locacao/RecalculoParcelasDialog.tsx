import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtDataBR } from "@/lib/locacaoDatas";
import { formatBRL } from "@/lib/format";
import type { ItemRecalculo } from "@/lib/locacaoParcelasRecalculo";

// Confirmação antes de salvar a mudança de aluguel/encargos: lista as parcelas a vencer
// que mudam, com valor antigo e novo. Parcelas com boleto emitido são canceladas e
// regeradas no Asaas somente após este "Confirmar".
type Props = {
  open: boolean;
  itens: ItemRecalculo[];
  salvando: boolean;
  onCancelar: () => void;
  onConfirmar: () => void;
};

export function RecalculoParcelasDialog({ open, itens, salvando, onCancelar, onConfirmar }: Props) {
  const comBoleto = itens.filter((i) => i.boleto).length;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !salvando && onCancelar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Confirmar alteração das parcelas</DialogTitle>
          <DialogDescription>
            {itens.length} parcela(s) a vencer terão a cobrança alterada. Parcelas pagas e atrasadas
            não mudam.
          </DialogDescription>
        </DialogHeader>

        {comBoleto > 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            {comBoleto} parcela(s) já têm boleto emitido no Asaas. O boleto atual será cancelado e
            outro será emitido com o novo valor. Se o cancelamento ou a nova emissão falharem, a
            parcela continua com o valor anterior e o erro é mostrado.
          </p>
        )}

        <div className="max-h-80 overflow-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs">
              <tr>
                <th className="px-3 py-2">Parcela</th>
                <th className="px-3 py-2">Vencimento</th>
                <th className="px-3 py-2 text-right">Antes</th>
                <th className="px-3 py-2 text-right">Depois</th>
                <th className="px-3 py-2">Boleto</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.id} className="border-t">
                  <td className="px-3 py-2">{i.numero}</td>
                  <td className="px-3 py-2">{fmtDataBR(i.data_vencimento)}</td>
                  <td className="px-3 py-2 text-right">{formatBRL(i.valor_antigo)}</td>
                  <td className="px-3 py-2 text-right font-medium">{formatBRL(i.valor_novo)}</td>
                  <td className="px-3 py-2 text-xs">
                    {i.boleto ? "Cancelar e regerar" : "Sem boleto"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCancelar} disabled={salvando}>
            Voltar e revisar
          </Button>
          <Button onClick={onConfirmar} disabled={salvando}>
            {salvando ? "Salvando…" : "Confirmar e salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
