// Consulta do CEP na base oficial (ViaCEP, mesma API já usada no cadastro de imóveis).
// Roda só no SERVIDOR (server functions). Timeout e cache curto em memória.
// Sem dados sensíveis: só o CEP (8 dígitos) sai do servidor.

import { parsearRespostaViaCep, type ResultadoCep } from "@/lib/dimobCep";

export const URL_VIACEP = "https://viacep.com.br/ws";
const TIMEOUT_MS = 5000;
const CACHE_MS = 10 * 60 * 1000;
const CONCORRENCIA = 4;

type Opcoes = { fetchImpl?: typeof fetch; agora?: () => number };

const cache = new Map<string, { expira: number; resultado: ResultadoCep }>();

/** Limpa o cache (uso em testes). */
export function limparCacheCep(): void {
  cache.clear();
}

export async function consultarCepOficial(cep8: string, opts: Opcoes = {}): Promise<ResultadoCep> {
  const agora = opts.agora ?? Date.now;
  const emCache = cache.get(cep8);
  if (emCache && emCache.expira > agora()) return emCache.resultado;

  const fetchImpl = opts.fetchImpl ?? fetch;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), TIMEOUT_MS);
  let resultado: ResultadoCep;
  try {
    const res = await fetchImpl(`${URL_VIACEP}/${cep8}/json/`, {
      signal: controle.signal,
      headers: { Accept: "application/json" },
    });
    resultado = res.ok
      ? parsearRespostaViaCep(await res.json())
      : { status: "indisponivel", motivo: `HTTP ${res.status}` };
  } catch (e) {
    const abortado = e instanceof Error && e.name === "AbortError";
    resultado = {
      status: "indisponivel",
      motivo: abortado ? "tempo esgotado" : "falha de conexão",
    };
  } finally {
    clearTimeout(timer);
  }

  // Só respostas definitivas (encontrado/inexistente) entram no cache.
  if (resultado.status !== "indisponivel") {
    cache.set(cep8, { expira: agora() + CACHE_MS, resultado });
  }
  return resultado;
}

/** Consulta os CEPs distintos com concorrência limitada. Chave = CEP de 8 dígitos. */
export async function consultarCepsUnicos(
  ceps: string[],
  opts: Opcoes = {},
): Promise<Map<string, ResultadoCep>> {
  const unicos = [...new Set(ceps)];
  const mapa = new Map<string, ResultadoCep>();
  for (let i = 0; i < unicos.length; i += CONCORRENCIA) {
    const lote = unicos.slice(i, i + CONCORRENCIA);
    const resultados = await Promise.all(lote.map((c) => consultarCepOficial(c, opts)));
    lote.forEach((c, j) => mapa.set(c, resultados[j]));
  }
  return mapa;
}
