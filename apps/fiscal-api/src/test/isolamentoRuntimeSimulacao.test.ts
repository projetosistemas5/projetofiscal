/**
 * Isolamento do runtime de SIMULACAO (Etapa 4.1): o grafo de imports transitivo alcancavel a
 * partir de `dist/index.js` nunca pode alcancar `@supabase/supabase-js`, nem direta nem
 * indiretamente atraves de outro pacote do workspace. Ver ambiente.ts para a garantia que
 * este teste torna mecanica (nao so documental).
 *
 * O teste roda contra o BUILD (dist/**\/*.js), nao contra o codigo-fonte (.ts) - e o build
 * que de fato executa em producao, entao e ele que precisa ser verificado.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { coletarGrafoDeImports } from "../testSupport/grafoDeImportsEstatico.js";

const RAIZ_DIST = resolve(import.meta.dirname, "..", "..", "dist");

test("runtime de SIMULACAO (dist/index.js): o grafo de imports transitivo nunca alcanca @supabase/supabase-js", () => {
  const resultado = coletarGrafoDeImports(resolve(RAIZ_DIST, "index.js"));

  const especificadoresSupabase = [...resultado.especificadoresExternos].filter((especificador) =>
    especificador.startsWith("@supabase/"),
  );
  assert.deepEqual(
    especificadoresSupabase,
    [],
    `o grafo de imports da simulacao alcancou pacote(s) @supabase/*: ${especificadoresSupabase.join(", ")}`,
  );

  // Confirma que o grafo de fato foi percorrido (nao passou "por vazio" por um erro silencioso
  // de resolucao) - espera-se dezenas de arquivos visitados (servicos, http, etc.).
  assert.ok(resultado.arquivosVisitados.size > 5, "o grafo de imports da simulacao parece vazio demais");
});

test("sanidade do proprio teste: o runtime OPERACIONAL (dist/indexOperacional.js) alcanca @supabase/supabase-js (prova de que o percorredor detecta o pacote quando ele existe)", () => {
  const resultado = coletarGrafoDeImports(resolve(RAIZ_DIST, "indexOperacional.js"));

  assert.ok(
    resultado.especificadoresExternos.has("@supabase/supabase-js"),
    "o percorredor deveria ter encontrado @supabase/supabase-js no grafo do runtime operacional",
  );
});
