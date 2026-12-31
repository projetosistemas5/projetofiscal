# AUDITORIA TÉCNICA INDEPENDENTE — ETAPA 5.10

> Auditoria somente-leitura. **Nenhum arquivo do projeto foi modificado.**
> Nenhum commit ou push foi realizado. Nenhuma migration real, RLS, GRANT,
> conexão com Supabase ou comunicação com a SEFAZ ocorreu. Toda
> instrumentação adicional usada nesta auditoria foi escrita **fora** do
> repositório (pasta de scratchpad da sessão) e não altera nenhum artefato
> do projeto — só importa os módulos já compilados (`dist/`), sem
> modificá-los.

## 1. Metodologia

A revisão combinou três técnicas:

1. **Leitura integral do código** de `apps/fiscal-api/src/servicos/emissao.ts`,
   `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts`,
   `apps/fiscal-api/src/servicos/fila.ts`,
   `apps/fiscal-api/src/servicos/numeracao.ts`,
   `packages/database/src/simulacao/schema.ts` e dos testes relevantes
   (pg-mem e PostgreSQL real), reconstruindo manualmente a sequência exata
   de instruções SQL de cada operação para identificar janelas de corrida
   não cobertas pelos testes existentes.
2. **Reexecução da suíte oficial** (build, pg-mem, PostgreSQL real — 3
   execuções independentes desta mesma auditoria, além das já reportadas
   pela Etapa 5.10), `npm audit`, verificação de segredos/certificados e
   `git status`/`git diff`.
3. **Instrumentação externa ao repositório** (mesma metodologia da Etapa
   5.9): dois scripts Node standalone, escritos em
   `%TEMP%\...\scratchpad\auditoria_5_10\` (nunca dentro do projeto),
   importando diretamente os artefatos **já compilados** (`dist/`) das
   funções exportadas `criarEAutorizarDocumento` e
   `recuperarUmaSolicitacaoOrfa` (ambas de produção, sem nenhuma
   alteração), contra uma instância descartável de PostgreSQL real
   (`embedded-postgres`, porta exclusiva desta auditoria, banco
   `motor_fiscal_testes` — o único nome aceito pelo validador de destino do
   próprio projeto, `validarDestinoDeTeste`). Os dois scripts foram usados
   para **demonstrar empiricamente**, e não apenas inferir por leitura de
   código, duas condições de corrida pedidas explicitamente no escopo
   (seção 3, cenários C/D e E). Os scripts foram removidos do scratchpad ao
   final (exceto se uma restrição do ambiente de execução tiver impedido a
   remoção automática — nesse caso, eles permanecem fora do repositório,
   nunca dentro dele, e não afetam nenhum artefato do projeto).

Esta auditoria **não** considerou a existência da coluna
`recuperacao_reivindicada_em` suficiente, por si só, para concluir
exclusividade — a sequência completa de operações (reivindicação → leitura
de confirmação → criação do documento) foi reconstruída e testada contra
PostgreSQL real em cada cenário pedido.

## 2. Arquivos analisados

- `apps/fiscal-api/src/servicos/emissao.ts` (`calcularPayloadHash`,
  `canonicalizarItem`, `registrarOuRecuperarSolicitacao`,
  `aguardarResolucaoFinal`, `emitirDocumentoSimulado`,
  `criarEAutorizarDocumento`, `aplicarResultadoAutorizacao`)
- `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts` (integral)
- `apps/fiscal-api/src/servicos/numeracao.ts`, `fila.ts` (para contexto —
  não modificados nesta etapa)
- `packages/database/src/simulacao/schema.ts` (colunas novas
  `tentativas_recuperacao`, `recuperacao_reivindicada_em`)
- `apps/fiscal-api/src/test/hashIdempotencia.test.ts`,
  `recuperacaoOrfas.test.ts`, `contratoResolucao.test.ts` (pg-mem)
- `apps/fiscal-api/src/testeIntegracaoPg/recuperacaoOrfas.test.ts`,
  `idempotenciaConcorrente.test.ts`, `transacoesFalhas.test.ts`
  (PostgreSQL real)
- `docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`, `RELATORIO_ETAPA_5_10.md`
- `docs/ETAPA_5_7_POSTGRESQL_REAL.md`, `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md`,
  `RELATORIO_ETAPA_5_8.md`, `RELATORIO_DIAGNOSTICO_ETAPA_5_9.md` (notas de
  atualização)
- `git status --ignored` / `git diff --stat` — confirmando que os únicos
  arquivos de produção já rastreados alterados por esta linha de trabalho
  são `emissao.ts` e `schema.ts` (schema simulado); as demais modificações
  presentes no working tree são de uma etapa anterior (5.8), preexistentes.

## 3. Resultados dos testes (reexecutados nesta auditoria)

| Verificação | Resultado |
|---|---|
| Build (`npm run build --workspaces --if-present`) | **Limpo** nos 4 workspaces |
| `npm test` (pg-mem, `apps/fiscal-api`) | **53/53 aprovados** |
| `npm run test:postgres` — execução 1 | **39/39 aprovados** |
| `npm run test:postgres` — execução 2 | **39/39 aprovados** |
| `npm run test:postgres` — execução 3 | **39/39 aprovados** |
| `npm audit --omit=dev` (raiz) | 0 vulnerabilidades |
| `npm audit` completo (raiz) | 0 vulnerabilidades |
| `git status --ignored` | `.env` e certificado fictício de teste continuam ignorados; nenhum segredo rastreado |
| `git diff --stat` | Inalterado por esta auditoria (só os arquivos já modificados pela Etapa 5.10) |

A suíte oficial passa integralmente em todas as reexecuções. **Isso não é
suficiente para declarar o mecanismo de reivindicação de órfãs
estruturalmente exclusivo** — ver seções 5 e 6: a suíte oficial nunca
exercita uma janela de corrida mais larga que o tempo de execução do
provider mock (dezenas/poucas centenas de ms), e por isso nunca expõe os
dois achados críticos abaixo, que só se manifestam quando a reivindicação é
tecnicamente ultrapassada ou quando uma inconsistência de estado específica
ocorre — ambas demonstradas nesta auditoria por instrumentação dedicada,
não pela suíte existente.

## 4. Achados

### CRÍTICO — Achado 1: a exclusividade da reivindicação de órfãs é temporal (cooldown), não estrutural — demonstrado empiricamente

**Descrição**: `recuperarUmaSolicitacaoOrfa` (`recuperacaoOrfas.ts`) usa
`recuperacao_reivindicada_em` como único mecanismo de exclusividade entre a
reivindicação (transação curta, com lock) e a criação do documento
(`criarEAutorizarDocumento`, fora da transação de reivindicação,
potencialmente demorada — numeração, montagem de XML, assinatura,
validação XSD, chamada ao provider). Enquanto o cooldown
(`COOLDOWN_REIVINDICACAO_MS = 10_000`) não expirar, um segundo worker é
corretamente bloqueado (confirmado pelos testes oficiais de disputa real).
**Mas se a duração real de `criarEAutorizarDocumento` ultrapassar o
cooldown — ou se uma conexão falhar e a chamada for refeita — nada impede
uma SEGUNDA chamada a `criarEAutorizarDocumento` para a MESMA
`solicitacaoId` enquanto a primeira ainda está em andamento.**

A documentação da própria Etapa 5.10
(`docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`, seção 3.2) afirma que a
correção "fecha exatamente essa janela" — **essa afirmação está incorreta**:
o cooldown **estreita** a janela (de quase-instantânea para 10 segundos),
mas não a fecha estruturalmente. Com um provider real (latência de rede
variável, possíveis retentativas), 10 segundos não é uma garantia, é uma
suposição de engenharia baseada só no comportamento do mock atual — a
própria seção "Riscos remanescentes" do documento técnico já reconhece isso
como risco, mas o texto da seção 3.2 apresenta a correção como definitiva
("corrigida"), o que diverge do que o mecanismo realmente garante.

**Demonstração empírica** (script externo, `diag_cooldown.mjs`, contra
PostgreSQL real descartável): chamar `criarEAutorizarDocumento` (função de
produção, sem alteração) duas vezes concorrentemente para a mesma
`solicitacaoId` — exatamente o que ocorre se o cooldown for ultrapassado —
produz:

```
Resultado: 1 sucesso(s), 1 rejeicao(oes).
Erro da chamada que falhou: duplicate key value violates unique constraint "documentos_fiscais_solicitacao_id_key"
Codigo: 23505 constraint: documentos_fiscais_solicitacao_id_key
Documentos persistidos para esta solicitacao: 1 (numeros: 1)
ultimo_numero consumido na serie: 2 (documentos persistidos: 1 - diferenca = numeros desperdicados)
```

**Consequências confirmadas**:
- A constraint `UNIQUE(solicitacao_id)` (achado M3) continua protegendo a
  integridade dos dados — **nenhum documento fiscal duplicado é
  persistido**. Isto é um ponto positivo que limita a severidade.
- **Nenhuma dupla transmissão ao provider ocorre**: por construção, o
  `INSERT INTO documentos_fiscais` acontece **antes** de
  `provider.autorizar()` em `criarEAutorizarDocumento` — a chamada perdedora
  lança exceção exatamente no `INSERT` e nunca chega a invocar o provider.
  Confirmado por leitura de código e pela própria saída do diagnóstico
  (apenas 1 documento, nunca dois registros de protocolo de transmissão).
- **Um número fiscal sequencial é permanentemente desperdiçado** por cada
  ocorrência desta corrida (`obterProximoNumeroAtomico` roda em sua própria
  transação, já commitada, antes do `INSERT` que falha) — no mundo fiscal
  real, um número pulado numa série exige justificativa formal (carta de
  inutilização) junto à SEFAZ; um sistema que o faz silenciosamente, sem
  nenhum log/alerta, acumula um passivo de conformidade não trivial.
- **Uma exceção bruta e não tratada** (`duplicate key value violates...`,
  código `23505`) é propagada por `recuperarUmaSolicitacaoOrfa` para quem a
  chamou — não existe nenhum `try/catch` em torno da chamada a
  `criarEAutorizarDocumento` dentro de `recuperarUmaSolicitacaoOrfa`
  (confirmado por leitura de código). Um futuro job/scheduler que invoque
  esta função sem tratamento especial para esse erro específico pode
  falhar de forma não controlada.
- `tentativas_recuperacao` já havia sido incrementada **antes** dessa falha
  (no commit da reivindicação) — uma corrida deste tipo consome uma das 3
  tentativas permitidas sem nunca ter avançado de forma útil, aproximando
  silenciosamente a solicitação do esgotamento permanente do limite de
  recuperação automática (ver achado CRÍTICO 2 para a consequência disso
  combinada com um estado órfão oculto).

**Classificação**: **CRÍTICO** — a garantia central que esta etapa afirma
ter entregue ("evitar que dois workers recuperem a mesma solicitação
simultaneamente", "nunca duplica documento") é, na prática, uma mitigação
probabilística, não uma garantia estrutural, e a própria documentação
descreve-a como mais forte do que ela é. O fato de o dano observado ser
limitado (sem corrupção de dado persistido, sem dupla transmissão) evita uma
classificação ainda mais severa, mas não torna o achado médio ou baixo: o
código novo desta etapa pode, sob uma condição plausível (latência real do
provider, ou simplesmente uma reconexão), lançar uma exceção não tratada e
desperdiçar numeração fiscal.

### CRÍTICO — Achado 2: a checagem de defesa "já resolvida por outro caminho" não detecta um documento órfão já existente (Cenário E do escopo) — demonstrado empiricamente

**Descrição**: em `criarEAutorizarDocumento`, o `INSERT INTO
documentos_fiscais` e o `UPDATE solicitacoes_emissao SET documento_id = ...`
são **duas instruções SQL distintas, não transacionais entre si** (linhas
359–381 de `emissao.ts`). Se o processo for interrompido — ou se uma única
chamada `db.query` para o `UPDATE` falhar por qualquer motivo transitório
(timeout, conexão derrubada) — entre essas duas instruções, o resultado é:
um documento **já existe** em `documentos_fiscais` (referenciando a
solicitação via `solicitacao_id`), mas `solicitacoes_emissao.documento_id`
**continua `NULL`**.

A checagem de defesa em `recuperarUmaSolicitacaoOrfa` ("Confirmação final,
fora da transação de reivindicação... nunca cria um segundo documento") só
consulta `solicitacoes_emissao.documento_id` — exatamente a coluna que fica
desatualizada nesse cenário. Ela **não** consulta `documentos_fiscais`
diretamente por `solicitacao_id`, então não detecta a inconsistência.

**Demonstração empírica** (script externo, `diag_cenario_e.mjs`, contra
PostgreSQL real descartável): preparado o estado exato acima (solicitação
elegível como órfã, documento já existente com `status='pendente_retorno'`,
back-link nunca atualizado) e chamada `recuperarUmaSolicitacaoOrfa` (função
de produção, sem alteração):

```
Chamando recuperarUmaSolicitacaoOrfa()...
EXCECAO NAO TRATADA propagada por recuperarUmaSolicitacaoOrfa:
  duplicate key value violates unique constraint "documentos_fiscais_solicitacao_id_key"
  codigo: 23505 constraint: documentos_fiscais_solicitacao_id_key
Documentos finais para esta solicitacao: 1 [ { status: 'pendente_retorno' } ]
```

A função tentou criar um **segundo** documento para uma solicitação que já
tinha um (o original, órfão, nunca transmitido ao provider nesta
reprodução específica — mas isso depende exatamente de em qual ponto a
interrupção ocorreu, não é uma garantia do mecanismo). A constraint
impediu a persistência do segundo documento (de novo, a última linha de
defesa funcionou), mas a função não tratou essa rejeição de forma alguma —
propagou a exceção bruta.

**Consequência agravante, específica deste achado**: diferente do achado 1
(que exige concorrência real ou um cooldown excedido), **este cenário não
exige nenhuma concorrência** — uma única falha de rede/timeout numa única
instrução já é suficiente. E pior: como `solicitacoes_emissao.documento_id`
permanece `NULL` **para sempre** (nada nunca o atualiza depois dessa
falha), essa solicitação continuará parecendo "nunca gerou documento" para
qualquer monitoramento futuro baseado nessa coluna — inclusive para a
própria `recuperarUmaSolicitacaoOrfa`, que a tentará de novo em cada
cooldown subsequente, falhando da mesma forma até esgotar
`MAX_TENTATIVAS_RECUPERACAO` (3) e então parar de tentar **silenciosamente**,
deixando o documento órfão original (que pode ou não ter sido efetivamente
transmitido, a depender do ponto exato da falha original) sem nenhuma
solicitação vinculada, sem nenhum alerta, e sem nenhum caminho de
reconciliação — justamente o tipo de estado inconsistente e silenciosamente
perdido que a Situação 2 do Bloco C já identificava como risco, agora
alcançável por uma rota adicional não considerada.

**Classificação**: **CRÍTICO**, pelos mesmos fundamentos do achado 1
(nenhuma corrupção persistida, nenhuma dupla transmissão, mas exceção não
tratada e numeração desperdiçada), agravado pelo fato de não exigir
concorrência para ocorrer e pela consequência de longo prazo (estado
inconsistente permanente e silencioso após esgotar as tentativas).

### ALTO — Achado 3: ambos os achados críticos compartilham a mesma causa raiz e a mesma correção natural, não implementada

A causa raiz comum: `criarEAutorizarDocumento` foi originalmente projetada
(Etapa 5.8) para ser chamada **no máximo uma vez** por `solicitacaoId`,
garantia que vinha inteiramente de `registrarOuRecuperarSolicitacao`
(`INSERT ... ON CONFLICT ... DO NOTHING RETURNING id`, atômico no próprio
banco). A Etapa 5.10 (Bloco C) adicionou um **segundo chamador**
(`recuperacaoOrfas.ts`) para uma `solicitacaoId` **já existente**, cuja
exclusividade não é mais garantida pelo banco de forma atômica e
definitiva — é garantida só "por enquanto" (cooldown). O próprio `INSERT
INTO documentos_fiscais` dentro de `criarEAutorizarDocumento` nunca foi
adaptado para tratar essa nova possibilidade (não usa `ON CONFLICT
(solicitacao_id) DO NOTHING RETURNING id`, ao contrário do padrão já
estabelecido e corretamente usado em `registrarOuRecuperarSolicitacao`).

**Correção recomendada (não implementada nesta auditoria, por ser
somente-leitura)**: alterar o `INSERT INTO documentos_fiscais` em
`criarEAutorizarDocumento` para usar `ON CONFLICT (solicitacao_id) DO
NOTHING RETURNING id`, e tratar `rows.length === 0` como "outra chamada já
criou o documento para esta solicitação" (releitura do documento existente,
nunca uma exceção bruta) — mesmo padrão já usado e comprovado em
`registrarOuRecuperarSolicitacao`. Isso resolveria **os dois achados
críticos ao mesmo tempo**, sem exigir fencing token: o próprio banco
decidiria atomicamente quem "venceu", e o perdedor (seja um worker
concorrente, seja uma segunda tentativa após falha) receberia um resultado
tratado, nunca uma exceção de constraint. O desperdício de número fiscal
em si **não seria eliminado** por essa correção (a numeração continuaria
acontecendo antes da verificação de conflito) — permaneceria como uma
limitação conhecida e aceitável, documentada, não um bug.

**Classificação**: **ALTO** (é a raiz dos dois achados críticos; sua
correção é direta e de baixo risco, mas não foi implementada nesta etapa
nem estava prevista no escopo desta auditoria).

### MÉDIO — Achado 4: documentação descreve a correção do cooldown como mais forte do que ela é

`docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`, seção 3.2, usa a frase
"Corrigido fechando a janela entre o COMMIT da reivindicação e o COMMIT da
criação do documento" — a auditoria confirma que isso é impreciso: o
cooldown **estreita**, não **fecha**, a janela. A seção "Riscos
remanescentes" do mesmo documento já menciona que o cooldown "deve ser
reavaliado quando houver um provider real", mas isso subestima o problema
ao apresentá-lo como ajuste futuro de parâmetro, não como uma lacuna
estrutural presente hoje. Recomenda-se, numa futura revisão da
documentação, reformular essa seção para refletir os achados 1–3 acima.

### MÉDIO — Achado 5: nenhum fencing token ou identificador de reivindicação existe

Confirmado por leitura de código: a única informação que liga uma
"reivindicação" à execução que a originou é o timestamp
`recuperacao_reivindicada_em`, que nunca é comparado novamente (nem lido)
no momento da criação do documento — não há um valor único por tentativa
(ex.: um UUID de reivindicação gerado a cada chamada e gravado/conferido
antes do `INSERT` final) que permitiria detectar, no momento da escrita,
que a reivindicação que originou esta tentativa específica não é mais a
mais recente. Isso é consistente com os achados 1 e 2 — sem fencing token,
a única defesa possível seria a constraint de unicidade (que já existe,
mas é tratada como exceção não capturada, não como sinal esperado).

### BAIXO — Achado 6: `COOLDOWN_REIVINDICACAO_MS` é uma constante fixa, não configurável por chamada

Diferente de `limiarMs` (parâmetro opcional de
`recuperarUmaSolicitacaoOrfa`), o cooldown é uma constante exportada fixa —
não há como um chamador futuro (ex.: um scheduler que conheça a latência
típica de um provider real) ajustá-lo sem recompilar. Impacto baixo por si
só, mas relevante combinado com os achados 1/3 (o valor de 10s é uma
suposição, e hoje nem é ajustável em tempo de execução para mitigar o
risco enquanto a correção estrutural não é feita).

### INFORMATIVO — Pontos positivos confirmados

- **Situação 2 permanece corretamente não implementada e estruturalmente
  protegida**: `recuperarUmaSolicitacaoOrfa` nunca pode selecionar uma
  solicitação cujo `documento_id` já esteja preenchido — confirmado por
  leitura de código (a própria cláusula `WHERE documento_id IS NULL`) e
  pela suíte existente (`contratoResolucao.test.ts`). Nenhuma situação
  potencialmente transmitida é reautorizada automaticamente, mesmo
  considerando os achados críticos acima (que ocorrem numa solicitação sem
  nenhum documento historicamente bem-sucedido ainda vinculado).
- **`situacao_desconhecida` continua protegida** (`fila.ts`,
  `STATUS_DOCUMENTO_JA_RESOLVIDOS`, não tocado nesta etapa) — confirmado
  inalterado.
- **Rejeição fiscal nunca se confunde com erro de comunicação** — caminhos
  de código permanecem distintos (`aplicarResultadoAutorizacao`), não
  tocados por `recuperacaoOrfas.ts`.
- **Normalização do hash preserva todos os dados fiscais relevantes** e a
  **ordem original dos itens é preservada na geração do XML** — confirmado
  por leitura de `calcularPayloadHash`/`canonicalizarItem` e reconfirmado
  pelos 8 testes de `hashIdempotencia.test.ts` (todos aprovados nesta
  auditoria).
- **Conteúdos fiscais diferentes continuam gerando conflito de
  idempotência** — confirmado pelos mesmos testes (Hash-3 a Hash-7).
- **`cenarioSimulado` permanece fora do hash por decisão documentada** —
  confirmado no código e no teste dedicado.
- **A suspeita histórica de duplicidade de solicitações (Etapa 5.8/5.9)
  continua inconclusiva** — não reproduzida em nenhuma das 3 reexecuções
  desta auditoria. `registrarOuRecuperarSolicitacao` (onde aquele achado
  vivia) não foi tocado por esta etapa, e `recuperacaoOrfas.ts` nunca insere
  uma nova linha em `solicitacoes_emissao` (só reaproveita uma existente) —
  portanto **não introduz nenhum risco adicional** à suspeita histórica
  específica. **Isso não deve ser confundido com os Achados 1 e 2 acima**,
  que são uma duplicidade **diferente, nova, em `documentos_fiscais`**,
  introduzida pelo código desta própria etapa — não declaro o problema
  histórico de `solicitacoes_emissao` resolvido apenas porque os testes
  passaram, e da mesma forma não declaro os achados novos resolvidos só
  porque a suíte oficial (que não os exercita) também passa.
- Nenhum certificado real, segredo real ou dado de cliente foi introduzido
  nesta etapa — confirmado por `git status --ignored` e inspeção direta dos
  arquivos novos/alterados.

## 5. Análise detalhada do mecanismo de reivindicação

Sequência completa de `recuperarUmaSolicitacaoOrfa`:

```
[transação dedicada, client próprio]
  BEGIN
  SELECT ... WHERE documento_id IS NULL
             AND criado_em < limiar
             AND tentativas_recuperacao < MAX
             AND (recuperacao_reivindicada_em IS NULL OR < cooldown)
    ORDER BY criado_em ASC LIMIT 1 FOR UPDATE
  UPDATE tentativas_recuperacao += 1, recuperacao_reivindicada_em = now()
  COMMIT                                          <- lock liberado AQUI
[fora da transação, usando o pool]
  SELECT documento_id (confere)                   <- só olha solicitacoes_emissao
  [se já preenchido: retorna "ja_resolvida_por_outro_caminho"]
  criarEAutorizarDocumento(...)                   <- sem transação própria que
                                                      cubra numeração + INSERT
                                                      do documento + UPDATE do
                                                      back-link como uma unidade
```

**O que é genuinamente exclusivo**: a transação de reivindicação em si —
dois workers nunca conseguem incrementar `tentativas_recuperacao` para a
MESMA execução simultaneamente nem escolher a mesma linha sem que um espere
o outro. Isso foi corretamente projetado e está corretamente testado
(testes de disputa real da Etapa 5.10).

**O que NÃO é exclusivo**: o período entre o `COMMIT` da reivindicação e o
efetivo registro do documento. A proteção dessa janela depende inteiramente
de (a) o cooldown ser maior que a duração real da operação, e (b) a coluna
`documento_id` nunca ficar temporariamente desatualizada em relação à
existência real de um documento. A auditoria demonstrou que **nenhuma das
duas condições é uma garantia estrutural** — ambas são suposições que se
sustentam hoje só porque o provider é um mock rápido e porque nenhuma falha
de rede foi injetada nos testes existentes.

## 6. Análise das condições de corrida (cenários do escopo)

| Cenário pedido | Resultado da análise/teste |
|---|---|
| A. Dois workers reivindicam simultaneamente a mesma solicitação | **Seguro** — confirmado por teste oficial de disputa real; a transação de reivindicação é corretamente exclusiva |
| B. Worker A reivindica e cai antes de criar o documento | **Seguro** — após o cooldown, uma chamada futura retoma corretamente (nenhum documento foi criado, nada para colidir) |
| C. Cooldown expira enquanto o worker A ainda está executando | **FALHA (Achado 1, CRÍTICO)** — demonstrado empiricamente: dois chamados a `criarEAutorizarDocumento` para a mesma solicitação produzem exceção não tratada e numeração desperdiçada |
| D. Worker B assume e o worker A tenta concluir depois | **FALHA — mesmo mecanismo do Achado 1** (a ordem de quem "vence" o `INSERT` é não determinística; o perdedor, seja A ou B, recebe a exceção bruta) |
| E. Documento criado, processo interrompido antes de atualizar a solicitação | **FALHA (Achado 2, CRÍTICO)** — demonstrado empiricamente, sem precisar de concorrência |
| F. Documento criado e vinculado, sem resultado de autorização | **Seguro, por design (não implementado)** — estruturalmente fora do alcance de `recuperarUmaSolicitacaoOrfa` (`documento_id IS NULL` exclui); confirmado por teste existente |
| G. Recuperação repetida da mesma solicitação | **Seguro quando bem-sucedida** (idempotência preservada, confirmado por teste); **inseguro quando a tentativa anterior falhou pelos Achados 1/2** — cada nova tentativa após o cooldown repete a mesma falha, consumindo o orçamento de `MAX_TENTATIVAS_RECUPERACAO` até parar silenciosamente |
| H. Duas solicitações diferentes recuperadas simultaneamente | **Seguro** — confirmado por teste oficial de disputa real (cada uma retomada exatamente uma vez) |

- **Existe exclusividade real na reivindicação?** Sim, só para a própria
  transação de reivindicação — não para a operação completa.
- **A operação de reivindicação é atômica?** Sim, isoladamente.
- **Existe risco de worker antigo continuar executando após perder a
  reivindicação?** **Sim — demonstrado (Achados 1 e 2).** Não há
  mecanismo que interrompa ou invalide o trabalho de um worker cuja
  reivindicação "expirou" do ponto de vista de outro worker.
- **Existe fencing token?** **Não** (Achado 5).
- **O documento é criado dentro de uma transação apropriada?** Não — a
  numeração, a criação do documento e o vínculo de volta à solicitação são
  passos distintos, sem uma transação que cubra o conjunto (pré-existente a
  esta etapa, mas cuja consequência é agora alcançável por uma rota nova).
- **Criação do documento e atualização da solicitação podem ficar
  inconsistentes?** **Sim — demonstrado (Achado 2).**
- **O cooldown pode gerar duplicidade?** **Não gera duplicidade
  persistida** (a constraint impede), **mas pode gerar uma tentativa de
  duplicidade que resulta em exceção não tratada e numeração desperdiçada**
  (Achado 1).
- **Uma recuperação repetida pode duplicar o documento?** Não, pelo mesmo
  motivo — a constraint sempre impede a persistência de um segundo
  documento. Pode, no entanto, desperdiçar números e lançar exceções
  repetidamente até esgotar as tentativas.
- **Existe tratamento correto para falha de conexão e rollback?** Na
  transação de reivindicação em si, sim (BEGIN/COMMIT/ROLLBACK com
  `finally { client.release() }`, padrão correto). **Fora dela — na
  chamada a `criarEAutorizarDocumento` — não há nenhum tratamento**: uma
  falha ali propaga sem captura.

## 7. Riscos remanescentes

- Os Achados 1–3 (CRÍTICO/CRÍTICO/ALTO) precisam de correção antes de
  `recuperarUmaSolicitacaoOrfa` ser considerada segura para uso por
  qualquer job/scheduler automático futuro — hoje ela só é segura sob a
  suposição (não garantida) de que toda execução de
  `criarEAutorizarDocumento` termina em menos de 10 segundos e nunca sofre
  uma falha pontual de conexão entre duas instruções específicas.
- A correção recomendada (Achado 3: `ON CONFLICT (solicitacao_id) DO
  NOTHING RETURNING id` no `INSERT` de `criarEAutorizarDocumento`) resolve
  ambos os achados críticos sem precisar de fencing token, mas não foi
  implementada nesta auditoria (somente-leitura) nem estava prevista no
  escopo da Etapa 5.10 revisado.
- O desperdício de numeração fiscal sob essas condições de corrida é uma
  consequência colateral que persiste mesmo após a correção recomendada
  acima — é uma limitação pré-existente do desenho (numeração numa
  transação própria, já commitada, antes de qualquer verificação de
  conflito), não introduzida por esta etapa, mas agora alcançável com mais
  facilidade por uma rota de código nova.
- A suspeita histórica de duplicidade de solicitações (Etapa 5.8/5.9)
  permanece formalmente inconclusiva, sem alteração de status por esta
  auditoria.
- A Situação 2 do Bloco C (documento potencialmente transmitido, nunca
  reconciliado) permanece corretamente fora de escopo, sem risco adicional
  identificado.

## 8. Conclusão

A Etapa 5.10 corrigiu corretamente os achados que já havia documentado
(divergência de status final, canonicalização de hash, infraestrutura
básica de recuperação de órfãs sob disputa simples) — todos reconfirmados
nesta auditoria contra PostgreSQL real, em múltiplas execuções
independentes, sem regressão.

No entanto, o mecanismo central da Situação 1 do Bloco C — a reivindicação
exclusiva de uma solicitação órfã — **não é estruturalmente exclusivo**:
é uma mitigação por tempo (cooldown) cuja janela pode ser ultrapassada por
qualquer provider cuja latência real se aproxime ou exceda 10 segundos, e
que **falha mesmo sem concorrência** diante de uma interrupção ou falha de
conexão pontual entre duas instruções SQL não transacionais em
`criarEAutorizarDocumento`. Ambas as condições foram demonstradas
empiricamente nesta auditoria, contra PostgreSQL real, usando exclusivamente
as funções de produção já compiladas, sem nenhuma alteração de código. A
consequência observada é limitada (nenhum documento fiscal duplicado é
persistido, nenhuma dupla transmissão ao provider ocorre), mas inclui uma
exceção não tratada propagada por uma função de produção nova e o
desperdício silencioso de numeração fiscal sequencial — e, no pior caso
combinado (Achado 2 após esgotar `MAX_TENTATIVAS_RECUPERACAO`), um estado
permanentemente inconsistente e silencioso que nenhum mecanismo atual
detecta ou alerta.

A documentação da Etapa 5.10 descreve a correção do cooldown em termos mais
fortes do que o mecanismo realmente garante ("fecha a janela" em vez de
"estreita a janela").

**Veredito: REPROVADA.**

A reprovação não diz respeito aos Blocos A, B, D ou E (divergência de
status, hash, duplicidade histórica, matriz de testes) — todos
permanecem corretos e corroborados nesta auditoria. Diz respeito
especificamente ao Bloco C, Situação 1: o mecanismo de reivindicação de
solicitações órfãs precisa de uma correção estrutural (recomendada na seção
4, Achado 3) antes de poder ser considerado seguro para uso — mesmo em
invocação controlada/manual, e com mais razão antes de qualquer automação
futura (job/scheduler). Recomenda-se implementar a correção sugerida,
reexecutar os cenários C e E desta auditoria (podem ser reproduzidos com os
mesmos scripts externos usados aqui) comprovando sua ausência, e só então
reconsiderar a aprovação deste bloco especificamente.

**Etapa 6 permanece bloqueada e não autorizada.** Nenhum arquivo do projeto
foi alterado, nenhum commit ou push foi realizado. Aguardando avaliação do
usuário.
