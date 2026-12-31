# Relatório — Etapa 2 do painel administrativo: Cadastro de Empresas e Estabelecimentos

## 1. Resumo

Foram implementados os módulos funcionais de **Empresas** e **Estabelecimentos** no painel administrativo (`apps/admin`), com listagem, busca/filtros/ordenação/paginação, criação, edição, visualização detalhada, inativação/ativação (com confirmação) e navegação entre empresa e seus estabelecimentos vinculados. A persistência é local (via `localStorage`, isolada em uma camada de serviços) e semeada com dados fictícios claramente identificados como demonstração.

Nenhuma alteração foi feita em `apps/fiscal-api`, `packages/fiscal-core` ou `packages/database`. Não houve conexão com Supabase, uso de certificados/credenciais reais, comunicação com a SEFAZ, migração de banco, deploy, commit ou push.

## 2. Arquivos criados

**Domínio e persistência (`apps/admin/src/lib/cadastros/`):**
- `types.ts` — tipos `Empresa`, `Estabelecimento`, `Endereco` e enums/labels do domínio.
- `ufs.ts` — lista das 27 UFs.
- `validacaoCnpj.ts` — validação matemática de CNPJ (módulo 11) e máscara.
- `mascaras.ts` — máscaras/validações de CEP e telefone.
- `schemas.ts` — schemas Zod de validação dos formulários.
- `storage.ts` — único módulo que acessa `localStorage` diretamente.
- `seed.ts` — dados de demonstração (4 empresas, 4 estabelecimentos).
- `empresasService.ts` / `estabelecimentosService.ts` — camada de serviço (CRUD, ativar/inativar, restaurar demonstração).

**Hooks (`apps/admin/src/lib/hooks/`):**
- `useListaFiltrada.ts` — busca + filtros + ordenação + paginação, reutilizado pelas duas listagens.

**Componentes de UI genéricos (`apps/admin/src/components/ui/`):**
- `Input.tsx`, `Select.tsx`, `FormField.tsx`, `Pagination.tsx`, `BadgeSituacao.tsx`, `ConfirmDialog.tsx`, `ToastProvider.tsx`.

**Componentes do domínio de cadastros (`apps/admin/src/components/cadastros/`):**
- `EmpresaForm.tsx`, `EstabelecimentoForm.tsx` — formulários com seções, máscaras ao digitar e validação.
- `EmpresasTable.tsx`, `EstabelecimentosTable.tsx` — tabelas de listagem com ordenação por coluna e ações.

**Páginas (`apps/admin/src/app/`):**
- `empresas/page.tsx` (listagem), `empresas/novo/page.tsx`, `empresas/[id]/page.tsx` (detalhe + estabelecimentos vinculados), `empresas/[id]/editar/page.tsx`.
- `estabelecimentos/page.tsx` (listagem, com filtro por empresa via `?empresaId=`), `estabelecimentos/novo/page.tsx`, `estabelecimentos/[id]/page.tsx`, `estabelecimentos/[id]/editar/page.tsx`.

## 3. Arquivos modificados

- `apps/admin/package.json` — adicionada a dependência `zod@4.6.7`.
- `apps/admin/src/app/layout.tsx` — adicionado `<ToastProvider>` envolvendo o `<AppShell>`.
- `apps/admin/src/lib/navegacao.ts` — `implementado: true` para os itens "Empresas" e "Estabelecimentos".
- `package-lock.json` — regenerado pelo `npm install` (apenas a entrada do `zod`).

## 4. Funcionalidades entregues

- **Empresas**: listagem com razão social, nome fantasia, CNPJ, situação, quantidade de estabelecimentos vinculados e data de cadastro; busca por razão social/nome fantasia/CNPJ; filtro por situação e por UF; colunas ordenáveis; paginação; criação/edição com seções "Dados principais", "Endereço" e "Controle"; tela de detalhe com os estabelecimentos vinculados e atalho para cadastrar um novo.
- **Estabelecimentos**: listagem com nome fantasia, CNPJ, empresa vinculada, inscrição estadual, UF, ambiente fiscal e situação; mesmos recursos de busca/filtro/ordenação/paginação; filtro automático por empresa quando acessado a partir do detalhe de uma empresa (`?empresaId=`); criação/edição com seções "Identificação", "Localização" e "Configurações fiscais iniciais" (modelo fixo NFC-e/65, ambiente, regime tributário, UF de emissão sugerida a partir do endereço e editável).
- **Validações**: CNPJ validado matematicamente (dígitos verificadores, módulo 11); CEP (8 dígitos) e telefone (10/11 dígitos); e-mail; campos obrigatórios por seção; CNPJ de estabelecimento verificado como único entre os cadastros.
- **Regras de relacionamento**: estabelecimento sempre vinculado a uma empresa (campo obrigatório, não removível na edição); edição de empresa nunca apaga seus estabelecimentos; **não existe exclusão permanente** — apenas inativar/ativar, com diálogo de confirmação; registros inativos continuam disponíveis para consulta.
- **Persistência**: `localStorage`, isolada em `storage.ts`; nenhum componente acessa `localStorage` diretamente; dados sobrevivem a reload da página; botão "Restaurar demonstração" em cada listagem, para voltar aos dados de seed a qualquer momento.
- **Feedback**: toasts de sucesso/erro (criação, edição, inativação, ativação, CNPJ duplicado, erros de validação).

## 5. Decisões de melhoria em relação ao pedido original

Conforme solicitado pelo usuário (avaliar criticamente pedidos detalhados e melhorar quando fizer sentido):

1. **Sem exclusão permanente de empresas/estabelecimentos.** O pedido não lista "excluir" entre as interações esperadas — apenas inativar. Implementar um botão de exclusão definitiva criaria risco de perda de dados sem necessidade, e tornaria a regra "nunca permitir excluir empresa com estabelecimentos vinculados" apenas formalmente satisfeita (bastaria nunca a violar porque a ação nem existe). Optei por não ter exclusão nesta etapa.
2. **UF de emissão sugerida automaticamente a partir do endereço**, mas editável livremente — reduz digitação redundante sem presumir nenhuma regra fiscal (o usuário pode sempre divergir).
3. **Botão "Restaurar dados de demonstração"** em cada listagem — não pedido explicitamente, mas item de baixo risco que apoia diretamente o requisito de teste "persistência sobrevive a reload", permitindo voltar ao estado inicial a qualquer momento durante testes/demonstrações.

## 6. Divergência de modelagem conhecida (não resolvida nesta etapa)

O pedido desta etapa define CNPJ completo no cadastro de **Empresa** e `regimeTributario` no cadastro de **Estabelecimento**. O schema real do motor fiscal (`packages/database/src/simulacao/schema.ts`) usa `empresas.cnpj_raiz` (8 dígitos, sem CNPJ completo na empresa) e `regime_tributario` como coluna de `empresas`, não de estabelecimento.

Como esta etapa não altera o backend, os tipos do painel seguiram literalmente os campos pedidos, com a divergência documentada em comentário no topo de `apps/admin/src/lib/cadastros/types.ts`. A reconciliação do modelo deve ser tratada quando a integração real com `apps/fiscal-api`/`packages/database` for implementada — não é um "bug" desta etapa, é uma decisão consciente de manter a camada administrativa simples enquanto está desconectada do backend.

## 7. Validação realizada

- `npm install` na raiz — `zod@4.6.7` confirmado instalado no workspace `@motor-fiscal/admin` (`npm ls zod -w @motor-fiscal/admin`).
- `npm run build -w @motor-fiscal/admin` — build limpo (Turbopack), TypeScript sem erros, 20 rotas geradas (estáticas e dinâmicas) após duas rodadas de correção (ver seção 8).
- Servidor de desenvolvimento iniciado localmente e testado via `curl` contra as novas rotas (`/empresas`, `/empresas/novo`, `/empresas/[id]`, `/empresas/[id]/editar`, `/estabelecimentos`, `/estabelecimentos/novo`, `/estabelecimentos/[id]`, `/estabelecimentos?empresaId=...`) — todas retornando HTTP 200, sem erros no log do servidor.
- `git status` confirmado: apenas arquivos dentro de `apps/admin/` e `package-lock.json` foram tocados; nenhuma alteração em backend/banco de dados.
- Processo de desenvolvimento (PID identificado via `netstat`) encerrado ao final; porta 3000 liberada.

### Limitação explícita da validação

Não há, neste ambiente, uma ferramenta de automação de navegador disponível para esta sessão. Os fluxos de criação/edição/visualização/inativação, a integridade do relacionamento empresa↔estabelecimento e o comportamento responsivo (desktop/tablet) foram verificados por **revisão de código** (tipos, validações, chamadas de serviço, props entre componentes) e por testes de rota via `curl` (confirmando que cada URL carrega sem erro de servidor) — não por interação real em um navegador. Essa é uma limitação real da validação, não uma afirmação de que a interface foi testada visualmente.

## 8. Correções feitas durante a validação (antes do build final)

Dois problemas de implementação foram encontrados e corrigidos ao rodar o build (nenhum deles alterou regra de negócio, apenas a própria implementação desta etapa):
1. Import incorreto de `formatarTelefone` em `EmpresaForm.tsx` (vinha de `mascaras.ts`, não de `validacaoCnpj.ts`).
2. Os tipos de estado dos formulários usavam o tipo validado (`EmpresaFormInput`/`EstabelecimentoFormInput`), cujo campo de UF é uma união literal das 27 siglas — incompatível com o valor inicial vazio (`""`) do campo antes de o usuário escolher uma opção. Corrigido com tipos de "rascunho" (`EmpresaRascunho`/`EstabelecimentoRascunho`) usados apenas para o estado do formulário, com a validação estrita (via Zod) permanecendo intacta no submit.

## 9. Pendências / próximas etapas

- Tela de "Sistemas integrados" e "Usuários" (Cadastros) seguem como placeholder, fora do escopo desta etapa.
- Nenhuma validação de unicidade de CNPJ foi adicionada para **Empresas** (apenas para Estabelecimentos, conforme pedido) — pode ser considerado em etapa futura.
- Reconciliação do modelo de dados com o schema real do backend (ver seção 6), a ser tratada apenas quando a integração com `apps/fiscal-api` for implementada.
- Validação de UI por navegador real (cliques, preenchimento de formulário, responsividade visual) ainda não foi feita neste ambiente — recomenda-se ao usuário rodar `npm run dev -w @motor-fiscal/admin` localmente e navegar pelas novas telas antes de considerar a etapa definitivamente encerrada.

## 10. Como rodar localmente

```
npm install
npm run dev -w @motor-fiscal/admin
```

Acessar `http://localhost:3000/empresas` ou `http://localhost:3000/estabelecimentos`.
