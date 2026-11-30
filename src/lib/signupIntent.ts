// Propaga a intenção "quero virar profissional" através do roundtrip de
// login social (signInWithOAuth sai do domínio e volta sem preservar
// nenhum estado React) — gravado em /signup antes do redirect, lido uma
// única vez em /auth/callback pra decidir entre completar o onboarding
// profissional (corretor/imobiliária) ou o cadastro simples de cliente.
// Nome do item no localStorage (não é segredo — só o rótulo da entrada;
// renomeado de "KEY" pra evitar falso positivo da regra generic-api-key do
// Gitleaks no CI, que dispara em variáveis chamadas "key").
const STORAGE_ITEM_NAME = "imob365_signup_intent";

export function markProfessionalSignupIntent() {
  try {
    localStorage.setItem(STORAGE_ITEM_NAME, "profissional");
  } catch {
    // localStorage indisponível (modo privado restrito, etc.) — sem
    // marcador, o callback trata como cliente por padrão, o caminho
    // mais seguro (nunca cria tenant sem essa confirmação explícita).
  }
}

/** Lê e limpa o marcador — uso único, não deve sobreviver a um segundo login. */
export function consumeProfessionalSignupIntent(): boolean {
  try {
    const value = localStorage.getItem(STORAGE_ITEM_NAME);
    localStorage.removeItem(STORAGE_ITEM_NAME);
    return value === "profissional";
  } catch {
    return false;
  }
}

// Intenção "quero anunciar meu imóvel" (proprietário PF). O cadastro sem
// sessão espera a confirmação de e-mail, e o link volta por /auth/callback sem
// estado React. Gravado só quando o e-mail precisa de confirmação; lido uma
// única vez no callback.
const PROPRIETARIO_STORAGE_ITEM_NAME = "imob365_signup_intent_proprietario";

export function markProprietarioSignupIntent() {
  try {
    localStorage.setItem(PROPRIETARIO_STORAGE_ITEM_NAME, "1");
  } catch {
    // Sem marcador, o callback cria cliente e o usuário conclui depois pelo
    // CTA "Anunciar Imóvel" (que leva a /conta/concluir-proprietario).
  }
}

/** Lê e limpa o marcador de proprietário — uso único. */
export function consumeProprietarioSignupIntent(): boolean {
  try {
    const value = localStorage.getItem(PROPRIETARIO_STORAGE_ITEM_NAME);
    localStorage.removeItem(PROPRIETARIO_STORAGE_ITEM_NAME);
    return value === "1";
  } catch {
    return false;
  }
}
