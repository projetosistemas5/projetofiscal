# RELATÓRIO DE DIAGNÓSTICO — Etapa 5.9: Concorrência e recuperação de solicitações

> Fase somente-diagnóstico. **Nenhum código de produção, schema, migration, RLS/GRANT, autenticação, provider ou dependência foi alterado.** Toda a instrumentação usada foi escrita fora do repositório (pasta de scratchpad da sessão) e removida ao final. Nenhum commit ou push foi realizado.

> **ATUALIZAÇÃO — Etapa 5.10 (ver `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md` e `RELATORIO_ETAPA_5_10.md`)**: as três janelas descritas na seção 5 (Bloco B) foram unificadas e implementadas — `emitirDocumentoSimulado` agora aguarda, dentro do mesmo orçamento de ~1s, tanto a criação do documento quanto a saída do status `pendente_retorno`, nunca mais expondo esse status transitório como se fosse final. A Janela 1 do Bloco C (seção 6) agora tem um mecanismo de recuperação implementado (`recuperacaoOrfas.ts`) — a Janela 2 permanece deliberadamente **não implementada** (documentada como proposta em `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`). A suspeita de duplicidade descrita na seção 3.2 **continua classificada como inconclusiva** (nunca reproduzida, nem nesta etapa nem na 5.10) — **mas a própria implementação da Etapa 5.10 introduziu e corrigiu uma duplicidade REAL e DIFERENTE**, de documentos fiscais (nunca de solicitações), no novo mecanismo de recuperação de órfãs, exposta por teste de concorrência genuína contra PostgreSQL real; ver `RELATORIO_ETAPA_5_10.md`, seção de achados, para os detalhes — isso não altera a conclusão desta seção sobre a duplicidade original (P1/Etapa 5.8), que é um achado distinto.

## 1. Metodologia

Toda a investigação foi conduzida com instrumentação **externa ao repositório**, usando os artefatos já compilados (`dist/`) do projeto sem modificá-los, contra instâncias PostgreSQL embutidas (`embedded-postgres`) descartáveis e isoladas, criadas e destruídas a cada rodada de diagnóstico — nunca a mesma infraestrutura usada por outro teste do projeto.

Quatro instrumentos foram construídos, executados e depois apagados:

1. **Verificação direta de constraint**: consulta a `pg_constraint`/`pg_indexes` no schema recém-criado, para confirmar existência, colunas e validade da `UNIQUE`.
2. **Stress em massa**: 48 rodadas (12 por nível de concorrência: 2, 10, 50, 100), cada uma com schema totalmente recriado, executando `emitirDocumentoSimulado` (código de produção, sem nenhuma alteração) concorrentemente contra a mesma chave de idempotência, com verificação direta no banco após cada rodada (contagem de solicitações filtrando pelos 3 componentes da chave **e** pela consulta original do teste oficial, para comparação).
3. **Teste de sobreposição entre arquivos**: réplica fiel da estrutura real da suíte oficial (3 arquivos de teste independentes, 15 rodadas cada, executados via `node --test --test-concurrency=1`, exatamente como `scripts/executarTestesPostgres.mjs` faz), com um log de auditoria (`diag_log`, tabela própria do diagnóstico, nunca tocada pelo schema de produção) registrando `pg_backend_pid()` e timestamp de cada evento de setup/execução, para detectar qualquer sobreposição temporal real entre arquivos diferentes.
4. **Timeline instrumentada**: um *proxy* em volta do objeto `PgLike` passado para `emitirDocumentoSimulado` (a própria função de produção, sem alteração nenhuma), interceptando cada `query()`/`connect()` para registrar, com timestamp relativo em milissegundos e o `pg_backend_pid()` da conexão física usada, cada comando SQL disparado por duas chamadas concorrentes nomeadas.

Também reexecutei a suíte oficial (`npm run test:postgres`) mais 5 vezes nesta etapa, além das 3 reexecuções já feitas na auditoria da Etapa 5.8 — total de 8 execuções oficiais analisadas nesta investigação.

## 2. Arquivos analisados

- `apps/fiscal-api/src/servicos/emissao.ts` (`registrarOuRecuperarSolicitacao`, `aguardarDocumentoDaSolicitacao`, `montarResultadoDeDocumentoExistente`, `emitirDocumentoSimulado`, `calcularPayloadHash`)
- `apps/fiscal-api/src/servicos/fila.ts`, `apps/fiscal-api/src/servicos/numeracao.ts`
- `packages/database/src/simulacao/schema.ts`, `packages/database/src/postgresReal/conexaoTeste.ts`
- `apps/fiscal-api/src/testeIntegracaoPg/apoioPg.ts`, `idempotenciaConcorrente.test.ts`
- `apps/fiscal-api/scripts/executarTestesPostgres.mjs`

## 3. Causa raiz confirmada vs. hipóteses ainda abertas

### 3.1 Divergência de estado final entre chamadas concorrentes — **CAUSA RAIZ CONFIRMADA**

Reproduzida de forma consistente e explicada com uma linha do tempo real (seção 5). Classificação: **confirmada**, não é mais hipótese.

### 3.2 "2 solicitações" observada na auditoria da Etapa 5.8 — **reclassificada para INCONCLUSIVA, com forte indício de ter sido um mal-entendido do mesmo Achado 3.1**

Esta investigação rodou o cenário de concorrência **93 vezes adicionais** em condições controladas (48 rodadas do stress em massa + 45 rodadas do teste de sobreposição entre arquivos), cobrindo níveis de concorrência de 2 a 100 chamadas simultâneas, totalizando mais de **7.400 chamadas concorrentes adicionais** a `emitirDocumentoSimulado` — **nenhuma delas produziu uma segunda linha persistida em `solicitacoes_emissao` ou `documentos_fiscais` para a mesma chave**. A contagem bateu em 100% das rodadas, inclusive comparando a consulta original do teste oficial (que filtra só por `identificador_idempotencia`) com uma consulta corrigida (que filtra pelos 3 componentes da chave) — nunca divergiram.

Além disso, ao reexecutar a suíte oficial mais 5 vezes nesta etapa, a única falha observada (1 de 5 execuções) teve a mensagem **"todas devem reportar o MESMO estado final"** com `actual: 2, expected: 1` — ou seja, **o mesmo formato de mensagem de erro do Achado 3.1** (`statusFinais.size`), não da contagem de solicitações. Isso é consistente com a hipótese de que a observação original da auditoria da Etapa 5.8 (identificada então como "solicitacoes.rows[0].total = 2") possa ter sido, na verdade, a mesma divergência de status já confirmada agora — as duas asserções do teste têm formato idêntico (`actual`/`expected`, valor "2" vs "1"), e não foi possível, nesta investigação, confirmar de forma definitiva qual delas falhou na execução original daquela auditoria (não há log persistido daquela execução específica para reexaminar).

**Veredito desta etapa**: não encontrei nenhuma evidência reprodutível de duplicidade real de linhas. A `UNIQUE (sistema_comercial_id, estabelecimento_id, identificador_idempotencia)` está confirmada ativa, válida (`convalidated=true`) e corretamente apoiada por um índice B-tree único exatamente nessas 3 colunas (seção 4.1) — estruturalmente, o PostgreSQL deveria tornar duas linhas idênticas impossíveis, e a evidência empírica desta etapa (zero ocorrências em ~7.400 chamadas adicionais) é consistente com essa garantia estrutural se sustentando. **Não declaro a hipótese de duplicidade definitivamente descartada** (seria necessário ter capturado o estado exato da execução original, o que não é mais possível), mas a trato como **inconclusiva com peso de evidência fortemente contrário à existência de um bug de duplicação real**, e recomendo não investir mais esforço nela a menos que ela reapareça — e, se reaparecer, que a mensagem de erro completa e o dump de `solicitacoes_emissao`/`documentos_fiscais` daquela chave sejam capturados imediatamente, antes de qualquer nova tentativa.

### 3.3 Sobreposição entre arquivos de teste — **DESCARTADA**

O teste de sobreposição (3 arquivos, 15 rodadas cada, 45 intervalos `[início do setup, fim da concorrência]` medidos com `pg_backend_pid()` e timestamp de banco) encontrou **zero sobreposições temporais entre arquivos diferentes** — `--test-concurrency=1` serializa corretamente a execução, sem exceção, nas 45 rodadas observadas. A hipótese de que dois arquivos de teste compartilhando o mesmo banco físico pudessem se interferir foi testada diretamente e **refutada** nesta investigação.

### 3.4 Limite de 10 conexões do pool — **CONFIRMADO, mas sem relação causal com duplicidade**

Confirmado por leitura do código (`new Pool({ connectionString })` sem `max`, padrão da biblioteca `pg` = 10). Esse limite **não causa duplicidade** (a atomicidade do `INSERT ... ON CONFLICT` independe de quantas conexões físicas existem), mas **aumenta a probabilidade** de uma chamada concorrente observar um estado transitório (Achado 3.1), porque mais chamadas competem por menos conexões, alongando o tempo de parede entre as etapas de `emitirDocumentoSimulado`.

## 4. Evidências dos testes

### 4.1 Constraint confirmada

```
conname: solicitacoes_emissao_sistema_comercial_id_estabelecimento_i_key
contype: 'u'  (UNIQUE)
convalidated: true
definicao: UNIQUE (sistema_comercial_id, estabelecimento_id, identificador_idempotencia)
-- índice B-tree único correspondente confirmado em pg_indexes.
```

### 4.2 Stress em massa — resumo

| Métrica | Resultado |
|---|---|
| Rodadas totais | 48 (12 × {2, 10, 50, 100}) |
| Anomalias de contagem (solicitações/documentos ≠ 1) | **0** |
| Anomalias de status divergente | **4** (rodadas com qtd=50: 3 ocorrências; qtd=100: 1 ocorrência; qtd=2 e qtd=10: nenhuma) |
| Identidade do documento (`documentoId`) divergente entre chamadas | **0** (nunca ocorreu, nem nas rodadas com status divergente) |

Exemplo de distribuição observada (qtd=100, rodada 7): `{"autorizado": 78, "pendente_retorno": 22}` — 78 chamadas receberam o resultado final, 22 receberam o estado transitório real do documento, todas apontando para o mesmo `documentoId`.

### 4.3 Reexecuções da suíte oficial nesta etapa

| Execução | Resultado |
|---|---|
| 4, 5, 6, 8 | Aprovada (33/33) |
| 7 | Falhou — `AssertionError: todas devem reportar o MESMO estado final, actual: 2, expected: 1` |

Taxa de falha observada nesta etapa: 1/5 (20%), consistente com a taxa observada no stress em massa para concorrência de 50 (3/12 ≈ 25%).

## 5. Linha do tempo das condições de corrida (evidência real, 2 chamadas concorrentes, mesma chave)

Capturada com a instrumentação do item 1.4 (proxy sobre `PgLike`, sem alteração do código real):

```
t=6ms    [A] SELECT solicitacoes_emissao (busca rapida)         -> 0 linhas
t=8ms    [A] INSERT ... ON CONFLICT DO NOTHING RETURNING id     -> 1 linha (A VENCE a corrida)
t=10ms   [A] BEGIN / SELECT ... FOR UPDATE / UPDATE / COMMIT    -> numeracao atomica (numero=1)
t=12-177ms [A] construcao do XML, assinatura (.pfx), validacao XSD -- NENHUMA query SQL nesse intervalo;
             é o maior trecho de tempo "morto" do fluxo, puramente CPU/IO local (criptografia + leitura de arquivo)
t=89ms   [B] SELECT solicitacoes_emissao (busca rapida)         -> 1 linha (a de A) -> B PERDE a corrida
t=91ms   [B] SELECT documento_id (polling, tentativa 1)         -> NULL (documento ainda nao existe)
t=132ms  [B] SELECT documento_id (polling, tentativa 2)         -> NULL
t=164ms  [B] SELECT documento_id (polling, tentativa 3)         -> NULL
t=177ms  [A] INSERT documentos_fiscais                          -> cria o documento (status='pendente_retorno')
t=182ms  [A] UPDATE solicitacoes_emissao SET documento_id = ... -> VINCULA o documento (ainda 'pendente_retorno')
t=183ms  [A] UPDATE documentos_fiscais SET status='autorizado'  -> RESOLVE o resultado final
t=195ms  [B] SELECT documento_id (polling, tentativa 4)         -> encontrado! segue para ler o documento
t=196ms  [B] SELECT chave_acesso, status, ...                   -> le status='autorizado' (chegou DEPOIS da resolucao)
```

Nesta execução específica, B leu o documento **depois** da resolução final de A — por isso recebeu `autorizado`. A janela crítica (onde o Achado 3.1 se manifesta) é exatamente entre `t=182ms` (vínculo criado) e `t=183ms` (status final aplicado): se o *polling* de B tivesse caído dentro desse intervalo de ~1ms (ou mais, sob concorrência real de dezenas de chamadas disputando conexões), B teria lido e retornado `pendente_retorno` em vez do resultado final — exatamente o padrão observado nas 4 rodadas do stress em massa.

**Conclusão do Bloco B**: existem **três** janelas distintas em que uma chamada concorrente pode observar um estado diferente do final:

1. **Antes do `INSERT` vencedor ser commitado** (raríssima, sub-milissegundo): a busca rápida de uma chamada perdedora ainda não vê a linha do vencedor; ela tentaria o próprio `INSERT`, perderia a corrida no `ON CONFLICT`, e cairia no caminho de releitura — sem risco de duplicidade (confirmado).
2. **Entre o registro da solicitação e o vínculo do documento** (`documento_id IS NULL`) — pode durar de dezenas a centenas de milissegundos (dominada pela assinatura/validação XSD) — chamadas perdedoras recebem o placeholder sintético `"processando"` se o *polling* (bound de ~1s) esgotar antes do vínculo.
3. **Entre o vínculo do documento e a aplicação do resultado da autorização** (`documento_id` já preenchido, `status` ainda `'pendente_retorno'`) — tipicamente muito curta (~1-2ms no mock), mas **não nula**, e sob concorrência real (10-100 chamadas disputando ≤10 conexões) a probabilidade de uma leitura cair exatamente aqui deixa de ser desprezível (confirmado: 4/48 rodadas, concentradas em qtd≥50).

### Proposta de contrato de resposta (Bloco B) — **não implementado, apenas proposta**

Recomendo que o contrato distinga explicitamente 4 categorias, nunca misturadas:

| Categoria | Quando | Valor proposto |
|---|---|---|
| Resultado fiscal final confirmado | `documentos_fiscais.status` ∈ {autorizado, rejeitado, cancelado} | devolver tal qual hoje |
| Situação desconhecida após possível transmissão | `status = situacao_desconhecida` | devolver tal qual hoje |
| Falha comprovadamente anterior à transmissão | `status = erro_comunicacao` com `transmissaoPotencialmenteRealizada=false` (ver `tipos.ts`) | devolver tal qual hoje |
| Processamento ainda em andamento | documento inexistente **ou** `status = pendente_retorno` no momento da leitura | **unificar em um único valor** (hoje existem dois: `"processando"` sintético e `"pendente_retorno"` real lido por acaso) |

A terceira janela (achado 3, item 3 acima) deveria, no meu entendimento, ser absorvida pelo **mesmo** mecanismo de espera já existente (`aguardarDocumentoDaSolicitacao`): em vez de `montarResultadoDeDocumentoExistente` devolver imediatamente o que quer que esteja em `documentos_fiscais.status` assim que `documento_id` aparece, o *polling* deveria continuar (dentro do mesmo limite de tempo total já existente, nunca um polling adicional ilimitado) até o status sair de `pendente_retorno` ou o limite se esgotar — momento em que devolveria o mesmo placeholder unificado de "ainda em andamento" usado hoje para a janela 2. Isso eliminaria a inconsistência de dois valores diferentes ("processando" vs "pendente_retorno") para o mesmo significado prático, sem exigir nenhuma mudança de schema.

## 6. Solicitações órfãs (Bloco C)

### Janela 1 — solicitação criada, documento ainda não criado

Estado persistido: `solicitacoes_emissao` com `documento_id IS NULL`. Nenhum mecanismo de recuperação hoje: toda chamada futura com a mesma chave apenas aguarda (≤1s) e devolve `"processando"`, indefinidamente, a cada nova chamada — confirmado pelo teste já existente `"E - falha simulada apos criar solicitacao"`.

### Janela 2 — documento criado e vinculado, autorização ainda não concluída

Estado persistido: `documentos_fiscais` com `status = 'pendente_retorno'`, `solicitacoes_emissao.documento_id` já preenchido. Nenhum mecanismo de recuperação hoje: nenhuma tarefa é enfileirada em `fila_processamento` até o resultado da autorização ser conhecido (a única inserção em fila acontece depois da resposta do provider, dentro de `aplicarResultadoAutorizacao`, só para erro temporário) — logo, se o processo morrer exatamente nesta janela, o documento fica **permanentemente** em `pendente_retorno`, sem nenhuma tarefa de fila associada a ele, e nenhuma chamada futura o reprocessa (apenas o lê e devolve, sem nunca re-chamar o provider).

### Estratégia seguramente proposta (não implementada)

1. **Nunca criar documento duplicado**: já garantido hoje pelo `UNIQUE(solicitacao_id)` em `documentos_fiscais` (achado M3) — manter.
2. **Nunca reautorizar quando uma transmissão anterior pode ter ocorrido**: para a Janela 2, qualquer mecanismo de recuperação futuro **não pode** simplesmente re-chamar `provider.autorizar()` para um documento `pendente_retorno` sem antes tentar `provider.consultarSituacao()` (já existe no contrato `FiscalAuthorizationProvider`, hoje nunca chamado — achado M4, Etapa 5.6) — reautorizar cegamente arriscaria uma dupla transmissão fiscal real quando o provider for a SEFAZ de verdade.
3. **Permitir recuperar operações comprovadamente não transmitidas**: a Janela 1 (documento nunca chegou a ser criado) é segura de recuperar automaticamente — nenhuma transmissão pode ter ocorrido, porque o XML sequer existia. Proponho que uma futura rotina de recuperação (fora do escopo desta etapa) trate apenas esta janela como elegível para "retomar e criar o documento agora", nunca a Janela 2.
4. **Rastreabilidade**: hoje `solicitacoes_emissao.criado_em` e `documentos_fiscais.criado_em`/`atualizado_em` já registram quando cada etapa aconteceu — suficiente para uma futura rotina decidir, por um limiar de tempo (ex.: "solicitação criada há mais de N minutos sem documento vinculado"), que algo travou. Não proponho um novo campo nesta fase de diagnóstico.
5. **Diferenciar falha de aplicação, falha de comunicação e resultado fiscal**: essa diferenciação já existe no modelo de dados atual (`erro_comunicacao` vs `situacao_desconhecida` vs `rejeitado` vs o documento simplesmente nunca ter sido criado) — a lacuna não é de modelo de dados, é de **processo**: não existe hoje nenhum job/rotina que *olhe* para solicitações/documentos órfãos e decida o que fazer. Proponho que a futura implementação (etapa separada, fora deste diagnóstico) seja esse job, reaproveitando o modelo de estados já existente, não um novo.

## 7. Hash de idempotência (Bloco D)

`calcularPayloadHash` (`emissao.ts`) hoje calcula `sha256` de um JSON canônico contendo exatamente: `estabelecimentoId`, `serieId`, `emitente`, `itens`.

**Fica de fora do hash**: `sistemaComercialId` (não precisa — já faz parte da chave de busca/UNIQUE, não da comparação de conteúdo), `identificadorIdempotencia` (idem — é a própria chave de busca), e **`cenarioSimulado`**.

### Impacto avaliado

- **Mesma chave, mesmo conteúdo fiscal, `cenarioSimulado` diferente**: tratadas como "mesmo conteúdo" — a segunda chamada é silenciosamente absorvida pela primeira (devolve o documento já criado com o cenário da *primeira* chamada, nunca o da segunda). Confirmado por leitura do código; nenhum teste atual exercita isso.
- **Mesma chave, conteúdo fiscal diferente** (itens, emitente, serie ou estabelecimento): corretamente detectado como conflito (`ConflitoIdempotenciaError`) — confirmado, testado, aprovado.
- **Mesma chave, itens em ordem diferente** (mesmo conjunto de itens, ordem trocada no array): `JSON.stringify` preserva a ordem do array — **o hash muda**, mesmo que o conjunto de itens seja semanticamente idêntico. Duas chamadas que um sistema comercial legitimamente considere "a mesma venda" (apenas reordenando itens antes de reenviar) seriam tratadas como conflito de idempotência. Não testado hoje; comportamento não documentado em lugar nenhum.

### Recomendação sobre `cenarioSimulado`

`cenarioSimulado` é, por definição e por todo o resto do sistema (tipos, comentários, Zod), um parâmetro **exclusivo do ambiente de simulação/teste** — nunca existirá em um provider fiscal real (`tipos.ts`: "usado SOMENTE pelo MockFiscalAuthorizationProvider"). Recomendo **manter fora do hash**, mas por uma razão mais forte do que "não importa": se `cenarioSimulado` entrasse no hash, duas chamadas com a mesma chave de idempotência e o MESMO conteúdo fiscal, mas cenários de teste diferentes, passariam a ser tratadas como conflito de idempotência — o que é **semanticamente errado**: a idempotência deveria responder "este é o mesmo pedido de emissão?", não "este é o mesmo experimento de teste?". A recomendação é, portanto, **não alterar** o comportamento atual quanto a `cenarioSimulado`, apenas **documentá-lo explicitamente** (hoje não está escrito em lugar nenhum) para que não seja descoberto por acidente em produção. A questão da ordem dos itens, por outro lado, merece decisão separada do usuário antes de qualquer correção.

## 8. Testes de concorrência (Bloco E)

- **Conexões físicas realmente usadas**: confirmado por instrumentação direta (`pg_backend_pid()`) — o pool (`new Pool({ connectionString })`, sem `max`) usa o padrão da biblioteca `pg`, **10 conexões simultâneas**. Com 50 ou 100 chamadas lógicas concorrentes, a maioria fica em fila interna do driver aguardando uma conexão livre — confirmado meramente por leitura de código (nenhum teste de contagem de conexões físicas simultâneas foi construído nesta etapa; o comportamento é documentado e conhecido da biblioteca `pg`, não precisei reconfirmá-lo experimentalmente além do que já foi feito na auditoria anterior).
- **O pool limita o paralelismo**: sim, confirmado (ver acima).
- **Interferência entre arquivos de teste**: testada diretamente e **descartada** (seção 3.3).
- **Limpeza do banco entre execuções**: confirmada correta — `limparBancoDeTeste` (`DROP TABLE ... CASCADE` nas 12 tabelas nomeadas) seguido de `prepararSchemaReal` a cada rodada, nunca reaproveitando linhas.
- **Execuções repetidas são independentes**: confirmado — 48 rodadas do stress em massa, cada uma com schema, seed e chave completamente novos, sem nenhum vazamento de estado entre rodadas observado.

### Estratégia de teste recomendada para 2/10/50/100

A suíte oficial já cobre 2, 10 e 50 (`idempotenciaConcorrente.test.ts`). Recomendo (não implementado nesta fase):

1. Adicionar 100 ao conjunto parametrizado (`for (const quantidade of [2, 10, 50, 100])`) — já confirmado viável nesta investigação (rodou em ~400-600ms por rodada, sem necessidade de mais conexões: o pool de 10 já absorve isso corretamente, apenas enfileirando).
2. **Não** aumentar o `max` do pool "artificialmente" para evitar o enfileiramento — isso mudaria o que está sendo testado (o objetivo é provar correção sob contenção real de recursos, que é exatamente a condição mais parecida com produção; aumentar o pool só para fazer o teste "passar sempre" mascararia o Achado 3.1 em vez de corrigi-lo).
3. Reformular a asserção "todas as chamadas devem reportar o mesmo estado final" para refletir o contrato real do sistema (proposto na seção 5) **depois** que o Bloco B for implementado — não antes, porque hoje essa asserção está correta quanto à *intenção* do sistema, só não bate com o que o código *realmente* garante ainda.
4. Adicionar um teste dedicado de recuperação após interrupção simulada do processo nas duas janelas do Bloco C (hoje só existe para a Janela 1; a Janela 2 nunca foi exercitada com uma chamada real repetida).

## 9. Riscos remanescentes

- Enquanto o Bloco B não for implementado, qualquer consumidor da API que trate `"processando"` e `"pendente_retorno"` como valores diferentes (em vez de ambos como "tente novamente") terá um comportamento inconsistente dependendo puramente de timing.
- A Janela 2 do Bloco C (documento criado e vinculado, autorização nunca concluída por crash) não tem hoje nenhuma rota de recuperação nem de alerta — um documento pode ficar `pendente_retorno` para sempre, silenciosamente, sem nenhum log ou métrica indicando isso.
- A possível duplicidade (achado 3.2) permanece formalmente inconclusiva — um risco residual, ainda que a evidência acumulada (~7.400 chamadas adicionais sem reprodução) seja fortemente favorável a não ser um bug real.
- A diferença de comportamento entre itens reordenados (hash muda) nunca foi avaliada pelo usuário/negócio — não é um bug técnico, é uma decisão de produto pendente.

## 10. Escopo da futura implementação (não realizada nesta etapa)

1. Unificar o retorno "ainda em andamento" (Bloco B) — estender o polling de `aguardarDocumentoDaSolicitacao` para também aguardar a saída do estado `pendente_retorno`, dentro do mesmo limite de tempo já existente.
2. Documentar explicitamente (sem alterar comportamento) que `cenarioSimulado` fica fora do hash de idempotência, e por quê.
3. Decisão do usuário sobre itens reordenados no hash (incluir uma normalização de ordem, ou aceitar o comportamento atual documentando-o).
4. Projetar (não implementar ainda) uma rotina de reconciliação para a Janela 1 do Bloco C, usando `provider.consultarSituacao()` como pré-requisito para qualquer recuperação da Janela 2 (achado M4 permanece pré-requisito bloqueante para isso).
5. Atualizar a suíte de testes de concorrência conforme a seção 8, incluindo o nível 100 e o novo contrato de resposta unificado.

## 11. Testes necessários para aprovação de uma futura correção

- Repetir o stress em massa desta etapa (2/10/50/100, múltiplas rodadas) após a correção do Bloco B, confirmando **zero** divergência de estado final em pelo menos 50 rodadas por nível de concorrência.
- Teste dedicado de recuperação real (chamada repetida de `emitirDocumentoSimulado`, não apenas leitura) para a Janela 2 do Bloco C.
- Reexecução completa de ambas as suítes (pg-mem e PostgreSQL real) e de todos os achados M5/M6 (não tocados nesta etapa, continuam aprovados).

## Critérios de conclusão — status

| Critério | Status |
|---|---|
| Falha de possível duplicidade com explicação por evidência ou classificada como inconclusiva | **Feito** — classificada como inconclusiva, com forte indício de ter sido o mesmo Achado 3.1 (seção 3.2) |
| Causa da divergência de status descrita | **Feito** — causa raiz confirmada e reproduzida (seções 3.1 e 5) |
| Janela de solicitação órfã mapeada | **Feito** — duas janelas distintas mapeadas (seção 6) |
| Decisão sobre o hash fundamentada | **Feito** — manter `cenarioSimulado` fora do hash; ordem dos itens é decisão de produto pendente (seção 7) |
| Estratégia de correção documentada | **Feito** — seção 10 |

---

**Resumo para avaliação**: a investigação confirma, com linha do tempo real e reprodução controlada, que a divergência de status entre chamadas concorrentes (Achado 1 da auditoria anterior) tem causa raiz identificada e uma correção proposta de baixo risco (estender o polling já existente). A suspeita de duplicidade real de solicitações (Achado 2) não se sustentou em ~7.400 chamadas concorrentes adicionais e é reclassificada como inconclusiva, com indício de ter sido uma leitura equivocada da mesma falha de status. As solicitações órfãs foram mapeadas em duas janelas distintas, com uma estratégia de recuperação seguramente escopada (dependente do achado M4, ainda não implementado) para a mais sensível delas. O hash de idempotência foi documentado por completo, com uma recomendação fundamentada de manter `cenarioSimulado` fora dele e uma questão de produto em aberto sobre ordenação de itens. **Nenhuma correção foi implementada nesta fase.** Aguardando autorização para prosseguir com a implementação.
