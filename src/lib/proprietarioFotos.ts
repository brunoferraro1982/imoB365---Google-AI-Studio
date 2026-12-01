// Fotos do anúncio do proprietário PF (migração 20261231160000).
// Caminho no bucket PRIVADO proprietario-fotos (migração 20261231310000):
// proprietario/<auth.uid>/<imovel_id>/<uuid>.webp
// As policies do banco são a barreira real; aqui validamos a entrada antes de enviar.
import { z } from "zod";

export const BUCKET_FOTOS_PF = "proprietario-fotos";
/** Validade da URL assinada de foto PF (dono e exibição pública aprovada). */
export const TTL_URL_FOTO_PF_SEGUNDOS = 15 * 60;
/**
 * Validade da URL assinada nos feeds de portal e na API pública v1 (decisão do dono).
 * Portais baixam a foto depois de consultar o feed, então 15 min não basta.
 * Separada do TTL das páginas do site, que continua em TTL_URL_FOTO_PF_SEGUNDOS.
 */
export const TTL_FEED_SEGUNDOS = 7 * 24 * 60 * 60;

/** Bucket de um caminho de foto: anúncio PF fica no bucket privado; tenant no público. */
export function bucketDaFoto(path: string): string {
  return path.startsWith("proprietario/") ? BUCKET_FOTOS_PF : "imovel-fotos";
}

// Limite de fotos vem de proprietario_config.max_fotos (padrão 8), nunca constante fixa.
export const FOTO_MAX_BYTES = 5 * 1024 * 1024;
export const FOTO_TIPOS_ACEITOS = ["image/jpeg", "image/png", "image/webp"] as const;

const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CAMINHO_RE = new RegExp(`^proprietario/${UUID_RE}/${UUID_RE}/${UUID_RE}\\.webp$`);

export const arquivoFotoSchema = z.object({
  type: z.enum(FOTO_TIPOS_ACEITOS, {
    errorMap: () => ({ message: "Formato não aceito. Use JPEG, PNG ou WebP." }),
  }),
  size: z
    .number()
    .positive("Arquivo vazio")
    .max(FOTO_MAX_BYTES, "Foto maior que 5 MB. Reduza o tamanho e tente de novo."),
});

/** Mensagem de erro para o arquivo, ou null quando é aceito. */
export function validarArquivoFoto(file: File): string | null {
  const r = arquivoFotoSchema.safeParse({ type: file.type, size: file.size });
  return r.success ? null : (r.error.issues[0]?.message ?? "Arquivo inválido");
}

export function caminhoFoto(donoUid: string, imovelId: string, arquivoId: string): string {
  return `proprietario/${donoUid}/${imovelId}/${arquivoId}.webp`;
}

export const novaFotoSchema = z.object({
  imovel_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  storage_path: z.string().regex(CAMINHO_RE, "Caminho de foto inválido"),
  ordem: z.number().int().min(0),
  capa: z.boolean(),
});

export type NovaFoto = z.infer<typeof novaFotoSchema>;

/** Quantas fotos ainda faltam para enviar o anúncio para análise (0 quando já atingiu). */
export function fotosFaltando(total: number, minimo: number): number {
  return Math.max(0, minimo - total);
}
