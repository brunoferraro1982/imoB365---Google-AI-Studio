import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DIMOB_TEXTO_CONFERENCIA } from "@/lib/dimobLeiaute";

type Passo = {
  id: string;
  titulo: string;
  paragrafos: string[];
  destaque?: { tipo: "atencao" | "aviso"; texto: string };
  rotuloFeito: string;
};

function montarPassos(ano: number): Passo[] {
  const nomeArquivo = `DIMOB_${ano}.txt`;
  return [
    {
      id: "baixar",
      titulo: "Baixe o arquivo",
      paragrafos: [
        `Você já baixou o arquivo ${nomeArquivo}. Guarde-o em uma pasta fácil de encontrar no computador onde você vai usar o programa da Receita.`,
      ],
      rotuloFeito: "Arquivo baixado",
    },
    {
      id: "abrir",
      titulo: "Abra o programa PGD DIMOB",
      paragrafos: [
        "No seu computador com Windows, abra o PGD DIMOB, que é o programa oficial da Receita Federal para preparar a declaração.",
        "Se ainda não tiver o programa instalado, baixe-o no site da Receita Federal antes de continuar.",
      ],
      rotuloFeito: "Programa aberto",
    },
    {
      id: "importar",
      titulo: "Importe o arquivo",
      paragrafos: [
        "No programa, clique em Arquivo > Importar.",
        `Escolha o arquivo ${nomeArquivo} que você baixou. O nome da opção pode mudar conforme a versão do programa; procure por algo parecido com "Importar".`,
      ],
      rotuloFeito: "Arquivo importado",
    },
    {
      id: "veracidade",
      titulo: "Marque a declaração de veracidade",
      paragrafos: [
        'Abra a ficha "Dados Iniciais" (R01) e marque a caixa de DECLARAÇÃO DE VERACIDADE.',
        "Essa caixa não vem no arquivo que você importou. Por isso, ela precisa ser marcada à mão, no próprio programa.",
        "Ao marcá-la, você confirma que as informações da declaração são verdadeiras.",
      ],
      destaque: {
        tipo: "atencao",
        texto: "Sem marcar essa caixa, a declaração não pode ser gravada.",
      },
      rotuloFeito: "Caixa de veracidade marcada",
    },
    {
      id: "pendencias",
      titulo: "Verifique as pendências",
      paragrafos: [
        'No programa, clique em "Verificar Pendências" e confira se não aparece nenhum erro.',
        'Se aparecer o aviso "CPF do Locatário ausente por ser Não Domiciliado no País", ele não impede a gravação. Ele aparece quando o locatário é estrangeiro sem residência no Brasil e, por isso, não tem CPF. Você pode gravar a declaração mesmo assim.',
        "Se houver erros, corrija-os. Quando o problema estiver nos dados, ajuste-os aqui no imob365, gere o arquivo de novo e importe outra vez.",
      ],
      rotuloFeito: "Pendências verificadas",
    },
    {
      id: "gravar",
      titulo: "Grave e transmita pela Receitanet",
      paragrafos: [
        "Grave a declaração no programa.",
        "A transmissão é feita por você, pela Receitanet, fora deste sistema. O imob365 não transmite a declaração à Receita.",
        "Depois de transmitir, guarde o recibo de entrega.",
      ],
      rotuloFeito: "Declaração gravada e transmitida",
    },
  ];
}

type Props = { ano: number };

export function DimobAssistenteImportacao({ ano }: Props) {
  const passos = montarPassos(ano);
  const [atual, setAtual] = useState(0);
  const [feitos, setFeitos] = useState<boolean[]>(() => passos.map(() => false));
  const [concluido, setConcluido] = useState(false);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const primeiraRenderizacao = useRef(true);

  // Move o foco para o título do passo ao trocar de passo (não na primeira renderização).
  useEffect(() => {
    if (primeiraRenderizacao.current) {
      primeiraRenderizacao.current = false;
      return;
    }
    tituloRef.current?.focus();
  }, [atual, concluido]);

  const passo = passos[atual];
  const ultimo = atual === passos.length - 1;
  const feitoAtual = feitos[atual];

  function alternarFeito(indice: number, valor: boolean) {
    setFeitos((prev) => prev.map((f, i) => (i === indice ? valor : f)));
  }

  function proximo() {
    if (!feitoAtual) return;
    if (ultimo) {
      setConcluido(true);
      return;
    }
    setAtual((a) => a + 1);
  }

  function voltar() {
    if (concluido) {
      setConcluido(false);
      return;
    }
    setAtual((a) => Math.max(0, a - 1));
  }

  function recomecar() {
    setFeitos(passos.map(() => false));
    setAtual(0);
    setConcluido(false);
  }

  const idTitulo = (id: string) => `dimob-passo-${id}-titulo`;
  const idCheck = (id: string) => `dimob-passo-${id}-feito`;

  return (
    <section
      aria-labelledby="dimob-assistente-titulo"
      className="space-y-4 rounded-lg border p-4 min-w-0"
    >
      <div className="space-y-2">
        <h2 id="dimob-assistente-titulo" className="font-medium">
          4. Importar e conferir no programa da Receita
        </h2>
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          {DIMOB_TEXTO_CONFERENCIA}
        </p>
        <p className="text-sm text-muted-foreground">
          Siga os passos abaixo. Marque cada passo como feito para liberar o próximo. Seu progresso
          fica só nesta tela: se você sair da página, ele recomeça.
        </p>
      </div>

      <ol className="flex flex-wrap gap-2 text-xs" aria-label="Progresso dos passos">
        {passos.map((p, i) => {
          const estado = feitos[i] ? "feito" : i === atual && !concluido ? "atual" : "pendente";
          return (
            <li
              key={p.id}
              aria-current={i === atual && !concluido ? "step" : undefined}
              className={
                "flex items-center gap-1 rounded-full border px-2 py-1 " +
                (estado === "feito"
                  ? "border-emerald-500 text-emerald-700 dark:text-emerald-300"
                  : estado === "atual"
                    ? "border-primary font-medium text-foreground"
                    : "text-muted-foreground")
              }
            >
              {feitos[i] && <Check className="h-3 w-3" aria-hidden="true" />}
              <span>
                {i + 1}. {p.titulo}
                {feitos[i] ? " (feito)" : ""}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="text-sm font-medium" aria-live="polite">
        {concluido
          ? `Todos os ${passos.length} passos foram marcados.`
          : `Passo ${atual + 1} de ${passos.length}`}
      </p>

      {concluido ? (
        <div className="space-y-3 rounded-md border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100">
          <p>
            Pronto. Se a transmissão já foi feita pela Receitanet, guarde o recibo. Se ainda não
            foi, volte ao programa da Receita para concluir.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={voltar}>
              Voltar ao último passo
            </Button>
            <Button variant="ghost" onClick={recomecar}>
              Recomeçar os passos
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 min-w-0">
          <h3
            id={idTitulo(passo.id)}
            ref={tituloRef}
            tabIndex={-1}
            className="text-base font-semibold outline-none break-words"
          >
            {passo.titulo}
          </h3>

          {passo.paragrafos.map((texto, i) => (
            <p key={i} className="text-sm break-words">
              {texto}
            </p>
          ))}

          {passo.destaque && (
            <p
              className={
                "rounded-md border p-3 text-sm break-words " +
                (passo.destaque.tipo === "atencao"
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
                  : "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100")
              }
            >
              {passo.destaque.texto}
            </p>
          )}

          <div className="flex items-center gap-2">
            <Checkbox
              id={idCheck(passo.id)}
              checked={feitoAtual}
              onCheckedChange={(v) => alternarFeito(atual, v === true)}
            />
            <label htmlFor={idCheck(passo.id)} className="cursor-pointer text-sm">
              {passo.rotuloFeito}
            </label>
          </div>
        </div>
      )}

      {!concluido && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={voltar} disabled={atual === 0}>
            Voltar
          </Button>
          <Button onClick={proximo} disabled={!feitoAtual}>
            {ultimo ? "Concluir" : "Próximo passo"}
          </Button>
          {!feitoAtual && (
            <span className="text-xs text-muted-foreground">
              Marque o passo como feito para continuar.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
