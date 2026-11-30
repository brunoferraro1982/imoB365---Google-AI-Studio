// Configuração do captcha do cadastro (Cloudflare Turnstile). Ativado só quando
// VITE_TURNSTILE_SITE_KEY existe no build. Sem a variável, o formulário não exige token.
// O token é verificado pelo GoTrue (captchaToken no signUp), que precisa ter o
// captcha ligado no Auth (GOTRUE_SECURITY_CAPTCHA_*). Ver CLAUDE.md.

export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
export const turnstileHabilitado = Boolean(TURNSTILE_SITE_KEY);
