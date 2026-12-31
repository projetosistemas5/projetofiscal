# Etapa 5.12 — Ajustes finais pós-auditoria da Etapa 5.11

Este documento descreve a aplicação das ressalvas levantadas pela auditoria
técnica independente da Etapa 5.11 (veredito: **APROVADA COM RESSALVAS**).
Não substitui nenhum documento anterior — complementa
`docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md` (que recebeu notas de
correção diretamente nas seções afetadas) e `RELATORIO_ETAPA_5_11.md` (que
recebeu uma nova seção de atualização).

Nenhuma funcionalidade fiscal nova foi implementada. Nenhuma arquitetura ou
contrato público foi alterado — todas as mudanças são documentais, um guard
defensivo e cobertura de testes adicional.

## 1. O que foi corrigido

### 1.1 Documentação — papel real do fencing token

`docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md` (seção 2.2) e
`RELATORIO_ETAPA_5_11.md` (nova seção 8) foram corrigidos para distinguir
explicitamente:

- **Fencing token (`recuperacao_epoca`)**: detecta reivindicações
  superadas; impede o worker de **prosseguir além de uma chamada a
  `confirmarPosse`** reprovada; reduz trabalho redundante (numeração/XML
  desperdiçados) no caso comum, em que a obsolescência é percebida cedo.
  **Não elimina, sozinho**, a janela entre uma checagem de posse aprovada e
  a operação que ela protege (`obterProximoNumeroAtomico` ou o `INSERT` do
  documento) — essas chamadas nunca compartilham transação.
- **`UNIQUE(solicitacao_id)` + `ON CONFLICT (solicitacao_id) DO NOTHING
  RETURNING id`**: é a barreira atômica final, absoluta e incondicional,
  contra criação de documento duplicado e contra dupla chamada ao provider.
  Garante que somente o worker cujo `INSERT` efetivamente retorna uma linha
  entra no ramo que chama `provider.autorizar()` — independentemente de
  qual worker "venceu" por época.

A janela TOCTOU identificada pela auditoria está agora documentada
explicitamente, com o cenário de reprodução (um worker cuja checagem de
posse foi aprovada antes de uma nova reivindicação suceder à sua pode, ainda
assim, vencer a corrida do `INSERT` se chegar ao banco primeiro) e a razão
pela qual a consequência mais grave (dupla autorização) permanece contida: o
`ON CONFLICT` nunca deixa de ser a defesa final, não importa o resultado da
corrida por época. **Esta janela não foi eliminada** — e não é eliminável
sem prender a criação inteira do documento dentro do lock de reivindicação,
rejeitado deliberadamente desde a Etapa 5.8 (ver seção 3 abaixo).

O comentário equivalente em `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts`
(função `recuperarUmaSolicitacaoOrfa`) recebeu a mesma correção.

### 1.2 Testes de numeração (cenários C e F)

`apps/fiscal-api/src/testeIntegracaoPg/fencingRecuperacaoOrfas.test.ts`:

- **Cenário C** (worker antigo detectado pelo fencing token, já depois de
  numerar): passou a verificar que exatamente 2 números são consumidos no
  total (1 desperdiçado pelo worker abortado, 1 efetivamente usado pelo
  vencedor), que o documento final recebe exatamente um dos dois números
  consumidos, e nunca um terceiro.
- **Cenário F** (recuperação pública de documento existente não vinculado):
  passou a verificar que a recuperação reserva e descarta 1 número antes de
  descobrir o conflito, e que o documento recuperado mantém seu próprio
  número original, nunca o número desperdiçado.

Nenhum comportamento do sistema foi alterado para fazer esses testes
passarem — eles passaram de primeira, confirmando que o desperdício de
numeração já documentado era exatamente o esperado.

### 1.3 Novo teste — falha entre reserva de número e `INSERT` (cenário M)

Não existe, hoje, nenhum ponto de `confirmarPosse` entre
`obterProximoNumeroAtomico` e o `INSERT` de `documentos_fiscais` — ambos
ficam dentro da mesma chamada a `criarEAutorizarDocumento`. Por isso, não é
possível interromper literalmente "no meio" dessa única chamada sem alterar
o próprio código de produção (fora do pedido desta etapa).

A solução adotada, no mesmo espírito determinístico já usado pelos demais
testes do arquivo (ex.: cenário D, que manipula `documento_id` diretamente
para simular um crash): o novo cenário **M** chama diretamente
`obterProximoNumeroAtomico` — a própria função de produção, no mesmo ponto
em que `criarEAutorizarDocumento` a chamaria — e simplesmente não prossegue
para nenhum `INSERT`. Isso reproduz **exatamente** o estado real que uma
interrupção nesse ponto deixaria (a reserva de número é uma transação
própria, já commitada, independente de qualquer passo seguinte — ver
`numeracao.ts`), sem qualquer simulação enganosa: não é uma aproximação, é
o estado real.

O teste confirma: o número desperdiçado nunca é reutilizado; uma
recuperação posterior (pelo fluxo público `recuperarUmaSolicitacaoOrfa`)
conclui normalmente, cria exatamente um documento, chama o provider
exatamente uma vez, e o estado final da solicitação fica coerente
(vinculada ao documento correto).

### 1.4 Guard defensivo no ramo de conflito

`criarEAutorizarDocumento` (`apps/fiscal-api/src/servicos/emissao.ts`), no
ramo em que o `INSERT` de `documentos_fiscais` sinaliza conflito
(`rows.length === 0`), passou a verificar explicitamente se a releitura do
documento existente encontrou alguma linha, antes de acessar `.id`. Se não
encontrar (teoricamente impossível sob READ COMMITTED, já que o Postgres só
reporta conflito em `ON CONFLICT DO NOTHING` depois que a transação
concorrente conflitante já commitou), lança um erro interno claro e
controlado, no mesmo espírito defensivo já usado em
`registrarOuRecuperarSolicitacao`.

**Nenhum teste foi adicionado** para esse guard especificamente — reproduzi-lo
exigiria violar a própria garantia estrutural que o guard protege (um
rollback concorrente exatamente na janela entre o conflito sinalizado pelo
`INSERT` e a releitura seguinte), o que não é reproduzível de forma
determinística sem comprometer a integridade do banco de teste ou criar uma
simulação artificial que não corresponderia a nenhum caminho real de código.
Documentado aqui como limitação, em vez de uma simulação enganosa, conforme
pedido.

### 1.5 Nomenclatura dos testes B e D

Os títulos foram reescritos para deixar explícito que ambos são manipulações
diretas/sequenciais de estado (sem `Promise.all`, sem dois workers rodando
de fato ao mesmo tempo), não demonstrações de concorrência real. A
concorrência real genuína continua reservada aos testes que de fato a usam
(A, C, G, K — via `Promise.all` sobre chamadas concorrentes de verdade) e ao
cenário M (reivindicação manual seguida de recuperação real, sequencial por
natureza, nomeado de forma correspondente).

## 2. O que permaneceu inalterado

- Nenhuma mudança de comportamento funcional: `criarEAutorizarDocumento`,
  `recuperarUmaSolicitacaoOrfa` e `confirmarPosseDaReivindicacao` continuam
  fazendo exatamente o que faziam ao final da Etapa 5.11 — a única mudança
  de código é o guard defensivo (seção 1.4), que nunca altera o
  comportamento do caminho normal de recuperação (só previne um `TypeError`
  bruto num caminho teoricamente inatingível).
- `M5`/`M6` (`fila.ts`) permanecem intactos — não tocados nesta etapa.
- Nenhuma migration real foi criada ou alterada. Nenhuma política RLS/GRANT
  foi tocada. Nenhum certificado, segredo ou credencial real foi
  introduzido.
- Nenhum arquivo de `packages/database/src/postgresReal/` ou de
  `supabase/migrations` foi tocado.

## 3. A janela TOCTOU reconhecida (não eliminada)

Confirmada pela auditoria e agora documentada de forma explícita e
proeminente (não mais apenas implícita): **não existe, hoje, nenhuma
transação que englobe uma checagem de `confirmarPosse` e a operação
protegida seguinte** (`obterProximoNumeroAtomico` ou o `INSERT` de
`documentos_fiscais`). Um worker cuja época já divergiu da atual, mas cuja
última checagem de posse ainda não rodou de novo, pode consumir numeração,
montar/assinar XML e até vencer a corrida do `INSERT` antes de qualquer
checagem seguinte o reprovar.

Isso é aceito, não corrigido, pelos seguintes motivos:

1. **A consequência mais grave (dupla autorização fiscal) permanece
   estruturalmente impossível** — o `UNIQUE(solicitacao_id)` +
   `ON CONFLICT DO NOTHING` garante, independentemente de quem "vença" por
   época, que no máximo um `INSERT` recebe uma linha em `RETURNING`, e
   somente esse worker chama `provider.autorizar()`.
2. **Eliminar a janela por completo exigiria prender a criação inteira do
   documento (numeração → XML → assinatura → validação → `INSERT`) dentro
   do lock de reivindicação** — rejeitado deliberadamente desde a Etapa 5.8
   ("nunca prender a criação do documento dentro do lock"), pelo custo de
   serializar completamente a recuperação de órfãs (uma única reivindicação
   por vez, no sistema inteiro, até terminar XML/assinatura/validação).
3. O pior efeito colateral remanescente é **numeração desperdiçada** (nunca
   reutilizada, nunca duplicada — confirmado pelos testes C, F e M), um gap
   já aceito e documentado desde a Etapa 5.11.

## 4. Situação 2 — ainda fora de escopo

Documento criado e vinculado, nunca autorizado de forma definitiva
(`pendente_retorno` permanente). Continua **fora do escopo** desta e de
todas as etapas anteriores — depende do achado M4
(`provider.consultarSituacao()`, hoje nunca chamado em nenhum fluxo).
Confirmado, por leitura de código nesta etapa, que a proteção que importa
(nunca reautorizar automaticamente) continua estrutural: a cláusula
`WHERE documento_id IS NULL` do protocolo de reivindicação de órfãs exclui
qualquer solicitação já vinculada, qualquer que seja o motivo de estar presa
em `pendente_retorno`.

## 5. Duplicidade histórica (Etapas 5.8/5.9) — ainda inconclusiva

Nenhuma evidência nova, a favor ou contra, foi produzida por esta etapa.
Permanece formalmente inconclusiva, sem relação com o escopo de recuperação
de órfãs (Etapa 5.10/5.11/5.12).

## 6. Testes

Ver `RELATORIO_ETAPA_5_12.md` para a contagem completa de execuções e
resultados.
