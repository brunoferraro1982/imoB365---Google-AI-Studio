// Encargos incluídos na cobrança do aluguel.
//
// Decisão do dono: "nestes campos e outros 'não padrão' incluir check box, se ticado,
// o encargo entra na cobrança do aluguel". Cada encargo (IPTU, condomínio, seguro e
// outras taxas) tem o flag "Incluir na cobrança do aluguel". Marcado, o valor entra na
// parcela mensal cobrada. Não marcado, continua só informativo.
//
//   valor_base (aluguel)  +  encargos_incluidos  =  valor_cobrado
//
// valor_cobrado é gravado em contrato_parcelas.valor (é o que o Asaas e o Mercado Pago
// cobram). valor_base e encargos_incluidos ficam em colunas próprias, para o repasse e
// o relatório de Locação usarem só o aluguel, e o recibo mostrar cada parte.
//
// Arredondamento: os valores são em reais com até 2 casas. Cada valor é convertido para
// centavos inteiros (Math.round(v * 100)) antes de somar, e só volta a reais ao final
// (dividido por 100). Assim a soma não acumula erro de ponto flutuante e
// valor_cobrado = valor_base + encargos_incluidos é exato ao centavo. Encargo com mais
// de 2 casas é arredondado ao centavo mais próximo antes de entrar na soma.
//
// Módulo puro (sem I/O): usado pelo wizard, pela renovação, pelo recibo e pelo comprovante.

export type EncargoChave = "valor_iptu" | "valor_condominio" | "valor_seguro";

export type EncargosNaCobranca = Partial<Record<EncargoChave, boolean>>;

export type EncargoItem = { rotulo: string; valor: number };

export type EncargoComFlag = EncargoItem & { incluido: boolean };

export type ComposicaoCobranca = {
  valor_base: number;
  encargos_incluidos: number;
  valor_cobrado: number;
  detalhe: EncargoItem[];
};

const ROTULO_ENCARGO_FIXO: Record<EncargoChave, string> = {
  valor_iptu: "IPTU",
  valor_condominio: "Condomínio",
  valor_seguro: "Seguro",
};

export const CHAVES_ENCARGO_FIXO: EncargoChave[] = [
  "valor_iptu",
  "valor_condominio",
  "valor_seguro",
];

function paraCentavos(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

// Lê o objeto de flags gravado em contratos.encargos_na_cobranca (qualquer forma inválida = nada marcado).
export function flagsEncargos(raw: unknown): EncargosNaCobranca {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: EncargosNaCobranca = {};
  for (const k of CHAVES_ENCARGO_FIXO) {
    if (o[k] === true) out[k] = true;
  }
  return out;
}

type ContratoEncargos = {
  valor_iptu: number | null;
  valor_condominio: number | null;
  valor_seguro: number | null;
  taxas_adicionais: unknown;
  encargos_na_cobranca?: unknown;
};

// Todos os encargos do contrato com o indicador de inclusão. Só entram os com valor > 0.
export function encargosDoContrato(c: ContratoEncargos): EncargoComFlag[] {
  const flags = flagsEncargos(c.encargos_na_cobranca);
  const out: EncargoComFlag[] = [];
  for (const k of CHAVES_ENCARGO_FIXO) {
    const valor = Number(c[k]);
    if (Number.isFinite(valor) && valor > 0) {
      out.push({ rotulo: ROTULO_ENCARGO_FIXO[k], valor, incluido: flags[k] === true });
    }
  }
  if (Array.isArray(c.taxas_adicionais)) {
    for (const t of c.taxas_adicionais) {
      if (!t || typeof t !== "object") continue;
      const item = t as { descricao?: unknown; valor?: unknown; incluir_na_cobranca?: unknown };
      const valor = Number(item.valor);
      if (typeof item.descricao === "string" && Number.isFinite(valor) && valor > 0) {
        out.push({
          rotulo: item.descricao,
          valor,
          incluido: item.incluir_na_cobranca === true,
        });
      }
    }
  }
  return out;
}

// Encargos marcados: entram no valor cobrado da parcela.
export function encargosIncluidosDoContrato(c: ContratoEncargos): EncargoItem[] {
  return encargosDoContrato(c)
    .filter((e) => e.incluido)
    .map(({ rotulo, valor }) => ({ rotulo, valor }));
}

// Encargos não marcados: continuam só informativos (recibo e comprovante).
export function encargosInformativosDoContrato(c: ContratoEncargos): EncargoItem[] {
  return encargosDoContrato(c)
    .filter((e) => !e.incluido)
    .map(({ rotulo, valor }) => ({ rotulo, valor }));
}

// Composição da cobrança de uma parcela: aluguel + encargos marcados = valor cobrado.
// Regra de arredondamento: ver o comentário no topo do arquivo.
export function calcularCobranca(
  valorBase: number,
  encargosIncluidos: EncargoItem[],
): ComposicaoCobranca {
  const baseC = paraCentavos(valorBase);
  const detalhe = encargosIncluidos
    .map((e) => ({ rotulo: e.rotulo, centavos: paraCentavos(e.valor) }))
    .filter((e) => e.centavos > 0);
  const incluidosC = detalhe.reduce((s, e) => s + e.centavos, 0);
  return {
    valor_base: baseC / 100,
    encargos_incluidos: incluidosC / 100,
    valor_cobrado: (baseC + incluidosC) / 100,
    detalhe: detalhe.map((e) => ({ rotulo: e.rotulo, valor: e.centavos / 100 })),
  };
}

// Lê encargos_detalhe gravado na parcela (jsonb). Forma inválida = nenhum encargo.
export function detalheEncargosParcela(raw: unknown): EncargoItem[] {
  if (!Array.isArray(raw)) return [];
  const out: EncargoItem[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const item = e as { rotulo?: unknown; valor?: unknown };
    const valor = Number(item.valor);
    if (typeof item.rotulo === "string" && Number.isFinite(valor) && valor > 0) {
      out.push({ rotulo: item.rotulo, valor });
    }
  }
  return out;
}

// Dedução opcional no líquido do locador (contratos.deduzir_encargos_do_locador).
// Padrão desligado: líquido = recebido (encargos marcados só informativos no recibo).
// Ligado: os encargos incluídos pagos na cobrança são descontados do valor recebido:
//
//   líquido do locador = recebido bruto - encargos incluídos pagos
//
// Aritmética em centavos inteiros, igual ao restante deste módulo.
export function liquidoDoLocador(
  recebido: number,
  encargosPagos: number,
  deduzir: boolean,
): number {
  const recebidoC = paraCentavos(recebido);
  const descontoC = deduzir ? paraCentavos(encargosPagos) : 0;
  return (recebidoC - descontoC) / 100;
}

// Lê contratos.deduzir_encargos_do_locador. Qualquer valor que não seja true = desligado.
export function deduzirEncargosDoContrato(raw: unknown): boolean {
  return raw === true;
}
