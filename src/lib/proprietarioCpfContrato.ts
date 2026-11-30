// CPF do proprietário na contratação (decisão do dono, 2026-11).
//
// O CPF do proprietário PF NÃO fica guardado em claro em `proprietarios_perfil`
// (só o hash, que não serve para gerar documento). Contratos administrados, a DIMOB
// e a NFS-e precisam do CPF da parte, então ele é pedido na contratação e gravado em
// `contrato_partes.documento`. Este módulo concentra as regras puras (sem I/O) para
// que o formulário, a criação e o gate de ativação usem exatamente a mesma decisão.

import { isValidCPF } from "@/lib/format";

// Papel que representa o proprietário em cada tipo de contrato. Tipos sem contraparte
// clara de proprietário (parceria, prestação de serviço, outro) não entram aqui.
export const PAPEL_PROPRIETARIO_POR_TIPO: Partial<Record<string, "vendedor" | "locador">> = {
  venda: "vendedor",
  permuta: "vendedor",
  exclusividade: "vendedor",
  captacao: "vendedor",
  locacao: "locador",
  administracao: "locador",
};

export function papelProprietarioDoTipo(tipo: string): "vendedor" | "locador" | null {
  return PAPEL_PROPRIETARIO_POR_TIPO[tipo] ?? null;
}

// Mensagem de erro para um CPF de proprietário, ou null quando o CPF é válido.
// Só aceita CPF com 11 dígitos e dígitos verificadores corretos (sem CNPJ: o proprietário
// do perfil é pessoa física).
export function erroCpfProprietario(documento: string | null | undefined): string | null {
  const digits = (documento ?? "").replace(/\D/g, "");
  if (digits.length === 0) {
    return "Informe o CPF do proprietário para contratar este imóvel.";
  }
  if (!isValidCPF(digits)) {
    return "CPF do proprietário inválido — confira os dígitos.";
  }
  return null;
}

// Quando a regra se aplica: o contrato tem papel de proprietário no tipo e o imóvel
// está vinculado a um proprietário cadastrado (`imoveis.proprietario_user_id`).
export function exigeCpfProprietario(params: {
  tipo: string;
  imovelTemProprietario: boolean;
}): boolean {
  return params.imovelTemProprietario && papelProprietarioDoTipo(params.tipo) !== null;
}

// Gate de ativação: todas as partes com o papel de proprietário precisam de CPF válido.
// Retorna a primeira mensagem de erro, ou null quando está tudo certo (ou não se aplica).
export function validarCpfProprietarioNasPartes(params: {
  tipo: string;
  imovelTemProprietario: boolean;
  partes: { papel: string; documento: string | null }[];
}): string | null {
  if (!exigeCpfProprietario(params)) return null;
  const papel = papelProprietarioDoTipo(params.tipo);
  for (const parte of params.partes) {
    if (parte.papel !== papel) continue;
    const erro = erroCpfProprietario(parte.documento);
    if (erro) return erro;
  }
  return null;
}
