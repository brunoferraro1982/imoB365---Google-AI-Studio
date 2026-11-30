import { createFileRoute } from "@tanstack/react-router";
import { ChatModule } from "@/components/chat/ChatModule";

// Guard de sessão fica em /conta (ContaLayout, client-side); sem beforeLoad aqui.
export const Route = createFileRoute("/conta/chat/$id")({
  component: Component,
});

function Component() {
  const { id } = Route.useParams();
  return <ChatModule role="interessado" basePath="/conta/chat" selectedId={id} />;
}
