# Relatório — Etapa 4 do painel administrativo: Sistemas Comerciais e Integrações

## 1. Resumo

Foi implementado o módulo de **Sistemas Comerciais e Integrações**: cadastro completo (listagem, criação, edição, ativar/inativar) e, no detalhe de cada sistema, quatro áreas adicionais em abas — Estabelecimentos autorizados, Configuração da API, Credenciais e Permissões. Tudo com dados fictícios, persistidos em `localStorage`, sem nenhuma chamada HTTP real, geração de credencial funcional ou comunicação com a SEFAZ.

Nenhuma alteração foi feita em `apps/fiscal-api`, `packages/fiscal-core` ou `packages/database`. Não houve conexão com Supabase, migração de banco, deploy, commit ou push.

## 2. Análise prévia e decisão arquitetural (seção 3 do pedido)

**O que foi verificado antes de implementar:**
- O item "Sistemas integrados" já existia na navegação (Etapa 1) como placeholder (`src/app/sistemas-integrados/page.tsx`, ícone `Plug`) — reaproveitado, não recriado.
- O schema real de simulação (`packages/database/src/simulacao/schema.ts`) tem uma tabela `sistemas_comerciais` **extremamente mínima**: apenas `id`, `empresa_id` e `nome`. Nenhum identificador interno, descrição, situação, ambiente, URL de API, credencial ou permissão existe lá. Também não existe nenhuma tabela de autorização entre sistema comercial e estabelecimento — `solicitacoes_emissao` referencia diretamente um único `sistema_comercial_id` e um único `estabelecimento_id`, sem uma tabela de vínculo N:N.

**Decisão tomada:** assim como nas Etapas 2 e 3, o painel segue literalmente os campos pedidos nesta etapa (camada administrativa ainda desconectada do backend), **sem presumir que o schema de simulação é o contrato definitivo de produção** — exatamente como pedido na seção 3. A divergência (e o fato de que "estabelecimentos autorizados" é um conceito novo, introduzido aqui antes de existir no backend) está documentada em comentário no topo de `src/lib/sistemasComerciais/types.ts`, para ser reconciliada só quando a integração real for implementada.

## 3. Arquivos criados

**Domínio e persistência (`apps/admin/src/lib/sistemasComerciais/`):**
- `types.ts` — tipos `SistemaComercial`, `AutorizacaoEstabelecimento`, `CredencialAcesso`, enums e labels.
- `derivacoes.ts` — `calcularSituacaoCredencial` (lógica pura).
- `schemas.ts` — validação Zod do cadastro e da geração de credencial.
- `seed.ts` — 3 sistemas de demonstração cobrindo os cenários relevantes (ver seção 5).
- `sistemasComerciaisService.ts`, `autorizacoesService.ts`, `credenciaisService.ts` — CRUD isolado, cada um com sua própria chave de `localStorage`.

**Componentes (`apps/admin/src/components/sistemasComerciais/`):**
- `apresentacao.ts` — mapeia situações para rótulo + cor.
- `SistemasComerciaisTable.tsx`, `SistemaComercialForm.tsx` — listagem e formulário de cadastro.
- `ResumoSistemaComercial.tsx` — card de resumo (seção 10 do pedido).
- `EstabelecimentosAutorizadosPanel.tsx` — autorizar/revogar por estabelecimento da empresa responsável.
- `ConfiguracaoApiPanel.tsx` — URL-base (informativa), situação da integração.
- `CredenciaisPanel.tsx` — gerar/revogar credenciais fictícias mascaradas.
- `PermissoesPanel.tsx` — checklist de permissões demonstrativas.

**Páginas novas:**
- `app/sistemas-integrados/novo/page.tsx`, `app/sistemas-integrados/[id]/page.tsx` (detalhe com 5 abas via `?aba=`), `app/sistemas-integrados/[id]/editar/page.tsx`.

**Modificados:**
- `app/sistemas-integrados/page.tsx` — placeholder substituído pela listagem funcional.
- `src/lib/navegacao.ts` — `implementado: true` para "Sistemas integrados".

## 4. Funcionalidades entregues

- **Listagem**: busca por nome/identificador, filtro por empresa/situação/ambiente, colunas ordenáveis, paginação, "novo cadastro", ações visualizar/editar; **sem exclusão permanente** (só ativar/inativar, com confirmação — mesma decisão já tomada na Etapa 2, reaplicada aqui por consistência).
- **Cadastro**: nome, identificador interno único (validado e normalizado em minúsculas), descrição, empresa responsável (selecionada entre as já cadastradas), situação, ambiente permitido (homologação/produção/ambos), observações.
- **Estabelecimentos autorizados**: lista apenas os estabelecimentos da empresa responsável (nunca de outra empresa — a seleção nem aparece); cada linha mostra a situação do **estabelecimento** e a situação da **autorização** lado a lado, com aviso explícito quando um estabelecimento inativo mantém uma autorização ativa, deixando clara a independência entre os dois conceitos (pedido explícito da seção 6).
- **Configuração da API**: identificador, URL-base (editável, só informativa — nunca usada para nenhuma chamada HTTP), ambiente permitido (exibido a partir do próprio cadastro, não duplicado), situação da integração, data de criação, última utilização demonstrativa.
- **Credenciais**: gerar (valor fictício, já mascarado, nunca "desmascarável" nem em memória) e revogar (ação permanente, com confirmação); situação (ativa/expirada/revogada) sempre **calculada**, nunca armazenada — mesmo princípio já aplicado ao certificado digital na Etapa 3.
- **Permissões**: checklist das 6 permissões demonstrativas pedidas, sem nenhuma autorização real por trás.
- **Resumo** (seção 10): situação do sistema, empresa responsável, quantidade de estabelecimentos autorizados, ambiente permitido, situação da integração, quantidade de credenciais ativas.

## 5. Dados de demonstração

Três sistemas comerciais (mais que o mínimo de dois pedido), cobrindo cenários distintos:
- **ERP Perfumaria Essência** — ativo, integração ativa, 2 estabelecimentos autorizados (mesma empresa, MG), 1 credencial ativa.
- **PDV Varejo Exemplo** — ativo, mas integração ainda **pendente** (sem URL, sem credenciais) — mostra o fluxo "cadastrado mas não integrado".
- **Sistema Legado Descontinuado** — **inativo**, vinculado a uma empresa **sem nenhum estabelecimento** (exercita o caso de borda da seção "Estabelecimentos autorizados" quando não há nenhum disponível), com uma credencial **revogada** e outra **expirada**.

## 6. Decisões de melhoria em relação ao pedido original

1. **Situação da credencial sempre calculada, nunca armazenada** — mesma lição já aplicada ao certificado digital na Etapa 3, evitando um campo que ficaria desatualizado quando a data de expiração chegasse.
2. **Sem exclusão permanente de sistemas comerciais** — a seção 4 já pede isso explicitamente ("Não permitir exclusão permanente"); apliquei a mesma decisão já tomada para empresas/estabelecimentos (Etapa 2) de não expor nenhum botão de exclusão, por consistência e segurança.
3. **Credenciais nascem já mascaradas** — em vez de gerar um valor "completo" e só mascará-lo na exibição, o valor fictício já é gerado e armazenado na forma mascarada. Assim não existe, em nenhum momento, uma string parecida com um segredo real em texto puro — nem na memória do navegador, nem no `localStorage`.
4. **"Configuração da API" não duplica campos que já pertencem ao cadastro do sistema** (identificador, ambiente permitido) — só os campos genuinamente novos desta seção (URL-base, situação da integração) são editáveis ali.

## 7. Validação realizada

- `npm run build -w @motor-fiscal/admin` — build limpo (Turbopack), TypeScript sem erros, 21 rotas geradas, já na primeira tentativa.
- Servidor de desenvolvimento iniciado e testado via `curl` contra 13 rotas: listagem, novo cadastro, as 5 abas do `sistema-demo-1` (configurado/ativo), o `sistema-demo-2` (pendente), o `sistema-demo-3` (inativo, empresa sem estabelecimentos), a edição, e novamente `/dashboard`, `/empresas` e a aba fiscal de um estabelecimento (Etapas 1–3) — todas HTTP 200, sem erros ou avisos no log do servidor.
- `git status` confirmado: apenas `apps/admin/` e `package-lock.json` foram tocados.
- Processo de desenvolvimento encerrado ao final (PID confirmado via `netstat` antes do `taskkill`); porta 3000 liberada.

### Limitação explícita da validação

Como nas etapas anteriores, não há neste ambiente uma ferramenta de automação de navegador. O vínculo empresa↔estabelecimento↔sistema comercial, os formulários e as ações de autorizar/revogar/gerar/revogar credencial foram verificados por **revisão de código** e testes de rota via `curl` — não por interação visual real em um navegador.

## 8. Limitações que permaneceram

- Nenhum teste automatizado foi criado para `calcularSituacaoCredencial` — mesma lacuna já registrada para as funções de derivação da Etapa 3.
- O painel não oferece, por enquanto, um atalho a partir da tela de detalhe da Empresa para ver seus sistemas comerciais vinculados — não foi pedido nesta etapa e evitei adicionar para não expandir escopo sem necessidade; fica como sugestão para uma etapa futura.
- A reconciliação entre o modelo do painel e o schema real (`sistemas_comerciais` mínimo, sem tabela de autorização) permanece pendente, como já registrado para empresas/estabelecimentos desde a Etapa 2.

## 9. Melhorias recomendadas para as próximas etapas

- Quando o backend ganhar uma tabela real de autorização entre sistema comercial e estabelecimento, migrar `AutorizacaoEstabelecimento` para essa fonte de verdade.
- Avaliar se as "permissões demonstrativas" devem evoluir para um modelo de escopos (scopes) OAuth-like quando a autenticação real dos sistemas comerciais for implementada no backend.
- Um pequeno atalho bidirecional entre a tela de Empresa e seus sistemas comerciais vinculados (mencionado na seção 8) é uma melhoria de navegação segura para considerar depois.

## 10. Como rodar localmente

```
npm install
npm run dev -w @motor-fiscal/admin
```

Acessar `http://localhost:3000/sistemas-integrados`. Ver o `sistema-demo-1` (completo), `sistema-demo-2` (integração pendente) e `sistema-demo-3` (inativo, empresa sem estabelecimentos) para os três cenários de demonstração.
