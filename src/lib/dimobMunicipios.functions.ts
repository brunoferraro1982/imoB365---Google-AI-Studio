import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { normalizarNomeMunicipio } from "@/lib/dimobMunicipios";

// Tabela oficial de municípios DIMOB (dimob_municipios). Leitura: qualquer usuário autenticado
// (cadastro do declarante). Carga: somente super_admin (checado aqui e pela RLS).

const ufSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, "UF deve ter 2 letras");

const LOTE_MAX = 1000;

/** Lê todas as linhas de uma consulta paginada (o PostgREST corta em 1000). */
async function paginar<T>(
  consulta: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let from = 0; ; from += LOTE_MAX) {
    const { data, error } = await consulta(from, from + LOTE_MAX - 1);
    if (error) throw new Error("Não foi possível consultar a tabela oficial de municípios DIMOB");
    linhas.push(...(data ?? []));
    if (!data || data.length < LOTE_MAX) break;
  }
  return linhas;
}

async function ehSuperAdmin(supabase: SupabaseClient<Database>, userId: string): Promise<boolean> {
  const { data } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  return data === true;
}

export const listarMunicipiosDimob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ uf: ufSchema }).parse(input))
  .handler(async ({ data, context }): Promise<{ nome: string; codigo: string }[]> => {
    const { supabase } = context;
    const linhas = await paginar((from, to) =>
      supabase
        .from("dimob_municipios")
        .select("nome,codigo")
        .eq("uf", data.uf)
        .order("nome")
        .range(from, to),
    );
    return linhas.map((l) => ({ nome: l.nome, codigo: l.codigo.trim() }));
  });

export const resumoDimobMunicipios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Record<string, number>> => {
    const { supabase, userId } = context;
    if (!(await ehSuperAdmin(supabase, userId))) throw new Error("Acesso negado");
    const linhas = await paginar((from, to) =>
      supabase.from("dimob_municipios").select("uf").order("uf").range(from, to),
    );
    const porUf: Record<string, number> = {};
    for (const l of linhas) porUf[l.uf.trim()] = (porUf[l.uf.trim()] ?? 0) + 1;
    return porUf;
  });

const importacaoSchema = z.object({
  uf: ufSchema,
  municipios: z
    .array(
      z.object({
        nome: z.string().trim().min(1).max(120),
        codigo: z.string().regex(/^\d{4}$/, "Código TOM deve ter 4 dígitos"),
      }),
    )
    .min(1)
    .max(LOTE_MAX),
});

/** Carga (upsert) de um arquivo de UF do Anexo A. Reimportar substitui pela chave (uf, nome). */
export const importarDimobMunicipios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => importacaoSchema.parse(input))
  .handler(async ({ data, context }): Promise<{ uf: string; gravados: number }> => {
    const { supabase, userId } = context;
    if (!(await ehSuperAdmin(supabase, userId))) throw new Error("Acesso negado");

    // Nome normalizado e sem repetição no lote (ON CONFLICT não aceita a mesma chave 2x).
    const porNome = new Map<string, { uf: string; nome: string; codigo: string }>();
    for (const m of data.municipios) {
      const nome = normalizarNomeMunicipio(m.nome);
      if (!nome || porNome.has(nome)) continue;
      porNome.set(nome, { uf: data.uf, nome, codigo: m.codigo });
    }
    const linhas = [...porNome.values()];

    const { data: gravadas, error } = await supabase
      .from("dimob_municipios")
      .upsert(linhas, { onConflict: "uf,nome" })
      .select("uf");
    if (error) throw new Error(`Falha ao gravar os municípios de ${data.uf}`);
    return { uf: data.uf, gravados: gravadas?.length ?? linhas.length };
  });
