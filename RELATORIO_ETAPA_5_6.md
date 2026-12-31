# Relatório — Etapa 5.6: Correções Pós-Auditoria da Etapa 5.5

Implementação das quatro correções planejadas e aprovadas a partir de
`RELATORIO_AUDITORIA_ETAPA_5_5.md` (auditoria técnica independente): A2
(servidor restrito a `127.0.0.1`), M3 (`UNIQUE (solicitacao_id)`), M2(i)
(persistência do cenário simulado nas retentativas) e M2(ii) (novo status
`situacao_desconhecida`, Opção 1 aprovada). O item M4 não foi implementado —
apenas sua arquitetura foi registrada em documentação, conforme autorizado.
Nenhuma comunicação com a SEFAZ, nenhum certificado real, nenhuma alteração do
Supabase real ou de suas migrations, RLS, GRANTs ou privilégios. Esta etapa
permanece exclusivamente local e simulada.

## 1. Decisões implementadas

### A2 — Servidor restrito a `127.0.0.1`

`apps/fiscal-api/src/index.ts` agora chama
`servidor.listen(porta, "127.0.0.1", callback)` em vez de
`servidor.listen(porta, callback)`. O servidor não aceita mais conexões de
nenhuma outra interface de rede por omissão. Sem impacto em quem já chamava
via `127.0.0.1`/`localhost`.

### M3 — `UNIQUE (solicitacao_id)` em `documentos_fiscais`

Adicionada a constraint em `packages/database/src/simulacao/schema.ts`. Como
antecipado no plano (nenhum caminho de código tenta inserir um segundo
documento para a mesma solicitação), a mudança não exigiu nenhum ajuste em
`emissao.ts`, `fila.ts` ou em nenhum teste existente.

### M2(i) — Persistência do cenário simulado nas retentativas

`apps/fiscal-api/src/servicos/fila.ts` passou a ler
`documentos_fiscais.cenario_simulado` (coluna já existente, nenhuma nova
coluna foi criada) e a repassá-lo em cada chamada de `provider.autorizar(...)`
durante o reprocessamento. Antes, a retentativa nunca recebia o cenário, e o
mock assumia `"autorizacao"` por padrão — ou seja, **toda retentativa sempre
tinha sucesso**, tornando o caminho de esgotamento de tentativas
estruturalmente inalcançável. Agora uma falha que de fato se repete (ex.:
`"timeout"`) continua falhando a cada retentativa simulada, até esgotar.

### M2(ii) — Novo status `'situacao_desconhecida'` (Opção 1 aprovada)

Implementado com uma distinção nova no contrato do provider
(`packages/fiscal-core/src/autorizacao/tipos.ts`): o resultado
`{ tipo: "erro_comunicacao" }` ganhou o campo
`transmissaoPotencialmenteRealizada: boolean`, que o
`MockFiscalAuthorizationProvider` preenche por cenário:

| Cenário | `temporario` | `transmissaoPotencialmenteRealizada` | Significado |
|---|---|---|---|
| `"timeout"` | `true` | `true` | Requisição enviada; resposta nunca chegou — desfecho real desconhecido |
| `"indisponivel"` | `true` | `false` | Autorizador nunca foi alcançado — nada foi transmitido |
| `"resposta_invalida"` | `false` | `true` | Uma resposta foi recebida (ainda que ilegível) — transmissão certamente ocorreu, desfecho incerto |

Um novo helper, `apps/fiscal-api/src/servicos/statusErroComunicacao.ts`,
centraliza a regra única usada tanto em `emissao.ts` (quando o erro já é
final na primeira tentativa, caso de `"resposta_invalida"`) quanto em
`fila.ts` (quando as tentativas se esgotam):

```
transmissaoPotencialmenteRealizada === true  → 'situacao_desconhecida'
transmissaoPotencialmenteRealizada === false → 'erro_comunicacao' (permanece)
```

Regras verificadas e preservadas, ponto a ponto, conforme exigido pela
autorização desta etapa:

- **Uma rejeição fiscal confirmada continua sendo `'rejeitado'`** — o branch
  de `'rejeitado'` em `fila.ts`/`emissao.ts` nunca passa pelo helper acima;
  é tratado à parte, sempre a partir de `resultado.tipo === "rejeitado"`.
- **Uma falha comprovadamente anterior à transmissão (`"indisponivel"`) nunca
  vira `'situacao_desconhecida'`** — confirmado pelo teste dedicado (ver
  seção 3); permanece `'erro_comunicacao'`.
- **Timeout/falha após transmissão potencialmente realizada pode virar
  `'situacao_desconhecida'`** — confirmado pelo teste de esgotamento com
  `"timeout"` persistente, e também pelo caso imediato de
  `"resposta_invalida"` (que nunca passa pela fila, pois não é temporário,
  mas chega ao mesmo status final pela mesma regra).
- **Esgotar tentativas nunca transforma falha de comunicação em rejeição
  fiscal** — o código em `fila.ts` só grava `'rejeitado'` quando o resultado
  da última tentativa, ele mesmo, é uma rejeição do provider; para qualquer
  variante de `erro_comunicacao`, o destino é sempre decidido pelo helper
  (`'erro_comunicacao'` ou `'situacao_desconhecida'`), nunca `'rejeitado'`.
- **Um documento com `'situacao_desconhecida'` não é tratado como "emissão
  seguramente não realizada"** — a proteção de idempotência (por
  `identificador_idempotencia` + `sistema_comercial_id` + `estabelecimento_id`)
  já intercepta uma nova solicitação com a mesma chave **antes** de qualquer
  decisão sobre criar um novo documento, independente do status do documento
  existente. Confirmado por teste dedicado: reenviar a mesma solicitação após
  `'situacao_desconhecida'` retorna o mesmo documento
  (`reutilizadoPorIdempotencia: true`), sem criar um segundo registro nem
  chamar o provider de novo.

## 2. Regra de segurança para o futuro provider real (documentada, não implementada)

Esta implementação continua usando exclusivamente o `MockFiscalAuthorizationProvider`
— nenhuma comunicação real com a SEFAZ, nenhum SOAP, nenhum endpoint oficial,
nenhum certificado real foi adicionado nesta etapa.

Fica registrado, para quando existir um provider real (Etapa 6+):

- **Quando uma transmissão real tiver resultado desconhecido** (equivalente
  real do cenário `"timeout"`/`transmissaoPotencialmenteRealizada: true`), o
  procedimento correto **não é tentar autorizar de novo** — é primeiro
  **consultar a situação junto à SEFAZ** (`provider.consultarSituacao()`,
  ainda não conectado a esse fluxo — ver seção 3) para descobrir se a
  autorização já ocorreu, antes de qualquer nova tentativa de transmissão.
  Reautorizar sem consultar arrisca criar uma segunda transmissão para um
  documento que a SEFAZ já pode ter aceitado.
- **A simulação de três tentativas (`fila.ts`) não é, e nunca deve ser
  tratada como, prova de que repetir autorizações reais após um timeout é
  seguro.** No simulador, repetir `provider.autorizar()` é inofensivo porque
  não existe uma SEFAZ real do outro lado — é só uma chamada a um objeto em
  memória. Contra um provider real, repetir a mesma operação (`autorizar`)
  após um timeout é exatamente o cenário que `provider.consultarSituacao()`
  existe para evitar. Esta ressalva já estava implícita na Etapa 5.5
  (`RELATORIO_ETAPA_5_5.md` seção 8) e permanece válida sem alteração.

## 3. M4 — Arquitetura aprovada para a consulta de situação (não implementada)

Registro da arquitetura aprovada no planejamento desta etapa, para implementação
futura — nenhuma rota, tabela ou código novo foi criado para isto nesta rodada:

1. **A consulta local continua independente.** `consultarSituacaoPorChave`
   (lê só `documentos_fiscais`) permanece como está, para o uso corriqueiro —
   não é afetada por esta decisão.
2. **A reconciliação externa será uma operação distinta**, nunca automática
   dentro do fluxo de emissão ou da fila. Só se aplicaria a documentos em
   `'erro_comunicacao'` ou `'situacao_desconhecida'` — nunca a documentos já
   `'autorizado'`/`'rejeitado'`/`'cancelado'`, que já têm desfecho certo.
3. **A reconciliação usará exclusivamente `provider.consultarSituacao()`,
   nunca `provider.autorizar()` de novo** — esse é o ponto de segurança
   central (ver seção 2): perguntar "o que aconteceu", nunca reenviar "por
   favor autorize", para não arriscar duplicar uma transmissão cujo destino
   real já pode ter sido decidido.
4. **Consultas de situação terão rastreabilidade própria**, sem se misturar
   com `protocolos_transmissao` (que registra tentativas de *autorização*, não
   consultas de *situação* — são operações semanticamente diferentes para fins
   de auditoria futura). Uma tabela própria (ex. `consultas_situacao`) é a
   forma cogitada, a avaliar no momento da implementação.
5. Quando ativar: proposta é sob demanda (endpoint dedicado explícito), não
   automática por tempo decorrido — automação por agendamento é mais natural
   quando existir um worker contínuo de verdade (Etapa 7+).

## 4. Outros achados da auditoria (B1–B4)

Avaliados conforme pedido, nenhum foi corrigido nesta rodada — nenhum bloqueia
a próxima etapa e nenhuma correção adicional foi autorizada para eles agora:

- **B1** (`itens_documento`/`produtos_fiscais` nunca escritos): mantido como
  pendência de decisão de modelo de dados, sem urgência.
- **B2** (JSON malformado retorna 500 em vez de 400): mantido; é uma
  classificação de erro incorreta, sem risco de segurança.
- **B3** (`criarNovaInstanciaParaTeste()` código morto): mantido.
- **B4** (guardas redundantes no provider mock): mantido, é defesa em
  profundidade deliberada, não um bug.

Nenhum deles foi ampliado de escopo nem tocado nesta implementação.

## 5. Arquivos alterados e criados

**Modificados:**
- `apps/fiscal-api/src/index.ts` — bind explícito em `127.0.0.1` (A2).
- `apps/fiscal-api/src/servicos/emissao.ts` — usa `statusFinalParaErroComunicacao`
  no caminho de erro de comunicação não temporário (M2(ii)).
- `apps/fiscal-api/src/servicos/fila.ts` — persiste `cenario_simulado` nas
  retentativas (M2(i)); usa `statusFinalParaErroComunicacao` no esgotamento de
  tentativas, preservando a separação rejeição-fiscal vs. erro-de-comunicação
  (M2(ii)).
- `packages/database/src/simulacao/schema.ts` — `UNIQUE (solicitacao_id)` em
  `documentos_fiscais` (M3); novo valor `'situacao_desconhecida'` no `CHECK`
  de `status` (M2(ii)).
- `packages/fiscal-core/src/autorizacao/tipos.ts` — novo campo
  `transmissaoPotencialmenteRealizada` no tipo `ResultadoAutorizacao` (variante
  `erro_comunicacao`).
- `packages/fiscal-core/src/autorizacao/MockFiscalAuthorizationProvider.ts` —
  preenche o novo campo em cada cenário de erro de comunicação.
- `apps/fiscal-api/src/test/emissao.test.ts` — corrigida a asserção do cenário
  `"resposta_invalida"` (agora `'situacao_desconhecida'`, não mais
  `'erro_comunicacao'`).
- `apps/fiscal-api/src/test/fila.test.ts` — removido o teste cuja premissa
  (retentativa sempre autoriza por padrão) deixou de valer; equivalentes
  corrigidos movidos para `situacaoDesconhecida.test.ts`.
- `apps/fiscal-api/src/test/http.test.ts` — servidor de teste também escuta em
  `127.0.0.1` explicitamente; novo teste de bind (A2).
- `docs/ETAPA_5_5_SIMULACAO_FISCAL.md` — nova seção 5 com nota de atualização.
- `RELATORIO_ETAPA_5_5.md` — nota de atualização no topo, apontando para este
  relatório.

**Criados:**
- `apps/fiscal-api/src/servicos/statusErroComunicacao.ts` — regra única
  compartilhada entre `emissao.ts` e `fila.ts` (M2(ii)).
- `apps/fiscal-api/src/test/schema.test.ts` — teste isolado da constraint M3.
- `apps/fiscal-api/src/test/situacaoDesconhecida.test.ts` — testes dedicados
  do M2 (persistência de cenário, esgotamento, diferenciação de causas,
  recuperação, idempotência).
- `RELATORIO_ETAPA_5_6.md` — este relatório.

**Não alterados** (confirmado via `git status`/`git diff`): nenhuma migration
em `supabase/migrations/`, nenhuma policy RLS, nenhum GRANT,
`LEVANTAMENTO_TECNICO.md`, `PLANO_DE_EXECUCAO.md`,
`RELATORIO_AUDITORIA_PRIVILEGIOS.md`. Nenhuma dependência instalada ou
atualizada (`package.json`/`package-lock.json` sem diferenças).

## 6. Testes executados e resultados reais

```
npm test (apps/fiscal-api) — build limpo via tsc, depois node --test
ℹ tests 33
ℹ pass 33
ℹ fail 0
```

Novos testes adicionados nesta etapa (5 arquivos afetados, 7 testes novos):

- `A2 - servidor escuta explicitamente em 127.0.0.1, nao em todas as interfaces`
- `M3 - UNIQUE(solicitacao_id) em documentos_fiscais rejeita um segundo documento para a mesma solicitacao`
- `M2 - timeout persistente esgota as 3 tentativas e termina em situacao_desconhecida (nunca rejeitado)`
- `M2 - falha comprovadamente anterior a transmissao (indisponivel) esgota as tentativas sem virar situacao_desconhecida`
- `M2 - recuperacao: se a condicao simulada mudar entre tentativas, o reprocessamento pode concluir com autorizacao`
- `M2 + idempotencia - reemitir com a mesma chave apos situacao_desconhecida retorna o mesmo documento, sem nova tentativa`
- Asserção corrigida em `Cenario C - resposta invalida` (cenário existente,
  comportamento esperado atualizado)

`npm audit` (raiz do monorepo, produção e completo): **0 vulnerabilidades**
conhecidas, sem alteração em relação à Etapa 5.5 (nenhuma dependência nova foi
instalada).

Nenhuma concorrência real foi declarada como validada pelo `pg-mem` em nenhum
teste novo — os testes de M2 chamam `processarUmItemDaFila` sequencialmente
(um `await` por vez), não em paralelo; não é um teste de concorrência, é um
teste de esgotamento de tentativas, que é sequencial por natureza.

## 7. Limitações remanescentes

- **Nova limitação do `pg-mem` confirmada nesta rodada**: a função `repeat()`
  não é implementada (erro "function repeat(text,integer) does not exist").
  Afetou só a escrita do teste `schema.test.ts` (corrigido com um literal de
  string em vez de `repeat('0', 64)`); não afeta nenhum código de produção,
  que não usa essa função em nenhum lugar.
- Todas as limitações do `pg-mem` já registradas em
  `docs/ETAPA_5_5_SIMULACAO_FISCAL.md` seção 3.1 continuam válidas e
  inalteradas (`gen_random_uuid`, `FOR UPDATE` sem bloqueio real, `SKIP LOCKED`
  não suportado).
- Os achados A1 (ausência de autenticação) e M1 (recuperação de tarefas presas
  com múltiplos workers), explicitamente fora do escopo desta etapa, continuam
  em aberto, sem nenhuma mudança.

## 8. Pendências para PostgreSQL real

- A nova constraint `UNIQUE (solicitacao_id)` precisa ser replicada nas
  migrations reais do Supabase quando este fluxo for implementado lá — não foi
  tocada nesta etapa (fora de escopo, por regra explícita).
- A numeração atômica e a recuperação de tarefas presas da fila continuam sem
  validação contra Postgres real (pendência já registrada desde a Etapa 5.5,
  inalterada).
- O comportamento de `'situacao_desconhecida'` sob concorrência real de
  múltiplos workers reprocessando a mesma fila ainda não foi testado — só o
  foi nesta etapa de forma sequencial, em processo único.

## 9. Pendências para futura integração SEFAZ

- A arquitetura de reconciliação (seção 3, M4) precisa ser implementada de
  fato antes ou durante a Etapa 6/7 — hoje é só uma proposta documentada.
- Quando o provider real existir, `transmissaoPotencialmenteRealizada` deverá
  ser determinado por regras reais do protocolo SOAP da SEFAZ (ex.: erro de
  conexão/mTLS antes do envio vs. timeout aguardando resposta HTTP após o
  envio ter sido aceito pelo socket) — a classificação usada no mock
  (por cenário simulado) é só uma aproximação pedagógica, não uma regra fiscal
  confirmada.
- Reforça-se a ressalva da seção 2: nunca reautorizar automaticamente um
  documento em `'situacao_desconhecida'` contra um provider real sem antes
  reconciliar via `consultarSituacao()`.
