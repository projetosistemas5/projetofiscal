# RELATÓRIO — Etapa 5.11: Correção da exclusividade na recuperação de solicitações órfãs

> Ver também `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md` para a descrição
> técnica completa. Este relatório foca em resultados, achados, contagens de
> teste e pendências — para a entrega pedida.

## 1. Resumo técnico

Esta etapa corrigiu os dois achados críticos de
`RELATORIO_AUDITORIA_ETAPA_5_10.md` (veredito da auditoria: **REPROVADA**,
escopo restrito ao protocolo de reivindicação de solicitações órfãs
introduzido na Etapa 5.10, Bloco C):

- **Achado crítico 1** (exclusividade só por cooldown/timestamp): corrigido
  com um fencing token (`recuperacao_epoca`), incrementado atomicamente
  dentro da mesma transação `FOR UPDATE` que reivindica a órfã. Um worker
  cuja época diverge da época atual do banco sabe, com certeza, que perdeu a
  reivindicação, e aborta **antes** de concluir a operação — nunca depois.
  O cooldown continua decidindo apenas *quando* uma nova reivindicação pode
  começar; nunca mais é, sozinho, a garantia de exclusividade.
- **Achado crítico 2** (documento existente sem vínculo, após crash):
  corrigido tornando o `INSERT` de `documentos_fiscais` atômico
  (`ON CONFLICT (solicitacao_id) DO NOTHING RETURNING id`, mesmo padrão já
  comprovado em `registrarOuRecuperarSolicitacao`). Em conflito, o documento
  existente é recuperado, o vínculo é curado, e o resultado é devolvido sem
  nunca chamar `provider.autorizar()` de novo.

Nenhum achado médio/baixo da auditoria (documentação otimista, ausência de
fencing token, cooldown hardcoded) exigia correção obrigatória nesta etapa
além do que já foi corrigido acima; o cooldown hardcoded permanece como
limitação conhecida, documentada.

## 2. Arquivos criados/modificados

| Arquivo | Mudança |
|---|---|
| `packages/database/src/simulacao/schema.ts` | Nova coluna `recuperacao_epoca integer NOT NULL DEFAULT 0` em `solicitacoes_emissao` (schema simulado local, não é migration real) |
| `apps/fiscal-api/src/servicos/tiposApi.ts` | Nova classe `ReivindicacaoPerdidaError extends Error` |
| `apps/fiscal-api/src/servicos/emissao.ts` | `criarEAutorizarDocumento` ganhou `opcoes.confirmarPosse?`; `INSERT` de `documentos_fiscais` passou a usar `ON CONFLICT (solicitacao_id) DO NOTHING RETURNING id`, com recuperação graciosa do documento existente (cura de vínculo, espera limitada, nunca re-chama o provider) |
| `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts` | Reivindicação passou a incrementar `recuperacao_epoca` e capturar `minhaEpoca`; novo `confirmarPosseDaReivindicacao`, passado como `confirmarPosse` a `criarEAutorizarDocumento`; novo resultado `"reivindicacao_perdida"` |
| `apps/fiscal-api/src/testeIntegracaoPg/fencingRecuperacaoOrfas.test.ts` (novo) | 11 testes determinísticos contra PostgreSQL real, cenários A-L do pedido |
| `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md` | Notas de atualização acrescentadas (seções 3.2 e 7) — nenhum conteúdo histórico reescrito |
| `RELATORIO_ETAPA_5_10.md` | Nova seção 7, nota de atualização — nenhum conteúdo histórico reescrito |
| `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md` (novo) | Documentação técnica completa da correção |

Nenhuma migration real foi criada ou alterada. Nenhuma política RLS/GRANT
foi tocada. Nenhuma credencial, certificado ou segredo foi introduzido.
`M5` (`STATUS_DOCUMENTO_JA_RESOLVIDOS` em `fila.ts`) e `M6` permanecem
intactos e inalterados, confirmados pelos próprios testes de regressão.

## 3. Testes executados e resultados

- **Build limpo** dos 4 workspaces (`fiscal-api`, `database`, `fiscal-core`,
  `shared`) via `tsc`, sem erros.
- **`npm test` (pg-mem)**: 53/53 — nenhuma regressão.
- **`npm run test:postgres` (PostgreSQL real, `embedded-postgres`
  descartável)**: **50/50**, em **3 execuções completas e independentes**
  (nenhuma falha em nenhuma delas) — 39 testes preexistentes (Etapas
  5.7–5.10) + 11 novos testes desta etapa.
- Concorrência real (`idempotenciaConcorrente.test.ts`, P1): 2/10/50/100
  chamadas simultâneas, todas aprovadas em todas as execuções — comportamento
  preexistente, confirmado intacto.
- `npm audit --omit=dev`: **0 vulnerabilidades**.
- `npm audit` (completo): **0 vulnerabilidades**.
- `git status`/`git diff`: apenas os arquivos listados na seção 2 foram
  tocados — nenhuma mudança fora do escopo pedido.

### 3.1 Os 11 testes novos (`fencingRecuperacaoOrfas.test.ts`)

| Cenário | Teste | Resultado |
|---|---|---|
| A | Dois workers reivindicam a mesma órfã simultaneamente | ✔ exatamente 1 documento, provider chamado 1x |
| B | Primeiro worker demora mais que o cooldown mas termina sem disputa | ✔ conclui normalmente, sem `ReivindicacaoPerdidaError` |
| C | Cooldown expira enquanto o primeiro worker ainda processa, segundo reivindica | ✔ worker antigo aborta (fencing token), novo conclui, provider chamado 1x |
| D | Segundo worker encontra documento já criado pela primeira tentativa (ON CONFLICT) | ✔ recupera o existente, cura vínculo, provider chamado 1x, 1 número desperdiçado (documentado) |
| E | Worker já sabe, antes de qualquer trabalho, que perdeu a reivindicação | ✔ aborta sem consumir numeração, sem tocar `documentos_fiscais` |
| F | Recuperação pública encontra documento criado mas nunca vinculado (achado 2) | ✔ cura o vínculo, nunca duplica |
| G | Documento criado E vinculado, ainda `pendente_retorno` (Situação 2) | ✔ nunca é tocado, mesmo sob disputa concorrente — fora de escopo preservado |
| H | Retomada com cenário simulado `timeout` | ✔ `erro_comunicacao` tratado normalmente, nunca confundido com reivindicação perdida |
| I | Recuperação repetida da mesma solicitação até esgotar tentativas | ✔ `tentativas_recuperacao` cresce corretamente, fica permanentemente inelegível, zero documentos criados |
| K | Duas solicitações órfãs diferentes recuperadas simultaneamente | ✔ cada uma tratada de forma independente, provider chamado 2x (1 por órfã) |
| L | Falha de conexão durante a reivindicação (antes do COMMIT) | ✔ ROLLBACK reverte tudo, época/tentativas não avançam, solicitação continua elegível |

(Os cenários H e J do pedido original foram fundidos em testes equivalentes
— H com o teste de `cenarioSimulado: timeout`, J coberto pelo teste I.)

Nenhum teste instável foi desabilitado. Nenhum teste existente foi
enfraquecido ou removido. Nenhum teste depende de `sleep` ou temporização
aleatória — a serialização vem de locks reais do Postgres ou de um "portão"
determinístico (`Promise` liberada manualmente pelo próprio teste).

## 4. Contagem de chamadas ao provider por cenário

Confirmado por um provider-espião (`criarProviderEspiao`, que envolve
`MockFiscalAuthorizationProvider` e conta chamadas a `autorizar()`):

- Cenário A (disputa real): **1** chamada total (nunca 2).
- Cenário C (fencing token em ação): **1** chamada total — o worker que
  perde a reivindicação nunca chega a chamar o provider.
- Cenário D (ON CONFLICT no INSERT): **1** chamada total — a segunda
  tentativa nunca re-chama o provider para o documento já existente.
- Cenário E (staleness detectada antes de qualquer trabalho): **0**
  chamadas.
- Cenário K (duas órfãs independentes): **2** chamadas — exatamente uma por
  órfã, nunca uma a mais.

## 5. Limitações remanescentes

- A janela residual entre a segunda checagem de `confirmarPosse` (logo
  antes do `INSERT`) e o `INSERT` em si nunca é zero — a defesa final contra
  ela é sempre o próprio `ON CONFLICT DO NOTHING`, nunca o fencing token
  sozinho. Eliminar essa janela por completo exigiria manter um lock preso
  durante todo o ciclo de criação do documento, rejeitado deliberadamente
  desde a Etapa 5.8.
- Situação 2 (documento criado e vinculado, nunca autorizado) continua fora
  de escopo — depende do achado M4, não implementado.
- A duplicidade de solicitações da Etapa 5.8/5.9 permanece formalmente
  inconclusiva, sem relação com esta correção.
- `COOLDOWN_REIVINDICACAO_MS` continua hardcoded (achado BAIXO da auditoria,
  não corrigido nesta etapa).

## 6. Critérios de aprovação — autoavaliação

| Critério pedido | Situação |
|---|---|
| Nenhuma duplicidade de documento fiscal | ✔ confirmado em todos os 11 novos testes + regressão completa |
| Dois workers nunca executam a mesma recuperação simultaneamente até o fim | ✔ fencing token + `ON CONFLICT` |
| Worker antigo nunca conclui após perder a reivindicação | ✔ cenário C, demonstrado com portão determinístico |
| Documento existente é recuperado corretamente | ✔ cenários D e F |
| Numeração nunca é reconsumida indevidamente | ✔ cenário E (sem consumo) e D (consumo documentado, nunca reutilizado) |
| Documento potencialmente transmitido nunca é reautorizado cegamente | ✔ cenário G — Situação 2 permanece intocada |
| Todos os testes passam repetidamente contra PostgreSQL real | ✔ 50/50 em 3 execuções independentes |
| Nenhuma mudança fora de escopo | ✔ confirmado por `git status`/`git diff` |

## 7. Conclusão

Os dois achados críticos da auditoria independente da Etapa 5.10 foram
corrigidos: a exclusividade da recuperação de solicitações órfãs deixou de
depender só de um cooldown por timestamp (agora reforçada por um fencing
token verificável) e o `INSERT` do documento fiscal deixou de propagar
exceções brutas de conflito, tratando-as como o sinal declarativo que
sempre deveriam ter sido. Nenhuma regressão foi introduzida nos 50 testes
PostgreSQL reais nem nos 53 testes pg-mem, confirmado em múltiplas execuções
independentes.

**Nenhum commit ou push foi feito nesta rodada. Nenhuma conexão real com
Supabase, SEFAZ ou certificado real foi feita. Etapa 6 permanece bloqueada
e não autorizada.** Aguardando auditoria independente e autorização do
usuário antes de qualquer próximo passo.

## 8. Nota de atualização (Etapa 5.12)

A auditoria técnica independente da Etapa 5.11 (veredito: **APROVADA COM
RESSALVAS**) apontou que algumas afirmações deste relatório superestimam o
papel do fencing token como garantia isolada de exclusividade. Sem reescrever
o conteúdo histórico acima, registra-se aqui a correção:

- A frase "Um worker cuja época diverge da época atual do banco sabe, com
  certeza, que perdeu a reivindicação, e aborta **antes** de concluir a
  operação — nunca depois" (seção 1) só é verdadeira quando a checagem de
  posse seguinte roda depois de uma nova reivindicação já commitada — isso
  **não é estruturalmente garantido**: existe uma janela real (TOCTOU) entre
  cada checagem de posse e a operação que ela protege, documentada e corrigida
  em `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md` (seção 2.2) e em
  `docs/ETAPA_5_12_AJUSTES_POS_AUDITORIA.md`.
- A linha "Worker antigo nunca conclui após perder a reivindicação | ✔
  cenário C, demonstrado com portão determinístico" (seção 6) deve ser lida
  com a mesma ressalva: o cenário C demonstra que o fencing token **detecta**
  e aborta um worker superado **quando sua checagem seguinte roda depois da
  nova reivindicação** — não demonstra, e não poderia demonstrar, que isso é
  impossível de não ocorrer em toda e qualquer interleaving. A garantia
  absoluta e incondicional contra duplicidade de documento/autorização vem do
  `UNIQUE(solicitacao_id) + ON CONFLICT DO NOTHING` (Bloco 2.1), nunca do
  fencing token isoladamente.
- Os testes de cenário C e F passaram, nesta etapa, a verificar também o
  consumo de numeração (antes apenas implícito), confirmando que o
  desperdício de número nesses caminhos é exatamente o esperado e nunca
  reutilizado.
- Um novo teste determinístico (cenário M) cobre a interrupção entre a
  reserva de número e o `INSERT` do documento, antes não testada
  explicitamente.
- Ver `RELATORIO_ETAPA_5_12.md` para o relatório completo desta rodada de
  ajustes.
