# RELATÓRIO — Etapa 5.10: Correção da concorrência, idempotência e preparação para recuperação segura

> Ver também `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md` para a
> descrição técnica completa. Este relatório foca em resultados, achados,
> contagens de teste e pendências — para a entrega pedida.

## 1. Resumo técnico

Esta etapa implementou as correções identificadas pela auditoria
independente e pelo diagnóstico forense da Etapa 5.9
(`RELATORIO_DIAGNOSTICO_ETAPA_5_9.md`):

- **Bloco A**: unificou as duas janelas de corrida que podiam fazer uma
  chamada concorrente observar um estado transitório como se fosse final
  (`pendente_retorno` exposto cru, ou dois valores diferentes para "ainda em
  andamento"). Agora existe um único placeholder (`"processando"`) e uma
  única espera limitada (~1s) cobrindo as duas janelas.
- **Bloco B**: o hash de idempotência agora trata itens em ordem diferente
  (mesmo conteúdo) como idêntico, sem nunca alterar a ordem real usada para
  montar o XML. A exclusão de `cenarioSimulado` do hash foi documentada e
  testada explicitamente.
- **Bloco C (Situação 1)**: implementada a infraestrutura de recuperação de
  solicitações órfãs comprovadamente não transmitidas (`recuperacaoOrfas.ts`)
  — invocação controlada, nunca automática. **Durante a implementação, um
  teste de concorrência real contra PostgreSQL expôs uma duplicidade
  genuína** no protocolo de reivindicação (duas chamadas concorrentes
  conseguiam reivindicar a mesma órfã e criar dois documentos para a mesma
  solicitação) — corrigida nesta própria etapa e reconfirmada em 5 execuções
  completas e independentes da suíte real.
- **Bloco C (Situação 2)**: deliberadamente **não implementada** — apenas
  documentado o estado e proposto um fluxo de reconciliação dependente do
  achado M4 (`provider.consultarSituacao()`, nunca chamado em nenhum fluxo
  hoje).
- **Bloco D**: a suspeita de duplicidade de solicitações (Etapa 5.8/5.9)
  **continua inconclusiva** — não reproduzida nesta etapa. O nível 100 foi
  adicionado à suíte parametrizada de concorrência real. As conexões físicas
  reais do pool (máximo 10) foram documentadas por instrumentação direta.
- **Bloco E**: matriz de testes de falha/recuperação completada (ver seção 5
  do documento técnico).
- **Bloco F**: documentação atualizada/criada (esta entrega).
- **Bloco G**: validação final executada (seção 4 abaixo).

**Etapa 6 permanece bloqueada e não autorizada. Nenhum commit ou push foi
realizado.**

## 2. Arquivos criados/modificados nesta etapa

### Criados

- `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts`
- `apps/fiscal-api/src/test/hashIdempotencia.test.ts` (pg-mem, 8 testes)
- `apps/fiscal-api/src/test/recuperacaoOrfas.test.ts` (pg-mem, 6 testes)
- `apps/fiscal-api/src/test/contratoResolucao.test.ts` (pg-mem, 2 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/recuperacaoOrfas.test.ts`
  (PostgreSQL real, 4 testes)
- `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`
- `RELATORIO_ETAPA_5_10.md` (este arquivo)

### Modificados

- `apps/fiscal-api/src/servicos/emissao.ts` — `calcularPayloadHash`
  canonicaliza itens (exportada para uso em testes/`recuperacaoOrfas.ts`);
  `aguardarDocumentoDaSolicitacao` substituída por `aguardarResolucaoFinal`
  (unifica as duas janelas do Bloco A); `RegistroSolicitacao` simplificado;
  continuação de criação de documento extraída para a função exportada
  `criarEAutorizarDocumento` (reaproveitada por `recuperacaoOrfas.ts`).
- `packages/database/src/simulacao/schema.ts` — duas novas colunas em
  `solicitacoes_emissao`: `tentativas_recuperacao` e
  `recuperacao_reivindicada_em` (schema **simulado** local, não é migration
  real do Supabase).
- `apps/fiscal-api/src/testeIntegracaoPg/idempotenciaConcorrente.test.ts` —
  nível 100 adicionado à suíte parametrizada; instrumentação de
  `pool.totalCount`/`idleCount`/`waitingCount` durante a rajada.
- `apps/fiscal-api/src/testeIntegracaoPg/transacoesFalhas.test.ts` — 1 novo
  teste (recuperação real de uma órfã de verdade, nunca criada com
  documento).
- `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md`,
  `docs/ETAPA_5_7_POSTGRESQL_REAL.md`, `RELATORIO_ETAPA_5_8.md`,
  `RELATORIO_DIAGNOSTICO_ETAPA_5_9.md` — nota de atualização remetendo a esta
  etapa, sem reescrever o conteúdo histórico original.

**Nenhum arquivo fora deste escopo foi tocado.** Confirmado por
`git status`/`git diff` (seção 4.5): os únicos arquivos de produção
modificados por esta sessão são `emissao.ts` e `schema.ts` (schema
simulado); as demais modificações presentes no repositório (`fila.ts`,
`tiposApi.ts`, `MockFiscalAuthorizationProvider.ts`, `tipos.ts`,
`fila.test.ts`, `package.json`/`package-lock.json`) são do estado
não-commitado de uma etapa anterior (5.8), já presentes antes do início
desta sessão, não alteradas por ela. Nenhuma migration real, RLS, GRANT,
certificado real ou credencial foi tocado.

## 3. Achado novo: duplicidade real em `recuperacaoOrfas.ts` (encontrada e corrigida nesta etapa)

Este é o achado mais importante desta etapa, e é reportado com total
transparência conforme pedido ("se a falha de duplicidade reaparecer,
interromper a implementação e investigar antes de continuar"):

**O que aconteceu**: ao escrever o teste de concorrência real para
`recuperarUmaSolicitacaoOrfa` (múltiplos workers via `Promise.all` contra a
mesma órfã), a suíte PostgreSQL real falhou com
`duplicate key value violates unique constraint "documentos_fiscais_solicitacao_id_key"`
— uma duplicidade genuína, nunca reproduzível em pg-mem (motor
single-threaded).

**Causa raiz**: o protocolo de reivindicação original usava só
`tentativas_recuperacao` (incrementado de 0 para 1) como sinal de
exclusividade. Como `1 < MAX_TENTATIVAS_RECUPERACAO (3)` continua
verdadeiro, um segundo worker que destravasse do mesmo `FOR UPDATE` logo
após o primeiro commitar sua reivindicação reavaliava a linha como ainda
elegível, e reivindicava a mesma linha de novo — chamando
`criarEAutorizarDocumento` duas vezes para a mesma solicitação.

**Correção**: nova coluna `recuperacao_reivindicada_em`, com um cooldown de
10 segundos (generosamente maior que qualquer duração observada de criação
de documento) que fecha exatamente essa janela — ver seção 3.2 do documento
técnico para o detalhamento completo.

**Verificação pós-correção**: a suíte PostgreSQL real completa (39 testes,
incluindo os dois testes dedicados de disputa concorrente real para órfãs)
foi executada **5 vezes de forma independente** após a correção —
**39/39 aprovados em todas as 5 execuções**, sem nenhuma recorrência da
duplicidade.

Este achado é **distinto** da suspeita de duplicidade de solicitações da
Etapa 5.8/5.9 (que permanece inconclusiva, nunca reproduzida) — aquele era
sobre `solicitacoes_emissao`, nunca confirmado; este é sobre
`documentos_fiscais`, no código **novo** desta própria etapa, confirmado e
corrigido.

## 4. Validação final (Bloco G)

### 4.1 Build

`npm run build --workspaces --if-present` na raiz — **limpo nos 4
workspaces** (`fiscal-api`, `database`, `fiscal-core`, `shared`).

### 4.2 Testes executados

| Suíte | Testes | Aprovados | Reprovados |
|---|---|---|---|
| pg-mem (`npm test`, `apps/fiscal-api`) | 53 | **53** | 0 |
| PostgreSQL real (`npm run test:postgres`) — última de 5 execuções independentes | 39 | **39** | 0 |

Nenhum teste foi removido, ignorado ou desabilitado para forçar aprovação.
Nenhum teste anterior foi enfraquecido — a asserção "todas as chamadas
devem reportar o mesmo estado final" (Bloco A) continua em vigor, agora
genuinamente sustentada pela correção.

### 4.3 Resultados de execução concorrente (Bloco D/E)

- P1 (mesma chave, mesmo conteúdo) — 2/10/50/100 chamadas lógicas
  simultâneas: em todas, exatamente 1 solicitação, 1 documento, todas as
  chamadas com o mesmo `documentoId`/`chaveAcesso`/status final. Conexões
  físicas reais documentadas (pool `max=10` sem configuração explícita): a
  50 ou 100 chamadas lógicas, no máximo 10 conexões físicas simultâneas; as
  demais aguardam na fila interna do driver (`waitingCount` 40 e 90,
  respectivamente).
- Recuperação de órfãs sob disputa real: N workers por uma única órfã →
  exatamente 1 retoma; N workers por múltiplas órfãs → cada uma retomada
  exatamente uma vez, nenhuma pulada, nenhuma duplicada.
- Duplicidade de solicitações (achado histórico): não reproduzida em nenhuma
  das 5 execuções completas desta etapa.

### 4.4 `npm audit`

Raiz do monorepo: produção (`--omit=dev`) e completo — **0 vulnerabilidades**
em ambos.

### 4.5 Segredos/certificados e escopo do `git status`/`git diff`

- Nenhum certificado real, credencial real ou dado de cliente usado ou
  tocado.
- `.env` e os arquivos de certificado fictício de teste
  (`tests/fixtures/certificado-teste/*`) continuam corretamente ignorados
  pelo Git (`git status --ignored`).
- `git diff --stat` confirma que, dos arquivos de produção já rastreados,
  apenas `emissao.ts` e `schema.ts` (schema simulado) foram alterados por
  esta sessão — as demais alterações presentes no working tree são de uma
  etapa anterior não commitada, preexistente ao início desta sessão.
- Nenhuma migration real, RLS, GRANT ou configuração do Supabase foi tocada.

## 5. Limitações remanescentes

- A Situação 2 do Bloco C (documento preso em `pendente_retorno` para
  sempre, sem reconciliação) continua sem nenhuma rota de recuperação —
  decisão explícita de escopo, dependente do achado M4.
- `recuperarUmaSolicitacaoOrfa` não tem nenhum agendador/job automático —
  preparação de arquitetura, não automação, conforme pedido.
- O cooldown de reivindicação (10s) é uma escolha de design baseada nas
  durações observadas até aqui (provider mock) — deve ser reavaliado quando
  houver um provider real.
- A duplicidade de solicitações original (Etapa 5.8/5.9) permanece
  formalmente inconclusiva, nunca definitivamente descartada.
- Achados M1 (fila sem `worker_id`/lock) e M4 (reconciliação com o provider)
  continuam fora de escopo, inalterados desde etapas anteriores.

## 6. Conclusão

Todos os blocos pedidos foram executados. O achado mais significativo desta
etapa foi encontrado e corrigido dentro da própria etapa (duplicidade real
na recuperação de órfãs, nunca reprodutível em pg-mem, só sob concorrência
genuína contra PostgreSQL) — exatamente o tipo de problema que a exigência
de testar contra PostgreSQL real, repetidamente, foi desenhada para capturar.
A suspeita de duplicidade de solicitações da Etapa 5.8/5.9 permanece
inconclusiva, sem nova evidência a favor de sua existência. A Situação 2 do
Bloco C permanece deliberadamente não implementada, documentada como
proposta dependente do achado M4.

**Nenhum commit ou push foi feito nesta rodada. Etapa 6 permanece bloqueada
e não autorizada.** Aguardando avaliação do usuário antes de qualquer
próximo passo.

## 7. Nota de atualização (Etapa 5.11)

A auditoria técnica independente solicitada após esta etapa
(`RELATORIO_AUDITORIA_ETAPA_5_10.md`) encontrou **dois achados críticos** no
protocolo de reivindicação descrito na seção 1/Bloco C acima: o cooldown de
10s **estreitava**, mas não fechava estruturalmente, a janela de
exclusividade entre dois workers concorrentes (achado 1), e a checagem
"já resolvida por outro caminho" não cobria o caso de um documento já criado
cujo vínculo com a solicitação havia se perdido por um crash anterior
(achado 2) — ambos demonstrados empiricamente contra PostgreSQL real, sem
exigir volume de concorrência artificial. A Etapa 5.11
(`RELATORIO_ETAPA_5_11.md`, `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md`)
implementou a correção: um fencing token (`recuperacao_epoca`) e
`INSERT ... ON CONFLICT (solicitacao_id) DO NOTHING RETURNING id` no
documento fiscal. O restante desta etapa (Blocos A, B, D, E) permanece
correto e inalterado — este relatório não foi reescrito, apenas
complementado por esta nota.
