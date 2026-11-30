import { Fragment } from "react";
import { formatBRL } from "@/lib/format";
import type { ReciboLocacao } from "@/lib/recibosLocacao.functions";

// Documento do recibo de aluguel (somente apresentação). Compartilhado entre a tela
// do gestor (/app/locacao/recibo) e a do cliente (/conta/contratos/recibo).

function formatData(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("pt-BR");
}

function formatCompetencia(ym: string) {
  const [ano, mes] = ym.split("-").map(Number);
  return new Date(ano, mes - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

export function ReciboDocumento({ data }: { data: ReciboLocacao }) {
  return (
    <article className="mx-auto max-w-2xl rounded-xl border border-border bg-card p-8 text-sm print:border-0 print:bg-white print:p-0 print:text-black">
      <header className="mb-6 flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Recibo de aluguel</h1>
          <p className="text-xs text-muted-foreground print:text-gray-600">
            Emitido em {formatData(data.emitido_em)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase text-muted-foreground print:text-gray-600">Nº</p>
          <p className="font-mono font-semibold">{data.numero}</p>
        </div>
      </header>

      <p className="mb-6 leading-relaxed">
        Recebi de <strong>{data.locatario.nome}</strong>
        {data.locatario.documento ? <> (CPF/CNPJ {data.locatario.documento})</> : null} a quantia de{" "}
        <strong>{formatBRL(data.valor_pago)}</strong>, referente ao aluguel de{" "}
        <strong className="first-letter:uppercase">{formatCompetencia(data.competencia)}</strong> do
        imóvel {data.imovel.titulo ?? "—"}
        {data.imovel.endereco ? ` (${data.imovel.endereco})` : ""}.
      </p>

      <dl className="mb-6 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
        <dt className="text-muted-foreground print:text-gray-600">Locador</dt>
        <dd>
          {data.locador.nome}
          {data.locador.documento ? ` · CPF/CNPJ ${data.locador.documento}` : ""}
          {data.locador.endereco ? (
            <span className="block text-xs text-muted-foreground print:text-gray-600">
              {data.locador.endereco}
            </span>
          ) : null}
        </dd>
        <dt className="text-muted-foreground print:text-gray-600">Locatário</dt>
        <dd>{data.locatario.nome}</dd>
        <dt className="text-muted-foreground print:text-gray-600">Imóvel</dt>
        <dd>
          {data.imovel.titulo ?? "—"}
          {data.imovel.endereco ? (
            <span className="block text-xs text-muted-foreground print:text-gray-600">
              {data.imovel.endereco}
            </span>
          ) : null}
        </dd>
        <dt className="text-muted-foreground print:text-gray-600">Competência</dt>
        <dd className="first-letter:uppercase">{formatCompetencia(data.competencia)}</dd>
        <dt className="text-muted-foreground print:text-gray-600">Valor do aluguel</dt>
        <dd>{formatBRL(data.valor_aluguel)}</dd>
        {!data.deduzir_encargos &&
          data.encargos_incluidos.map((e) => (
            <Fragment key={`incluido-${e.rotulo}`}>
              <dt className="text-muted-foreground print:text-gray-600">
                Encargo incluído: {e.rotulo}
              </dt>
              <dd>{formatBRL(e.valor)}</dd>
            </Fragment>
          ))}
        <dt className="font-semibold">
          {data.deduzir_encargos ? "Total recebido (bruto)" : "Total recebido"}
        </dt>
        <dd className="font-semibold">{formatBRL(data.valor_pago)}</dd>
        {data.deduzir_encargos && (
          <>
            {data.encargos_incluidos.map((e) => (
              <Fragment key={`deducao-${e.rotulo}`}>
                <dt className="text-muted-foreground print:text-gray-600">
                  (−) Encargo pago: {e.rotulo}
                </dt>
                <dd>− {formatBRL(e.valor)}</dd>
              </Fragment>
            ))}
            <dt className="font-semibold">Líquido recebido pelo locador</dt>
            <dd className="font-semibold">{formatBRL(data.valor_liquido_locador)}</dd>
          </>
        )}
        <dt className="text-muted-foreground print:text-gray-600">Data do pagamento</dt>
        <dd>{formatData(data.data_pagamento)}</dd>
        <dt className="text-muted-foreground print:text-gray-600">Forma de pagamento</dt>
        <dd>{data.forma_pagamento}</dd>
      </dl>

      {data.encargos_informativos.length > 0 && (
        <section className="mb-6 rounded-lg border border-dashed border-border p-4 print:border-gray-400">
          <h2 className="mb-2 text-xs font-semibold uppercase text-muted-foreground print:text-gray-600">
            Encargos previstos no contrato (informativo, não incluídos no valor pago)
          </h2>
          <ul className="space-y-1">
            {data.encargos_informativos.map((e) => (
              <li key={e.rotulo} className="flex justify-between">
                <span>{e.rotulo}</span>
                <span>{formatBRL(e.valor)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-12 flex items-end justify-between gap-6 print:mt-16">
        <p className="text-xs text-muted-foreground print:text-gray-600">
          Documento emitido eletronicamente pela plataforma imob365.
        </p>
        <div className="w-64 text-center">
          <div className="mb-1 border-t border-foreground print:border-black" />
          <p className="font-medium">{data.locador.nome}</p>
          <p className="text-xs text-muted-foreground print:text-gray-600">Assinatura do locador</p>
        </div>
      </div>
    </article>
  );
}
