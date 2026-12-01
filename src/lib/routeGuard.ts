/**
 * Route Guards para TanStack Router.
 * Usa beforeLoad para bloquear acesso não autorizado antes de renderizar.
 *
 * Uso na definição de rota:
 *   export const Route = createFileRoute("/app/financeiro")({
 *     beforeLoad: moduleGuard("financeiro"),
 *     component: FinanceiroPage,
 *   });
 */

import { redirect } from "@tanstack/react-router";
import { canAccessModule, can } from "@/lib/permissions";
import type { AppModule, AppAction } from "@/lib/permissions";
import type { AppRole } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

// Cache de roles por usuário com TTL de 5 minutos para evitar queries repetidas a cada navegação
let _rolesCache: { userId: string; roles: AppRole[]; at: number } | null = null;
const CACHE_TTL_MS = 5 * 60_000;

export function invalidateRolesCache() {
  _rolesCache = null;
}

/**
 * Carrega roles via sessão local (sem HTTP ao servidor Auth) + cache de DB.
 * getSession() lê do storage local — não faz request de rede, eliminando o travamento na navegação.
 */
async function getServerRoles(): Promise<AppRole[]> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) return [];

  const now = Date.now();
  if (
    _rolesCache &&
    _rolesCache.userId === session.user.id &&
    now - _rolesCache.at < CACHE_TTL_MS
  ) {
    return _rolesCache.roles;
  }

  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", session.user.id);
  // Falha de consulta não pode virar "sem roles" (que redireciona para o login e fica em cache).
  if (error) throw new Error(`Falha ao carregar permissões: ${error.message}`);
  const roles = (data ?? []).map((r) => r.role as AppRole);
  _rolesCache = { userId: session.user.id, roles, at: now };
  return roles;
}

/**
 * Limite para verificar roles durante a navegação. Se a consulta travar (sessão, rede ou
 * RLS), a navegação falha com erro em vez de ficar pendente e manter a tela anterior.
 * Não liberamos a rota no timeout: o acesso continua bloqueado até as roles serem lidas.
 */
const GUARD_TIMEOUT_MS = 8_000;

async function getRolesComTimeout(): Promise<AppRole[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("Tempo esgotado ao verificar permissões. Tente novamente.")),
      GUARD_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([getServerRoles(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Guard de módulo: bloqueia acesso se o usuário não tem nenhuma ação no módulo.
 * Redireciona para /app com query param forbidden=true.
 */
export function moduleGuard(module: AppModule) {
  return async () => {
    // No servidor (SSR de uma navegação direta/F5) a sessão vive só no localStorage do
    // navegador, inacessível aqui — checar roles nesse momento sempre daria "sem sessão"
    // e derrubaria usuários autenticados no /login. A validação real acontece no cliente.
    if (typeof window === "undefined") return;
    const roles = await getRolesComTimeout();
    if (roles.length === 0) throw redirect({ to: "/login" });
    if (!canAccessModule(roles, module)) {
      throw redirect({ to: "/app", search: { forbidden: "1" } });
    }
  };
}

/**
 * Pessoa física = conta sem tenant e sem papel profissional: cliente comum, ou
 * anunciante (tipo 'proprietario', linha em proprietarios_perfil ou imóvel de origem
 * 'proprietario' do próprio usuário). Só consulta o banco quando não há roles, então
 * corretores e admins (que sempre têm role) não pagam nenhuma consulta extra.
 */
async function ehPessoaFisica(userId: string): Promise<boolean> {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("tenant_id, tipo_usuario")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Falha ao carregar perfil: ${error.message}`);
  if (profile?.tenant_id) return false;
  if (profile?.tipo_usuario === "cliente" || profile?.tipo_usuario === "proprietario") {
    return true;
  }
  const [perfil, imovel] = await Promise.all([
    supabase.from("proprietarios_perfil").select("user_id").eq("user_id", userId).maybeSingle(),
    supabase
      .from("imoveis")
      .select("id")
      .eq("origem", "proprietario")
      .eq("proprietario_user_id", userId)
      .limit(1)
      .maybeSingle(),
  ]);
  return Boolean(perfil.data) || Boolean(imovel.data);
}

/**
 * Guard da área profissional (/app/*) e do admin (/admin/*). Aplicado no layout da
 * rota, então vale para todas as sub-rotas e roda ANTES de qualquer componente ou
 * consulta de dados interna:
 * - sem sessão: /login
 * - pessoa física (cliente ou anunciante sem tenant): /conta, sem renderizar nada de /app
 * - `exigeRole` informado e ausente nas roles: /app com forbidden=1
 *
 * Quem não é pessoa física e não tem roles (ex.: onboarding ainda não concluído) segue
 * o fluxo normal: o AppShell o encaminha para /onboarding.
 */
export function areaProfissionalGuard(opts: { exigeRole?: AppRole } = {}) {
  return async () => {
    if (typeof window === "undefined") return;
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) throw redirect({ to: "/login" });

    const roles = await getRolesComTimeout();
    if (roles.length === 0) {
      if (await ehPessoaFisica(session.user.id)) throw redirect({ to: "/conta" });
      return;
    }
    if (opts.exigeRole && !roles.includes(opts.exigeRole)) {
      throw redirect({ to: "/app", search: { forbidden: "1" } });
    }
  };
}

/**
 * Guard de ação específica: bloqueia se não tem a ação requerida.
 */
export function actionGuard(module: AppModule, action: AppAction) {
  return async () => {
    if (typeof window === "undefined") return;
    const roles = await getRolesComTimeout();
    if (roles.length === 0) throw redirect({ to: "/login" });
    if (!can(roles, module, action)) {
      throw redirect({ to: "/app", search: { forbidden: "1" } });
    }
  };
}

/**
 * Guard de role direta: exige pelo menos uma das roles listadas.
 */
export function roleGuard(...requiredRoles: AppRole[]) {
  return async () => {
    if (typeof window === "undefined") return;
    const roles = await getRolesComTimeout();
    if (roles.length === 0) throw redirect({ to: "/login" });
    const hasAccess = requiredRoles.some((r) => roles.includes(r));
    if (!hasAccess) {
      throw redirect({ to: "/app", search: { forbidden: "1" } });
    }
  };
}
