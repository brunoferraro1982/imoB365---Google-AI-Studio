import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importarDimobMunicipios, resumoDimobMunicipios } from "@/lib/dimobMunicipios.functions";
import { parsearAnexoTomHtml, ufDoNomeArquivo } from "@/lib/dimobMunicipios";

export const Route = createFileRoute("/admin/dimob-municipios")({
  component: AdminDimobMunicipiosPage,
});

// Carga da tabela oficial de municípios da DIMOB (Anexo A da Receita, código TOM).
// Os .htm são lidos e interpretados no navegador (parser puro, dimobMunicipios.ts) e só as
// linhas (uf, nome, código) vão ao servidor. Escrita restrita a super_admin.

const TAMANHO_LOTE = 1000;

type LinhaResultado = {
  arquivo: string;
  uf: string | null;
  lidos: number;
  ignorados: number;
  duplicados: number;
  gravados: number | null;
  erro: string | null;
};

const DIMOB_UFS_ESPERADAS = 27;

function AdminDimobMunicipiosPage() {
  const fnResumo = useServerFn(resumoDimobMunicipios);
  const fnImportar = useServerFn(importarDimobMunicipios);

  const [resumo, setResumo] = useState<Record<string, number> | null>(null);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [importando, setImportando] = useState(false);
  const [resultados, setResultados] = useState<LinhaResultado[]>([]);

  async function carregarResumo() {
    try {
      setResumo(await fnResumo());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível carregar o resumo");
    }
  }

  useEffect(() => {
    void carregarResumo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function importar() {
    if (arquivos.length === 0) return;
    setImportando(true);
    setResultados([]);
    const linhas: LinhaResultado[] = [];
    for (const arq of arquivos) {
      const uf = ufDoNomeArquivo(arq.name);
      if (!uf) {
        linhas.push({
          arquivo: arq.name,
          uf: null,
          lidos: 0,
          ignorados: 0,
          duplicados: 0,
          gravados: null,
          erro: "Nome deve ser a sigla da UF, ex.: SP.htm",
        });
        continue;
      }
      try {
        const html = await arq.text();
        const { municipios, ignoradas, duplicados } = parsearAnexoTomHtml(html, uf);
        if (municipios.length === 0) {
          throw new Error("nenhum município encontrado no arquivo (formato inesperado)");
        }
        // Lotes de até 1000 linhas por chamada ao servidor.
        let gravados = 0;
        for (let i = 0; i < municipios.length; i += TAMANHO_LOTE) {
          const lote = municipios.slice(i, i + TAMANHO_LOTE);
          const r = await fnImportar({
            data: {
              uf,
              municipios: lote.map((m) => ({ nome: m.nome, codigo: m.codigo })),
            },
          });
          gravados += r.gravados;
        }
        linhas.push({
          arquivo: arq.name,
          uf,
          lidos: municipios.length,
          ignorados: ignoradas,
          duplicados: duplicados.length,
          gravados,
          erro: null,
        });
      } catch (e) {
        linhas.push({
          arquivo: arq.name,
          uf,
          lidos: 0,
          ignorados: 0,
          duplicados: 0,
          gravados: null,
          erro: e instanceof Error ? e.message : "falha desconhecida",
        });
      }
      setResultados([...linhas]);
    }
    setImportando(false);
    setArquivos([]);
    toast.success("Importação concluída");
    void carregarResumo();
  }

  const ufsCarregadas = resumo ? Object.keys(resumo).length : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Municípios DIMOB (código TOM)</h1>
        <p className="text-sm text-muted-foreground">
          Tabela oficial da Receita (Anexo A) usada para o código TOM do declarante e dos imóveis.
          Envie os arquivos .htm da pasta de anexos, um por UF (ex.: SP.htm, RJ.htm). Reimportar
          substitui os registros existentes.
        </p>
      </header>

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-medium">Situação atual</h2>
        {resumo === null ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : (
          <>
            <p className="text-sm">
              {ufsCarregadas} de {DIMOB_UFS_ESPERADAS} UFs carregadas,{" "}
              {Object.values(resumo).reduce((s, n) => s + n, 0)} municípios no total.
            </p>
            {ufsCarregadas > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {Object.entries(resumo)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([uf, n]) => (
                    <span key={uf} className="rounded border px-2 py-1">
                      {uf}: {n}
                    </span>
                  ))}
              </div>
            )}
          </>
        )}
      </section>

      <section className="space-y-3 rounded-lg border p-4">
        <h2 className="font-medium">Importar arquivos do Anexo A</h2>
        <input
          type="file"
          multiple
          accept=".htm,.html"
          disabled={importando}
          onChange={(e) => setArquivos(Array.from(e.target.files ?? []))}
          className="text-sm"
        />
        {arquivos.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {arquivos.length} arquivo(s) selecionado(s): {arquivos.map((a) => a.name).join(", ")}
          </p>
        )}
        <Button onClick={importar} disabled={importando || arquivos.length === 0}>
          {importando ? "Importando…" : "Importar"}
        </Button>

        {resultados.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1">Arquivo</th>
                  <th className="py-1">UF</th>
                  <th className="py-1 text-right">Lidos</th>
                  <th className="py-1 text-right">Descartados</th>
                  <th className="py-1 text-right">Repetidos</th>
                  <th className="py-1 text-right">Gravados</th>
                  <th className="py-1">Situação</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((r, i) => (
                  <tr key={i} className="border-t">
                    <td className="py-1">{r.arquivo}</td>
                    <td className="py-1">{r.uf ?? "—"}</td>
                    <td className="py-1 text-right">{r.lidos}</td>
                    <td className="py-1 text-right">{r.ignorados}</td>
                    <td className="py-1 text-right">{r.duplicados}</td>
                    <td className="py-1 text-right">{r.gravados ?? "—"}</td>
                    <td className="py-1">
                      {r.erro ? (
                        <span className="text-red-700 dark:text-red-300">Erro: {r.erro}</span>
                      ) : (
                        "OK"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
