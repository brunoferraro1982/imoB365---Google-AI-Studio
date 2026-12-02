import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { moduleGuard } from "@/lib/routeGuard";
import { formatBRL } from "@/lib/format";
import {
  conferirDimob,
  consultarCepDimob,
  getDimobDeclarante,
  gerarDimob,
  salvarDimobDeclarante,
} from "@/lib/dimob.functions";
import { listarMunicipiosDimob } from "@/lib/dimobMunicipios.functions";
import { normalizarNomeMunicipio } from "@/lib/dimobMunicipios";
import {
  DIMOB_LEIAUTE_AVISO,
  DIMOB_TEXTO_CONFERENCIA,
  textoParaIso88591,
} from "@/lib/dimobLeiaute";
import type { ResultadoDimob } from "@/lib/dimobArquivo";
import type { ModoRendimento } from "@/lib/dimobCalculo";
import {
  DIMOB_OPCOES_INFO,
  OPCOES_DIMOB_PADRAO,
  type ComissaoR04,
  type DataR04,
  type InfoOpcao,
  type OpcoesDimob,
  type TipoSitioR04,
} from "@/lib/dimobOpcoes";
import { DimobAssistenteImportacao } from "@/components/locacao/DimobAssistenteImportacao";

export const Route = createFileRoute("/app/locacao/dimob")({
  beforeLoad: moduleGuard("financeiro"),
  head: () => ({ meta: [{ title: "DIMOB — imob365" }] }),
  component: DimobPage,
});

type Declarante = {
  cnpj: string;
  nomeEmpresarial: string;
  cpfResponsavel: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cep: string;
  uf: string;
  /** Nome do município escolhido da lista oficial. O código TOM sai da tabela, não é digitado. */
  municipio: string;
};

type MunicipioLista = { nome: string; codigo: string };

const CAMPOS: { chave: keyof Declarante; rotulo: string; max?: number }[] = [
  { chave: "cnpj", rotulo: "CNPJ do declarante (14 dígitos)" },
  { chave: "nomeEmpresarial", rotulo: "Nome empresarial (até 60 caracteres, sem acento)", max: 60 },
  { chave: "cpfResponsavel", rotulo: "CPF do responsável pela declaração" },
  { chave: "logradouro", rotulo: "Logradouro", max: 120 },
  { chave: "numero", rotulo: "Número", max: 10 },
  { chave: "complemento", rotulo: "Complemento (opcional)", max: 40 },
  { chave: "bairro", rotulo: "Bairro", max: 60 },
];

const VAZIO: Declarante = {
  cnpj: "",
  nomeEmpresarial: "",
  cpfResponsavel: "",
  logradouro: "",
  numero: "",
  complemento: "",
  bairro: "",
  cep: "",
  uf: "",
  municipio: "",
};

const UFS = [
  "AC",
  "AL",
  "AM",
  "AP",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MG",
  "MS",
  "MT",
  "PA",
  "PB",
  "PE",
  "PI",
  "PR",
  "RJ",
  "RN",
  "RO",
  "RR",
  "RS",
  "SC",
  "SE",
  "SP",
  "TO",
];

// Grupo de opções: cada opção mostra, ao lado do próprio rótulo, o que ela muda no arquivo.
function GrupoOpcoes<V extends string>({
  nome,
  info,
  valor,
  onChange,
}: {
  nome: string;
  info: { titulo: string; nota: string; opcoes: InfoOpcao<V>[] };
  valor: V;
  onChange: (v: V) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-md border p-3 text-sm">
      <legend className="px-1 font-medium">{info.titulo}</legend>
      <p className="text-xs text-muted-foreground">{info.nota}</p>
      {info.opcoes.map((o) => (
        <label key={o.valor} className="flex items-start gap-2">
          <input
            type="radio"
            name={nome}
            className="mt-1"
            checked={valor === o.valor}
            disabled={!o.disponivel}
            onChange={() => onChange(o.valor)}
          />
          <span className="flex flex-col gap-0.5">
            <span className={o.disponivel ? "" : "text-muted-foreground"}>
              {o.rotulo}
              {o.padrao ? " (padrão)" : ""}
            </span>
            {o.disponivel ? (
              <span className="text-xs text-muted-foreground">O que muda: {o.efeito}</span>
            ) : (
              <span className="text-xs text-amber-700 dark:text-amber-300">
                {o.motivoIndisponivel}
              </span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

const anoPadrao = new Date().getFullYear() - 1;
const anosDisponiveis = Array.from({ length: 6 }, (_, i) => anoPadrao - i);

function DimobPage() {
  const fnGet = useServerFn(getDimobDeclarante);
  const fnSalvar = useServerFn(salvarDimobDeclarante);
  const fnGerar = useServerFn(gerarDimob);

  const [carregando, setCarregando] = useState(true);
  const fnConferir = useServerFn(conferirDimob);
  const fnCep = useServerFn(consultarCepDimob);
  const fnMunicipios = useServerFn(listarMunicipiosDimob);

  const [declarante, setDeclarante] = useState<Declarante>(VAZIO);
  const [municipios, setMunicipios] = useState<MunicipioLista[]>([]);
  const [consultandoCep, setConsultandoCep] = useState(false);
  const [conferindo, setConferindo] = useState(false);
  const [conferencia, setConferencia] = useState<{
    erros: string[];
    avisos: string[];
    verificados: number;
  } | null>(null);
  const [ano, setAno] = useState<number>(anoPadrao);
  const [modo, setModo] = useState<ModoRendimento>("bruto");
  const [opcoes, setOpcoes] = useState<OpcoesDimob>(OPCOES_DIMOB_PADRAO);
  const [recibo, setRecibo] = useState("");
  const [resultado, setResultado] = useState<ResultadoDimob | null>(null);
  const [gerando, setGerando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  // Após um download bem-sucedido, o assistente de importação aparece (versao muda a cada download).
  const [arquivoBaixado, setArquivoBaixado] = useState<{ ano: number; versao: number } | null>(
    null,
  );

  async function carregarMunicipios(uf: string): Promise<MunicipioLista[]> {
    if (!/^[A-Z]{2}$/.test(uf)) {
      setMunicipios([]);
      return [];
    }
    try {
      const lista = await fnMunicipios({ data: { uf } });
      setMunicipios(lista);
      return lista;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar os municípios");
      return [];
    }
  }

  useEffect(() => {
    fnGet()
      .then((d) => {
        setDeclarante({
          cnpj: d.cnpj ?? "",
          nomeEmpresarial: d.nomeEmpresarial ?? "",
          cpfResponsavel: d.cpfResponsavel ?? "",
          logradouro: d.logradouro ?? "",
          numero: d.numero ?? "",
          complemento: d.complemento ?? "",
          bairro: d.bairro ?? "",
          cep: d.cep ?? "",
          uf: d.uf ?? "",
          municipio: d.municipio ?? "",
        });
        if (d.uf) void carregarMunicipios(d.uf);
      })
      .catch((e: Error) => toast.error(e.message))
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autopreenchimento a partir do CEP (consulta oficial no servidor), como no cadastro de imóveis.
  // Logradouro, bairro, UF e município são editáveis depois.
  async function consultarCep() {
    const cep = declarante.cep.replace(/\D/g, "");
    if (cep.length !== 8) return;
    setConsultandoCep(true);
    try {
      const r = await fnCep({ data: { cep } });
      if (r.generico) {
        toast.error("CEP genérico (termina em 000): informe o CEP do logradouro");
        return;
      }
      if (r.resultado.status === "inexistente") {
        toast.error("CEP inexistente na base oficial dos Correios");
        return;
      }
      if (r.resultado.status === "indisponivel") {
        toast.error(
          `Não foi possível consultar o CEP agora (${r.resultado.motivo}). Tente de novo`,
        );
        return;
      }
      const e = r.resultado.endereco;
      const lista = e.uf === declarante.uf ? municipios : await carregarMunicipios(e.uf);
      const alvo = normalizarNomeMunicipio(e.cidade);
      const casado = lista.find((m) => m.nome === alvo);
      setDeclarante((d) => ({
        ...d,
        logradouro: e.logradouro || d.logradouro,
        bairro: e.bairro || d.bairro,
        uf: e.uf || d.uf,
        municipio: casado ? casado.nome : d.municipio,
      }));
      if (!casado) {
        toast.error(`Município ${e.cidade}/${e.uf} não está na tabela oficial: escolha na lista`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao consultar o CEP");
    } finally {
      setConsultandoCep(false);
    }
  }

  async function conferir() {
    setConferindo(true);
    try {
      setConferencia(await fnConferir({ data: { ano, modo, opcoes } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha na conferência");
    } finally {
      setConferindo(false);
    }
  }

  async function salvarCadastro() {
    setSalvando(true);
    try {
      await fnSalvar({
        data: {
          cnpj: declarante.cnpj,
          nomeEmpresarial: declarante.nomeEmpresarial,
          cpfResponsavel: declarante.cpfResponsavel,
          logradouro: declarante.logradouro,
          numero: declarante.numero,
          complemento: declarante.complemento || null,
          bairro: declarante.bairro,
          cep: declarante.cep,
          uf: declarante.uf,
          municipio: declarante.municipio,
        },
      });
      toast.success("Cadastro do declarante salvo");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar");
    } finally {
      setSalvando(false);
    }
  }

  async function gerarPrevia() {
    setGerando(true);
    try {
      const r = await fnGerar({
        data: { ano, modo, reciboRetificadora: recibo || null, opcoes },
      });
      setResultado(r);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar a prévia");
    } finally {
      setGerando(false);
    }
  }

  function baixar() {
    if (!resultado || resultado.erros.length > 0) return;
    const bytes = textoParaIso88591(resultado.texto);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "text/plain;charset=ISO-8859-1" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DIMOB_${ano}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setArquivoBaixado((prev) => ({ ano, versao: (prev?.versao ?? 0) + 1 }));
  }

  const podeBaixar = !!resultado && resultado.erros.length === 0;

  if (carregando) {
    return (
      <div className="p-6 text-sm text-muted-foreground">Carregando cadastro do declarante…</div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">DIMOB — Declaração de Locação</h1>
        <p className="text-sm text-muted-foreground">{DIMOB_LEIAUTE_AVISO}</p>
        <Link
          to="/ajuda/dimob-guia"
          target="_blank"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Guia completo: como gerar e transmitir a DIMOB
        </Link>
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          {DIMOB_TEXTO_CONFERENCIA}
        </p>
      </header>

      <section className="space-y-4 rounded-lg border p-4">
        <h2 className="font-medium">1. Cadastro do declarante</h2>
        <p className="text-sm text-muted-foreground">
          Estes dados ficam no cadastro da sua imobiliária ou corretor. O arquivo não é gerado
          enquanto algum estiver faltando.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          {CAMPOS.map((c) => (
            <label key={c.chave} className="flex flex-col gap-1 text-sm">
              <span>{c.rotulo}</span>
              <input
                className="rounded-md border bg-background px-3 py-2"
                value={declarante[c.chave]}
                maxLength={c.max}
                onChange={(e) => setDeclarante({ ...declarante, [c.chave]: e.target.value })}
              />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-sm">
            <span>CEP (8 dígitos): preenche o endereço ao sair do campo</span>
            <input
              className="rounded-md border bg-background px-3 py-2"
              inputMode="numeric"
              maxLength={9}
              value={declarante.cep}
              disabled={consultandoCep}
              onChange={(e) => setDeclarante({ ...declarante, cep: e.target.value })}
              onBlur={consultarCep}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>UF</span>
            <select
              className="rounded-md border bg-background px-3 py-2"
              value={declarante.uf}
              onChange={(e) => {
                const uf = e.target.value;
                setDeclarante({ ...declarante, uf, municipio: "" });
                void carregarMunicipios(uf);
              }}
            >
              <option value="">Selecione</option>
              {UFS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>Município (lista oficial)</span>
            <select
              className="rounded-md border bg-background px-3 py-2"
              value={declarante.municipio}
              disabled={municipios.length === 0}
              onChange={(e) => setDeclarante({ ...declarante, municipio: e.target.value })}
            >
              <option value="">
                {municipios.length === 0 ? "Selecione a UF primeiro" : "Selecione o município"}
              </option>
              {municipios.map((m) => (
                <option key={m.nome} value={m.nome}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-sm text-muted-foreground">
          Código TOM do município (tabela oficial da Receita):{" "}
          <span className="font-medium text-foreground">
            {municipios.find((m) => m.nome === declarante.municipio)?.codigo ?? "—"}
          </span>
        </p>

        <Button variant="outline" onClick={salvarCadastro} disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar cadastro do declarante"}
        </Button>
      </section>

      <section className="space-y-4 rounded-lg border p-4">
        <h2 className="font-medium">2. Ano-calendário e rendimento</h2>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span>Ano-calendário</span>
            <select
              className="rounded-md border bg-background px-3 py-2"
              value={ano}
              onChange={(e) => setAno(Number(e.target.value))}
            >
              {anosDisponiveis.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1">Campo de rendimento do locador</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="modo"
                checked={modo === "bruto"}
                onChange={() => setModo("bruto")}
              />
              Valor bruto recebido do inquilino (aluguel, padrão)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="modo"
                checked={modo === "comissao"}
                onChange={() => setModo("comissao")}
              />
              Somente a comissão retida (o campo de comissão fica zerado, para não haver dedução em
              duplicidade)
            </label>
          </fieldset>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Opções de execução</h3>
          <p className="text-xs text-muted-foreground">
            Valem só para este arquivo. Se não mudar nada, o arquivo sai como sempre saiu.
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            <GrupoOpcoes
              nome="opcao-data-r04"
              info={DIMOB_OPCOES_INFO.dataR04}
              valor={opcoes.dataR04}
              onChange={(v: DataR04) => setOpcoes({ ...opcoes, dataR04: v })}
            />
            <GrupoOpcoes
              nome="opcao-comissao-r04"
              info={DIMOB_OPCOES_INFO.comissaoR04}
              valor={opcoes.comissaoR04}
              onChange={(v: ComissaoR04) => setOpcoes({ ...opcoes, comissaoR04: v })}
            />
            <GrupoOpcoes
              nome="opcao-sitio-r04"
              info={DIMOB_OPCOES_INFO.tipoSitioR04}
              valor={opcoes.tipoSitioR04}
              onChange={(v: TipoSitioR04) => setOpcoes({ ...opcoes, tipoSitioR04: v })}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor="recibo-retificadora">
            Declaração retificadora: recibo da declaração original (opcional, 12 dígitos)
          </label>
          <input
            id="recibo-retificadora"
            className="max-w-xs rounded border px-2 py-1"
            inputMode="numeric"
            maxLength={20}
            value={recibo}
            onChange={(e) => setRecibo(e.target.value)}
            placeholder="Deixe vazio se for a primeira declaração"
          />
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={conferir} disabled={conferindo}>
              {conferindo ? "Conferindo CEP e TOM…" : "Conferir CEP e município"}
            </Button>
            <span className="text-xs text-muted-foreground">
              Confere o declarante e cada imóvel com movimentação no ano na base oficial de CEP e na
              tabela de municípios. A geração fica bloqueada enquanto houver erro.
            </span>
          </div>
          {conferencia && conferencia.avisos.length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
              <ul className="list-disc space-y-1 pl-5">
                {conferencia.avisos.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}
          {conferencia && conferencia.erros.length === 0 && (
            <p className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100">
              Conferência sem erros ({conferencia.verificados} registros de localização
              verificados).
            </p>
          )}
          {conferencia && conferencia.erros.length > 0 && (
            <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-100">
              <p className="mb-2 font-medium">
                {conferencia.erros.length} erro(s) para corrigir antes de gerar:
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {conferencia.erros.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <Button onClick={gerarPrevia} disabled={gerando}>
          {gerando ? "Gerando prévia…" : "Gerar prévia"}
        </Button>
      </section>

      {resultado && (
        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="font-medium">3. Prévia e validação</h2>

          {resultado.erros.length > 0 && (
            <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-100">
              <p className="mb-2 font-medium">
                O arquivo não pode ser baixado. Corrija os itens abaixo e gere a prévia novamente:
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {resultado.erros.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {resultado.avisos.length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
              <ul className="list-disc space-y-1 pl-5">
                {resultado.avisos.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 text-sm md:grid-cols-3">
            <div className="rounded-md border p-3">
              <div className="text-muted-foreground">Rendimento total (locação)</div>
              <div className="font-medium">{formatBRL(resultado.totais.rendimento / 100)}</div>
            </div>
            <div className="rounded-md border p-3">
              <div className="text-muted-foreground">Comissão de locação (R02)</div>
              <div className="font-medium">{formatBRL(resultado.totais.comissao / 100)}</div>
            </div>
            <div className="rounded-md border p-3">
              <div className="text-muted-foreground">Comissão de venda (R04)</div>
              <div className="font-medium">
                {formatBRL(resultado.totais.comissaoVenda / 100)}
                <span className="ml-1 text-xs text-muted-foreground">
                  ({resultado.intermediacao.quantidade} venda(s))
                </span>
              </div>
            </div>
            <div className="rounded-md border p-3">
              <div className="text-muted-foreground">Comissão total</div>
              <div className="font-medium">{formatBRL(resultado.totais.comissaoTotal / 100)}</div>
            </div>
            <div className="rounded-md border p-3">
              <div className="text-muted-foreground">IRRF informado</div>
              <div className="font-medium">{formatBRL(0)}</div>
            </div>
            <div className="rounded-md border p-3">
              <div className="text-muted-foreground">Registros no arquivo</div>
              <div className="font-medium">{resultado.totais.registros}</div>
            </div>
          </div>

          {resultado.vendasIgnoradas.length > 0 && (
            <div className="rounded-md border p-3 text-sm">
              <h3 className="mb-2 font-medium">Contratos de venda fora do R04</h3>
              <p className="mb-2 text-muted-foreground">
                Não é erro: estes contratos não entram no arquivo pela regra de inclusão (só
                contratos ativos ou encerrados).
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {resultado.vendasIgnoradas.map((v, i) => (
                  <li key={i}>{v.motivo}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto">
            <h3 className="mb-2 text-sm font-medium">Por imóvel</h3>
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1">Imóvel</th>
                  <th className="py-1 text-right">Rendimento</th>
                  <th className="py-1 text-right">Comissão</th>
                </tr>
              </thead>
              <tbody>
                {resultado.porImovel.map((p) => (
                  <tr key={p.contratoId} className="border-t">
                    <td className="py-1">{p.titulo}</td>
                    <td className="py-1 text-right">{formatBRL(p.rendimento / 100)}</td>
                    <td className="py-1 text-right">{formatBRL(p.comissao / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto">
            <h3 className="mb-2 text-sm font-medium">Por locador</h3>
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1">Locador</th>
                  <th className="py-1">Documento</th>
                  <th className="py-1 text-right">Rendimento</th>
                  <th className="py-1 text-right">Comissão</th>
                </tr>
              </thead>
              <tbody>
                {resultado.porLocador.map((l, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1">{l.nome}</td>
                    <td className="py-1">{l.documento || "—"}</td>
                    <td className="py-1 text-right">{formatBRL(l.rendimento / 100)}</td>
                    <td className="py-1 text-right">{formatBRL(l.comissao / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center gap-3">
            <Button onClick={baixar} disabled={!podeBaixar}>
              Baixar arquivo TXT (DIMOB_{ano}.txt)
            </Button>
            {!podeBaixar && (
              <span className="text-sm text-muted-foreground">
                Download liberado somente sem erros.
              </span>
            )}
          </div>
        </section>
      )}

      {arquivoBaixado && (
        <DimobAssistenteImportacao key={arquivoBaixado.versao} ano={arquivoBaixado.ano} />
      )}
    </div>
  );
}
