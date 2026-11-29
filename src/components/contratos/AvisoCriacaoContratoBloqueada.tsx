import { Lock } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

// Aviso exibido quando o plano atual não permite criar contrato novo.
// A mensagem vem do servidor (motivoBloqueioCriacaoContrato) — mesma fonte da regra.
export function AvisoCriacaoContratoBloqueada({ motivo }: { motivo: string }) {
  return (
    <Alert variant="default" className="mb-4">
      <Lock className="h-4 w-4" />
      <AlertTitle>Criação de contratos indisponível</AlertTitle>
      <AlertDescription>{motivo}</AlertDescription>
    </Alert>
  );
}
