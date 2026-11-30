import { createFileRoute } from "@tanstack/react-router";
import { ChatModule } from "@/components/chat/ChatModule";

// Sessão é validada no beforeLoad de /conta (pai, só no cliente); sem guard próprio aqui.
export const Route = createFileRoute("/conta/chat/")({
  component: () => <ChatModule role="interessado" basePath="/conta/chat" />,
});
