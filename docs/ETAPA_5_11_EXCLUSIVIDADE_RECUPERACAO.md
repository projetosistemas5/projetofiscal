# Etapa 5.11 — Correção da exclusividade na recuperação de solicitações órfãs

Este documento descreve a correção dos dois achados críticos de
`RELATORIO_AUDITORIA_ETAPA_5_10.md` (veredito: **REPROVADA**, escopo
restrito ao Bloco C/Situação 1 da Etapa 5.10). Não substitui nenhum
documento anterior — complementa
`docs/ETAPA_5_10_ESTABILIZACAO_CONCORRENCIA.md`, que recebeu notas de
atualização apontando para aqui.

## 1. Causa raiz

`criarEAutorizarDocumento` (`apps/fiscal-api/src/servicos/emissao.ts`) foi
originalmente desenhada para ser chamada **no máximo uma vez** por
`solicitacaoId`, com essa exclusividade garantida inteiramente pela
chamadora original (`registrarOuRecuperarSolicitacao`, que usa
`INSERT ... ON CONFLICT (...) DO NOTHING RETURNING id` — uma garantia
**estrutural**, resolvida pelo próprio banco). O `INSERT` de
`documentos_fiscais` dentro de `criarEAutorizarDocumento` sempre confiou
nessa garantia **externa** — nunca foi, ele mesmo, atômico contra conflito.

A Etapa 5.10 (Bloco C) acrescentou um **segundo chamador**
(`recuperarUmaSolicitacaoOrfa`) para uma `solicitacaoId` **já existente**,
cuja exclusividade passou a depender só de um cooldown por timestamp
(`recuperacao_reivindicada_em` + `COOLDOWN_REIVINDICACAO_MS`). Isso quebrou
o invariante implícito do qual o `INSERT` simples de `documentos_fiscais`
dependia, sem que o próprio `INSERT` tivesse sido endurecido para o novo
cenário. Dois achados críticos resultaram (demonstrados empiricamente,
sem necessidade de volume de concorrência):

- **Achado 1**: dois workers podiam, sob concorrência real, reivindicar a
  mesma órfã quase ao mesmo tempo (ou um worker reivindicar de novo após o
  cooldown expirar, mesmo com o anterior ainda em andamento) e ambos
  chamarem `criarEAutorizarDocumento` para a mesma solicitação — o segundo
  `INSERT` falhava com `23505` bruto, nunca tratado.
- **Achado 2**: se um processo morresse exatamente entre o `INSERT` do
  documento e o `UPDATE` que vincula `solicitacoes_emissao.documento_id`, a
  solicitação continuava parecendo "órfã de verdade" (o vínculo nunca foi
  distinguido de "documento nunca existiu") — uma nova tentativa de
  recuperação repetia o mesmo `23505` bruto, sem nunca curar o vínculo.

Em nenhum dos dois casos houve dupla transmissão fiscal: o `INSERT` do
documento sempre ocorre **antes** de `provider.autorizar()` ser chamado.

## 2. Correção implementada

### 2.1 `INSERT` atômico com recuperação graciosa do existente (achados 1 e 2)

`criarEAutorizarDocumento` passou a usar
`INSERT ... ON CONFLICT (solicitacao_id) DO NOTHING RETURNING id`
(mesmo padrão já comprovado em `registrarOuRecuperarSolicitacao`). Quando o
`INSERT` não cria a linha (`rows.length === 0`):

1. Busca o documento existente por `solicitacao_id` — garantidamente o
   mesmo, pela própria cláusula `UNIQUE`.
2. Cura o vínculo (`UPDATE solicitacoes_emissao SET documento_id = ...
   WHERE documento_id IS NULL`) — idempotente, resolve o Achado 2 na
   origem, não só no sintoma.
3. Reaproveita `aguardarResolucaoFinal` (Etapa 5.10, Bloco A) para esperar,
   de forma limitada (~1s), uma resolução não transitória, com o mesmo
   placeholder `"processando"` como fallback.
4. **Nunca** chama `provider.autorizar()` de novo para esse caminho.

Nunca mais um catch de exceção bruta do driver (`23505`): a ausência de
linha em `RETURNING` é o próprio sinal declarativo do SQL, no mesmo espírito
já usado em `registrarOuRecuperarSolicitacao`.

### 2.2 Fencing token (`recuperacao_epoca`) — exclusividade real dos workers (achado 1)

Acrescentada a coluna `recuperacao_epoca integer NOT NULL DEFAULT 0` em
`solicitacoes_emissao` (schema simulado local,
`packages/database/src/simulacao/schema.ts` — não é uma migration real).

`recuperarUmaSolicitacaoOrfa` incrementa essa coluna **atomicamente**, na
mesma transação `FOR UPDATE` que já marca `tentativas_recuperacao` e
`recuperacao_reivindicada_em`, e captura o valor resultante
(`minhaEpoca`). Como essa transação é serializada pelo lock da linha, só
pode existir **uma** reivindicação com a época mais recente a qualquer
instante.

`criarEAutorizarDocumento` ganhou um parâmetro opcional
`opcoes.confirmarPosse?: () => Promise<void>`, chamado **duas vezes**:

1. No início, antes de `obterProximoNumeroAtomico` — evita desperdiçar
   numeração fiscal no caso comum (staleness detectada cedo).
2. Logo antes do `INSERT` do documento, após montar/assinar/validar o XML —
   reduz (mas não elimina; ver seção 4) a janela residual.

`recuperarUmaSolicitacaoOrfa` passa um `confirmarPosse` que relê
`recuperacao_epoca` do banco e compara com `minhaEpoca`; se divergir, lança
`ReivindicacaoPerdidaError` (`apps/fiscal-api/src/servicos/tiposApi.ts`) —
capturado por `recuperarUmaSolicitacaoOrfa`, que devolve
`{ resultado: "reivindicacao_perdida", solicitacaoId }`, nunca propaga como
falha genérica.

O fluxo normal (`emitirDocumentoSimulado`) nunca passa `confirmarPosse` —
sua exclusividade já é estrutural (via `registrarOuRecuperarSolicitacao`),
sem necessidade de checagem adicional.

**Por que isso garante exclusividade, e não apenas estreita a janela**: o
cooldown continua decidindo *quando* uma nova reivindicação pode começar
(sem ele, o bug pré-Etapa-5.10 reaparece — workers destravando do mesmo
`FOR UPDATE` reivindicariam a mesma linha repetidamente). O fencing token
resolve o problema **diferente**, explicitamente pedido nesta etapa: ele
nunca depende de decorrer tempo, depende de uma comparação exata de um
contador cujo único ponto de incremento é uma transação serializada pelo
lock da linha. Um worker cuja época capturada diverge da época atual sabe,
com certeza — não por inferência de timing — que não é mais o dono
legítimo da reivindicação, e aborta **antes** de concluir a operação
(nunca depois).

> **Nota de atualização (Etapa 5.12, após auditoria técnica independente da
> Etapa 5.11)**: o parágrafo acima superestima o papel do fencing token.
> Mantido por transparência histórica, mas corrigido abaixo — sua afirmação
> final só é verdadeira quando a checagem de posse seguinte do worker
> efetivamente roda **depois** de uma nova reivindicação já ter sido
> commitada, o que nunca é estruturalmente garantido.
>
> **O que o fencing token garante, de fato:**
> - Detecta uma reivindicação superada e impede o worker de **prosseguir além
>   de uma chamada a `confirmarPosse`** — nunca consome numeração nem toca
>   `documentos_fiscais` depois de uma checagem que o reprova.
> - Reduz trabalho redundante (evita gastar numeração/montar XML quando a
>   obsolescência é percebida cedo, no caso comum).
>
> **O que o fencing token NÃO garante, sozinho:**
> - `confirmarPosse` nunca roda na mesma transação de
>   `obterProximoNumeroAtomico` nem do `INSERT` de `documentos_fiscais` (ver
>   `emissao.ts`) — existe uma janela real (TOCTOU) entre uma checagem de
>   posse **aprovada** e a operação que ela protege. Um worker "tecnicamente
>   superado" por época (uma nova reivindicação já sucedeu a dele) pode, se
>   seu `INSERT` chegar ao banco antes de qualquer checagem seguinte o
>   reprovar, ainda **vencer a corrida do `ON CONFLICT`** e concluir a
>   operação — numerar, montar XML e chamar `provider.autorizar()`. Esta
>   janela não foi eliminada nesta etapa, nem é eliminável sem prender a
>   criação inteira do documento dentro do lock de reivindicação — rejeitado
>   deliberadamente desde a Etapa 5.8.
> - A garantia **absoluta e incondicional** contra documento duplicado e
>   contra dupla chamada ao provider nunca vem do fencing token isoladamente —
>   vem do `UNIQUE(solicitacao_id)` + `ON CONFLICT (solicitacao_id) DO
>   NOTHING RETURNING id` (seção 2.1): não importa qual worker "vença" a
>   corrida por época, no máximo um `INSERT` pode retornar uma linha para uma
>   dada `solicitacaoId`, e somente esse worker chama o provider. O fencing
>   token é uma camada de detecção precoce/eficiência; o `ON CONFLICT` é a
>   barreira estrutural final.

## 3. Numeração fiscal (Bloco E)

- Uma tentativa cujo `confirmarPosse` detecta staleness **antes** de
  `obterProximoNumeroAtomico` nunca consome numeração — caso comum, coberto
  pelo teste de cenário E.
- Uma tentativa que já consumiu um número e, em seguida, encontra o
  `INSERT` em conflito (achado 2) **desperdiça** esse número — gap
  documentado e aceito (teste de cenário D): o `UNIQUE` de
  `numeracao_controle` garante que ele nunca é reutilizado por nenhum outro
  documento.
- A recuperação de um documento existente **nunca** consome numeração nova
  — reutiliza o número já persistido no documento encontrado.
- Nenhum cenário testado produz duas numerações associadas a documentos
  diferentes para a mesma solicitação, nem duas chaves de acesso para a
  mesma solicitação.

Em produção (NFC-e real), um gap de numeração exige uma carta de
inutilização formal junto à SEFAZ — risco de conformidade real, mas
aceitável e documentado nesta etapa (ambiente de simulação local, nenhuma
numeração real envolvida).

## 4. Limitações remanescentes

- A janela residual (TOCTOU) entre qualquer chamada de `confirmarPosse` e a
  operação que ela protege (`obterProximoNumeroAtomico` ou o `INSERT` de
  `documentos_fiscais`) nunca é zero e **não foi eliminada** por esta etapa
  nem pela 5.12 — eliminar isso por completo exigiria manter um lock preso
  durante todo o ciclo numeração→XML→assinatura→validação, o que a própria
  Etapa 5.8 rejeitou deliberadamente ("nunca prender a criação do documento
  dentro do lock"). Um worker cuja época já divergiu pode, nessa janela,
  ainda vencer a corrida do `INSERT` e concluir numeração/XML/chamada ao
  provider — o fencing token não impede isso sozinho. A defesa final,
  absoluta e incondicional, é sempre o próprio `ON CONFLICT DO NOTHING` do
  `INSERT` (seção 2.2, nota de atualização Etapa 5.12) — nunca o fencing
  token isoladamente.
- Situação 2 (documento criado e vinculado, nunca autorizado) continua
  **fora de escopo**, exatamente como na Etapa 5.10 — depende do achado M4
  (`provider.consultarSituacao()`, nunca chamado em nenhum fluxo hoje).
- A duplicidade de solicitações da Etapa 5.8/5.9 permanece formalmente
  inconclusiva, sem relação com esta correção.
- O cooldown (`COOLDOWN_REIVINDICACAO_MS = 10_000`) continua hardcoded,
  achado de risco BAIXO já registrado na auditoria da Etapa 5.10, não
  corrigido nesta etapa (fora do pedido específico da Etapa 5.11).

## 5. Testes (ver `RELATORIO_ETAPA_5_11.md` para a contagem completa)

Novo arquivo `apps/fiscal-api/src/testeIntegracaoPg/fencingRecuperacaoOrfas.test.ts`
(PostgreSQL real, 11 testes, cenários A-L do pedido da etapa — H e J foram
fundidos em testes equivalentes, nomeados e explicados no próprio arquivo).
Nenhum teste depende de `sleep` ou temporização aleatória: a serialização
vem de locks reais do Postgres (`Promise.all` sobre chamadas genuinamente
concorrentes) ou de um "portão" determinístico (uma `Promise` liberada
manualmente pelo próprio teste) injetado através do `confirmarPosse` que a
própria correção introduziu.
