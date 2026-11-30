import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { FotosAnuncioSection } from "@/components/proprietario/FotosAnuncioSection";
import { fotosFaltando } from "@/lib/proprietarioFotos";
import { buscarTermoVigente, useTermoVigente, type TermoVigente } from "@/lib/termosVigentes";
import { TermoTextoRolavel } from "@/components/termos/TermoTextoRolavel";
import { concluirCadastroProprietario } from "@/lib/proprietario.functions";
import { isValidCPF, maskCPF } from "@/lib/format";
import {
  FORM_VAZIO,
  TIPO_LABEL,
  TIPOS_IMOVEL_PROPRIETARIO,
  enviarParaAnalise,
  formParaPayload,
  pausarAnuncio,
  registrarAceiteImovel,
  salvarRascunhoAnuncio,
  situacaoAnuncio,
  type AnuncioForm,
} from "@/lib/proprietarioPublicacao";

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
};

type Condicoes = { pct_primeiro_aluguel: number; pct_admin_aluguel: number; pct_venda: number };

const SELECT_IMOVEL =
  "id,tenant_id,titulo,descricao,tipo,finalidade,preco,endereco_cep,endereco_logradouro,endereco_numero,endereco_complemento,endereco_bairro,endereco_cidade,endereco_uf,quartos,banheiros,vagas,area_util,area_total,condominio,iptu,status,publicado,moderacao_status,moderacao_motivo";

const paraForm = (i: Imovel): AnuncioForm => ({
  titulo: i.titulo ?? "",
  descricao: i.descricao ?? "",
  tipo: i.tipo,
  finalidade: i.finalidade,
  preco: String(i.preco ?? ""),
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
  condominio: i.condominio?.toString() ?? "",
  iptu: i.iptu?.toString() ?? "",
});

function ImovelProprietarioPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const novo = id === "novo";

  const [imovel, setImovel] = useState<Imovel | null>(null);
  const [form, setForm] = useState<AnuncioForm>(FORM_VAZIO);
  const [termoImovel, setTermoImovel] = useState<TermoVigente | null>(null);
  const [termoErro, setTermoErro] = useState<string | null>(null);
  const [condicoes, setCondicoes] = useState<Condicoes | null>(null);
  const [minFotos, setMinFotos] = useState(3);
  const [donoUid, setDonoUid] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [carregando, setCarregando] = useState(!novo);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  // CPF e aceite dos Termos do Proprietário só são pedidos no envio, para quem
  // ainda não é proprietário. Rascunho é livre.
  const concluirFn = useServerFn(concluirCadastroProprietario);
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
      supabase
        .from("proprietario_config")
        .select("pct_primeiro_aluguel,pct_admin_aluguel,pct_venda,min_fotos")
        .maybeSingle(),
    ]);
    setTermoImovel(termoRes.termo);
    setTermoErro(termoRes.termo ? null : (termoRes.erro ?? "Termos indisponíveis no momento."));
    if (cfg) {
      const { min_fotos, ...percentuais } = cfg;
      setCondicoes(percentuais as Condicoes);
      setMinFotos(min_fotos);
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

  const onSalvar = async () => {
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
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const onEnviar = async () => {
    if (!termoImovel) {
      toast.error("Termos do imóvel indisponíveis no momento. Tente mais tarde.");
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
      const totalFotos = await contarFotos(salvoId);
      const faltam = fotosFaltando(totalFotos, minFotos);
      if (faltam > 0) {
        toast.error(
          `Faltam ${faltam} foto(s) para enviar para análise. O mínimo é ${minFotos} foto(s).`,
        );
        if (novo) {
          navigate({ to: "/conta/imovel/$id", params: { id: salvoId }, replace: true });
        } else {
          await carregar();
        }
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
      await enviarParaAnalise(salvoId, versaoId);
      toast.success("Anúncio enviado para análise");
      setAceite(false);
      if (novo) {
        navigate({ to: "/conta/imovel/$id", params: { id: salvoId }, replace: true });
      } else {
        await carregar();
      }
    } catch (e) {
      toast.error((e as Error).message);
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
      toast.error((e as Error).message);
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
          <strong>Anúncio recusado.</strong> {imovel.moderacao_motivo}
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

      <section className="grid gap-4 rounded-xl border border-border bg-card p-6 md:grid-cols-2">
        <Campo label="Título do anúncio" className="md:col-span-2">
          <input
            className={inputCls}
            maxLength={120}
            value={form.titulo}
            disabled={desabilitado}
            onChange={(e) => set("titulo")(e.target.value)}
          />
        </Campo>
        <Campo label="Descrição" className="md:col-span-2">
          <textarea
            className={`${inputCls} min-h-28`}
            maxLength={5000}
            value={form.descricao}
            disabled={desabilitado}
            onChange={(e) => set("descricao")(e.target.value)}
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
          <input
            className={inputCls}
            inputMode="decimal"
            value={form.preco}
            disabled={desabilitado}
            onChange={(e) => set("preco")(e.target.value)}
          />
        </Campo>
        <Campo label="Condomínio (R$)">
          <input
            className={inputCls}
            inputMode="decimal"
            value={form.condominio}
            disabled={desabilitado}
            onChange={(e) => set("condominio")(e.target.value)}
          />
        </Campo>
        <Campo label="IPTU (R$)">
          <input
            className={inputCls}
            inputMode="decimal"
            value={form.iptu}
            disabled={desabilitado}
            onChange={(e) => set("iptu")(e.target.value)}
          />
        </Campo>

        <Campo label="CEP">
          <input
            className={inputCls}
            inputMode="numeric"
            placeholder="00000-000"
            value={form.cep}
            disabled={desabilitado}
            onChange={(e) => set("cep")(e.target.value)}
          />
        </Campo>
        <Campo label="UF">
          <input
            className={inputCls}
            maxLength={2}
            value={form.uf}
            disabled={desabilitado}
            onChange={(e) => set("uf")(e.target.value)}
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
      </section>

      {imovel && donoUid ? (
        <FotosAnuncioSection
          imovelId={imovel.id}
          tenantId={imovel.tenant_id}
          donoUid={donoUid}
          editavel={fotosEditaveis}
          minFotos={minFotos}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Salve o rascunho para adicionar fotos ao anúncio.
        </p>
      )}

      {podeEditar && !ehProprietario ? (
        <section className="space-y-4 rounded-xl border border-border bg-card p-6">
          <h2 className="font-semibold">Dados do proprietário</h2>
          <p className="text-sm text-muted-foreground">
            Para enviar o anúncio para análise, precisamos do seu CPF (usado no repasse, guardado de
            forma protegida e não exibido no anúncio) e do aceite dos Termos do Proprietário. Você
            pode salvar o rascunho sem eles.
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
        <section className="space-y-4 rounded-xl border border-border bg-card p-6">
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
              Li e aceito que a imob365 administre este imóvel nas condições acima e que o anúncio
              passe por análise antes de ser publicado.
            </span>
          </label>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {podeEditar ? (
          <>
            <Button variant="outline" onClick={onSalvar} disabled={desabilitado}>
              Salvar rascunho
            </Button>
            <Button onClick={onEnviar} disabled={desabilitado || !aceite}>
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
