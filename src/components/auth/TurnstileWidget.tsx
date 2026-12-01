import { useEffect, useRef } from "react";
import { TURNSTILE_SITE_KEY as SITE_KEY } from "@/lib/turnstile";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove?: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

function carregarScript(onLoad: () => void): void {
  if (window.turnstile) {
    onLoad();
    return;
  }
  let script = document.querySelector<HTMLScriptElement>("script[data-turnstile]");
  if (!script) {
    script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.dataset.turnstile = "1";
    document.head.appendChild(script);
  }
  script.addEventListener("load", onLoad);
}

export function TurnstileWidget({ onToken }: { onToken: (token: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!SITE_KEY || !ref.current) return;
    const el = ref.current;
    let widgetId: string | undefined;
    let cancelado = false;

    const renderizar = () => {
      if (cancelado || !window.turnstile) return;
      widgetId = window.turnstile.render(el, {
        sitekey: SITE_KEY,
        callback: (token: string) => onTokenRef.current(token),
        "expired-callback": () => onTokenRef.current(null),
        "error-callback": () => onTokenRef.current(null),
      });
    };

    carregarScript(renderizar);

    return () => {
      cancelado = true;
      if (widgetId && window.turnstile?.remove) window.turnstile.remove(widgetId);
    };
  }, []);

  if (!SITE_KEY) return null;
  return <div ref={ref} className="flex justify-center" />;
}
