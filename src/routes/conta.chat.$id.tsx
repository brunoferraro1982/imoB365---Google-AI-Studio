import { createFileRoute, redirect } from "@tanstack/react-router";
import { ChatModule } from "@/components/chat/ChatModule";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/conta/chat/$id")({
  beforeLoad: async ({ location }) => {
    // Sessão vive no localStorage: no SSR não há usuário, então o redirect só vale no cliente
    // (mesmo padrão de conta.tsx). Sem isso, toda abertura direta caía no login.
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      throw redirect({ to: "/login", search: { redirect: location.href } as any });
    }
  },
  component: Component,
});

function Component() {
  const { id } = Route.useParams();
  return <ChatModule role="interessado" basePath="/conta/chat" selectedId={id} />;
}
