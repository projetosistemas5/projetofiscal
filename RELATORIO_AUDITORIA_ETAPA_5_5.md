# Auditoria Técnica Independente — Etapa 5.5 (Ambiente de Simulação Fiscal)

Auditoria exclusivamente de leitura, análise e execução de testes já existentes.
Nenhum arquivo foi criado, modificado ou excluído além deste relatório. Nenhuma
migration, policy RLS, GRANT, configuração do Supabase real, certificado,
dependência ou commit foi alterado. Nenhuma comunicação com a SEFAZ foi
iniciada.

Commit auditado: `b7ce807` ("feat(fiscal): implementa ambiente de simulacao
fiscal local"), branch `main`.

## 1. Resumo executivo

A Etapa 5.5 entrega o que se propôs: um ciclo completo de emissão simulada de
NFC-e (validação → XML → assinatura → XSD → autorização simulada →
persistência → consulta → cancelamento → reprocessamento), isolado por
construção de qualquer comunicação real com a SEFAZ, sem certificado real, sem
dado real de cliente, sem alteração do Supabase real. Os 28 testes automatizados
foram reexecutados nesta auditoria (build limpo) e **todos passam**. Não foi
encontrada nenhuma injeção de SQL, nenhum segredo ou certificado versionado, e
nenhuma alteração fora do escopo autorizado.

Dito isso, a arquitetura **não está pronta para receber tráfego de fora da
máquina do desenvolvedor**: a API não tem nenhuma camada de autenticação ou
autorização, e o servidor HTTP escuta por padrão em todas as interfaces de
rede, não só em `localhost`. Para o escopo desta etapa (processo único,
local, sem exposição) isso não é um incidente, mas é uma lacuna real que
precisa ser resolvida antes de qualquer teste fora da máquina do
desenvolvedor ou de qualquer chamada vinda de um sistema comercial externo
(Etapa 7+). Também foram encontradas divergências pontuais entre o desenho
documentado em `LEVANTAMENTO_TECNICO.md` (recuperação de tarefas presas na
fila, três camadas de unicidade do documento) e o schema reduzido
efetivamente implementado, além de um caminho de código (esgotamento de
tentativas da fila) que nunca é exercitado pelos testes porque, com o mock
atual, é estruturalmente inalcançável.

Nenhum desses achados é crítico no sentido de comprometer dado real — não há
dado real neste ambiente. São lacunas de maturidade a resolver **antes** da
Etapa 6/7, não motivo para refazer a Etapa 5.5.

## 2. Escopo e metodologia

- Leitura direta de todo o código novo desta etapa: `apps/fiscal-api/src/**`,
  `packages/database/src/simulacao/**`, `packages/fiscal-core/src/autorizacao/**`,
  e das dependências que esse código usa (`packages/fiscal-core/src/xml`,
  `signing`, `validation`, `packages/shared/src/dadosFicticios.ts`).
- Reexecução da suíte de testes (`npm test` em `apps/fiscal-api`, que compila
  com `tsc` e roda `node --test`), sem alterar nenhum teste.
- `npm audit` (produção e completo) para checar vulnerabilidades conhecidas nas
  dependências instaladas.
- Conferência cruzada entre código, `docs/ETAPA_5_5_SIMULACAO_FISCAL.md`,
  `RELATORIO_ETAPA_5_5.md`, `LEVANTAMENTO_TECNICO.md`, `PLANO_DE_EXECUCAO.md` e
  `RELATORIO_AUDITORIA_PRIVILEGIOS.md`.
- `git log`/`git diff`/`git status` para confirmar que nenhuma migration, RLS,
  GRANT ou configuração do Supabase real foi tocada nesta etapa.
- Busca manual por padrões de concatenação de SQL, segredos hardcoded,
  certificados/chaves versionados e por chamadas de rede fora do escopo de
  simulação.

Nenhum teste novo foi escrito. Nenhum código foi corrigido. Onde um problema
foi encontrado, ele é descrito e recomendado — não corrigido — conforme a
regra desta rodada.

## 3. Arquivos e módulos analisados

- `apps/fiscal-api/src/ambiente.ts`, `db.ts`, `seedFicticio.ts`, `index.ts`
- `apps/fiscal-api/src/servicos/{numeracao,tiposApi,emissao,consulta,cancelamento,fila}.ts`
- `apps/fiscal-api/src/http/servidor.ts`
- `apps/fiscal-api/src/test/*.test.ts` (todos os 6 arquivos) e `testSupport/apoio.ts`
- `packages/database/src/simulacao/{schema,db}.ts`, `packages/database/src/index.ts`
- `packages/fiscal-core/src/autorizacao/{tipos,FiscalAuthorizationProvider,MockFiscalAuthorizationProvider}.ts`
- `packages/fiscal-core/src/{xml/buildNFCe,signing/certificado,signing/signNFCe,validation/validarXsd}.ts`
- `packages/shared/src/dadosFicticios.ts`
- `docs/ETAPA_5_5_SIMULACAO_FISCAL.md`, `RELATORIO_ETAPA_5_5.md`,
  `LEVANTAMENTO_TECNICO.md`, `PLANO_DE_EXECUCAO.md`,
  `RELATORIO_AUDITORIA_PRIVILEGIOS.md`
- `package-lock.json` (versões efetivamente instaladas) e `npm audit`

## 4. Resultado dos testes executados

```
npm test (apps/fiscal-api) — build limpo via tsc, depois node --test
ℹ tests 28
ℹ pass 28
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
```

`npm audit` (produção e completo, na raiz do monorepo): **0 vulnerabilidades**
conhecidas nas versões efetivamente instaladas (`node-forge@1.7.0`,
`xml-crypto@6.4.0`, `xmlbuilder2@5.1.5`, `xmllint-wasm@5.3.0`, `zod@4.6.7`,
`pg-mem@3.0.14`) — consistente com as versões já registradas em
`PLANO_DE_EXECUCAO.md` seção 3.

Resultado confirmado como real (reexecutado nesta auditoria, não apenas
reaproveitado do relatório da implementação).

## 5. Achados classificados por criticidade

Nenhum achado crítico foi encontrado (nenhum caminho de exposição de dado
real, porque não há dado real neste ambiente, e nenhuma injeção/segredo
versionado).

### 5.1. Alta

**A1 — Nenhuma autenticação ou autorização na API de simulação**
- **Arquivo/local**: `apps/fiscal-api/src/http/servidor.ts` (todas as rotas);
  `apps/fiscal-api/src/servicos/{emissao,consulta,cancelamento}.ts`.
- **Comportamento observado**: nenhuma rota exige credencial, token ou
  certificado de quem chama. Qualquer chamador que saiba (ou descubra) um
  `estabelecimentoId`/`sistemaComercialId`/`serieId` pode emitir documentos em
  nome daquele estabelecimento; qualquer chamador que saiba uma `chaveAcesso`
  pode consultá-la ou cancelá-la — nada verifica se o chamador tem relação com
  o sistema comercial/estabelecimento originais.
- **Risco**: acesso indevido a documentos/operações de "outra empresa" dentro
  do próprio ambiente de simulação — exatamente o que a seção B do escopo desta
  auditoria pediu para verificar.
- **Consequência prática**: hoje, com o processo rodando só localmente e sem
  dado real, o impacto é nulo. Mas o contrato de API já é o que será exposto a
  sistemas comerciais clientes reais mais adiante (ver `PLANO_DE_EXECUCAO.md`
  seção 1, "integrado aos sistemas de gestão") — se essa camada não for
  adicionada antes de qualquer exposição de rede real, qualquer sistema cliente
  (ou quem tiver acesso à rede) poderia operar em nome de outro.
- **Recomendação**: antes de expor esta API a qualquer chamador externo ao
  processo local (Etapa 7 em diante, ou mesmo testes multi-máquina), definir e
  implementar um mecanismo de autenticação por sistema comercial (ex.: chave de
  API por `sistema_comercial_id`, ou mTLS) e verificar, em cada rota, que o
  `estabelecimentoId`/`chaveAcesso` pertence ao chamador autenticado. Isto não
  bloqueia a Etapa 6 (que é só `fiscal-api → SEFAZ`, sem chamador externo novo),
  mas deveria ser resolvido antes da Etapa 7/10.

**A2 — Servidor HTTP escuta em todas as interfaces de rede por padrão**
- **Arquivo/local**: `apps/fiscal-api/src/index.ts` (`servidor.listen(porta, ...)`).
- **Comportamento observado**: `http.Server.listen(porta, callback)`, sem um
  segundo argumento de host, faz o Node escutar em `0.0.0.0` (todas as
  interfaces IPv4), não só em `127.0.0.1`.
- **Risco**: combinado com o achado A1 (nenhuma autenticação), qualquer
  máquina na mesma rede que a máquina de desenvolvimento alcançaria esta API
  sem nenhuma barreira, se a porta não estiver bloqueada por firewall.
- **Consequência prática**: nenhuma no ambiente atual (uso local, sem exposição
  deliberada), mas é uma configuração insegura por omissão, fácil de esquecer
  ao mover para uma VPS/ambiente compartilhado mais adiante.
- **Recomendação**: passar `"127.0.0.1"` explicitamente como host em
  `servidor.listen(porta, "127.0.0.1", callback)` enquanto este for um ambiente
  de simulação local, e só reavaliar quando a camada de autenticação (A1)
  existir.

### 5.2. Média

**M1 — Fila sem mecanismo de recuperação de tarefas presas, ao contrário do que `LEVANTAMENTO_TECNICO.md` descreve**
- **Arquivo/local**: `packages/database/src/simulacao/schema.ts`
  (`fila_processamento`); `apps/fiscal-api/src/servicos/fila.ts`.
- **Comportamento observado**: `LEVANTAMENTO_TECNICO.md` (linha 254 e 264-274)
  descreve a fila com `worker_id`, `locked_at`, `locked_until` para permitir
  que um worker reivindique de volta uma tarefa abandonada por outro worker
  que travou no meio do processamento. O schema reduzido desta etapa não tem
  nenhuma dessas três colunas, e `fila.ts` marca o item como `'processando'`
  e faz `COMMIT` **antes** de chamar `provider.autorizar(...)` — se o processo
  cair exatamente entre esse `COMMIT` e a atualização final de status, o item
  fica `'processando'` para sempre, sem nenhum mecanismo (nem `locked_until`,
  nem qualquer outro) para reivindicá-lo de volta.
- **Risco**: item da fila perdido silenciosamente em caso de falha do processo
  no meio do processamento — o documento ficaria com status
  `'erro_comunicacao'` e nunca mais seria reprocessado automaticamente.
- **Consequência prática**: nesta etapa, com um único processo e testes
  curtos, o risco não se manifestou. Mas é uma lacuna real em relação ao que
  foi desenhado tecnicamente antes da implementação.
- **Recomendação**: antes de um worker real de produção (Etapa 7+), adicionar
  `locked_at`/`locked_until`/`worker_id` (ou equivalente) e uma rotina que
  libere itens `'processando'` há mais tempo que o esperado.

**M2 — Caminho de esgotamento de tentativas da fila (`falha_terminal`) nunca é alcançado nem testado**
- **Arquivo/local**: `apps/fiscal-api/src/servicos/fila.ts` (linhas ~88-107);
  `apps/fiscal-api/src/test/fila.test.ts`.
- **Comportamento observado**: a política documentada é "até 3 tentativas,
  depois `falha_terminal`". Mas `fila.ts` chama
  `provider.autorizar({chaveAcesso, xmlAssinado, ambiente:"simulacao"})` **sem**
  propagar `cenarioSimulado` no reprocessamento — e o
  `MockFiscalAuthorizationProvider` sempre resolve para o cenário
  `"autorizacao"` (sucesso) quando `cenarioSimulado` está ausente. Ou seja, com
  a implementação atual, um item reprocessado **sempre** é autorizado na
  primeira retentativa; o branch de `falha_terminal` por esgotamento de
  tentativas é código morto neste momento — nenhum teste o exercita, porque não
  há como fazê-lo falhar de novo no mock sem alterar o provider ou o serviço.
- **Risco**: a política de "3 tentativas e depois falha terminal" não está
  comprovadamente correta — nunca foi executada, nem mesmo em teste.
- **Consequência prática**: se o comportamento real (quando existir um
  provider de verdade) depender de falhas repetidas antes de desistir, esse
  caminho entraria em produção sem nunca ter sido exercitado.
- **Recomendação**: adicionar uma forma de o mock simular falhas persistentes
  através de múltiplas tentativas (ex.: guardar o cenário desejado também no
  `payload` da fila e reutilizá-lo nas retentativas), e um teste que force as 3
  tentativas e confirme a transição para `falha_terminal` e a atualização do
  documento para `'rejeitado'`.

**M3 — `documentos_fiscais.solicitacao_id` não tem `UNIQUE`, ao contrário do que `LEVANTAMENTO_TECNICO.md` promete**
- **Arquivo/local**: `packages/database/src/simulacao/schema.ts`
  (tabela `documentos_fiscais`).
- **Comportamento observado**: `LEVANTAMENTO_TECNICO.md` linha 262 descreve
  "três níveis" de unicidade no documento: `chave_acesso` único,
  `(estabelecimento_id, modelo, serie, numero, ambiente)` único, e "a própria
  `solicitacao_id` única por documento". As duas primeiras existem no schema
  (`UNIQUE` em `chave_acesso`; `UNIQUE (estabelecimento_id, modelo, serie,
  numero, ambiente)`). A terceira não existe — `solicitacao_id` não tem
  `UNIQUE` nem `PRIMARY KEY` próprio na tabela `documentos_fiscais`.
- **Risco**: hoje, a aplicação nunca cria dois documentos para a mesma
  solicitação (o fluxo de `emissao.ts` só insere um `documentos_fiscais` por
  caminho de execução, e a idempotência intercepta antes de chegar lá de
  novo). Mas essa garantia depende inteiramente da lógica de aplicação, não do
  banco — ao contrário do que a documentação promete como "defesa em
  profundidade": "mesmo que algo falhe na camada de numeração ou na
  aplicação, o banco recusa um documento duplicado".
- **Consequência prática**: um bug futuro na lógica de aplicação (ex.: uma
  retentativa mal controlada) poderia inserir um segundo `documentos_fiscais`
  para a mesma solicitação sem o banco impedir.
- **Recomendação**: adicionar `UNIQUE (solicitacao_id)` em `documentos_fiscais`
  (compatível com o desenho já documentado), tanto no schema reduzido quanto,
  mais importante, nas migrations reais quando este fluxo for implementado
  contra o Supabase.

**M4 — `provider.consultarSituacao()` nunca é chamado pela aplicação**
- **Arquivo/local**: `apps/fiscal-api/src/servicos/consulta.ts`;
  `packages/fiscal-core/src/autorizacao/FiscalAuthorizationProvider.ts`.
- **Comportamento observado**: a interface do provider define
  `consultarSituacao(input): Promise<ResultadoConsultaSituacao>`, implementada
  no mock. Mas `consultarSituacaoPorChave` (usada pela rota `GET
  /simulacao/documentos/:chaveAcesso` e por todos os testes do "Cenário E") lê
  só a tabela local `documentos_fiscais` — nunca chama
  `provider.consultarSituacao()`. O método existe no contrato e no mock, mas
  está completamente desconectado do fluxo de aplicação.
- **Risco**: isto deixa em aberto, sem decisão registrada, como o cenário
  "ausência de retorno" (explicitamente exigido como caso de teste mínimo em
  `PLANO_DE_EXECUCAO.md` seção 7: "ausência de retorno (consulta de situação
  antes de qualquer nova ação)") será resolvido quando existir um provider
  real: o status local pode ficar desatualizado em relação ao que a SEFAZ
  realmente decidiu, se a aplicação nunca perguntar à fonte externa.
  Por ora o impacto é zero, porque o mock guarda o estado localmente de
  qualquer forma (não há "fonte externa" de fato) — portanto a lacuna é no
  design da integração futura, não um bug observável hoje.
- **Recomendação**: antes da Etapa 6/7, decidir explicitamente se
  `consultarSituacaoPorChave` deve, em algum fluxo (ex.: quando o status local
  é `'erro_comunicacao'` ou `'pendente_retorno'` por tempo demais), delegar
  para `provider.consultarSituacao()` e reconciliar o resultado — e documentar
  essa decisão, não deixá-la implícita.

### 5.3. Baixa

**B1 — `itens_documento` e `produtos_fiscais` nunca são escritos pelo fluxo de emissão**
- **Arquivo/local**: `packages/database/src/simulacao/schema.ts` (tabelas
  `itens_documento`, `produtos_fiscais`); `apps/fiscal-api/src/servicos/emissao.ts`.
- **Comportamento observado**: o schema define as duas tabelas, e
  `seedFicticio.ts` insere uma linha em `produtos_fiscais`. Mas o fluxo de
  emissão (`emissao.ts`) recebe os itens diretamente no payload da solicitação
  (via `ItemFicticioSchema`, sem referência a um `produtoFiscalId`) e nunca
  insere nada em `itens_documento`. Os itens só existem dentro do XML
  armazenado em `documentos_fiscais.xml`/`xml_assinado`.
- **Risco**: nenhum risco de segurança; é uma inconsistência de modelo de
  dados — tabelas definidas e aparentemente "prontas", mas mortas no fluxo
  real, o que pode confundir quem ler o schema esperando que os itens sejam
  consultáveis via SQL.
- **Recomendação**: decidir, antes da próxima etapa, se os itens devem ser
  normalizados em `itens_documento` (permitindo relatórios/consultas sem
  reparsear XML) ou se essas duas tabelas devem ser removidas do schema de
  simulação por não fazerem parte do fluxo real.

**B2 — Corpo JSON malformado retorna 500 em vez de 400**
- **Arquivo/local**: `apps/fiscal-api/src/http/servidor.ts`
  (`lerCorpoJson`/`tratarErro`).
- **Comportamento observado**: `lerCorpoJson` chama `JSON.parse(texto)` sem
  tratamento específico. Um corpo com JSON sintaticamente inválido lança
  `SyntaxError`, que não é `z.ZodError`/`ConflitoIdempotenciaError`/
  `DocumentoNaoAutorizadoError`, caindo no branch genérico de 500 em
  `tratarErro`. Isto não é testado por nenhum dos testes de HTTP atuais (o
  teste "payload inválido retorna 400" envia `{}`, que é JSON válido, só
  semanticamente incompleto).
- **Risco**: nenhum risco de segurança; é uma classificação de erro incorreta
  (erro do cliente tratado como erro interno do servidor).
- **Recomendação**: capturar `SyntaxError` especificamente em `lerCorpoJson` e
  responder 400, e adicionar um teste para o caso.

**B3 — `criarNovaInstanciaParaTeste()` é código morto**
- **Arquivo/local**: `apps/fiscal-api/src/db.ts`.
- **Comportamento observado**: a função existe e tem um comentário dizendo que
  é "usada pelos testes automatizados", mas nenhum teste a chama — todos os
  testes criam sua própria instância de banco diretamente via
  `@motor-fiscal/database` (`testSupport/apoio.ts`), sem passar por `db.ts`.
- **Risco**: nenhum; é só uma divergência entre comentário e uso real.
- **Recomendação**: remover a função (se de fato não for necessária) ou
  corrigir o comentário e efetivamente usá-la nos testes.

**B4 — Guardas redundantes e não testadas isoladamente no provider mock para cancelamento**
- **Arquivo/local**:
  `packages/fiscal-core/src/autorizacao/MockFiscalAuthorizationProvider.ts`
  (método `cancelar`, branch `estado.status === "cancelado"`).
- **Comportamento observado**: o serviço (`cancelamento.ts`) já bloqueia uma
  segunda tentativa de cancelamento antes mesmo de chamar o provider (porque
  `doc.status` já não é mais `'autorizado'` no banco). Isso significa que o
  branch do provider que trata "documento já cancelado" só seria alcançado se
  o provider fosse chamado diretamente, fora do serviço — o que nenhum teste
  faz.
- **Risco**: nenhum risco funcional (é defesa em profundidade, não um bug);
  apenas um trecho de código sem cobertura de teste direta.
- **Recomendação**: opcional — um teste direto no provider cobrindo esse
  branch, para documentar a intenção, ou aceitar como redundância deliberada.

### 5.4. Informativa

**I1** — Senha do certificado fictício de teste (`"teste1234"`) hardcoded em
`apps/fiscal-api/src/servicos/emissao.ts`. Consistente com a prática já
estabelecida na Etapa 4; sem risco real, porque o arquivo `.pfx`
correspondente nunca é versionado (reconfirmado nesta auditoria via `git
ls-files`). Vale reavaliar se isso deve migrar para configuração quando
existir um provider real.

**I2** — `npm audit` (produção e completo) não encontrou nenhuma
vulnerabilidade conhecida nas versões efetivamente instaladas. Consistente
com as recomendações já registradas em `PLANO_DE_EXECUCAO.md` seção 3 (ex.:
`node-forge@1.7.0`, a versão já recomendada ali, mitigando a onda de CVEs
citada na mesma seção). `PDFKit` (com `CVE-2026-151173` registrada em
`PLANO_DE_EXECUCAO.md`) ainda não é usado nesta etapa — não se aplica ainda.

**I3** — Nenhuma credencial, certificado, chave privada ou dado real de
cliente foi encontrado em nenhum arquivo novo desta etapa, nem rastreado pelo
git (reconfirmado nesta auditoria por busca direta e por `git ls-files`/`git
check-ignore`).

**I4** — `console.error` em `tratarErro` (`servidor.ts`) imprime o erro bruto
no log do processo (nunca no corpo da resposta HTTP). Sem risco hoje (só dado
fictício), mas vale revisar antes de qualquer ambiente com dado real, para
evitar vazamento de informação sensível em log.

## 6. Problemas encontrados e evidências

Todos os achados da seção 5 têm arquivo, comportamento observado e evidência
descritos ali mesmo (trechos de código/linha citados). Não há achado adicional
fora dessa lista.

## 7. Pontos que estão corretos

- **Isolamento estrutural do ambiente de simulação**: confirmado por leitura
  direta — nenhum import de `@supabase/supabase-js`, nenhuma `DATABASE_URL`
  real, um único `FiscalAuthorizationProvider` no código-fonte
  (`MockFiscalAuthorizationProvider`), guarda explícita em `ambiente.ts` que
  recusa iniciar fora de `"simulacao"`.
- **Nenhuma injeção de SQL**: todas as consultas em `emissao.ts`, `consulta.ts`,
  `cancelamento.ts`, `fila.ts`, `numeracao.ts` e `seedFicticio.ts` usam
  parâmetros posicionais (`$1`, `$2`, ...); nenhuma concatenação de string foi
  encontrada em nenhuma query.
- **Idempotência**: corretamente implementada com hash SHA-256 do payload
  canonicalizado — reuso da mesma chave com o mesmo payload retorna o
  documento existente sem reprocessar; reuso com payload diferente é
  corretamente rejeitado (`ConflitoIdempotenciaError`).
- **Unicidade real no banco** (duas das três camadas documentadas): `UNIQUE`
  em `chave_acesso` e em `(estabelecimento_id, modelo, serie, numero,
  ambiente)` — confirmado no schema e exercitado pelo teste de concorrência
  real (que mostra a constraint barrando duplicidade mesmo quando a numeração
  colide).
- **Transições de estado coerentes**: o ciclo
  `pendente_retorno → autorizado | rejeitado | erro_comunicacao`, e
  `autorizado → cancelado`, não tem caminho identificado para um estado
  inválido a partir do fluxo normal da aplicação; as proteções em
  `cancelamento.ts` (só cancela documento com status `'autorizado'`) estão
  corretas.
- **28/28 testes passam**, reexecutados nesta auditoria com build limpo — não
  é um resultado reaproveitado do relatório da implementação.
- **Nenhuma migration, policy RLS, GRANT ou configuração do Supabase real foi
  tocada** — confirmado por `git status`/`git diff` restrito a
  `supabase/`, `LEVANTAMENTO_TECNICO.md` e `RELATORIO_AUDITORIA_PRIVILEGIOS.md`
  (sem diferenças).
- **Documentação majoritariamente coerente com o código**: as limitações do
  `pg-mem` (`FOR UPDATE` sem bloqueio real, `SKIP LOCKED` não suportado)
  descritas em `docs/ETAPA_5_5_SIMULACAO_FISCAL.md` e `RELATORIO_ETAPA_5_5.md`
  correspondem exatamente ao que o código faz e aos testes que o comprovam.
- **Nenhum segredo, certificado ou dado real versionado** (ver I3).

## 8. Riscos conhecidos e limitações (não são falhas desta etapa)

Conforme o próprio escopo desta auditoria pede para diferenciar:

- `pg-mem` não oferece bloqueio real de linha nem `SKIP LOCKED` — já
  documentado e corretamente tratado como limitação, não como garantia.
  Confirmado nesta auditoria que a documentação corresponde ao código.
- Nenhuma validação de concorrência real contra PostgreSQL de verdade — a
  numeração atômica (`numeracao.ts`) só foi provada correta quando chamadas
  são serializadas; sob concorrência real de processos distintos, precisa ser
  reexecutada contra Postgres real (já registrado em `RELATORIO_ETAPA_5_5.md`
  seção 8, e confirmado por este auditor como corretamente escopado).
- Nenhuma comunicação com a SEFAZ, nenhum certificado A1 real, nenhuma
  homologação fiscal — esperado e correto para esta etapa.
- Isolamento multiempresa via RLS não se aplica a este ambiente (schema
  reduzido não tem RLS) — a garantia real de isolamento multiempresa continua
  vindo só do Supabase real, auditado separadamente (Rodada 9/10). O achado A1
  desta auditoria é sobre a ausência de **qualquer** controle de acesso na API
  de simulação em si, que é um problema diferente e adicional ao RLS do
  Supabase.

## 9. Recomendações de correção, em ordem de prioridade

1. **(Alta, A1)** Definir e implementar autenticação/autorização por sistema
   comercial antes de qualquer exposição externa da `fiscal-api`.
2. **(Alta, A2)** Vincular o servidor HTTP a `127.0.0.1` explicitamente
   enquanto não existir a autenticação do item 1.
3. **(Média, M3)** Adicionar `UNIQUE (solicitacao_id)` em `documentos_fiscais`
   — correção pequena e direta, alinha o schema com o que já está documentado.
4. **(Média, M4)** Decidir e documentar explicitamente o papel de
   `provider.consultarSituacao()` no fluxo de consulta, antes da Etapa 6.
5. **(Média, M1)** Adicionar colunas de recuperação de tarefas presas
   (`worker_id`/`locked_at`/`locked_until` ou equivalente) à fila antes de um
   worker real multi-processo.
6. **(Média, M2)** Tornar o cenário de esgotamento de tentativas da fila
   alcançável e testável.
7. **(Baixa, B1-B4)** Resolver quando conveniente — nenhuma bloqueia a
   próxima etapa.

## 10. Pendências que precisam ser resolvidas antes da próxima etapa

Nenhuma das pendências abaixo é criada por esta auditoria — já estavam
registradas em `RELATORIO_ETAPA_5_5.md` seção 9 e `PLANO_DE_EXECUCAO.md` seção
5.3, reconfirmadas aqui como ainda em aberto:

- Credenciamento SIARE do cliente de MG, CNAE confirmado, certificado A1 real
  disponível (ou confirmação de que a SEFAZ-MG aceita qualquer certificado
  ICP-Brasil válido para "Status Serviço").
- CSC real (não necessário até a Etapa 7).
- Implementação de um `FiscalAuthorizationProvider` real.
- Repetir os testes de numeração atômica/concorrência contra PostgreSQL real.

Adicionalmente, por esta auditoria:

- Resolver o achado A1 (autenticação) antes de qualquer teste da `fiscal-api`
  fora da máquina do desenvolvedor, mesmo que ainda em simulação.

## 11. Conclusão sobre a maturidade técnica da Etapa 5.5

A etapa está **tecnicamente madura para o que se propôs**: um ambiente de
simulação local, isolado, testado e documentado, que prova a viabilidade do
ciclo de emissão completo antes de qualquer contato com a SEFAZ. A qualidade
do código (parametrização de SQL, idempotência, tratamento de erro por tipo,
separação de camadas) é consistentemente boa. As lacunas encontradas são, em
sua maioria, exatamente o tipo de lacuna esperada numa etapa que
explicitamente não incluiu autenticação nem interface — não indicam descuido,
indicam escopo deliberadamente reduzido que agora precisa ser endereçado antes
de abrir esta API para qualquer chamador além do próprio desenvolvedor.

---

## Conclusão obrigatória

**1. A Etapa 5.5 está tecnicamente consistente?**
Sim, com as ressalvas das seções 5.2/5.3 (médias e baixas). A arquitetura,
persistência, idempotência e ciclo de vida do documento estão corretos e
testados para o que esta etapa se propôs.

**2. Existe algum problema que impeça avançar?**
Não, para avançar à Etapa 6 (que é só `fiscal-api → SEFAZ`, sem novo chamador
externo). Sim, para qualquer exposição desta API a um sistema comercial
externo ou a uma rede compartilhada, antes de resolver A1/A2.

**3. Quais correções são obrigatórias antes da próxima etapa?**
Nenhuma é estritamente obrigatória **só** para iniciar a Etapa 6 (comunicação
`fiscal-api → SEFAZ`, que não depende de autenticação de chamadores externos).
A1 e A2 são obrigatórias antes de qualquer etapa que exponha esta API a um
chamador externo (Etapa 7/10).

**4. Quais problemas podem ser tratados posteriormente?**
M1 a M4 e todos os achados de baixa criticidade (B1-B4) — nenhum bloqueia
tecnicamente a Etapa 6, mas M3 (constraint `UNIQUE` faltante) é barata o
suficiente para resolver logo, e M4 (papel do `consultarSituacao`) deveria ser
decidido **antes** de desenhar o provider real da Etapa 6, não depois.

**5. O que ainda precisa ser validado em PostgreSQL real?**
Numeração atômica sob concorrência real de processos distintos; comportamento
de `SKIP LOCKED`/recuperação de tarefas presas da fila com múltiplos workers —
ambos já registrados em `RELATORIO_ETAPA_5_5.md` e reconfirmados nesta
auditoria como pendentes, não resolvidos por nenhum teste local.

**6. Quais são os pré-requisitos para iniciar a futura Etapa 6?**
Exclusivamente os já conhecidos e documentados: credenciamento SIARE, CNAE
confirmado, certificado de teste (A1 ou equivalente) disponível para o teste
de "Status Serviço". Esta auditoria não encontrou nenhum pré-requisito técnico
adicional específico da Etapa 5.5 que bloqueie a Etapa 6 — os achados A1/A2
tornam-se relevantes só a partir do momento em que esta API passar a aceitar
chamadas de fora do processo local do desenvolvedor, o que não é o caso da
Etapa 6 em si.

**Esta auditoria não autoriza, por si só, iniciar a Etapa 6, qualquer
comunicação com a SEFAZ, homologação ou produção.**
