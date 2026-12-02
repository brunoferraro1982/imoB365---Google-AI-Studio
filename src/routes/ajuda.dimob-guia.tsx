import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, AlertTriangle, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader, SiteFooter } from "@/components/site-layout";

// Guia público da DIMOB (Declaração de Informações sobre Movimentação
// Imobiliária, IN RFB 1.115/2010) — mesmo padrão dos guias de Nota Fiscal,
// Canva e Facebook/Instagram. Linkado da Central de Ajuda (ajuda.index.tsx)
// e do topo da tela /app/locacao/dimob.
export const Route = createFileRoute("/ajuda/dimob-guia")({
  head: () => ({
    meta: [
      { title: "Como gerar a DIMOB (declaração de locação) — imob365" },
      {
        name: "description",
        content:
          "Guia completo, passo a passo, pra gerar o arquivo TXT da DIMOB no imob365, conferir a prévia e importar no programa oficial da Receita Federal, com solução de problemas.",
      },
    ],
  }),
  component: GuiaDimobPage,
});

function Secao({
  id,
  titulo,
  children,
}: {
  id: string;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-2xl border border-border bg-card p-6 shadow-sm md:p-8"
    >
      <h2 className="text-lg font-semibold md:text-xl">{titulo}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function Passo({
  numero,
  titulo,
  children,
}: {
  numero: number;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={`passo-${numero}`}
      className="scroll-mt-24 rounded-2xl border border-border bg-card p-6 shadow-sm md:p-8"
    >
      <div className="flex items-start gap-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
          {numero}
        </div>
        <div className="flex-1">
          <h3 className="text-lg font-semibold md:text-xl">{titulo}</h3>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

function ErroCard({
  id,
  titulo,
  children,
}: {
  id: string;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className="scroll-mt-24 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="flex-1">
          <p className="font-mono text-sm font-semibold text-foreground">{titulo}</p>
          <div className="mt-2 space-y-2 text-sm text-muted-foreground">{children}</div>
        </div>
      </div>
    </div>
  );
}

function GuiaDimobPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <section className="relative overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_color-mix(in_oklab,_var(--primary)_18%,_transparent),_transparent_60%)]" />
        <div className="mx-auto max-w-3xl px-6 py-16 text-center md:py-20">
          <Link
            to="/ajuda"
            className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Central de Ajuda
          </Link>
          <h1 className="text-3xl font-extrabold leading-[1.1] tracking-tight md:text-4xl">
            Como gerar a DIMOB (declaração de locação)
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground md:text-lg">
            Passo a passo pra gerar o arquivo da DIMOB no imob365, conferir a prévia e importar no
            programa oficial da Receita Federal.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-3xl space-y-5 px-6 pb-6">
        <Secao id="o-que-e" titulo="O que é a DIMOB">
          <p>
            A DIMOB é a declaração anual à Receita Federal de intermediação e locação de imóveis,
            prevista na IN RFB 1.115/2010.
          </p>
          <p>
            <strong>Quem declara:</strong> pessoa jurídica que intermedia compra, venda ou aluguel,
            faz sublocação ou administra imóveis.
          </p>
        </Secao>

        <Secao id="prazo" titulo="Prazo e ano-calendário">
          <p>
            <strong>Prazo:</strong> até o último dia útil de fevereiro do ano seguinte ao
            ano-calendário.
          </p>
          <p>
            <strong>Ano-calendário</strong> é o ano dos fatos. Por exemplo, em 2027 você declara o
            ano-calendário 2026. O imob365 sugere o ano anterior ao atual, mas você escolhe o ano na
            tela antes de gerar o arquivo.
          </p>
        </Secao>

        <Secao id="pre-requisitos" titulo="Antes de começar">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Cadastro do declarante:</strong> CNPJ, razão social, CPF do responsável (com
              dígito verificador válido), endereço completo com CEP e município com código TOM.
            </li>
            <li>
              <strong>CEP:</strong> ao informar o CEP, o endereço é preenchido automaticamente pela
              base oficial dos Correios.
            </li>
            <li>
              <strong>Código TOM:</strong> vem da tabela oficial de municípios (Anexo A do programa
              da Receita). A tabela é carregada pelo administrador do sistema.
            </li>
            <li>
              <strong>Imóveis:</strong> cada imóvel precisa de CEP válido de logradouro (CEP
              genérico é recusado) e do município cadastrado.
            </li>
          </ul>
        </Secao>

        <Secao id="rendimento" titulo="Rendimento do locador">
          <p>Na tela de geração, você escolhe qual valor entra como rendimento do locador:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Valor bruto recebido do inquilino (padrão):</strong> o valor do aluguel
              recebido do inquilino.
            </li>
            <li>
              <strong>Somente a comissão retida:</strong> apenas a comissão que a imobiliária retém.
            </li>
          </ul>
        </Secao>

        <Secao id="imovel-rural" titulo="Sítio, chácara e fazenda">
          <p>
            Sítio, chácara e fazenda entram como <strong>imóvel rural</strong> por padrão. Se for o
            caso, você pode escolher <strong>urbano</strong> na tela.
          </p>
        </Secao>

        <Secao id="retificadora" titulo="Declaração retificadora">
          <p>
            Uma retificadora só é aceita com o{" "}
            <strong>número do recibo da declaração original</strong>, que tem 12 dígitos. Sem o
            recibo, o programa rejeita o arquivo.
          </p>
        </Secao>

        <Secao id="locatario-sem-cpf" titulo="Locatário sem CPF/CNPJ">
          <p>
            Locatário não domiciliado no país pode ser declarado sem CPF/CNPJ. Nesse caso o programa
            oficial mostra um aviso, não um erro: "CPF do Locatário ausente por ser Não Domiciliado
            no País". A gravação é liberada com confirmação.
          </p>
        </Secao>

        <Secao id="acentos" titulo="Textos com acento">
          <p>
            O arquivo da DIMOB aceita só caracteres ASCII básicos. Por isso, textos com acento são
            convertidos automaticamente: por exemplo, BOQUEIRÃO vira BOQUEIRAO.
          </p>
        </Secao>

        <Secao id="intermediacao-venda" titulo="Intermediação de venda (R04)">
          <p>
            Entram na linha R04 os contratos de venda <strong>ativos ou encerrados</strong> com data
            de início no ano-calendário. Rascunhos, cancelados e rescindidos não entram. A prévia
            lista os contratos ignorados, com o motivo de cada um.
          </p>
        </Secao>
      </section>

      <section className="mx-auto max-w-3xl space-y-5 px-6 pb-16 pt-5">
        <h2 className="text-2xl font-bold tracking-tight">Passo a passo</h2>

        <Passo numero={1} titulo="Cadastre o declarante">
          <p>
            Em <strong>Imobiliário → DIMOB</strong>, preencha o cadastro do declarante (CNPJ, razão
            social, responsável, endereço e município). O arquivo não é gerado enquanto algum dado
            obrigatório estiver faltando.
          </p>
        </Passo>

        <Passo numero={2} titulo="Cadastre locações e vendas">
          <p>
            Confirme que as locações e as vendas do ano-calendário estão cadastradas, com CEP válido
            nos imóveis. Vendas entram pela intermediação (R04) só se o contrato estiver ativo ou
            encerrado.
          </p>
        </Passo>

        <Passo numero={3} titulo="Gere a prévia e confira os totais">
          <p>
            Escolha o ano-calendário, o modo de rendimento do locador e a natureza dos imóveis
            rurais, se houver. Gere a prévia e confira os totais e a lista de contratos ignorados
            antes de seguir.
          </p>
        </Passo>

        <Passo numero={4} titulo="Baixe o arquivo TXT">
          <p>
            Gere e baixe o arquivo TXT da DIMOB. Esse é o arquivo que será importado no programa
            oficial.
          </p>
        </Passo>

        <Passo numero={5} titulo="Importe no programa oficial DIMOB">
          <p>
            Abra o programa oficial <strong>DIMOB (PGD 2.9, Windows)</strong> e importe o arquivo
            TXT baixado.
          </p>
        </Passo>

        <Passo numero={6} titulo="Marque a declaração de veracidade">
          <p>
            Na ficha <strong>Dados Iniciais</strong> do programa oficial, marque a caixa de{" "}
            <strong>DECLARAÇÃO DE VERACIDADE</strong>. Essa informação não vem no arquivo, então
            precisa ser marcada manualmente.
          </p>
        </Passo>

        <Passo numero={7} titulo="Rode Verificar Pendências">
          <p>
            Ainda no programa oficial, execute <strong>Verificar Pendências</strong>. Corrija o que
            aparecer antes de gravar.
          </p>
        </Passo>

        <Passo numero={8} titulo="Grave e transmita pelo Receitanet">
          <p>
            Grave a declaração e transmita pelo <strong>Receitanet</strong>. A transmissão é feita
            pelo responsável, com certificado digital, <strong>fora do imob365</strong>.
          </p>
        </Passo>
      </section>

      <section className="mx-auto max-w-3xl px-6 pb-16">
        <h2 className="mb-2 text-2xl font-bold tracking-tight">Solução de problemas</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Os erros abaixo são os mais comuns. Cada um traz a causa provável e a ação recomendada.
        </p>
        <div className="space-y-4">
          <ErroCard id="erro-r01-municipio" titulo="R01 Código do Município inválido">
            <p>
              <strong>Causa:</strong> o código TOM informado não existe na tabela oficial de
              municípios (Anexo A do programa da Receita).
            </p>
            <p>
              <strong>Ação:</strong> confira o município do declarante e dos imóveis. O código deve
              ser o da tabela TOM (Anexo A).
            </p>
          </ErroCard>

          <ErroCard id="erro-cep-faixa" titulo="CEP não corresponde a faixa destinada ao município">
            <p>
              <strong>Causa:</strong> o CEP pertence a outro município, ou é um CEP genérico, que
              não é aceito para logradouro.
            </p>
            <p>
              <strong>Ação:</strong> corrija o CEP do imóvel ou do declarante para o CEP de
              logradouro correto do município cadastrado.
            </p>
          </ErroCard>

          <ErroCard id="erro-ascii" titulo="Caracteres fora do ASCII básico">
            <p>
              <strong>Causa:</strong> algum campo de texto tem um símbolo que não tem equivalente no
              ASCII básico.
            </p>
            <p>
              <strong>Ação:</strong> retire ou substitua o símbolo por um caractere simples. Letras
              acentuadas não precisam de ajuste, o imob365 converte automaticamente.
            </p>
          </ErroCard>

          <ErroCard id="erro-recibo" titulo="R01 Número do Recibo inválido">
            <p>
              <strong>Causa:</strong> a declaração está marcada como retificadora, mas o número do
              recibo da declaração original está ausente ou não tem 12 dígitos.
            </p>
            <p>
              <strong>Ação:</strong> informe o recibo completo de 12 dígitos da declaração original.
              Sem ele, o programa rejeita o arquivo.
            </p>
          </ErroCard>

          <ErroCard id="erro-veracidade" titulo='"Existe pendência" com veracidade não marcada'>
            <p>
              <strong>Causa:</strong> a caixa DECLARAÇÃO DE VERACIDADE, na ficha Dados Iniciais, não
              foi marcada. Ela não vem no arquivo TXT.
            </p>
            <p>
              <strong>Ação:</strong> marque a caixa no programa oficial e rode Verificar Pendências
              de novo.
            </p>
          </ErroCard>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-6 pb-20">
        <div className="overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/15 via-card to-card p-10 text-center md:p-16">
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">
            Ainda travou em algum passo?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            Fale com o suporte imob365 — respondemos todos os dias.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="mailto:contato@imob365.com.br">
              <Button size="lg">
                <MessageSquare className="mr-2 h-4 w-4" /> Falar com o suporte
              </Button>
            </a>
            <a href="https://www.gov.br/receitafederal" target="_blank" rel="noreferrer">
              <Button size="lg" variant="outline">
                <ExternalLink className="mr-2 h-4 w-4" /> Site da Receita Federal
              </Button>
            </a>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
