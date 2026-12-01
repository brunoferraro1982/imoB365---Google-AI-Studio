import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Check, Clock, ShieldCheck } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FotosAnuncioSection } from "@/components/proprietario/FotosAnuncioSection";
import { fotosFaltando } from "@/lib/proprietarioFotos";
import { MoneyInput } from "@/components/ui/money-input";
import { formatarMoedaBR } from "@/lib/moeda";
import { consultarCepCliente, digitosCep, formatarCep } from "@/lib/cepBusca";
import { buscarTermoVigente, useTermoVigente, type TermoVigente } from "@/lib/termosVigentes";
import { TermoTextoRolavel } from "@/components/termos/TermoTextoRolavel";
import {
  concluirCadastroProprietario,
  enviarAnuncioParaAnalise,
} from "@/lib/proprietario.functions";
import { descricaoValida, MENSAGEM_DESCRICAO_OBRIGATORIA } from "@/lib/descricaoAnuncio";
import { isValidCPF, maskCPF } from "@/lib/format";
import {
  FORM_VAZIO,
  TIPO_LABEL,
  TIPOS_IMOVEL_PROPRIETARIO,
  formParaPayload,
  mensagemErroAnuncio,
  pausarAnuncio,
  registrarAceiteImovel,
  salvarRascunhoAnuncio,
  situacaoAnuncio,
  type AnuncioForm,
} from "@/lib/proprietarioPublicacao";
import { traduzirMotivoParaDono } from "@/lib/proprietarioModeracao";
import {
  AVISO_RASCUNHO_CLIENTE,
  formatarPrazoRascunho,
  tempoRestanteRascunho,
} from "@/lib/rascunhoCliente";

export const Route = createFileRoute("/conta/imovel/$id")({
  head: () => ({ meta: [{ title: "Anúncio do imóvel — imob365" }] }),
  component: ImovelProprietarioPage,
});

type Imovel = {
  id: string;
  tenant_id: string;
  titulo: string;
  descricao: string | null;
  tipo: AnuncioForm["tipo"];
  finalidade: AnuncioForm["finalidade"];
  preco: number;
  endereco_cep: string | null;
  endereco_logradouro: string | null;
  endereco_numero: string | null;
  endereco_complemento: string | null;
  endereco_bairro: string | null;
  endereco_cidade: string | null;
  endereco_uf: string | null;
  quartos: number | null;
  banheiros: number | null;
  vagas: number | null;
  area_util: number | null;
  area_total: number | null;
  condominio: number | null;
  iptu: number | null;
  status: string;
  publicado: boolean;
  moderacao_status: string | null;
  moderacao_motivo: string | null;
  // Prazo do rascunho de cliente (migração 20261231340000). Ainda fora de types.ts.
  rascunho_expira_em: string | null;
};

type Condicoes = { pct_primeiro_aluguel: number; pct_admin_aluguel: number; pct_venda: number };

// Etapas do wizard. A partir da 2ª só há o que enviar depois que o rascunho existe.
const ETAPAS = [
  { key: "imovel", titulo: "Imóvel" },
  { key: "endereco", titulo: "Endereço" },
  { key: "fotos", titulo: "Fotos" },
  { key: "revisao", titulo: "Revisão e envio" },
] as const;

const SELECT_IMOVEL =
  "id,tenant_id,titulo,descricao,tipo,finalidade,preco,endereco_cep,endereco_logradouro,endereco_numero,endereco_complemento,endereco_bairro,endereco_cidade,endereco_uf,quartos,banheiros,vagas,area_util,area_total,condominio,iptu,status,publicado,moderacao_status,moderacao_motivo,rascunho_expira_em";

const paraForm = (i: Imovel): AnuncioForm => ({
  titulo: i.titulo ?? "",
  descricao: i.descricao ?? "",
  tipo: i.tipo,
  finalidade: i.finalidade,
  preco: formatarMoedaBR(i.preco),
  cep: i.endereco_cep ?? "",
  endereco: i.endereco_logradouro ?? "",
  numero: i.endereco_numero ?? "",
  complemento: i.endereco_complemento ?? "",
  bairro: i.endereco_bairro ?? "",
  cidade: i.endereco_cidade ?? "",
  uf: i.endereco_uf ?? "",
  quartos: i.quartos?.toString() ?? "",
  banheiros: i.banheiros?.toString() ?? "",
  vagas: i.vagas?.toString() ?? "",
  area_util: i.area_util?.toString() ?? "",
  area_total: i.area_total?.toString() ?? "",
  condominio: formatarMoedaBR(i.condominio),
  iptu: formatarMoedaBR(i.iptu),
});

function ImovelProprietarioPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const novo = id === "novo";

  const [imovel, setImovel] = useState<Imovel | null>(null);
  const [form, setForm] = useState<AnuncioForm>(FORM_VAZIO);
  const [etapa, setEtapa] = useState(0);
  const [termoImovel, setTermoImovel] = useState<TermoVigente | null>(null);
  const [termoErro, setTermoErro] = useState<string | null>(null);
  const [condicoes, setCondicoes] = useState<Condicoes | null>(null);
  const [minFotos, setMinFotos] = useState(3);
  const [maxFotos, setMaxFotos] = useState(8);
  const [totalFotos, setTotalFotos] = useState(0);
  const [donoUid, setDonoUid] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(!novo);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [cepMsg, setCepMsg] = useState<string | null>(null);
  // CPF e aceite dos Termos do Proprietário só são pedidos no envio, para quem
  // ainda não é proprietário. Rascunho é livre.
  const concluirFn = useServerFn(concluirCadastroProprietario);
  const enviarFn = useServerFn(enviarAnuncioParaAnalise);
  const [erroDescricao, setErroDescricao] = useState<string | null>(null);
  const termoProp = useTermoVigente("proprietario");
  const [ehProprietario, setEhProprietario] = useState(false);
  const [cpf, setCpf] = useState("");
  const [telefoneProp, setTelefoneProp] = useState("");
  const [aceiteProp, setAceiteProp] = useState(false);

  const carregar = async () => {
    const [termoRes, { data: cfg }] = await Promise.all([
      buscarTermoVigente("imovel").then(
        (t) => ({ termo: t, erro: null as string | null }),
        (e: unknown) => ({
          termo: null,
          erro: e instanceof Error ? e.message : "Não foi possível carregar os termos.",
        }),
      ),
      supabase.from("proprietario_config").select("*").maybeSingle(),
    ]);
    setTermoImovel(termoRes.termo);
    setTermoErro(termoRes.termo ? null : (termoRes.erro ?? "Termos indisponíveis no momento."));
    if (cfg) {
      // max_fotos (migração 20261231280000) ainda não está em types.ts; regenerar tipos depois.
      const c = cfg as Condicoes & { min_fotos: number; max_fotos?: number };
      setCondicoes({
        pct_primeiro_aluguel: c.pct_primeiro_aluguel,
        pct_admin_aluguel: c.pct_admin_aluguel,
        pct_venda: c.pct_venda,
      });
      setMinFotos(c.min_fotos);
      setMaxFotos(c.max_fotos ?? 8);
    }

    const { data: userData } = await supabase.auth.getUser();
    const uid = userData.user?.id;
    setDonoUid(uid ?? null);

    if (uid) {
      const { data: perfil } = await supabase
        .from("profiles")
        .select("tipo_usuario, telefone")
        .eq("id", uid)
        .maybeSingle();
      setEhProprietario(perfil?.tipo_usuario === "proprietario");
      // Pré-preenche o telefone do cadastro (só se o campo ainda estiver vazio).
      const telDigitos = (perfil?.telefone ?? "").replace(/\D/g, "");
      if (telDigitos.length >= 10) {
        const ddd = telDigitos.slice(0, 2);
        const resto = telDigitos.slice(2);
        const formatado =
          resto.length === 9
            ? `(${ddd}) ${resto.slice(0, 5)}-${resto.slice(5)}`
            : `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`;
        setTelefoneProp((atual) => atual || formatado);
      }
    }

    if (novo) return;
    const { data, error } = await supabase
      .from("imoveis")
      .select(SELECT_IMOVEL)
      .eq("id", id)
      .eq("proprietario_user_id", uid ?? "")
      .maybeSingle();
    if (error || !data) {
      setNaoEncontrado(true);
      return;
    }
    setImovel(data as unknown as Imovel);
    setForm(paraForm(data as unknown as Imovel));
    const { count } = await supabase
      .from("imovel_fotos")
      .select("id", { count: "exact", head: true })
      .eq("imovel_id", id);
    setTotalFotos(count ?? 0);
  };

  useEffect(() => {
    carregar().finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const situacao = imovel ? situacaoAnuncio(imovel) : null;
  const emAnalise = imovel?.moderacao_status === "em_analise";
  const publicado = !!imovel && imovel.moderacao_status === "aprovado" && imovel.publicado;
  const podeEditar = !emAnalise;
  // Fotos só mudam em rascunho ou recusado; o banco faz a mesma checagem.
  const fotosEditaveis =
    !!imovel && (imovel.moderacao_status === "rascunho" || imovel.moderacao_status === "rejeitado");
  const set = (campo: keyof AnuncioForm) => (valor: string) =>
    setForm((f) => ({ ...f, [campo]: valor }));

  const salvar = async (): Promise<string | null> => {
    const r = formParaPayload(form);
    if (!r.ok) {
      toast.error(r.erro);
      return null;
    }
    const salvoId = await salvarRascunhoAnuncio(novo ? null : id, r.payload);
    return salvoId;
  };

  // Conta as fotos no banco (não na tela), para o gate de envio ser confiável.
  const contarFotos = async (imovelId: string): Promise<number> => {
    const { count, error } = await supabase
      .from("imovel_fotos")
      .select("id", { count: "exact", head: true })
      .eq("imovel_id", imovelId);
    if (error) throw new Error(error.message);
    return count ?? 0;
  };

  // Salva o rascunho (cria o anúncio na primeira vez) e, se pedido, avança a etapa.
  const salvarEAvancar = async (proxima: number | null) => {
    setOcupado(true);
    try {
      const salvoId = await salvar();
      if (!salvoId) return;
      toast.success("Rascunho salvo");
      if (novo) {
        navigate({ to: "/conta/imovel/$id", params: { id: salvoId }, replace: true });
      } else {
        await carregar();
      }
      if (proxima !== null) setEtapa(proxima);
    } catch (e) {
      toast.error(mensagemErroAnuncio(e));
    } finally {
      setOcupado(false);
    }
  };

  const buscarCep = async (valor: string) => {
    const digitos = digitosCep(valor);
    if (digitos.length !== 8) return;
    setBuscandoCep(true);
    setCepMsg(null);
    const r = await consultarCepCliente(digitos);
    setBuscandoCep(false);
    if (r.status === "encontrado") {
      const e = r.endereco;
      setForm((f) => ({
        ...f,
        cep: formatarCep(digitos),
        endereco: e.logradouro || f.endereco,
        bairro: e.bairro || f.bairro,
        cidade: e.cidade || f.cidade,
        uf: e.uf || f.uf,
      }));
    } else if (r.status === "inexistente") {
      setCepMsg("CEP não encontrado. Preencha o endereço manualmente.");
    } else {
      setCepMsg("Não foi possível consultar o CEP agora. Preencha o endereço manualmente.");
    }
  };

  const onSalvar = () => salvarEAvancar(null);

  const onEnviar = async () => {
    if (!termoImovel) {
      toast.error("Termos do imóvel indisponíveis no momento. Tente mais tarde.");
      return;
    }
    if (!descricaoValida(form.descricao)) {
      setErroDescricao(MENSAGEM_DESCRICAO_OBRIGATORIA);
      setEtapa(0);
      toast.error(MENSAGEM_DESCRICAO_OBRIGATORIA);
      return;
    }
    if (!aceite) {
      toast.error("Confirme o aceite dos termos para enviar o anúncio");
      return;
    }
    if (!ehProprietario) {
      if (!isValidCPF(cpf.replace(/\D/g, ""))) {
        toast.error("Informe um CPF válido para enviar o anúncio.");
        return;
      }
      const telDigitos = telefoneProp.replace(/\D/g, "");
      if (telDigitos.length < 10 || telDigitos.length > 11) {
        toast.error("Informe um telefone com DDD.");
        return;
      }
      if (!termoProp.termo) {
        toast.error("Os Termos do Proprietário estão indisponíveis. Tente mais tarde.");
        return;
      }
      if (!aceiteProp) {
        toast.error("Aceite os Termos do Proprietário para enviar o anúncio.");
        return;
      }
    }
    setOcupado(true);
    try {
      const salvoId = await salvar();
      if (!salvoId) return;
      const contagem = await contarFotos(salvoId);
      const faltam = fotosFaltando(contagem, minFotos);
      if (faltam > 0) {
        toast.error(
          `Faltam ${faltam} foto(s) para enviar para análise. O mínimo é ${minFotos} foto(s).`,
        );
        if (novo) {
          navigate({ to: "/conta/imovel/$id", params: { id: salvoId }, replace: true });
        } else {
          await carregar();
        }
        setEtapa(2);
        return;
      }
      if (!ehProprietario && termoProp.termo) {
        // Cadastro de proprietário (CPF, telefone, aceite dos termos e become_proprietario).
        // Idempotente: se a etapa seguinte falhar, repetir o envio é seguro.
        await concluirFn({
          data: {
            cpf: cpf.replace(/\D/g, ""),
            telefone: telefoneProp.replace(/\D/g, ""),
            aceiteTermos: true,
            versaoTermos: termoProp.termo.versao,
          },
        });
        setEhProprietario(true);
      }
      const versaoId = await registrarAceiteImovel(salvoId);
      await enviarFn({ data: { imovelId: salvoId, aceiteVersaoId: versaoId } });
      toast.success("Anúncio enviado para análise");
      setAceite(false);
      if (novo) {
        navigate({ to: "/conta/imovel/$id", params: { id: salvoId }, replace: true });
      } else {
        await carregar();
      }
    } catch (e) {
      toast.error(mensagemErroAnuncio(e));
    } finally {
      setOcupado(false);
    }
  };

  const onPausar = async () => {
    if (!imovel) return;
    setOcupado(true);
    try {
      await pausarAnuncio(imovel.id);
      toast.success("Anúncio pausado. Nada foi apagado.");
      await carregar();
    } catch (e) {
      toast.error(mensagemErroAnuncio(e));
    } finally {
      setOcupado(false);
    }
  };

  if (carregando) {
    return <p className="text-center text-sm text-muted-foreground">Carregando…</p>;
  }
  if (naoEncontrado) {
    return (
      <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">
        Imóvel não encontrado.{" "}
        <Link to="/conta/meus-imoveis" className="text-primary underline">
          Voltar aos meus imóveis
        </Link>
      </div>
    );
  }

  const desabilitado = !podeEditar || ocupado;
  // Antes do primeiro rascunho só a etapa 1 existe; o restante libera ao salvar.
  const etapaLiberada = (i: number) => i === 0 || !novo;
  const ultima = ETAPAS.length - 1;

  return (
    <div className="space-y-6">
      <Link
        to="/conta/meus-imoveis"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Meus imóveis
      </Link>

      <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <p className="text-sm">
          <strong>Administrado pela imob365.</strong> Depois de publicado, a imob365 faz a
          divulgação e a negociação deste imóvel.
        </p>
      </div>

      {!ehProprietario && (novo || imovel?.rascunho_expira_em) ? (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">Rascunho com prazo para aceitar os termos</p>
            <p>{AVISO_RASCUNHO_CLIENTE}</p>
            {imovel?.rascunho_expira_em ? (
              <p>
                Prazo final: <strong>{formatarPrazoRascunho(imovel.rascunho_expira_em)}</strong>{" "}
                (faltam {tempoRestanteRascunho(imovel.rascunho_expira_em)}).
              </p>
            ) : (
              <p>O prazo começa a contar quando você salvar o rascunho pela primeira vez.</p>
            )}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">
          {novo ? "Anunciar imóvel" : imovel?.titulo || "Anúncio"}
        </h1>
        {situacao ? (
          <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium">
            {situacao.label}
          </span>
        ) : null}
      </div>

      {imovel?.moderacao_status === "rejeitado" && imovel.moderacao_motivo ? (
        <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950/30 dark:text-red-200">
          <strong>Anúncio recusado.</strong> {traduzirMotivoParaDono(imovel.moderacao_motivo)}
          <p className="mt-1">Corrija os dados abaixo e envie de novo.</p>
        </div>
      ) : null}
      {emAnalise ? (
        <div className="rounded-lg border border-blue-300 bg-blue-50 p-4 text-sm text-blue-800 dark:bg-blue-950/30 dark:text-blue-200">
          Seu anúncio está em análise e não pode ser editado agora.
        </div>
      ) : null}
      {publicado ? (
        <p className="text-sm text-muted-foreground">
          Alterar preço, endereço, tipo ou finalidade faz o anúncio voltar para análise antes de
          aparecer de novo.
        </p>
      ) : null}

      <nav aria-label="Etapas do anúncio" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ETAPAS.map((e, i) => {
          const ativa = i === etapa;
          const feita = i < etapa;
          const liberada = etapaLiberada(i);
          return (
            <button
              key={e.key}
              type="button"
              disabled={!liberada}
              aria-current={ativa ? "step" : undefined}
              onClick={() => setEtapa(i)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                ativa
                  ? "border-primary bg-primary/10 font-semibold"
                  : "border-border bg-card hover:bg-muted"
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${
                  feita || ativa ? "bg-primary text-primary-foreground" : "bg-muted"
                }`}
              >
                {feita ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="truncate">{e.titulo}</span>
            </button>
          );
        })}
      </nav>

      {etapa === 0 ? (
        <section className="grid gap-4 conta-vidro rounded-2xl p-6 md:grid-cols-2">
          <h2 className="font-semibold md:col-span-2">Dados do imóvel</h2>
          <Campo label="Título do anúncio" className="md:col-span-2">
            <input
              className={inputCls}
              maxLength={120}
              value={form.titulo}
              disabled={desabilitado}
              onChange={(e) => set("titulo")(e.target.value)}
            />
          </Campo>
          <Campo label="Tipo">
            <select
              className={inputCls}
              value={form.tipo}
              disabled={desabilitado}
              onChange={(e) => set("tipo")(e.target.value)}
            >
              {TIPOS_IMOVEL_PROPRIETARIO.map((t) => (
                <option key={t} value={t}>
                  {TIPO_LABEL[t]}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Finalidade">
            <select
              className={inputCls}
              value={form.finalidade}
              disabled={desabilitado}
              onChange={(e) => set("finalidade")(e.target.value)}
            >
              <option value="venda">Venda</option>
              <option value="aluguel">Aluguel</option>
            </select>
          </Campo>
          <Campo
            label={form.finalidade === "aluguel" ? "Valor do aluguel (R$)" : "Preço de venda (R$)"}
          >
            <MoneyInput
              className={inputCls}
              value={form.preco}
              disabled={desabilitado}
              onChange={set("preco")}
            />
          </Campo>
          <Campo label="Condomínio (R$)">
            <MoneyInput
              className={inputCls}
              value={form.condominio}
              disabled={desabilitado}
              onChange={set("condominio")}
            />
          </Campo>
          <Campo label="IPTU (R$)">
            <MoneyInput
              className={inputCls}
              value={form.iptu}
              disabled={desabilitado}
              onChange={set("iptu")}
            />
          </Campo>
          <Campo label="Quartos">
            <input
              className={inputCls}
              inputMode="numeric"
              value={form.quartos}
              disabled={desabilitado}
              onChange={(e) => set("quartos")(e.target.value)}
            />
          </Campo>
          <Campo label="Banheiros">
            <input
              className={inputCls}
              inputMode="numeric"
              value={form.banheiros}
              disabled={desabilitado}
              onChange={(e) => set("banheiros")(e.target.value)}
            />
          </Campo>
          <Campo label="Vagas">
            <input
              className={inputCls}
              inputMode="numeric"
              value={form.vagas}
              disabled={desabilitado}
              onChange={(e) => set("vagas")(e.target.value)}
            />
          </Campo>
          <Campo label="Área útil (m²)">
            <input
              className={inputCls}
              inputMode="decimal"
              value={form.area_util}
              disabled={desabilitado}
              onChange={(e) => set("area_util")(e.target.value)}
            />
          </Campo>
          <Campo label="Área total (m²)">
            <input
              className={inputCls}
              inputMode="decimal"
              value={form.area_total}
              disabled={desabilitado}
              onChange={(e) => set("area_total")(e.target.value)}
            />
          </Campo>
          <Campo label="Descrição" className="md:col-span-2">
            <textarea
              className={`${inputCls} min-h-28`}
              maxLength={5000}
              value={form.descricao}
              disabled={desabilitado}
              aria-invalid={erroDescricao ? true : undefined}
              aria-describedby={erroDescricao ? "erro-descricao-anuncio" : undefined}
              onChange={(e) => {
                set("descricao")(e.target.value);
                if (descricaoValida(e.target.value)) setErroDescricao(null);
              }}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Obrigatória para enviar o anúncio para análise (mínimo de 30 caracteres).
            </p>
            {erroDescricao ? (
              <p id="erro-descricao-anuncio" role="alert" className="mt-1 text-xs text-destructive">
                {erroDescricao}
              </p>
            ) : null}
          </Campo>
        </section>
      ) : null}

      {etapa === 1 ? (
        <section className="grid gap-4 conta-vidro rounded-2xl p-6 md:grid-cols-2">
          <h2 className="font-semibold md:col-span-2">Endereço do imóvel</h2>
          <p className="text-sm text-muted-foreground md:col-span-2">
            Digite o CEP e saia do campo: o logradouro, bairro, cidade e UF são preenchidos
            automaticamente. Confira o número e o complemento.
          </p>
          <Campo label="CEP">
            <div className="relative">
              <input
                className={inputCls}
                inputMode="numeric"
                placeholder="00000-000"
                autoComplete="postal-code"
                value={form.cep}
                disabled={desabilitado}
                onChange={(e) => {
                  setCepMsg(null);
                  set("cep")(formatarCep(e.target.value));
                }}
                onBlur={(e) => buscarCep(e.target.value)}
              />
              {buscandoCep ? (
                <span className="mt-1 block text-xs text-muted-foreground">Buscando CEP…</span>
              ) : null}
              {cepMsg ? <span className="mt-1 block text-xs text-amber-700">{cepMsg}</span> : null}
            </div>
          </Campo>
          <Campo label="UF">
            <input
              className={inputCls}
              maxLength={2}
              value={form.uf}
              disabled={desabilitado}
              onChange={(e) => set("uf")(e.target.value.toUpperCase())}
            />
          </Campo>
          <Campo label="Endereço (rua)" className="md:col-span-2">
            <input
              className={inputCls}
              maxLength={200}
              value={form.endereco}
              disabled={desabilitado}
              onChange={(e) => set("endereco")(e.target.value)}
            />
          </Campo>
          <Campo label="Número">
            <input
              className={inputCls}
              maxLength={20}
              value={form.numero}
              disabled={desabilitado}
              onChange={(e) => set("numero")(e.target.value)}
            />
          </Campo>
          <Campo label="Complemento">
            <input
              className={inputCls}
              maxLength={60}
              value={form.complemento}
              disabled={desabilitado}
              onChange={(e) => set("complemento")(e.target.value)}
            />
          </Campo>
          <Campo label="Bairro">
            <input
              className={inputCls}
              maxLength={100}
              value={form.bairro}
              disabled={desabilitado}
              onChange={(e) => set("bairro")(e.target.value)}
            />
          </Campo>
          <Campo label="Cidade">
            <input
              className={inputCls}
              maxLength={100}
              value={form.cidade}
              disabled={desabilitado}
              onChange={(e) => set("cidade")(e.target.value)}
            />
          </Campo>
        </section>
      ) : null}

      {etapa === 2 ? (
        imovel && donoUid ? (
          <FotosAnuncioSection
            imovelId={imovel.id}
            tenantId={imovel.tenant_id}
            donoUid={donoUid}
            editavel={fotosEditaveis}
            minFotos={minFotos}
            maxFotos={maxFotos}
            onTotalChange={setTotalFotos}
          />
        ) : (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            Salve os dados do imóvel na etapa 1 para liberar o envio de fotos.
          </p>
        )
      ) : null}

      {etapa === ultima ? (
        <div className="space-y-6">
          <section className="space-y-3 conta-vidro rounded-2xl p-6">
            <h2 className="font-semibold">Resumo do anúncio</h2>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <Resumo rotulo="Título" valor={form.titulo || "—"} />
              <Resumo rotulo="Tipo" valor={TIPO_LABEL[form.tipo]} />
              <Resumo
                rotulo={form.finalidade === "aluguel" ? "Aluguel" : "Preço de venda"}
                valor={form.preco ? `R$ ${form.preco}` : "—"}
              />
              <Resumo
                rotulo="Endereço"
                valor={
                  [form.endereco, form.numero, form.bairro, form.cidade, form.uf]
                    .filter(Boolean)
                    .join(", ") || "—"
                }
              />
              <Resumo
                rotulo="Fotos"
                valor={`${totalFotos} de no mínimo ${minFotos} (máximo ${maxFotos})`}
              />
            </dl>
            {totalFotos < minFotos ? (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                Faltam {fotosFaltando(totalFotos, minFotos)} foto(s) para enviar para análise. Volte
                à etapa de fotos.
              </p>
            ) : null}
          </section>

          {podeEditar && !ehProprietario ? (
            <section className="space-y-4 conta-vidro rounded-2xl p-6">
              <h2 className="font-semibold">Dados do proprietário</h2>
              <p className="text-sm text-muted-foreground">
                Para enviar o anúncio para análise, precisamos do seu CPF (usado no repasse,
                guardado de forma protegida e não exibido no anúncio) e do aceite dos Termos do
                Proprietário. Você pode salvar o rascunho sem eles.
              </p>
              <Campo label="CPF">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  autoComplete="off"
                  value={cpf}
                  disabled={desabilitado}
                  placeholder="000.000.000-00"
                  onChange={(e) => setCpf(maskCPF(e.target.value))}
                />
              </Campo>
              <Campo label="Telefone com DDD">
                <input
                  className={inputCls}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={telefoneProp}
                  disabled={desabilitado}
                  placeholder="(11) 99999-9999"
                  onChange={(e) => setTelefoneProp(e.target.value)}
                />
              </Campo>
              <TermoTextoRolavel
                termo={termoProp.termo}
                carregando={termoProp.carregando}
                erro={termoProp.erro}
                rotulo="Termos do Proprietário"
              />
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={aceiteProp}
                  disabled={desabilitado || !termoProp.termo}
                  onChange={(e) => setAceiteProp(e.target.checked)}
                />
                <span>
                  Li e aceito os Termos do Proprietário, incluindo a administração do imóvel pela
                  imob365.
                </span>
              </label>
            </section>
          ) : null}

          {podeEditar ? (
            <section className="space-y-4 conta-vidro rounded-2xl p-6">
              <h2 className="font-semibold">Termos de administração do imóvel</h2>
              <TermoTextoRolavel
                termo={termoImovel}
                carregando={carregando}
                erro={termoErro}
                rotulo="Termos de administração do imóvel"
              />
              {condicoes ? (
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  <li>
                    Locação: {condicoes.pct_primeiro_aluguel}% do primeiro aluguel e{" "}
                    {condicoes.pct_admin_aluguel}% de administração sobre cada aluguel.
                  </li>
                  <li>Venda: {condicoes.pct_venda}% sobre o valor de venda.</li>
                  <li>
                    Nada é cobrado do proprietário além desses percentuais. Os percentuais ficam
                    registrados no envio.
                  </li>
                </ul>
              ) : null}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={aceite}
                  disabled={desabilitado || !termoImovel}
                  onChange={(e) => setAceite(e.target.checked)}
                />
                <span>
                  Li e aceito que a imob365 administre este imóvel nas condições acima e que o
                  anúncio passe por análise antes de ser publicado.
                </span>
              </label>
            </section>
          ) : null}
        </div>
      ) : null}

      {etapa === ultima && podeEditar ? (
        <p className="text-sm text-muted-foreground">
          A análise é automática. Você recebe o resultado aqui em Meus imóveis.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {etapa > 0 ? (
          <Button variant="ghost" onClick={() => setEtapa(etapa - 1)} disabled={ocupado}>
            Voltar
          </Button>
        ) : null}

        {podeEditar && etapa < 2 ? (
          <Button variant="outline" onClick={onSalvar} disabled={desabilitado}>
            Salvar rascunho
          </Button>
        ) : null}

        {etapa === 0 && podeEditar ? (
          <Button onClick={() => salvarEAvancar(1)} disabled={desabilitado}>
            Salvar e continuar
          </Button>
        ) : null}
        {etapa === 1 && podeEditar ? (
          <Button onClick={() => salvarEAvancar(2)} disabled={desabilitado}>
            Salvar e ir para fotos
          </Button>
        ) : null}
        {etapa === 2 ? (
          <Button onClick={() => setEtapa(3)} disabled={ocupado || !imovel}>
            Continuar para revisão
          </Button>
        ) : null}
        {etapa === ultima && podeEditar ? (
          <>
            <Button variant="outline" onClick={onSalvar} disabled={desabilitado}>
              Salvar rascunho
            </Button>
            <Button
              onClick={onEnviar}
              disabled={desabilitado || !aceite || (!ehProprietario && !aceiteProp)}
            >
              Enviar para análise
            </Button>
          </>
        ) : null}

        {imovel && (imovel.publicado || imovel.status === "ativo") && !emAnalise ? (
          <Button variant="ghost" onClick={onPausar} disabled={ocupado}>
            Pausar anúncio
          </Button>
        ) : null}
      </div>
    </div>
  );
}

const inputCls =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm disabled:opacity-60";

function Resumo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="font-medium">{valor}</dd>
    </div>
  );
}

function Campo({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block space-y-1 text-sm ${className ?? ""}`}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}
