// Cifragem das credenciais de provedores de crédito (server-only).
//
// Mesmo algoritmo do Asaas (AES-256-GCM, chave derivada por HMAC do segredo
// do servidor), mas com rótulo próprio: a chave de um provedor de crédito
// não pode ser decifrada com a chave derivada para outra integração.
// Sem o segredo do servidor, falha alto em vez de cifrar fraco.

export type ChaveCifrada = { v: 1; iv: string; ct: string };

const ROTULO = "imob365:credito:api-key:v1";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesParaBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ParaBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function chaveAes(usos: KeyUsage[]): Promise<CryptoKey> {
  const segredo = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!segredo) throw new Error("Configuração do servidor incompleta.");
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    textEncoder.encode(segredo),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const raw = await crypto.subtle.sign("HMAC", hmacKey, textEncoder.encode(ROTULO));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usos);
}

export async function cifrarSegredoCredito(texto: string): Promise<ChaveCifrada> {
  const key = await chaveAes(["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, textEncoder.encode(texto));
  return { v: 1, iv: bytesParaBase64(iv), ct: bytesParaBase64(new Uint8Array(ct)) };
}

export async function decifrarSegredoCredito(cifrada: ChaveCifrada): Promise<string> {
  if (cifrada?.v !== 1 || typeof cifrada.iv !== "string" || typeof cifrada.ct !== "string") {
    throw new Error("Formato de chave inválido");
  }
  const key = await chaveAes(["decrypt"]);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ParaBytes(cifrada.iv) as BufferSource },
    key,
    base64ParaBytes(cifrada.ct) as BufferSource,
  );
  return textDecoder.decode(pt);
}
