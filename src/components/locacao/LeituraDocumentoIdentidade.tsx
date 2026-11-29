import { useState, type ChangeEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { lerDocumentoIdentidade, type DocumentoOcrResultado } from "@/lib/documentoOcr.functions";

const MAX_BYTES = 5 * 1024 * 1024;
const TIPOS_ACEITOS = ["image/jpeg", "image/png", "image/webp"] as const;

/** Campos do formulário de parte que o OCR preenche (valores já normalizados). */
export type CamposOcrParte = Partial<{
  nome: string;
  documento: string;
  rg: string;
  rg_orgao: string;
  data_nascimento: string;
}>;

/** Converte o resultado do OCR para os campos do formulário de parte. Nulos não sobrescrevem. */
function mapearOcrParaParte(r: DocumentoOcrResultado): CamposOcrParte {
  const campos: CamposOcrParte = {};
  if (r.nome) campos.nome = r.nome;
  if (r.cpf) campos.documento = r.cpf;
  if (r.rg) campos.rg = r.rg;
  if (r.orgao_emissor) campos.rg_orgao = r.orgao_emissor;
  if (r.data_nascimento) campos.data_nascimento = r.data_nascimento;
  return campos;
}

function arquivoParaBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => {
      const resultado = String(leitor.result ?? "");
      const indice = resultado.indexOf(",");
      resolve(indice >= 0 ? resultado.slice(indice + 1) : "");
    };
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
    leitor.readAsDataURL(file);
  });
}

/**
 * Botão "Ler documento": envia a foto de CNH/RG ao servidor (Gemini) e PREENCHE
 * os campos para revisão. Nunca grava nada sozinho. Exige consentimento explícito
 * antes do envio, pois a imagem é processada por um provedor externo (LGPD).
 */
export function LeituraDocumentoIdentidade({
  onExtraidos,
}: {
  onExtraidos: (campos: CamposOcrParte) => void;
}) {
  const ler = useServerFn(lerDocumentoIdentidade);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [consentimento, setConsentimento] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [naoMapeados, setNaoMapeados] = useState<DocumentoOcrResultado | null>(null);

  function selecionarArquivo(e: ChangeEvent<HTMLInputElement>) {
    const escolhido = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!escolhido) {
      setArquivo(null);
      return;
    }
    if (!(TIPOS_ACEITOS as readonly string[]).includes(escolhido.type)) {
      toast.error("Envie uma foto em JPEG, PNG ou WebP.");
      setArquivo(null);
      return;
    }
    if (escolhido.size > MAX_BYTES) {
      toast.error("A foto deve ter no máximo 5 MB.");
      setArquivo(null);
      return;
    }
    setArquivo(escolhido);
  }

  async function executar() {
    if (!arquivo) {
      toast.error("Selecione a foto do documento.");
      return;
    }
    if (!consentimento) {
      toast.error("Autorize o envio da imagem para leitura automática.");
      return;
    }
    setLendo(true);
    try {
      const imagemBase64 = await arquivoParaBase64(arquivo);
      const r = await ler({
        data: {
          mimeType: arquivo.type as (typeof TIPOS_ACEITOS)[number],
          imagemBase64,
          consentimento: true,
        },
      });
      const campos = mapearOcrParaParte(r);
      onExtraidos(campos);
      setNaoMapeados(r);
      const preenchidos = Object.keys(campos).length;
      if (preenchidos === 0) {
        toast.warning("Não consegui ler campos nítidos. Tente outra foto ou preencha manualmente.");
      } else {
        toast.success(`${preenchidos} campo(s) preenchido(s). Revise antes de salvar.`);
      }
    } catch (err: unknown) {
      // Falha do OCR nunca quebra o formulário: o usuário segue preenchendo manualmente.
      toast.error(
        err instanceof Error
          ? err.message
          : "Não foi possível ler o documento. Preencha manualmente.",
      );
      setNaoMapeados(null);
    } finally {
      setLendo(false);
    }
  }

  const extras = [
    naoMapeados?.filiacao ? `Filiação: ${naoMapeados.filiacao}` : null,
    naoMapeados?.endereco ? `Endereço: ${naoMapeados.endereco}` : null,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-3 rounded-md border border-dashed p-3">
      <div>
        <h4 className="text-sm font-semibold">Ler documento (CNH ou RG)</h4>
        <p className="text-xs text-muted-foreground">
          Envie uma foto nítida do documento para preencher os campos automaticamente. Você revisa
          tudo antes de salvar.
        </p>
      </div>

      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={selecionarArquivo}
        disabled={lendo}
        className="block w-full text-xs file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs"
      />

      <div className="flex items-start gap-2">
        <Checkbox
          id="ocr-consentimento"
          checked={consentimento}
          onCheckedChange={(v) => setConsentimento(v === true)}
          disabled={lendo}
        />
        <Label htmlFor="ocr-consentimento" className="text-xs font-normal leading-snug">
          Autorizo o envio desta imagem para leitura automática. A imagem é processada pelo Google
          (provedor externo) apenas para esta leitura e não é armazenada pelo imoB365.
        </Label>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={executar}
        disabled={lendo || !arquivo || !consentimento}
      >
        {lendo ? "Lendo documento…" : "Ler documento"}
      </Button>

      {extras.length > 0 && (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Dados lidos sem campo automático:</p>
          {extras.map((linha) => (
            <p key={linha}>{linha}</p>
          ))}
        </div>
      )}
    </div>
  );
}
