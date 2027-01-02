import type { NextConfig } from "next";

/**
 * FISCAL_API_BASE_URL (Etapa 4.3.2) - endereco da API Fiscal (fiscal-api), SEM o prefixo
 * NEXT_PUBLIC_: e lido so pelo servidor do Next.js (nesta config, e pelo Rewrite abaixo), NUNCA
 * incluido no bundle que vai ao navegador. O navegador nunca precisa saber onde a API Fiscal
 * esta hospedada - so chama o proprio origin do Portal (`/api/portal/...`), e o Rewrite, do
 * lado do servidor/borda, repassa para este endereco. Isso tambem elimina de vez o problema de
 * cookie cross-site entre dominios nao aparentados (ex.: dois `*.vercel.app` distintos, que
 * estao na Public Suffix List e portanto sao "cross-site" um do outro): o navegador nunca vê
 * outro dominio, entao SameSite=Lax (ja usado pelo cookie de sessao) funciona normalmente.
 *
 * Falha cedo (nunca um rewrite "quebrado" silenciosamente em producao): sem esta variavel, nem
 * `next dev` nem `next build` sobem.
 */
const fiscalApiBaseUrl = process.env.FISCAL_API_BASE_URL;
if (!fiscalApiBaseUrl) {
  throw new Error(
    "FISCAL_API_BASE_URL nao definida - configure o endereco da API Fiscal (ex.: http://127.0.0.1:3301 em " +
      "desenvolvimento) antes de iniciar o Portal. Nunca fixar esse endereco no codigo.",
  );
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Mesma decisao ja tomada em apps/admin - nenhum arquivo gerado que ninguem pediu.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },

  async rewrites() {
    return [{ source: "/api/portal/:path*", destination: `${fiscalApiBaseUrl}/portal/:path*` }];
  },

  // Defesa em profundidade (o backend ja envia Cache-Control: no-store em toda resposta de
  // /portal/* - ver rotasPortal.ts): garante o mesmo cabecalho tambem na camada do Portal, caso
  // algum dia exista um CDN/proxy adicional entre o navegador e o Next.js que nao respeite o
  // cabecalho de origem.
  async headers() {
    return [
      {
        source: "/api/portal/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
