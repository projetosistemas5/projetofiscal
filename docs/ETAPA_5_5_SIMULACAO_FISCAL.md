# Etapa 5.5 — Ambiente de Simulação Fiscal

Documento de arquitetura e decisões, escrito **antes** da implementação, conforme
a ordem de execução definida na autorização desta etapa.

## 1. Objetivo

Criar um ambiente **100% local** que permita testar o ciclo completo de emissão
de uma NFC-e (recebimento de solicitação → validação → montagem de XML →
assinatura → validação XSD → autorização simulada → armazenamento → consulta →
cancelamento → reprocessamento) **sem nenhuma dependência de SEFAZ, certificado
real, CSC real, Supabase real ou infraestrutura externa.**

## 2. Inspeção da estrutura existente (antes de implementar)

Resumo do que já existia no repositório, verificado por leitura direta (não por
suposição), antes de qualquer código desta etapa:

| Componente | Estado real encontrado |
|---|---|
| `packages/fiscal-core` | Funções puras: `buildNFCeXml` (XML fictício), `assinarNFCe` (XML-DSig via `xml-crypto`), `validarXmlContraSchemaOficial` (XSD via `xmllint-wasm`), `extrairChaveECertificadoDePfx` (PFX via `node-forge`), `montarChaveAcesso`/`calcularDigitoVerificador`. Nenhuma delas acessa banco de dados. |
| `packages/shared` | Schemas Zod de dados fictícios (`EmitenteFicticioSchema`, `ItemFicticioSchema`, `NFCeFicticiaSchema`) + um exemplo pronto (`nfceExemplo`). |
| `packages/database` | Só um script (`testarMigrationLocal.mjs`) que tenta aplicar `0001_init.sql` contra `pg-mem`, isolando cada instrução em processo filho por causa de travamentos conhecidos em corpos PL/pgSQL. **Não existia nenhum client real de acesso a dados.** |
| `supabase/migrations` (0001-0005) | Schema completo, RLS, GRANTs — já aplicado e auditado no Supabase real (rodadas anteriores). Não alterado nesta etapa. |
| `apps/admin` | **Vazio** — só README dizendo "placeholder, não implementado". |
| `apps/fiscal-api` | **Vazio** — só README dizendo "placeholder, servidor HTTP a partir da Etapa 6". |
| `tests/fixtures/certificado-teste` | Certificado PFX fictício já existente (usado na Etapa 4), nunca commitado (`.gitignore`), senha de teste documentada no README da fixture. |

**Conclusão da inspeção**: esta etapa não é "ligar peças existentes" — é a primeira
vez que o projeto ganha uma camada de aplicação real (persistência, orquestração,
API HTTP). Isso foi explicitado ao usuário antes da aprovação.

## 3. Decisões arquiteturais aprovadas pelo usuário

### 3.1. Banco de dados: `pg-mem`, com schema **reduzido e isolado**, nunca as migrations reais

Aprovado pelo usuário: usar `pg-mem` (já dependência do projeto), nunca Docker/Postgres
real, nunca o Supabase real.

**Detalhe técnico decidido durante a implementação, não previsto no pedido original**:
o script `testarMigrationLocal.mjs` já havia registrado que `pg-mem` **trava em
corpos PL/pgSQL** (funções `CREATE FUNCTION ... LANGUAGE plpgsql`). As migrations
reais (0002-0003) dependem de `plpgsql` (trigger de sincronização, funções
auxiliares de RLS), do schema `auth` (exclusivo do Supabase, inexistente em
`pg-mem`), de RLS e de `GRANT`/`ALTER DEFAULT PRIVILEGES` (papéis
`anon`/`authenticated`/`service_role` não existem fora do Supabase). Rodar as
migrations reais contra `pg-mem` sem modificação **não é viável** — e modificá-las
está expressamente proibido nesta etapa (condição 3 da autorização).

**Decisão tomada** (amparada pela condição 6 da autorização: *"se for necessária
uma estrutura de persistência específica para o simulador, utilizar armazenamento
isolado e documentar a decisão"*): criar um **schema SQL novo e separado**,
só para a simulação (`packages/database/src/simulacao/schema.ts`), espelhando as
colunas das tabelas reais relevantes ao fluxo de emissão (`empresas`,
`estabelecimentos`, `produtos_fiscais`, `sistemas_comerciais`, `series`,
`numeracao_controle`, `solicitacoes_emissao`, `documentos_fiscais`,
`itens_documento`, `eventos_fiscais`, `protocolos_transmissao`,
`fila_processamento`), mas:
- sem RLS, sem papéis, sem `GRANT`, sem schema `auth` — não existem fora do Supabase;
- sem gatilhos PL/pgSQL — `pg-mem` não suporta de forma confiável;
- com a coluna `ambiente` restrita por `CHECK` **exclusivamente** a
  `'simulacao'` (nunca `'homologacao'`/`'producao'`) — ver seção 4 (isolamento).

Este schema **nunca substitui** as migrations reais e **não é usado em nenhum
outro contexto** além desta etapa — é explicitamente um artefato de teste local.

**Limitações conhecidas do `pg-mem`, verificadas nesta rodada**:
- `gen_random_uuid()` não é nativo — foi registrado manualmente via
  `db.public.registerFunction` usando `crypto.randomUUID()` do Node.
- `FOR UPDATE` é aceito sintaticamente, mas **não há bloqueio de linha real**
  (motor single-threaded em memória) — testes de concorrência aqui **não
  comprovam** que o lock transacional funcionaria sob concorrência real.
  Confirmado empiricamente nos testes automatizados (`concorrencia.test.ts`):
  chamadas de fato concorrentes (`Promise.all`) a `obterProximoNumeroAtomico`
  podem gerar o mesmo número mais de uma vez; só a constraint `UNIQUE` de
  `documentos_fiscais` impede duas linhas persistidas com o mesmo número.
- `FOR UPDATE SKIP LOCKED` **não é suportado** por `pg-mem` (erro "AST não
  totalmente lido" ao executar) — diferente do `FOR UPDATE` simples, que é
  aceito. Por isso `fila.ts` usa só `FOR UPDATE` nesta etapa; `SKIP LOCKED`
  deve ser reavaliado contra Postgres real se um worker com múltiplos
  processos concorrentes for implementado no futuro.
- RLS não existe em `pg-mem` — não foi e não será usado para "validar" RLS;
  o isolamento multiempresa já foi testado à parte, contra o Supabase real
  (Rodada 9, `RELATORIO_CONSOLIDACAO_TECNICA.md` seção 12.4).
- Transações (`BEGIN`/`COMMIT`) funcionam corretamente nos testes realizados.
- `CHECK` constraints funcionam corretamente nos testes realizados.

**Testes que precisarão ser repetidos em PostgreSQL real antes da Etapa 6/7**:
ver `RELATORIO_ETAPA_5_5.md`, seção de pendências.

### 3.2. Interface: nenhuma tela nesta etapa

Aprovado: sem Next.js, sem UI. Só API HTTP local + serviços de aplicação + testes
automatizados. O "Laboratório Fiscal" visual fica reservado para a Etapa 10.

### 3.3. API fiscal organizada para evolução futura

`apps/fiscal-api` implementado com separação clara entre:
- `src/db` — acesso a dados (hoje: só o schema de simulação em `pg-mem`);
- `src/autorizacao` (em `packages/fiscal-core`) — abstração `FiscalAuthorizationProvider`
  + implementação `MockFiscalAuthorizationProvider` (única implementação nesta etapa);
- `src/servicos` — lógica de orquestração (emissão, consulta, cancelamento),
  independente de HTTP e do provider concreto;
- `src/http` — camada HTTP (rotas finas, delegam para os serviços).

Nenhuma biblioteca HTTP nova foi adicionada — usa o módulo nativo `node:http` do
Node.js, com um roteador mínimo escrito para esta etapa (evita introduzir uma
dependência nova, como Express/Fastify, para algo que o próprio Node já resolve
neste escopo).

### 3.4. Isolamento absoluto da simulação

Implementado em `apps/fiscal-api/src/ambiente.ts`, não apenas por variável de
ambiente:
- a aplicação só importa `MockFiscalAuthorizationProvider` — não existe nenhum
  outro provider no código-fonte desta etapa, logo não há "seleção" possível;
- a aplicação só importa o client `pg-mem` de `packages/database/src/simulacao` —
  não existe, em nenhum arquivo desta etapa, nenhuma referência a
  `@supabase/supabase-js`, a uma `DATABASE_URL`/connection string real, nem a
  `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_URL` — ou seja, a conexão com o Supabase
  real é **estruturalmente impossível** neste código, não apenas desligada por flag;
  - a inicialização (`src/index.ts`) verifica explicitamente
  `process.env.MOTOR_FISCAL_AMBIENTE` — se a variável existir e for diferente de
  `"simulacao"`, a aplicação **recusa iniciar** com erro explícito. Se a variável
  não existir, o padrão seguro é `"simulacao"` (nunca homologação/produção por omissão);
- toda resposta HTTP inclui `"ambiente": "simulacao"` explicitamente;
- toda assinatura usa exclusivamente o certificado fictício de
  `tests/fixtures/certificado-teste/` — nenhum caminho de código aceita outro
  certificado como entrada.

### 3.5. Código de rejeição usado nos testes

Para o cenário de rejeição "real" (não fictícia), reaproveitado o único código de
rejeição já confirmado por fonte primária no projeto
(`LEVANTAMENTO_TECNICO.md`, achado da auditoria técnica): **781 — "Emissor não
habilitado para emissão da NFC-e"** (regra 1C17-38, NT 2023.002 v1.00). Nenhum
código de rejeição foi inventado; um cenário adicional de rejeição usa um código
explicitamente identificado como fictício (`9999`), nunca apresentado como oficial.

## 4. Arquivos criados

Ver `RELATORIO_ETAPA_5_5.md` para a lista final (criados vs. planejados), os
endpoints disponíveis, os testes executados e os resultados.

## 5. Nota de atualização — Etapa 5.6 (correções pós-auditoria)

Uma auditoria técnica independente (`RELATORIO_AUDITORIA_ETAPA_5_5.md`) revisou
esta implementação e identificou ajustes, aplicados na Etapa 5.6
(`RELATORIO_ETAPA_5_6.md` tem o detalhamento completo). Resumo do que mudou
em relação ao que este documento descreve acima:

- `documentos_fiscais.solicitacao_id` agora tem `UNIQUE` — reforço estrutural
  de uma garantia que antes dependia só da lógica de aplicação.
- Novo status `'situacao_desconhecida'` em `documentos_fiscais.status` — usado
  quando uma falha de comunicação ocorre depois de uma transmissão
  potencialmente realizada (ex.: timeout aguardando resposta), cujo desfecho
  real é desconhecido. Nunca usado para uma falha comprovadamente anterior à
  transmissão, e nunca confundido com `'rejeitado'` (que exige uma rejeição
  fiscal confirmada pelo provider).
- O cenário simulado (`cenario_simulado`) agora persiste entre retentativas da
  fila — antes, uma retentativa sempre assumia sucesso por padrão, o que
  tornava o caminho de esgotamento de tentativas inalcançável em teste.
- O servidor HTTP agora escuta explicitamente em `127.0.0.1` (`index.ts`),
  nunca em todas as interfaces de rede por omissão.
- **Nova limitação do `pg-mem` confirmada nesta rodada**: a função `repeat()`
  não é implementada (erro "function repeat(text,integer) does not exist") —
  some-se às já registradas na seção 3.1 (`gen_random_uuid`, `FOR UPDATE`,
  `SKIP LOCKED`).

A seção 3.1 acima (limitações do `pg-mem`) e a seção 3.4 (isolamento) continuam
válidas sem alteração — nenhuma delas foi afetada pela Etapa 5.6.
