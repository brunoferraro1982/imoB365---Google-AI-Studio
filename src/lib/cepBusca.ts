// Busca de endereço por CEP no navegador (ViaCEP), mesma base usada pelo cadastro de
// imóveis do corretor (ImovelForm) e pela validação de moderação do proprietário PF.
import { parsearRespostaViaCep, type ResultadoCep } from "@/lib/dimobCep";

const URL_VIACEP = "https://viacep.com.br/ws";

/** Mantém só os 8 dígitos do CEP. */
export function digitosCep(valor: string): string {
  return valor.replace(/\D/g, "").slice(0, 8);
}

/** Formata como 00000-000 enquanto o usuário digita. */
export function formatarCep(valor: string): string {
  const d = digitosCep(valor);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Consulta o CEP (8 dígitos). Nunca lança: falha de rede vira "indisponivel". */
export async function consultarCepCliente(cep8: string): Promise<ResultadoCep> {
  try {
    const res = await fetch(`${URL_VIACEP}/${cep8}/json/`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return { status: "indisponivel", motivo: `HTTP ${res.status}` };
    return parsearRespostaViaCep(await res.json());
  } catch {
    return { status: "indisponivel", motivo: "falha de conexão" };
  }
}
