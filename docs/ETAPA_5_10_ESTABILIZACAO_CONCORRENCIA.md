# Etapa 5.10 — Correção da concorrência, idempotência e preparação para recuperação segura

Este documento descreve as correções implementadas a partir dos achados da
auditoria independente (chat, não registrada em arquivo) e do diagnóstico
forense da Etapa 5.9 (`RELATORIO_DIAGNOSTICO_ETAPA_5_9.md`). Não substitui
nenhum documento anterior — complementa `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md`
e `docs/ETAPA_5_7_POSTGRESQL_REAL.md` (ambos atualizados com uma nota de
remissão a este documento).

## 1. Bloco A — divergência de estado final entre chamadas concorrentes (corrigido)

### 1.1 Problema

A Etapa 5.9 confirmou, com uma linha do tempo real, que existia uma segunda
janela de corrida além da já corrigida na Etapa 5.8: entre o momento em que
`documento_id` é vinculado à solicitação e o momento em que o resultado da
autorização é de fato aplicado (`aplicarResultadoAutorizacao`), o documento
existe mas seu `status` ainda é `'pendente_retorno'`. Uma chamada concorrente
que lesse esse status e o devolvesse como se fosse definitivo estaria
entregando um instantâneo transitório, nunca o resultado fiscal final.

### 1.2 Correção

As duas janelas (Etapa 5.8: documento ainda não existe; Etapa 5.9: documento
existe mas ainda `pendente_retorno`) foram unificadas em um único orçamento
de espera. A antiga `aguardarDocumentoDaSolicitacao` (só esperava
`documento_id` aparecer) foi substituída por `aguardarResolucaoFinal`
(`apps/fiscal-api/src/servicos/emissao.ts`): mesmas 40 tentativas de 25ms
(~1s total, **nunca dobrado**), mas a condição de parada agora é
`documento_id` preenchido **E** `status !== 'pendente_retorno'`. Ao esgotar
o prazo sem uma resolução não-transitória, `emitirDocumentoSimulado` sempre
devolve o **mesmo** placeholder `{ documentoId: null, chaveAcesso: null,
status: "processando", reutilizadoPorIdempotencia: true }`, nos dois casos
(documento inexistente ou documento ainda `pendente_retorno`) — eliminando a
inconsistência de dois valores diferentes para o mesmo significado prático
proposta na seção 5 de `RELATORIO_DIAGNOSTICO_ETAPA_5_9.md`.

### 1.3 Prova

- `apps/fiscal-api/src/test/contratoResolucao.test.ts` (pg-mem): insere
  diretamente um documento preso em `pendente_retorno` e confirma que uma
  chamada concorrente, ao esgotar o prazo, recebe `"processando"` — nunca o
  status transitório bruto.
- `apps/fiscal-api/src/testeIntegracaoPg/idempotenciaConcorrente.test.ts`
  (PostgreSQL real): 2/10/50/100 chamadas simultâneas com a mesma chave —
  todas reportam o **mesmo** estado final (`autorizado`), reconfirmado em 5
  execuções completas e independentes desta etapa (0 falhas).

## 2. Bloco B — hash de idempotência e ordem dos itens

### 2.1 Decisão sobre `cenarioSimulado`

Mantido **fora** do hash — decisão já recomendada no diagnóstico (Etapa 5.9,
seção 7), agora formalizada em código (comentário extenso em
`calcularPayloadHash`, `emissao.ts`) e testada explicitamente
(`hashIdempotencia.test.ts`, teste "cenarioSimulado fica FORA do hash"):
reutilizar a mesma chave com `cenarioSimulado` diferente é absorvido como
idempotente — o cenário da **primeira** chamada prevalece, a segunda nunca
reautoriza nem rejeita.

### 2.2 Decisão sobre ordem dos itens

A análise de `packages/fiscal-core/src/xml/buildNFCe.ts` confirmou que
`nItem` é atribuído de forma puramente **posicional**
(`"@nItem": String(idx + 1)`, a partir do índice no array `itens`) — a ordem
não tem nenhum efeito tributário/semântico, só determina qual item recebe
qual número de sequência no XML gerado.

Com base nisso: itens em ordem diferente, mesmo conjunto e conteúdo, **são
tratados como o mesmo conteúdo fiscal** para fins de idempotência. O hash
agora canonicaliza os itens antes de calcular (`canonicalizarItem`: cada
item é serializado com suas próprias chaves em ordem alfabética; o array de
itens canonicalizados é então ordenado lexicograficamente) — mas **a ordem
original de `input.itens` nunca é alterada**: só uma cópia é reordenada,
usada exclusivamente para o cálculo do hash. Quem monta o XML
(`criarEAutorizarDocumento`) continua recebendo `input.itens` exatamente na
ordem em que foi enviado.

### 2.3 Prova

`apps/fiscal-api/src/test/hashIdempotencia.test.ts` (pg-mem, 8 testes) — os
7 cenários pedidos (mesma ordem / ordem diferente / itens diferentes /
quantidade diferente / valor diferente / emitente diferente / série
diferente) mais a confirmação do item 2.1. Destaque: o teste "Hash - 2"
confirma não só que a reordenação é idempotente, mas que o XML persistido
reflete a ordem **original da chamada vencedora** — nunca a ordem
canonicalizada usada só para o hash.

## 3. Bloco C — solicitações órfãs

### 3.1 Situação 1 (solicitação criada, documento nunca criado) — implementada

Novo módulo `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts`, exportando
`recuperarUmaSolicitacaoOrfa(db, provider, opcoes?)`. Elegibilidade: `
documento_id IS NULL`, `criado_em` mais antiga que `LIMIAR_ORFA_PADRAO_MS`
(5000ms — generosamente maior que qualquer duração de processamento
observada nos diagnósticos, para nunca competir com uma chamada normal só
"demorando"), e `tentativas_recuperacao < MAX_TENTATIVAS_RECUPERACAO` (3).

**Nunca é chamada automaticamente** por nenhum fluxo existente — é uma
função exportada, de invocação controlada, pensada para um futuro
job/scheduler ainda não implementado (fora do escopo desta etapa: esta
etapa prepara a arquitetura, não a automação).

Protocolo de reivindicação (ver achado corrigido na seção 3.2 abaixo):
`SELECT ... FOR UPDATE` (sem `SKIP LOCKED`, mesmo motivo/padrão de
`fila.ts` — pg-mem não suporta a cláusula) marca a tentativa e grava
`recuperacao_reivindicada_em = now()` **dentro da mesma transação curta**
que detém o lock; a criação do documento em si
(`criarEAutorizarDocumento`, reaproveitada de `emissao.ts` sem nenhuma
lógica paralela) roda **fora** dessa transação, depois do commit.

### 3.2 Achado e correção: duplicidade real sob concorrência genuína (corrigida nesta própria etapa)

A primeira versão da reivindicação usava só `tentativas_recuperacao` como
sinal de exclusividade. Um teste de concorrência real contra PostgreSQL
(múltiplos workers via `Promise.all` chamando `recuperarUmaSolicitacaoOrfa`
para a mesma órfã) expôs o seguinte: um worker bloqueado no mesmo
`SELECT ... FOR UPDATE` destrava assim que o primeiro faz `COMMIT`, e
reavalia o `WHERE` contra a linha **já committada** — como
`tentativas_recuperacao` acabara de ir de `0` para `1` (ainda
`< MAX_TENTATIVAS_RECUPERACAO = 3`), a linha **continuava elegível**, e o
segundo worker a reivindicava de novo, chamando `criarEAutorizarDocumento`
uma segunda vez para a **mesma** solicitação — violando
`UNIQUE(solicitacao_id)` (achado M3) com um erro bruto do driver.

**Isso nunca é reprodutível em pg-mem** (motor single-threaded, nunca há
concorrência real) — só apareceu contra PostgreSQL real, exatamente o tipo
de achado que a Etapa 5.9/5.10 foi desenhada para capturar.

**Correção**: nova coluna `recuperacao_reivindicada_em timestamptz` em
`solicitacoes_emissao` (schema simulado local,
`packages/database/src/simulacao/schema.ts` — não é uma migration real).
A cláusula `WHERE` da reivindicação passou a exigir também
`recuperacao_reivindicada_em IS NULL OR recuperacao_reivindicada_em < now() -
intervalo de cooldown` (`COOLDOWN_REIVINDICACAO_MS = 10_000`, generosamente
maior que qualquer duração observada de `criarEAutorizarDocumento` — dezenas
a poucas centenas de ms). Isso fecha a janela entre o commit da
reivindicação e o commit da criação do documento: enquanto "recente", a
linha fica fora de qualquer nova seleção. Se o próprio processo de retomada
também morrer antes de criar o documento, uma chamada **futura** (após o
cooldown) ainda pode tentar de novo — até `MAX_TENTATIVAS_RECUPERACAO` —
nunca ficando permanentemente travada.

Reconfirmado, após a correção, em **5 execuções completas e independentes**
da suíte PostgreSQL real (39/39 cada), incluindo dois testes dedicados de
disputa real: N workers por uma única órfã (exatamente um a retoma) e N
workers por múltiplas órfãs (cada uma retomada exatamente uma vez, nenhuma
pulada, nenhuma duplicada).

> **Nota de atualização (Etapa 5.11 — ver `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md`
> e `RELATORIO_AUDITORIA_ETAPA_5_10.md`):** a frase "fecha a janela" acima
> **superestimava** a garantia real desta correção. A auditoria independente
> da Etapa 5.10 (achados críticos 1 e 2) demonstrou, com diagnósticos
> empíricos reproduzíveis contra PostgreSQL real, que o cooldown por si só
> **estreita**, mas nunca fecha estruturalmente, a janela entre o commit da
> reivindicação e o commit da criação do documento — um segundo worker podia
> reivindicar de novo após o cooldown expirar mesmo com o primeiro ainda em
> andamento, produzindo um erro `23505` bruto e, num cenário sem nenhuma
> concorrência, uma solicitação já atendida (documento existente, vínculo
> perdido por um crash anterior) também disparava o mesmo erro. A Etapa 5.11
> corrigiu ambos os achados: um fencing token (`recuperacao_epoca`) permite a
> um worker detectar que perdeu a reivindicação e abortar antes de concluir, e
> o `INSERT` do documento passou a usar `ON CONFLICT (solicitacao_id) DO
> NOTHING RETURNING id`, tratando a colisão de forma graciosa em vez de
> propagar uma exceção bruta. Esta seção permanece como registro histórico do
> raciocínio da própria Etapa 5.10 — não foi reescrita.

### 3.3 Situação 2 (documento criado e vinculado, autorização nunca concluída) — NÃO implementada (proposta)

Mantida deliberadamente fora de implementação, conforme pedido. Estado
persistido: `documentos_fiscais.status = 'pendente_retorno'` para sempre,
`solicitacoes_emissao.documento_id` já preenchido.

Garantia estrutural já vigente e testada nesta etapa
(`contratoResolucao.test.ts`, segundo teste): `recuperarUmaSolicitacaoOrfa`
**nunca** pode tocar uma solicitação nessa situação — a própria cláusula
`WHERE documento_id IS NULL` a exclui estruturalmente, não por uma
verificação de estado em tempo de execução. Nenhum outro mecanismo do
sistema (fila, `emitirDocumentoSimulado`) jamais re-chama
`provider.autorizar()` para um documento já criado.

**Fluxo de reconciliação proposto (não implementado)**:

1. Um job futuro (fora do escopo) identificaria documentos em
   `pendente_retorno` há mais de um limiar de tempo.
2. Para cada um, chamaria **primeiro** `provider.consultarSituacao()` (já
   existe no contrato `FiscalAuthorizationProvider` — achado M4, Etapa 5.6,
   nunca chamado em nenhum fluxo hoje) — **nunca** `provider.autorizar()`
   diretamente.
3. Resultados **conclusivos** de `consultarSituacao()` (ex.: a SEFAZ
   confirma que o documento foi autorizado, ou confirma que nunca recebeu a
   transmissão) poderiam atualizar o status diretamente, sem nova
   transmissão.
4. Resultados **inconclusivos** (provider indisponível, resposta ambígua)
   devem manter o documento em `pendente_retorno` ou movê-lo para
   `situacao_desconhecida` — **nunca** reautorizar cegamente, pelo mesmo
   motivo que uma segunda transmissão fiscal real seria um risco de negócio
   grave se o provider fosse a SEFAZ verdadeira.
5. Este fluxo depende do achado M4 (nunca implementado) como pré-requisito
   bloqueante — permanece assim nesta etapa.

## 4. Bloco D — duplicidade de solicitações (Etapa 5.8/5.9): status mantido

A suspeita original (Etapa 5.8, posteriormente investigada na Etapa 5.9 com
~7.400 chamadas concorrentes adicionais sem reprodução) **continua
classificada como inconclusiva** — não foi reproduzida nesta etapa também,
em nenhuma das execuções (5 execuções completas de 2/10/50/100 chamadas
simultâneas contra a mesma chave, todas com exatamente 1 solicitação e 1
documento persistidos). **Não é declarada definitivamente descartada**,
apenas sem nova evidência a favor de sua existência.

Isso é um achado **distinto** da duplicidade de documentos fiscais
encontrada e corrigida nesta própria etapa (seção 3.2) — aquela era real,
nova (introduzida pelo próprio código novo desta etapa, não uma recorrência
de um achado anterior), e foi confirmada e corrigida, não apenas
"inconclusiva".

Conexões físicas reais documentadas por instrumentação direta
(`pool.totalCount`/`idleCount`/`waitingCount`) durante a rajada de 2/10/50/100
chamadas (`idempotenciaConcorrente.test.ts`):

| Chamadas lógicas | totalCount | waitingCount |
|---|---|---|
| 2 | 2 | 0 |
| 10 | 10 | 0 |
| 50 | 10 | 40 |
| 100 | 10 | 90 |

Confirma exatamente o que já era esperado por leitura de código (pool sem
`max` configurado = 10, padrão da biblioteca `pg`): a 50 ou 100 chamadas
lógicas, nunca mais que 10 rodam com conexão física simultânea própria; as
demais aguardam na fila interna do driver. Nenhuma chamada submetida é
apresentada como se fosse uma conexão física simultânea quando o pool não
permite isso.

## 5. Bloco E — matriz de testes de falha/recuperação

| Cenário pedido | Cobertura |
|---|---|
| Vencedora completando normalmente | `idempotenciaConcorrente.test.ts` (P1, 2/10/50/100), `hashIdempotencia.test.ts` |
| Chamadas concorrentes durante criação do documento | `idempotenciaConcorrente.test.ts` (P1) — janela 2 do diagnóstico |
| Chamadas concorrentes durante autorização | `idempotenciaConcorrente.test.ts` (P1) — janela 3 do diagnóstico |
| Timeout antes de qualquer transmissão | `transacoesFalhas.test.ts` ("falha simulada apos criar solicitacao"), `recuperacaoOrfas.test.ts` |
| Timeout após possível transmissão | `contratoResolucao.test.ts` (documento em `pendente_retorno`, nunca exposto como final) |
| Provider indisponível | `M2 - falha comprovadamente anterior a transmissao` (pg-mem, Etapa 5.6) |
| Rejeição fiscal | `P1 - repetir apos documento REJEITADO`, `hashIdempotencia.test.ts` |
| Situação desconhecida | `M2` + `P1 - repetir apos situacao_desconhecida` |
| Processo interrompido antes da criação do documento | `transacoesFalhas.test.ts` ("falha apos criar solicitacao"), `recuperacaoOrfas.test.ts` (pg-mem e PostgreSQL real) |
| Processo interrompido após documento criado/vinculado | `transacoesFalhas.test.ts` ("falha apos criar documento") — permanece sem recuperação automática, por design (Situação 2) |
| Retomada de solicitação comprovadamente não transmitida | `recuperacaoOrfas.test.ts` (pg-mem: 6 testes; PostgreSQL real: 4 testes, incluindo disputa concorrente real) |
| Tentativa de reprocessamento de documento potencialmente transmitido | `contratoResolucao.test.ts` (segundo teste) — `recuperarUmaSolicitacaoOrfa` nunca toca a solicitação |

Garantias confirmadas por teste, nunca apenas por leitura de código: situação
desconhecida nunca vira rejeição; rejeição fiscal nunca se confunde com erro
de comunicação; um documento potencialmente transmitido nunca é reautorizado
automaticamente; a chave de idempotência é preservada através de toda
recuperação; nenhum documento duplicado é criado em nenhum cenário testado
(incluindo sob disputa concorrente real).

## 6. Resumo do que foi corrigido vs. apenas documentado vs. ainda pendente

| Item | Situação |
|---|---|
| Divergência de status final (Bloco A) | **Corrigido e testado** (pg-mem + PostgreSQL real) |
| Canonicalização do hash / ordem dos itens (Bloco B) | **Corrigido e testado** |
| Decisão sobre `cenarioSimulado` no hash | **Documentada e testada** (comportamento já existente, agora explícito) |
| Recuperação de órfãs — Situação 1 (Bloco C) | **Implementada e testada** (pg-mem + PostgreSQL real, incluindo concorrência real) |
| Duplicidade de documentos na recuperação de órfãs | **Achado NOVO desta etapa, corrigido e reconfirmado 3x** |
| Reconciliação — Situação 2 (Bloco C) | **Apenas proposta, não implementada** — depende do achado M4 (não implementado) |
| Duplicidade de solicitações (Etapa 5.8/5.9) | **Continua inconclusiva** — não reproduzida nesta etapa |
| Matriz de testes de falha/recuperação (Bloco E) | **Completa** — ver seção 5 |

## 7. Riscos remanescentes

- A Situação 2 (documento preso em `pendente_retorno` para sempre) continua
  sem nenhuma rota de recuperação ou alerta — permanece um risco operacional
  conhecido, documentado, não resolvido nesta etapa por decisão explícita de
  escopo (depende de M4).
- O cooldown de reivindicação (`COOLDOWN_REIVINDICACAO_MS = 10_000`) é uma
  escolha de design baseada nas durações observadas até aqui (mock,
  dezenas/poucas centenas de ms) — deve ser reavaliado quando houver um
  provider real, cuja latência pode ser maior.
- `recuperarUmaSolicitacaoOrfa` não tem nenhum agendador/job automático —
  precisa ser invocada manualmente ou por uma futura rotina, ainda não
  construída.
- A duplicidade de solicitações original permanece formalmente inconclusiva
  (nunca definitivamente descartada).

> **Nota de atualização (Etapa 5.11):** o segundo risco listado acima (cooldown
> como suposta garantia de exclusividade) foi **corrigido** — ver
> `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md`. Os demais riscos desta lista
> (Situação 2, ausência de agendador automático, duplicidade de solicitações
> inconclusiva) permanecem exatamente como descritos aqui, fora do escopo da
> Etapa 5.11.
