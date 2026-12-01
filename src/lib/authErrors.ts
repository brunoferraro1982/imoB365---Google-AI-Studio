// Tradução pt-BR dos erros do Supabase Auth (GoTrue) mostrados ao usuário.
// Antes, login/cadastro exibiam error.message cru ("Invalid login credentials"),
// sem orientar o próximo passo — o caso típico é uma conta criada só com Google
// (sem senha) tentando entrar por e-mail/senha.

type AuthErrorLike = { code?: string; message?: string; status?: number } | null | undefined;

/**
 * Mensagem do login por e-mail e senha.
 *
 * `invalid_credentials` é devolvido igual para "senha errada", "e-mail inexistente"
 * e "conta sem senha (criada por Google/Facebook/LinkedIn)". Não dá para distinguir
 * sem revelar se a conta existe, então a mensagem cita as duas saídas possíveis
 * sem afirmar qual é o caso.
 */
export function mensagemErroLogin(error: AuthErrorLike): string {
  switch (error?.code) {
    case "invalid_credentials":
      return 'E-mail ou senha não conferem. Se você criou sua conta com Google, Facebook ou LinkedIn, entre pelo botão da rede social. Se ainda não definiu uma senha, use "Esqueci minha senha".';
    case "email_not_confirmed":
      return "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada e a pasta de spam.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
    case "too_many_requests":
      return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
    default:
      return traduzirFallback(error);
  }
}

/**
 * Mensagem do cadastro por e-mail e senha (erros devolvidos pelo signUp).
 * Conta já existente NÃO volta como erro (o GoTrue responde sucesso com
 * `identities` vazio para não revelar o cadastro); ver `contaJaExisteNoCadastro`.
 */
export function mensagemErroCadastro(error: AuthErrorLike): string {
  switch (error?.code) {
    case "user_already_exists":
    case "email_exists":
      return mensagemContaJaExiste();
    case "weak_password":
      return "Senha fraca. Use pelo menos 8 caracteres.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
    case "too_many_requests":
      return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
    default:
      return traduzirFallback(error);
  }
}

/**
 * O signUp devolve sucesso com `identities: []` quando o e-mail já tem conta
 * confirmada (proteção do GoTrue contra enumeração). Nesse caso nenhum e-mail
 * novo foi enviado e a conta existente continua sendo a única.
 */
export function contaJaExisteNoCadastro(
  data: { user?: { identities?: unknown[] | null } | null } | null | undefined,
): boolean {
  const identities = data?.user?.identities;
  return Array.isArray(identities) && identities.length === 0;
}

/**
 * Texto GENÉRICO de cadastro com e-mail possivelmente já existente. Não confirma
 * que a conta existe (evita enumeração de contas pela tela de cadastro).
 */
export function mensagemContaJaExiste(): string {
  return "Se este e-mail já tiver uma conta, entre com sua senha ou pelo botão de uma rede social, ou use Esqueci minha senha.";
}

/** Erros do vínculo de identidade (linkIdentity) feito por usuário já logado. */
export function mensagemErroVinculo(error: AuthErrorLike): string {
  switch (error?.code) {
    case "identity_already_exists":
      return "Esta conta Google já está vinculada a outro usuário do imob365.";
    case "manual_linking_disabled":
      return "Vincular contas não está disponível no momento. Tente novamente mais tarde.";
    default:
      return traduzirFallback(error);
  }
}

function traduzirFallback(error: AuthErrorLike): string {
  // Erros de rede/servidor sem código conhecido: a mensagem original é o único
  // dado disponível para diagnóstico, então é preservada.
  if (error?.message) return error.message;
  return "Não foi possível concluir a operação. Tente novamente.";
}
