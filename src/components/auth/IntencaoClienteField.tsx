import { INTENCAO_CLIENTE_OPCOES, type IntencaoCliente } from "@/lib/clienteIntencao";

// Escolha "O que você procura?" (comprar, alugar ou ambos). Usada no cadastro
// de cliente, na tela de escolha de perfil e no perfil. `value` null = não
// respondeu (aplicação trata como "ambos"). Nunca bloqueia o avanço.
export function IntencaoClienteField({
  value,
  onChange,
  disabled,
  name = "intencao-cliente",
}: {
  value: IntencaoCliente | null;
  onChange: (value: IntencaoCliente) => void;
  disabled?: boolean;
  name?: string;
}) {
  return (
    <div role="radiogroup" aria-label="O que você procura?" className="grid gap-2" id={name}>
      {INTENCAO_CLIENTE_OPCOES.map((opcao) => {
        const ativo = value === opcao.value;
        return (
          <button
            key={opcao.value}
            type="button"
            role="radio"
            aria-checked={ativo}
            disabled={disabled}
            onClick={() => onChange(opcao.value)}
            className={`flex flex-col items-start rounded-lg border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${
              ativo
                ? "border-primary bg-primary/5"
                : "border-border bg-background hover:border-primary/60"
            }`}
          >
            <span className="text-sm font-semibold">{opcao.label}</span>
            <span className="text-xs text-muted-foreground">{opcao.ajuda}</span>
          </button>
        );
      })}
    </div>
  );
}
