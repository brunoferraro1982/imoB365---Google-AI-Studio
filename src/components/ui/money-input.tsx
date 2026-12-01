import { useLayoutEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { formatarMoedaDigitada } from "@/lib/moeda";

type MoneyInputProps = {
  /** Texto já formatado (ex.: "1.250.000,00") ou vazio. */
  value: string;
  onChange: (texto: string) => void;
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "type">;

// Campo monetário em reais com máscara brasileira enquanto digita.
// O valor do formulário continua textual; a conversão para número é feita
// ao salvar (parseNumeroDigitado). Não usar para área ou quantidade.
export function MoneyInput({ value, onChange, ...props }: MoneyInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const caretPendente = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && caretPendente.current !== null && document.activeElement === el) {
      el.setSelectionRange(caretPendente.current, caretPendente.current);
    }
    caretPendente.current = null;
  }, [value]);

  return (
    <Input
      {...props}
      ref={ref}
      type="text"
      inputMode="decimal"
      value={value}
      onChange={(e) => {
        const { texto, caret } = formatarMoedaDigitada(
          e.target.value,
          e.target.selectionStart ?? e.target.value.length,
        );
        caretPendente.current = caret;
        onChange(texto);
      }}
    />
  );
}
