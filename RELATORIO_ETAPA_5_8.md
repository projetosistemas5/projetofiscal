# RELATÓRIO — Etapa 5.8: Correção de idempotência concorrente e endurecimento defensivo

> Ver também `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md` para a descrição
> técnica completa das correções, e `docs/ETAPA_5_7_POSTGRESQL_REAL.md`
> (atualizado nesta etapa) para a infraestrutura de testes PostgreSQL real.
> Este relatório foca em resultados, decisões e pendências.

> **ATUALIZAÇÃO — Etapa 5.9/5.10**: a seção 6.1 abaixo afirma que todas as
> chamadas concorrentes recebiam "o mesmo `status`" sob 2/10/50 requisições —
> isso se sustentou nos testes **desta** etapa, mas a investigação forense da
> Etapa 5.9 (`RELATORIO_DIAGNOSTICO_ETAPA_5_9.md`) encontrou, com
> instrumentação mais fina, uma segunda janela de corrida (entre o vínculo do
> documento e a aplicação do resultado da autorização) que podia, em raras
> execuções sob concorrência mais alta, fazer uma chamada perdedora observar
> `pendente_retorno` em vez do estado final. Corrigido na Etapa 5.10 (ver
> `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`). A garantia "mesmo status
> final para todas as chamadas" só deve ser considerada comprovada a partir
> da Etapa 5.10, não desta.

## 1. Problema original (achado P1, registrado em RELATORIO_ETAPA_5_7.md)

`emitirDocumentoSimulado` (`apps/fiscal-api/src/servicos/emissao.ts`) usava
um padrão "verificar se já existe, depois inserir" **não atômico** para
tratar idempotência: um `SELECT` seguido, se nada fosse encontrado, de um
`INSERT` simples. Entre o `SELECT` e o `INSERT` de uma chamada, outra
chamada concorrente com a mesma chave de idempotência podia inserir sua
própria linha primeiro — a chamada perdedora propagaria então o erro bruto
de violação de `UNIQUE` do driver `pg`, em vez de receber uma resposta
idempotente coerente.

## 2. Causa técnica

Ausência de uma operação atômica de "inserir se não existir" resolvida pelo
próprio banco (`INSERT ... ON CONFLICT ... DO NOTHING`), e de tratamento
explícito para a chamada perdedora dessa corrida. O `UNIQUE` já existia como
última linha de defesa (nunca permitiria duas linhas conflitantes), mas
nada tratava a violação de forma diferenciada.

## 3. Solução implementada

Ver seção 1 de `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md` para a
descrição completa. Resumo:

1. Leitura rápida (`buscarSolicitacaoExistente`, já existia) cobre toda
   reutilização legítima de uma chave já usada.
2. Só quando ela não encontra nada: `INSERT ... ON CONFLICT (...) DO NOTHING
   RETURNING id`, resolvido atomicamente pelo banco — `rows.length === 1`
   significa "vencedor, prossiga"; `rows.length === 0` significa "perdeu a
   corrida", releitura + comparação de hash (nunca um `catch` genérico de
   erro bruto).
3. Chamadas que perderam a corrida, mas cuja vencedora ainda não terminou de
   criar o documento, fazem um polling curto e limitado (até ~1 s, nunca um
   lock global) pelo `documento_id`, e devolvem o mesmo documento lógico a
   todas as chamadas concorrentes.

Nenhum código diferente entre pg-mem e PostgreSQL real foi necessário: a
leitura rápida garante que o `INSERT ... ON CONFLICT` só é alcançado contra
pg-mem quando não há conflito real (motor single-threaded), onde o bug
confirmado do pg-mem no `RETURNING` (ver seção 8) nunca se manifesta.

## 4. Arquivos alterados

- `apps/fiscal-api/src/servicos/emissao.ts` — reescrito: novas funções
  `registrarOuRecuperarSolicitacao` e `aguardarDocumentoDaSolicitacao`;
  `emitirDocumentoSimulado` passou a usá-las no lugar do antigo
  "verificar-depois-inserir" inline.
- `apps/fiscal-api/src/servicos/fila.ts` — novo `Set`
  `STATUS_DOCUMENTO_JA_RESOLVIDOS` (inclui `situacao_desconhecida`),
  substituindo a cadeia `||` manual que o omitia (achado M5).
- `packages/fiscal-core/src/autorizacao/tipos.ts` — `CENARIOS_SIMULADOS`
  (array, única fonte de verdade) e `CenarioSimulado` agora derivado dele.
- `packages/fiscal-core/src/autorizacao/MockFiscalAuthorizationProvider.ts`
  — novo `CenarioSimuladoInvalidoError`; `default:` do switch separado do
  `case "autorizacao":`, lançando o novo erro em vez de resolver para
  sucesso (achado M6).
- `apps/fiscal-api/src/servicos/tiposApi.ts` — `CENARIOS_SIMULADOS` agora
  importado de `@motor-fiscal/fiscal-core`, em vez de definido localmente.
- `packages/database/src/simulacao/schema.ts` — novo `CHECK` em
  `cenario_simulado`, montado dinamicamente a partir de
  `CENARIOS_SIMULADOS` (achado M6).
- `packages/database/package.json` — nova dependência
  `@motor-fiscal/fiscal-core` (unidirecional, sem circularidade).
- `apps/fiscal-api/src/test/fila.test.ts` — novo teste M5.
- `apps/fiscal-api/src/test/validacaoCenarioSimulado.test.ts` (novo) —
  3 testes M6, contra pg-mem.
- `apps/fiscal-api/src/testeIntegracaoPg/idempotenciaConcorrente.test.ts` —
  reescrito integralmente: 11 testes novos/reformulados para P1 (2/10/50
  simultâneas mesma chave, conteúdo diferente, chaves diferentes, repetição
  após autorizado/rejeitado/situação desconhecida).
- `apps/fiscal-api/src/testeIntegracaoPg/integridade.test.ts` — 1 teste novo
  (M6, `CHECK` contra PostgreSQL real + confirmação de que `NULL` passa).
- `docs/ETAPA_5_7_POSTGRESQL_REAL.md` — atualizado (seções 6, 7 e 8:
  contagem de testes, P1 marcado como corrigido, M5/M6 marcados como
  corrigidos, nova linha na tabela de diferenças pg-mem × PostgreSQL real).
- `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md` (novo).
- `RELATORIO_ETAPA_5_8.md` (este arquivo, novo).

**Nenhuma migration real, RLS, GRANT ou configuração do Supabase foi
tocada.** Nenhum certificado real, credencial ou dado de cliente foi usado.

## 5. Estratégia de concorrência adotada

Nenhum lock global. A atomicidade vem inteiramente do próprio PostgreSQL
(`UNIQUE` + `ON CONFLICT DO NOTHING RETURNING`), e a espera da chamada
perdedora pelo documento da vencedora é um polling curto, limitado e
local ao processo (nunca via banco, nunca via lock de linha mantido aberto
entre requisições) — no máximo ~1 segundo, degradando de forma segura para
um status transicional `"processando"` (nunca um erro, nunca uma suposição)
se esse limite for atingido.

## 6. Testes executados e resultado

| Suíte | Testes | Aprovados | Reprovados |
|---|---|---|---|
| PostgreSQL real (`npm run test:postgres`) | 33 | **33** | 0 |
| pg-mem (`npm test`) | 37 | **37** | 0 |

Build (`tsc -p tsconfig.json`) limpo em `database`, `fiscal-core`, `shared` e
`fiscal-api` (todos os 4 workspaces). `npm audit` (produção e completo, na
raiz do monorepo): **0 vulnerabilidades**.

### 6.1 Resultados P1 — 2/10/50 requisições simultâneas (mesma chave, mesmo conteúdo)

Em todas as três execuções parametrizadas (2, 10 e 50 requisições
disparadas simultaneamente via `Promise.all`, cada uma com sua própria
conexão ao banco), confirmado diretamente no PostgreSQL real:

- Exatamente **1** linha em `solicitacoes_emissao` e **1** linha em
  `documentos_fiscais` ao final, em todos os três casos.
- Todas as chamadas (2, 10 ou 50) retornaram o **mesmo** `documentoId`, a
  mesma `chaveAcesso` e o mesmo `status` (`autorizado`).
- Exatamente **1** número fiscal consumido (nenhum número "perdido" por
  uma chamada que teria numerado e depois descartado).
- Nenhuma chamada recebeu um erro bruto de violação de `UNIQUE`.

### 6.2 Resultados P1 — conteúdo diferente com a mesma chave

Duas requisições simultâneas, mesma chave de idempotência, payload
diferente: exatamente 1 chamada foi bem-sucedida, a outra recebeu
`ConflitoIdempotenciaError` (nunca o erro bruto do driver). O banco manteve
exatamente 1 solicitação e 1 documento — o documento da chamada vencedora,
preservado sem alteração.

### 6.3 Resultados M5

Teste dedicado com um provider espião cujo `autorizar()` sempre lança
(prova, não apenas infere, que ele nunca é chamado): com um documento em
`situacao_desconhecida` e uma tarefa de fila `pendente` inconsistente
apontando para ele, a fila termina a tarefa como `concluida` sem nunca
invocar `autorizar()` — o documento permanece em `situacao_desconhecida`,
nunca é reautorizado.

### 6.4 Resultados M6

- Cada um dos 6 valores de `CENARIOS_SIMULADOS` é aceito pelo mock sem
  lançar erro (testado individualmente).
- Um cenário desconhecido lança `CenarioSimuladoInvalidoError` — nunca
  resolve para sucesso, rejeição ou erro de comunicação.
- Um `cenario_simulado` inválido inserido diretamente no pg-mem é rejeitado
  pelo `CHECK` (0 linhas persistem); um valor válido inserido em seguida
  continua funcionando.
- Um `cenario_simulado` inválido inserido diretamente no PostgreSQL real é
  igualmente rejeitado; omitir a coluna (`NULL`) é aceito normalmente,
  confirmando o comportamento correto do SQL padrão para `CHECK` + `NULL`.

## 7. Comparação PostgreSQL real × pg-mem (achados desta etapa)

| Comportamento | pg-mem | PostgreSQL real |
|---|---|---|
| `INSERT ... ON CONFLICT DO NOTHING ... RETURNING id` | Relata incorretamente a linha como inserida mesmo em conflito real (`rows.length === 1`); a supressão da inserção em si continua correta, nunca duplica dados — só o sinal de `RETURNING` mente | Comporta-se corretamente: `RETURNING` vazio (`rows.length === 0`) quando há conflito real |
| `CHECK` com valor `NULL` na coluna | Rejeita incorretamente `NULL` como violação (bug confirmado) | `NULL` nunca viola um `CHECK` comum (lógica de três valores do SQL padrão), confirmado |
| Concorrência real entre chamadas | Nunca existe de verdade (motor single-threaded) — a corrida do P1 nunca se manifestaria mesmo sem a correção | Existe de verdade — é onde a correção do P1 foi genuinamente exercitada e comprovada |

Nenhuma dessas diferenças exigiu código diferente entre os dois motores na
correção implementada (ver seção 1.4 de
`docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md`) — a leitura rápida que já
existia absorve, por construção, o bug do pg-mem no `RETURNING`. A
asserção de `NULL` + `CHECK` é testada apenas contra PostgreSQL real, nunca
contra pg-mem, para não produzir uma falha de teste espúria por uma
limitação do motor de teste, não do projeto.

## 8. Limitações remanescentes (fora do escopo desta etapa, por decisão explícita)

- **A1**: nenhuma autenticação/autorização HTTP — continua fora do escopo.
- **M1**: fila sem `worker_id`/`locked_at`/`locked_until` — um item preso em
  `'processando'` por uma interrupção continua sem recuperação automática.
  Não implementado nesta etapa (decisão explícita de escopo).
- **M4**: `consultarSituacao()` do provider continua nunca chamado —
  nenhuma reconciliação de `situacao_desconhecida` com o estado real na
  SEFAZ. Não implementado nesta etapa (decisão explícita de escopo).
- O polling de `aguardarDocumentoDaSolicitacao` (até ~1 s) é limitado — uma
  chamada vencedora que demore mais que isso para terminar de criar o
  documento (ex.: chamada real à SEFAZ muito lenta, quando isso existir)
  faria as chamadas perdedoras receberem `status: "processando"` em vez do
  documento final. Isso é um comportamento aceitável (nunca um erro, nunca
  um dado incorreto), mas é uma limitação a reavaliar quando houver um
  provider real, não mais o mock simulado (que responde quase
  instantaneamente).
- `--test-concurrency=1` continua necessário para a suíte PostgreSQL real
  (arquivos de teste compartilham o mesmo banco) — inalterado desde a Etapa
  5.7.

## 9. Riscos identificados

- Nenhum risco de segurança novo identificado: nenhuma mudança tocou
  autenticação, rede, certificados ou RLS/GRANT do Supabase real.
- Risco técnico residual (baixo, documentado): o limite de ~1 s do polling
  de `aguardarDocumentoDaSolicitacao` é uma escolha de design, não uma
  prova formal de suficiência para qualquer carga futura — deve ser
  reavaliado se/quando a latência real de autorização (SEFAZ de verdade)
  for conhecida.
- Nenhuma mudança nesta etapa altera o comportamento de nenhum cenário já
  testado e aprovado em etapas anteriores (confirmado pela suíte completa
  de regressão, pg-mem e PostgreSQL real, 100% aprovada).

## 10. Verificação de segurança (re-verificação desta etapa)

- PostgreSQL embutido continua restrito a `127.0.0.1:55432`.
- Banco de testes isolado (`motor_fiscal_testes`), nunca o Supabase real.
- Nenhuma comunicação externa (SEFAZ real, internet) em qualquer teste novo.
- Nenhum certificado real, credencial real ou dado de cliente usado.
- `.env`, `.env.test`, `.env.test.local` continuam ignorados pelo Git
  (confirmado via `git status --ignored`).
- Nenhuma alteração em configuração de segurança do Supabase (RLS, GRANT,
  migrations reais) — confirmado via `git status`/`git diff`: só arquivos
  do schema **simulado** (`packages/database/src/simulacao/schema.ts`) e
  dos testes/serviços locais foram tocados.

## 11. Conclusão

Os três achados desta etapa — **P1** (idempotência concorrente), **M5**
(fila não reconhecia `situacao_desconhecida` como resolvido) e **M6**
(ausência de `CHECK` em `cenario_simulado` e mock que resolvia valores
desconhecidos para sucesso) — foram corrigidos e cobertos por testes que
provam, não apenas inferem, o comportamento corrigido. Toda a suíte de
regressão (pg-mem 37/37, PostgreSQL real 33/33) permanece aprovada, build
limpo em todos os workspaces, `npm audit` em 0 vulnerabilidades, nenhum
segredo/certificado exposto.

**Nenhum commit ou push foi feito nesta rodada.** Nenhuma Etapa 6, nenhuma
comunicação com SEFAZ, nenhuma alteração no Supabase real foi realizada ou
proposta. Aguardando avaliação do usuário antes de qualquer próximo passo.
