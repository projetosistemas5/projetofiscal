# apps/fiscal-api (placeholder parcial)

Backend fiscal dedicado (Node.js + TypeScript), previsto na arquitetura (`LEVANTAMENTO_TECNICO.md`, secao 2).

**Nesta rodada (Etapa E, etapas 1-5)**, a logica fiscal testavel localmente (geracao de XML, assinatura, validacao XSD) vive em `packages/fiscal-core`, consumida por scripts de teste locais — nao ha servidor HTTP rodando, nem comunicacao SOAP com a SEFAZ (isso e etapa 6 do `PLANO_DE_EXECUCAO.md`, fora do escopo autorizado).

Esta pasta existe para preservar a separacao arquitetural (backend fiscal fora de Vercel Functions/Supabase Edge Functions), mas o servidor HTTP em si sera implementado a partir da etapa 6 em diante.
