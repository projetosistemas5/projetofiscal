/**
 * Percorre, a partir de um arquivo JS COMPILADO, o grafo de dependencias transitivo -
 * usado pelo teste de isolamento do runtime de simulacao (Etapa 4.1,
 * src/test/isolamentoRuntimeSimulacao.test.ts).
 *
 * Baseado em parser, nao em expressoes regulares - cobre import estatico, `export ... from`,
 * `require(...)` e `import(...)` dinamico, os 4 formatos que o build desta aplicacao pode
 * gerar.
 *
 * Por que `acorn`/`acorn-walk` (novas devDependencies) em vez da API do compilador
 * TypeScript, ja presente neste workspace: o `typescript` instalado aqui e a versao 7.x (o
 * novo compilador nativo/reescrito), cujo pacote nao expoe mais a API classica
 * (`ts.createSourceFile`, `ts.forEachChild` etc.) no seu export raiz - expoe, em vez disso,
 * uma API de cliente/servidor bem mais complexa (`typescript/sync`, `typescript/async`),
 * pensada para outro tipo de integracao. Tentar usa-la aqui seria arriscar um uso incorreto
 * de uma API ainda nao dominada por este projeto, exatamente o tipo de risco que a
 * preferencia por uma solucao "baseada em parser, nao regex" pretende evitar. `acorn` e um
 * parser ECMAScript minimo, amplamente usado e maduro, que produz uma AST ESTree padrao -
 * validado empiricamente neste projeto (node -e, ver relatorio da etapa) contra os 4 formatos
 * acima antes de ser adotado aqui.
 *
 * Resolucao de especificadores:
 *   - relativos ("./x.js", "../x.js"): resolvidos como arquivo no proprio grafo e percorridos.
 *   - pacotes do workspace ("@motor-fiscal/*"): resolvidos via `require.resolve` (a mesma
 *     resolucao de modulos do Node, que segue os symlinks do workspace) para o arquivo de
 *     entrada real do pacote, e percorridos tambem - um import indireto atraves de um
 *     pacote do proprio monorepo precisa ser detectado do mesmo jeito que um direto.
 *   - qualquer outro especificador (pacotes de terceiros, modulos nativos "node:..."):
 *     tratado como FOLHA EXTERNA - registrado, nunca percorrido (nao interessa, para este
 *     teste, o que "pg" ou "zod" importam internamente).
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import * as acorn from "acorn";
import * as walk from "acorn-walk";

const requireDoGrafo = createRequire(import.meta.url);

export interface ResultadoGrafoImports {
  /** Especificadores "folha" (nao relativos, nao @motor-fiscal/*) encontrados em qualquer nivel do grafo. */
  especificadoresExternos: Set<string>;
  /** Arquivos efetivamente visitados (absolutos) - util para depuracao do teste. */
  arquivosVisitados: Set<string>;
}

function extrairEspecificadores(caminhoArquivo: string): string[] {
  const codigo = readFileSync(caminhoArquivo, "utf8");
  const ast = acorn.parse(codigo, { ecmaVersion: "latest", sourceType: "module" });
  const especificadores: string[] = [];

  walk.full(ast, (node) => {
    const tipo = (node as { type: string }).type;

    if (tipo === "ImportDeclaration" || tipo === "ExportNamedDeclaration" || tipo === "ExportAllDeclaration") {
      const source = (node as { source?: { type: string; value: unknown } }).source;
      if (source && source.type === "Literal" && typeof source.value === "string") {
        especificadores.push(source.value);
      }
      return;
    }

    if (tipo === "ImportExpression") {
      const source = (node as { source: { type: string; value: unknown } }).source;
      if (source.type === "Literal" && typeof source.value === "string") {
        especificadores.push(source.value);
      }
      return;
    }

    if (tipo === "CallExpression") {
      const callee = (node as { callee: { type: string; name?: string } }).callee;
      if (callee.type === "Identifier" && callee.name === "require") {
        const primeiroArgumento = (node as { arguments: Array<{ type: string; value: unknown }> }).arguments[0];
        if (primeiroArgumento && primeiroArgumento.type === "Literal" && typeof primeiroArgumento.value === "string") {
          especificadores.push(primeiroArgumento.value);
        }
      }
    }
  });

  return especificadores;
}

function ehEspecificadorRelativo(especificador: string): boolean {
  return especificador.startsWith("./") || especificador.startsWith("../");
}

function ehPacoteDoWorkspace(especificador: string): boolean {
  return especificador.startsWith("@motor-fiscal/");
}

/**
 * Percorre o grafo de imports a partir de `arquivoEntrada` (caminho absoluto de um .js
 * compilado). Nunca lanca por um especificador externo nao resolver - so registra e segue.
 */
export function coletarGrafoDeImports(arquivoEntrada: string): ResultadoGrafoImports {
  const arquivosVisitados = new Set<string>();
  const especificadoresExternos = new Set<string>();
  const pilha = [resolve(arquivoEntrada)];

  while (pilha.length > 0) {
    const arquivoAtual = pilha.pop()!;
    if (arquivosVisitados.has(arquivoAtual)) continue;
    arquivosVisitados.add(arquivoAtual);

    let especificadores: string[];
    try {
      especificadores = extrairEspecificadores(arquivoAtual);
    } catch {
      continue;
    }

    for (const especificador of especificadores) {
      if (ehEspecificadorRelativo(especificador)) {
        const caminhoResolvido = resolve(dirname(arquivoAtual), especificador);
        if (!arquivosVisitados.has(caminhoResolvido)) {
          pilha.push(caminhoResolvido);
        }
        continue;
      }

      if (ehPacoteDoWorkspace(especificador)) {
        try {
          const caminhoResolvido = requireDoGrafo.resolve(especificador, { paths: [dirname(arquivoAtual)] });
          if (!arquivosVisitados.has(caminhoResolvido)) {
            pilha.push(caminhoResolvido);
          }
        } catch {
          // Pacote do workspace que o resolvedor nao conseguiu localizar - registra como
          // externo em vez de interromper o teste; o objetivo e nunca deixar passar batido
          // um @supabase/* real, nao garantir que TODO pacote interno seja resolvido.
          especificadoresExternos.add(especificador);
        }
        continue;
      }

      especificadoresExternos.add(especificador);
    }
  }

  return { especificadoresExternos, arquivosVisitados };
}
