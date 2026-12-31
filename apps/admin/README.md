# apps/admin — Painel administrativo do Motor Fiscal

Interface administrativa (Next.js + React + TypeScript, deploy previsto na
Vercel), prevista na arquitetura (`LEVANTAMENTO_TECNICO.md`, seção 2) e no
`PLANO_DE_EXECUCAO.md`, etapa 10.

**Etapa 1 (esta rodada)**: primeira versão funcional — navegação completa
(sidebar com todas as seções pedidas), Dashboard com dados fictícios de
demonstração, e uma tela-placeholder para cada rota ainda não implementada.
Ver `RELATORIO_ETAPA_ADMIN_1.md` (raiz do repositório) para o relatório
completo desta etapa.

Nenhuma conexão real com Supabase/SEFAZ, nenhuma autenticação real e nenhum
dado real — tudo o que aparece hoje é demonstração, claramente identificada
como tal na própria interface.

## Executar localmente

```bash
npm install
npm run dev -w @motor-fiscal/admin
```

Acesse `http://localhost:3000` (redireciona para `/dashboard`).

## Estrutura

```
src/
  app/            rotas (App Router) — uma pasta por item do menu
  components/
    layout/       Sidebar, Topbar, AppShell (shell da aplicação)
    dashboard/    componentes exclusivos do Dashboard
    ui/           componentes genéricos (Badge, Panel, EmptyState)
  lib/
    navegacao.ts  fonte única da estrutura do menu
    types.ts      tipos do domínio exibido (espelha vocabulário já
                   estabelecido no backend fiscal, nunca o contrário)
    mocks/        dados fictícios de demonstração
```
