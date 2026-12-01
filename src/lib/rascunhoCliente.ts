// Prazo do rascunho de anúncio criado por cliente (sem aceite dos Termos do Proprietário).
// Regra do dono: 3 dias para aceitar e enviar; sem aceite, o rascunho é excluído
// automaticamente pela rotina do servidor (migração 20261231340000).

export const PRAZO_RASCUNHO_CLIENTE_DIAS = 3;

export const AVISO_RASCUNHO_CLIENTE =
  "Este anúncio é um rascunho. Você tem 3 dias para aceitar os Termos do Proprietário e enviar para análise. Se não aceitar nesse prazo, o rascunho será excluído automaticamente.";

const formatadorDataHora = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** Data/hora limite em formato brasileiro, ex.: "03/12/2026, 14:30". */
export function formatarPrazoRascunho(expiraEm: string): string {
  return formatadorDataHora.format(new Date(expiraEm));
}

/** Texto do tempo que resta, ex.: "2 dias e 5 horas", "5 horas", "menos de 1 hora". */
export function tempoRestanteRascunho(expiraEm: string, agora: Date = new Date()): string {
  const ms = new Date(expiraEm).getTime() - agora.getTime();
  if (ms <= 0) return "vencido";
  const horas = Math.floor(ms / 3_600_000);
  if (horas < 1) return "menos de 1 hora";
  const dias = Math.floor(horas / 24);
  const horasRestantes = horas % 24;
  const plural = (n: number, u: string) => `${n} ${u}${n === 1 ? "" : "s"}`;
  if (dias === 0) return plural(horas, "hora");
  if (horasRestantes === 0) return plural(dias, "dia");
  return `${plural(dias, "dia")} e ${plural(horasRestantes, "hora")}`;
}
