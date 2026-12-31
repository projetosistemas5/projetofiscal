import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Nao gerar AGENTS.md automaticamente (recurso novo do Next.js 16, nao
  // pedido nesta etapa - mantem o repositorio livre de arquivos gerados que
  // ninguem pediu).
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
