import { defineConfig } from "vitest/config";

export default defineConfig({
  // O tsconfig do Portal usa jsx:"preserve" (exigido pelo proprio Next.js, que faz sua propria
  // transformacao de JSX no build/dev) - Vitest roda fora do Next.js, entao precisa transformar
  // o JSX ele mesmo. Sem este override, o esbuild do Vite tenta usar o runtime classico
  // (React.createElement) sem nenhum `import React` nos arquivos, e falha em tempo de execucao.
  esbuild: { jsx: "automatic" },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
