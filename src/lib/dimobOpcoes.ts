// Opções de execução da DIMOB escolhidas pelo usuário ao gerar o arquivo. Módulo puro, sem I/O.
// O padrão de cada opção é o comportamento original do gerador: sem escolha, o arquivo sai igual.
// Nenhuma opção muda o leiaute nem o tamanho dos registros; só muda o conteúdo de alguns campos.

export type DataR04 = "inicio" | "assinatura";
export type ComissaoR04 = "todas" | "pagas";
export type TipoSitioR04 = "rural" | "urbano";

export type OpcoesDimob = {
  /** Data que vai no campo "data do contrato" do R04 (e define o ano da venda). */
  dataR04: DataR04;
  /** Quais comissões de venda entram no campo de comissão do R04. */
  comissaoR04: ComissaoR04;
  /** Sítio, chácara e fazenda no R04: rural (R) ou urbano (U). */
  tipoSitioR04: TipoSitioR04;
};

export const OPCOES_DIMOB_PADRAO: OpcoesDimob = {
  dataR04: "inicio",
  comissaoR04: "todas",
  tipoSitioR04: "rural",
};

/**
 * A data de assinatura ainda não existe na tabela de contratos. Enquanto não existir, a opção
 * aparece desabilitada na tela e, se chegar pelo servidor, bloqueia cada contrato de venda.
 */
export const DATA_ASSINATURA_DISPONIVEL = false;

export type InfoOpcao<V extends string> = {
  valor: V;
  rotulo: string;
  efeito: string;
  padrao: boolean;
  disponivel: boolean;
  motivoIndisponivel?: string;
};

export const DIMOB_OPCOES_INFO: {
  dataR04: { titulo: string; nota: string; opcoes: InfoOpcao<DataR04>[] };
  comissaoR04: { titulo: string; nota: string; opcoes: InfoOpcao<ComissaoR04>[] };
  tipoSitioR04: { titulo: string; nota: string; opcoes: InfoOpcao<TipoSitioR04>[] };
} = {
  dataR04: {
    titulo: "Data do R04 (venda)",
    nota: "Só afeta o R04. Os R02 (locação) usam a data de início do contrato.",
    opcoes: [
      {
        valor: "inicio",
        rotulo: "Data de início do contrato",
        efeito:
          "O campo de data do R04 recebe a data de início do contrato de venda. A venda entra no ano dessa data.",
        padrao: true,
        disponivel: true,
      },
      {
        valor: "assinatura",
        rotulo: "Data de assinatura, quando informada",
        efeito:
          "O campo de data do R04 recebe a data de assinatura do contrato de venda. A venda entra no ano dessa data.",
        padrao: false,
        disponivel: DATA_ASSINATURA_DISPONIVEL,
        motivoIndisponivel: "não disponível: contrato sem data de assinatura cadastrada",
      },
    ],
  },
  comissaoR04: {
    titulo: "Comissão do R04 (venda)",
    nota: "Só afeta o R04. A taxa de administração dos R02 não muda.",
    opcoes: [
      {
        valor: "todas",
        rotulo: "Todas as comissões do contrato, sem filtrar pagamento",
        efeito:
          "Soma todas as comissões de venda do contrato, a pagar ou já pagas, de qualquer data.",
        padrao: true,
        disponivel: true,
      },
      {
        valor: "pagas",
        rotulo: "Somente comissões pagas no ano",
        efeito:
          "Soma só as comissões já pagas e com data de pagamento no ano-calendário. Comissão a pagar, ou paga em outro ano, sai como 0,00 no R04.",
        padrao: false,
        disponivel: true,
      },
    ],
  },
  tipoSitioR04: {
    titulo: "Sítio, chácara ou fazenda (R04)",
    nota: "Só afeta o R04. Os R02 (locação) continuam como urbano (U), como antes.",
    opcoes: [
      {
        valor: "rural",
        rotulo: "Como rural (R)",
        efeito:
          "Sítio, chácara e fazenda vão como rural (R) no R04. Os demais imóveis, como urbano (U).",
        padrao: true,
        disponivel: true,
      },
      {
        valor: "urbano",
        rotulo: "Como urbano (U)",
        efeito: "Sítio, chácara e fazenda vão como urbano (U) no R04, como os demais imóveis.",
        padrao: false,
        disponivel: true,
      },
    ],
  },
};
