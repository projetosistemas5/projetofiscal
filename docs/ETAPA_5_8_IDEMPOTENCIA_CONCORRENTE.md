# Etapa 5.8 — Correção de idempotência concorrente e endurecimento defensivo

Este documento descreve a correção do achado **P1** (janela de corrida na
idempotência de `emitirDocumentoSimulado`, registrada em
`RELATORIO_ETAPA_5_7.md`) e os endurecimentos defensivos **M5** e **M6**
(achados da própria auditoria da Etapa 5.6). Não substitui
`docs/ETAPA_5_7_POSTGRESQL_REAL.md` — complementa-o.

> **ATUALIZAÇÃO — Etapa 5.10**: a correção de P1 descrita abaixo (seção 1)
> era **incompleta** — cobria só a espera por `documento_id` aparecer, nunca
> a janela seguinte (documento já vinculado, mas ainda em
> `pendente_retorno`). A Etapa 5.9 encontrou essa segunda janela por
> diagnóstico forense; a Etapa 5.10 a corrigiu, unificando as duas esperas em
> uma única função (`aguardarResolucaoFinal`, antiga
> `aguardarDocumentoDaSolicitacao`). Ver
> `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md` para a descrição completa.
> A tabela da seção 1.5 abaixo permanece como registro histórico do que foi
> testado **nesta** etapa (5.8) — não implica que a garantia ali descrita
> fosse, à época, completa.

## 1. P1 — idempotência concorrente

### 1.1 Problema original

`emitirDocumentoSimulado` (`apps/fiscal-api/src/servicos/emissao.ts`) fazia um
padrão "verificar se já existe, depois inserir" **não atômico**: um
`SELECT` seguido, se nada fosse encontrado, de um `INSERT` simples. Entre o
`SELECT` e o `INSERT` de uma chamada, outra chamada concorrente com a mesma
chave de idempotência podia inserir sua própria linha primeiro. Contra
pg-mem (motor single-threaded) essa corrida nunca se manifestava. Contra
PostgreSQL real, sob concorrência genuína (duas chamadas via `Promise.all`,
cada uma com sua própria conexão), a corrida existia na teoria, mas os
testes da Etapa 5.7 nunca chegaram a exercitar o caminho de erro bruto.

### 1.2 Causa técnica

Ausência de uma operação atômica de "inserir se não existir" resolvida pelo
próprio banco. O `UNIQUE(sistema_comercial_id, estabelecimento_id,
identificador_idempotencia)` já existia como última linha de defesa (nunca
permitiria duas linhas conflitantes), mas nada tratava explicitamente a
violação — um `INSERT` perdedor da corrida teria propagado o erro bruto do
driver (`duplicate key value violates unique constraint ...`) para quem
chamou, em vez de uma resposta idempotente coerente.

### 1.3 Solução implementada

Duas camadas, nessa ordem, em `registrarOuRecuperarSolicitacao` (nova função
em `emissao.ts`):

1. **Leitura rápida (`buscarSolicitacaoExistente`)**: um `SELECT` simples
   cobre toda reutilização **legítima** de uma chave já usada antes
   (resolvida ou não). Se o `payload_hash` da nova chamada não bater com o
   da solicitação encontrada, lança `ConflitoIdempotenciaError` imediatamente
   (mesma chave, conteúdo diferente).
2. **Só se a leitura rápida não encontrar nada**: `INSERT ... ON CONFLICT
   (sistema_comercial_id, estabelecimento_id, identificador_idempotencia) DO
   NOTHING RETURNING id`. O próprio banco decide atomicamente:
   - `rows.length === 1` → esta chamada **venceu** a corrida; prossegue para
     numerar, montar XML, assinar e chamar o provider normalmente.
   - `rows.length === 0` → esta chamada **perdeu** a corrida (uma chamada
     concorrente inseriu primeiro); faz uma releitura (nunca um `catch` de
     erro bruto do driver) e decide entre devolver o resultado da vencedora
     (hash igual) ou `ConflitoIdempotenciaError` (hash diferente).

Quando uma chamada perde a corrida e a vencedora ainda não terminou de criar
o documento (`documento_id` ainda `NULL` em `solicitacoes_emissao`), uma
nova função `aguardarDocumentoDaSolicitacao` faz um **polling curto e
limitado** (até 40 tentativas de 25 ms, ~1 s no total) pela coluna
`documento_id` — nunca um lock global, nunca uma espera indefinida. Se o
documento aparecer a tempo, todas as chamadas concorrentes recebem o mesmo
documento lógico (`documentoId`, `chaveAcesso`, `status` idênticos,
`reutilizadoPorIdempotencia: true`). Se o tempo se esgotar, a chamada recebe
um resultado transicional `status: "processando"` (nunca um erro, nunca um
documento fabricado) — exatamente como antes da correção quando a
solicitação já existia sem documento ainda vinculado.

A diferenciação de erros é explícita, nunca um `catch` genérico:
- **Conflito de idempotência** (mesma chave, conteúdo diferente) →
  `ConflitoIdempotenciaError`, tratado como `409` na camada HTTP
  (inalterado desta etapa).
- **Nenhuma linha após `ON CONFLICT` e nenhuma linha na releitura** (cenário
  que só ocorreria com um rollback concorrente de outra transação) → erro
  explícito e descritivo, nunca silenciado.
- **Erro de conexão/transação** → propaga sem tratamento especial (já
  tratado genericamente pela camada HTTP, inalterado).

### 1.4 Compatibilidade pg-mem × PostgreSQL real

Foi confirmado, por scripts isolados de diagnóstico, que o pg-mem relata
incorretamente o `RETURNING` de um `INSERT ... ON CONFLICT DO NOTHING` como
se a linha tivesse sido inserida, mesmo quando o conflito ocorreu de
verdade (`rows.length === 1` mesmo em conflito real) — a supressão da
inserção em si continua correta (a tabela nunca duplica a linha), só o sinal
de `RETURNING` está errado.

Essa limitação **não precisou de nenhum código diferente entre os dois
motores**: como o pg-mem é single-threaded (nunca há duas chamadas
executando de verdade ao mesmo tempo), a leitura rápida do passo 1 sempre
intercepta qualquer chave já existente **antes** do `INSERT` rodar — o
`INSERT` só é alcançado, contra pg-mem, quando a chave é genuinamente nova,
caso em que não há conflito e o bug nunca se manifesta. Contra PostgreSQL
real, o `RETURNING` se comporta corretamente (confirmado nesta etapa) — e é
exatamente ali que a corrida de verdade é resolvida. A mesma função,
sem nenhum `if (motor === "pg-mem")`, é correta em ambos.

### 1.5 Resultados dos testes (PostgreSQL real)

Todos em `apps/fiscal-api/src/testeIntegracaoPg/idempotenciaConcorrente.test.ts`,
executados com conexões/transações independentes reais (`Promise.all`),
verificando diretamente no banco (contagem de linhas, `documentoId`,
`chaveAcesso`, `status`, numeração) — nunca apenas o retorno da chamada:

| Cenário | Resultado |
|---|---|
| 2 requisições simultâneas, mesma chave, mesmo conteúdo | 1 solicitação, 1 documento, ambas recebem o mesmo `documentoId`/status (`autorizado`) |
| 10 requisições simultâneas, mesma chave, mesmo conteúdo | 1 solicitação, 1 documento, todas as 10 recebem o mesmo `documentoId`/status |
| 50 requisições simultâneas, mesma chave, mesmo conteúdo | 1 solicitação, 1 documento, todas as 50 recebem o mesmo `documentoId`/status, exatamente 1 número consumido |
| 2 requisições simultâneas, mesma chave, conteúdo DIFERENTE | 1 sucede, 1 recebe `ConflitoIdempotenciaError` (nunca erro bruto do driver); documento original preservado; 1 solicitação/1 documento no banco |
| Requisições concorrentes com chaves DIFERENTES | Nunca interferem entre si; cada uma gera sua própria solicitação/documento |
| Repetir após documento `autorizado` | Mesmo `documentoId`/status devolvido, `reutilizadoPorIdempotencia: true`, nenhuma linha nova |
| Repetir após documento `rejeitado` | Mesmo `documentoId`/status devolvido, sem nova tentativa |
| Repetir após `situacao_desconhecida` | Mesmo `documentoId`/status devolvido, sem nova tentativa de autorização, nenhuma nova linha `pendente` em `fila_processamento` |

Todos os cenários acima: **aprovados**, sem exceção, contra PostgreSQL real.

## 2. M5 — fila nunca reprocessa documento em `situacao_desconhecida`

### 2.1 Problema

O guard de "já resolvido" em `fila.ts` usava uma cadeia `||` manual
(`status === "cancelado" || status === "autorizado" || status === "rejeitado"`)
que **não incluía** `situacao_desconhecida` — um item de fila `pendente`
apontando para um documento já em `situacao_desconhecida` (estado
inconsistente, nunca deveria existir em operação normal, mas é uma
salvaguarda defensiva) seria reprocessado e poderia re-disparar uma
autorização para um documento cujo resultado fiscal real já é desconhecido.

### 2.2 Solução

Novo conjunto nomeado `STATUS_DOCUMENTO_JA_RESOLVIDOS = new Set(["cancelado",
"autorizado", "rejeitado", "situacao_desconhecida"])`, substituindo a cadeia
`||` inline. `pendente_retorno` e `erro_comunicacao` continuam **fora** desse
conjunto deliberadamente — esses dois estados devem continuar sendo
reprocessados normalmente.

### 2.3 Teste

`apps/fiscal-api/src/test/fila.test.ts` — novo teste "Fila - M5" usa um
provider espião cujo `autorizar()` sempre lança (nunca deveria ser chamado),
com `consultarSituacao`/`cancelar` delegados ao provider real. Com um
documento em `situacao_desconhecida` e uma tarefa `pendente` inconsistente
apontando para ele, o teste prova que o guard intercepta **antes** de
qualquer tentativa de autorização — a fila termina `concluida`, o documento
permanece em `situacao_desconhecida`, e o provider espião nunca é chamado.
Isso prova o comportamento, não apenas o infere.

A reconciliação com o provider (consultar o estado real na SEFAZ antes de
decidir o que fazer com um documento em `situacao_desconhecida`) continua
**fora do escopo** desta etapa — é o achado M4, documentado desde a Etapa
5.6, não implementado.

## 3. M6 — `cenario_simulado` sem CHECK e mock que resolve valores desconhecidos

### 3.1 Problema

`cenario_simulado` (coluna de `documentos_fiscais`, usada só no ambiente de
simulação para orientar o `MockFiscalAuthorizationProvider`) não tinha
nenhum `CHECK` no schema simulado — qualquer string passava. Pior: o mock
tinha um `case "autorizacao": default:` combinado, então qualquer cenário
não reconhecido silenciosamente virava uma autorização simulada bem-sucedida,
nunca um erro.

### 3.2 Solução

- `CENARIOS_SIMULADOS` (array de valores válidos) passou a existir em um
  único lugar: `packages/fiscal-core/src/autorizacao/tipos.ts`. O tipo
  `CenarioSimulado` agora é **derivado** desse array
  (`(typeof CENARIOS_SIMULADOS)[number]`), não mais escrito à mão
  separadamente — elimina a possibilidade de o tipo e a lista de valores
  divergirem.
- `apps/fiscal-api/src/servicos/tiposApi.ts` (Zod) e
  `packages/database/src/simulacao/schema.ts` (SQL `CHECK`) passaram a
  **importar** essa mesma constante, em vez de manter cada um sua própria
  cópia da lista.
- O `CHECK` gerado em `schema.ts` é
  `cenario_simulado IN ('autorizacao', 'rejeicao_781', ...)` — e, por ser um
  `CHECK` comum (não `NOT NULL`), `NULL` continua permitido (comportamento
  correto do SQL padrão: um `CHECK` nunca rejeita `NULL`).
- `MockFiscalAuthorizationProvider.autorizar()` teve o `case "autorizacao":`
  separado do `default:` — o `default` agora lança
  `CenarioSimuladoInvalidoError` (nova classe exportada), nunca resolve um
  cenário desconhecido para sucesso, rejeição ou erro de comunicação.

### 3.3 Testes

- `apps/fiscal-api/src/test/validacaoCenarioSimulado.test.ts` (pg-mem, 3
  testes): cada valor de `CENARIOS_SIMULADOS` é aceito pelo mock sem lançar;
  um cenário desconhecido lança `CenarioSimuladoInvalidoError`; um
  `cenario_simulado` inválido inserido diretamente no pg-mem é rejeitado
  pelo `CHECK` (confirmado: 0 linhas persistem), e um valor válido inserido
  logo em seguida continua funcionando normalmente.
- `apps/fiscal-api/src/testeIntegracaoPg/integridade.test.ts` (PostgreSQL
  real, 1 teste novo): um `cenario_simulado` inválido é rejeitado
  (`violates check constraint`), e omitir a coluna (`NULL`) é aceito — essa
  segunda parte só é testada contra PostgreSQL real, nunca contra pg-mem
  (ver limitação abaixo).

### 3.4 Limitação conhecida do pg-mem documentada (não corrigida — é do motor de teste, não do projeto)

Confirmado por script isolado de diagnóstico, cruzado com uma instância
descartável de PostgreSQL real: o avaliador de `CHECK` do pg-mem trata
incorretamente um valor `NULL` em uma coluna como **violação** do `CHECK`,
quando o SQL padrão (e o PostgreSQL real, confirmado) nunca rejeita `NULL`
em um `CHECK` comum (lógica de três valores: `NULL IN (...)` nunca avalia
para `FALSE`, só para `UNKNOWN`, e `UNKNOWN` nunca falha um `CHECK`). Por
isso, a asserção "omitir `cenario_simulado` continua válido" é testada
apenas contra PostgreSQL real (`integridade.test.ts`), nunca contra pg-mem —
testá-la contra pg-mem produziria uma falha de teste espúria, não uma falha
real do projeto. Documentado também no cabeçalho de
`validacaoCenarioSimulado.test.ts`.

## 4. Preservação das garantias anteriores

Nenhuma garantia já testada em etapas anteriores foi alterada:
numeração atômica, isolamento por estabelecimento, transições de estado
(`pendente_retorno` → `autorizado`/`rejeitado`/`erro_comunicacao`/
`situacao_desconhecida`), assinatura/validação XSD do XML, restrições de
bind da API local (`127.0.0.1`) — todas continuam cobertas pelos mesmos
testes de antes, agora re-executados e aprovados (ver `RELATORIO_ETAPA_5_8.md`
para os números). `consultarSituacao()` do provider continua nunca chamado
(M4, fora do escopo).

## 5. Dependência nova entre pacotes

`packages/database` passou a depender de `@motor-fiscal/fiscal-core`
(unidirecional — `fiscal-core` não depende de `database`, sem
circularidade), apenas para importar `CENARIOS_SIMULADOS` ao montar o
`CHECK` do schema simulado.
