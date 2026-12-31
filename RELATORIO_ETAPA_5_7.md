# RELATÓRIO — Etapa 5.7: Validação com PostgreSQL real e testes de integração locais

> Ver também `docs/ETAPA_5_7_POSTGRESQL_REAL.md` para instruções de uso,
> estrutura dos testes e diferenças pg-mem × PostgreSQL real. Este relatório
> foca em resultados, decisões e pendências.

## 1. Diagnóstico do ambiente e decisão de infraestrutura

Nenhum PostgreSQL, Docker ou WSL estavam presentes neste ambiente. A
instalação via `winget install PostgreSQL.PostgreSQL.17` foi tentada (com
autorização explícita) e **falhou**: o download do instalador oficial da
EnterpriseDB retornou `403 Forbidden` nesta rede (confirmado não ser um
problema geral de conectividade). Diante disso, foi apresentada e autorizada
a alternativa de usar um PostgreSQL real **embutido via npm**
(`embedded-postgres`, binários oficiais via GitHub/Maven do projeto
`zonkyio/embedded-postgres-binaries`). Essa é a infraestrutura efetivamente
usada nesta etapa — não Docker, não uma instalação de sistema.

Antes de usar o Supabase foi cogitado por engano como alternativa; foi
sinalizado que isso contrariaria a própria regra desta etapa ("exclusivamente
local", "não usar conexões externas ou bancos em nuvem", "NÃO conectar ao
Supabase real") e a decisão final, confirmada, foi manter Postgres
estritamente local.

## 2. Arquivos criados

- `packages/database/src/postgresReal/conexaoTeste.ts` — validação de destino
  (host/banco) + conexão real (`pg.Pool`) + preparo/limpeza do schema.
- `apps/fiscal-api/scripts/executarTestesPostgres.mjs` — orquestrador: sobe e
  derruba o PostgreSQL embutido (ou usa um externo, se `TEST_DATABASE_URL` já
  estiver definida), executa os testes, propaga o código de saída real.
- `apps/fiscal-api/src/testeIntegracaoPg/apoioPg.ts` — harness de teste
  (equivalente a `testSupport/apoio.ts`, contra PostgreSQL real).
- `apps/fiscal-api/src/testeIntegracaoPg/integridade.test.ts` (item A, 7 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/numeracaoConcorrente.test.ts` (item B, 2 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/idempotenciaConcorrente.test.ts` (item C, 2 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/isolamentoMultiempresa.test.ts` (item D, 3 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/transacoesFalhas.test.ts` (item E, 6 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/recuperacaoFila.test.ts` (item F, 3 testes)
- `apps/fiscal-api/src/testeIntegracaoPg/concorrenciaWorkers.test.ts` (item G, 3 testes)
- `docs/ETAPA_5_7_POSTGRESQL_REAL.md`
- `RELATORIO_ETAPA_5_7.md` (este arquivo)

## 3. Arquivos modificados

- `packages/database/package.json` — adiciona `pg` (dependência) e
  `@types/pg` (devDependency).
- `apps/fiscal-api/package.json` — adiciona `embedded-postgres`
  (devDependency) e o script `test:postgres`.
- `package.json` (raiz) — registra a aprovação do script `postinstall`
  (inofensivo, no-op no Windows — conteúdo revisado antes de aprovar) do
  pacote `@embedded-postgres/windows-x64`.
- `package-lock.json` — reflete as novas dependências.
- `.gitignore` — adiciona `.env.test` e `.env.test.local` (nunca
  versionados).

**Nenhum arquivo de produção (`emissao.ts`, `fila.ts`, `numeracao.ts`,
`seedFicticio.ts`, schema simulado, migrations reais) foi alterado** — os
serviços existentes foram reaproveitados sem modificação, por já serem
escritos contra a interface abstrata `PgLike`/`PgClientLike`.

## 4. Testes executados e resultado

| Suíte | Testes | Aprovados | Reprovados |
|---|---|---|---|
| PostgreSQL real (`test:postgres`, Etapa 5.7) | 26 | **26** | 0 |
| pg-mem (`npm test`, Etapa 5.5/5.6, regressão) | 33 | **33** | 0 |

Build (`tsc -p tsconfig.json`) limpo em `database`, `fiscal-core`, `shared` e
`fiscal-api`. `npm audit` (produção e completo, na raiz do monorepo): **0
vulnerabilidades**, mesmo após adicionar `pg`, `@types/pg` e
`embedded-postgres`.

### Por item do pedido original

- **A — Integridade do banco (7 testes, todos aprovados)**: as 12 tabelas
  existem; FK rejeita referência inexistente; UNIQUE rejeita duplicata de
  série; NOT NULL rejeita campo ausente; CHECK rejeita status e ambiente
  inválidos; DELETE de empresa referenciada é rejeitado.
- **B — Numeração fiscal concorrente (2 testes, aprovados)**: **50
  solicitações realmente concorrentes** (via `Promise.all`, sem `await`
  sequencial, cada uma com sua própria conexão) resultaram em exatamente os
  números **1 a 50, sem nenhuma duplicata e sem nenhuma lacuna** — valor
  final persistido em `numeracao_controle` confirmado como 50. Duas séries
  diferentes, 20 chamadas concorrentes cada, numeraram de forma
  independente (1-20 em cada uma, sem interferência cruzada).
- **C — Idempotência concorrente (2 testes, aprovados — com achado
  importante, ver seção 6)**: duas emissões concorrentes com a mesma chave e
  mesmo payload nunca resultam em mais de 1 solicitação/documento
  persistido. Duas emissões concorrentes com a mesma chave e payload
  diferente também nunca resultam em mais de 1 solicitação persistida.
- **D — Isolamento multiempresa (3 testes, aprovados)**: duas empresas
  fictícias independentes, cada documento permanece vinculado à
  empresa/estabelecimento corretos; numeração de uma série não afeta a
  outra; `codigo_interno` de produtos é único por empresa, não globalmente
  (confirmado que isso é isolamento correto, não cruzamento de dados).
- **E — Transações e falhas (6 testes, aprovados)**: transação confirmada
  (COMMIT) persiste; transação revertida (ROLLBACK) não persiste nada; erro
  no meio de uma transação aborta a transação inteira (um COMMIT emitido
  depois disso não lança exceção, mas também não persiste nada — comportamento
  documentado do próprio PostgreSQL, não um bug); falha simulada logo após
  criar a solicitação (antes do documento) é tratada corretamente na
  próxima tentativa, sem duplicar; documento criado antes de uma falha
  posterior permanece persistido e consultável; item de fila preso em
  `'processando'` (interrupção simulada) nunca é reprocessado
  automaticamente (achado M1, reconfirmado).
- **F — Recuperação de fila (3 testes, aprovados)**: falha temporária
  (timeout) entra como `'pendente'` e é reprocessada; esgotamento de 3
  tentativas termina em `'situacao_desconhecida'`, **nunca** em
  `'rejeitado'`; fila vazia retorna `'vazio'` sem tocar nenhuma linha.
- **G — Concorrência de workers (3 testes, aprovados)**: dois workers
  disputando o mesmo item pendente — exatamente um processa (`'concluido'`),
  o outro encontra a fila vazia (`'vazio'`); documento autorizado uma única
  vez. Dois workers com fila vazia — ambos `'vazio'`, sem erro. Três workers
  disputando dois itens pendentes — exatamente os 2 itens são concluídos no
  total, o worker excedente recebe `'vazio'`.

## 5. Resultado detalhado — concorrência (item B)

Com 50 chamadas genuinamente concorrentes (mesma série, mesmo estabelecimento,
mesmo ambiente), os números fiscais gerados foram exatamente o conjunto
`{1, 2, 3, ..., 50}` — confirmado por `Set` de tamanho 50 (sem duplicatas) e
por comparação exata com a sequência ordenada 1..50 (sem lacunas). O valor
final em `numeracao_controle.ultimo_numero` para a série testada ficou em 50,
batendo exatamente com o total de chamadas. Repetido com duas séries
independentes (20 + 20 chamadas concorrentes simultâneas entre si): cada
série terminou com exatamente 1-20, sem nenhuma interferência cruzada.

## 6. Resultado detalhado — idempotência concorrente (item C)

Em **todas** as execuções desta rodada (a suíte completa foi rodada repetidas
vezes durante o desenvolvimento), as duas chamadas concorrentes com a mesma
chave de idempotência **nunca** resultaram em mais de uma solicitação ou mais
de um documento persistido — confirmado por contagem direta no banco após
cada execução.

**Achado P1 (média)**: por inspeção de código, `emitirDocumentoSimulado`
(`apps/fiscal-api/src/servicos/emissao.ts`) verifica se a solicitação já
existe e só depois insere — esse padrão **não é atômico** (sem
`SELECT ... FOR UPDATE`, sem `INSERT ... ON CONFLICT`). Contra pg-mem essa
corrida nunca poderia se manifestar (motor single-threaded, nunca há duas
chamadas executando de verdade ao mesmo tempo). Contra PostgreSQL real, com
duas chamadas disparadas via `Promise.all`, em nenhuma das execuções
repetidas desta rodada a corrida chegou a se manifestar como uma violação de
chave única subindo como erro bruto para quem chamou. Isso **confirma o mais
importante** (nunca há duplicidade — o `UNIQUE` do banco garantiria isso de
qualquer forma, mesmo se a corrida se manifestasse), mas **não prova** que o
caminho de erro bruto nunca ocorrerá em produção sob um timing diferente —
em especial entre dois **processos realmente separados** (duas instâncias do
`fiscal-api`, por exemplo), não apenas duas `Promise`s no mesmo processo
Node. Não corrigido nesta etapa (fora do escopo autorizado). Recomendação:
tratar explicitamente a violação de `UNIQUE` em
`solicitacoes_emissao(sistema_comercial_id, estabelecimento_id,
identificador_idempotencia)` dentro de `emitirDocumentoSimulado` (capturar o
erro de chave duplicada e, nesse caso, buscar e retornar a solicitação que
venceu a corrida, em vez de propagar o erro bruto do driver).

## 7. Resultado detalhado — integridade do banco (item A)

Todas as 12 tabelas do schema simulado existem no banco real. As seguintes
violações foram confirmadas como corretamente rejeitadas pelo motor real:
chave estrangeira inexistente, chave única duplicada, campo `NOT NULL`
ausente, valor fora da lista de um `CHECK` (`status` e `ambiente_padrao`), e
exclusão de uma linha ainda referenciada por chave estrangeira. Nenhuma
dessas garantias dependia de lógica de aplicação — todas são impostas
pelo próprio PostgreSQL.

## 8. Limitações ainda existentes

- **P1** (seção 6): janela de corrida teórica em `emitirDocumentoSimulado`
  (check-then-insert não atômico) — nunca produziu duplicidade nos testes,
  mas o caminho de erro bruto não foi empiricamente exercitado; recomendação
  registrada, não implementada nesta etapa.
- **M1** (Etapa 5.5, reconfirmado aqui): fila sem `worker_id`/`locked_at`/
  `locked_until` — um item preso em `'processando'` por uma interrupção nunca
  é recuperado automaticamente. Confirmado agora também contra Postgres
  real, não só contra pg-mem. Não implementado nesta etapa (fora do escopo
  autorizado).
- **M4** (Etapa 5.6): `consultarSituacao()` do provider continua nunca
  chamado — arquitetura já documentada (`RELATORIO_ETAPA_5_6.md`), não
  implementada.
- **A1** (Etapa 5.5): nenhuma autenticação/autorização HTTP — continua fora
  do escopo, não testado nesta etapa (os testes desta etapa acessam os
  serviços diretamente, nunca via HTTP).
- **M5/M6** (minha própria auditoria da Etapa 5.6): guarda de fila que não
  lista `'situacao_desconhecida'` entre os status "já resolvidos", e
  ausência de `CHECK` em `cenario_simulado` — ambos continuam como
  fragilidades defensivas não corrigidas, fora do escopo desta etapa.
- RLS nunca foi testado (schema simulado nunca teve RLS; só existe nas
  migrations reais do Supabase, intocadas nesta etapa).
- A suíte PostgreSQL real precisa rodar com `--test-concurrency=1`
  (concorrência real é testada **dentro** de cada teste, nunca entre
  arquivos de teste diferentes, que compartilham o mesmo banco).
- `embedded-postgres` adiciona uma dependência de desenvolvimento
  relativamente grande (~113 MB em `node_modules`, nunca versionada) — uma
  alternativa a um PostgreSQL instalado no sistema, necessária porque o
  instalador oficial está bloqueado nesta rede.

## 9. Pendências recomendadas para a próxima etapa

1. Corrigir P1 (idempotência não atômica) antes de qualquer cenário de
   múltiplas instâncias do `fiscal-api` rodando simultaneamente.
2. Avaliar implementar M1 (`worker_id`/`locked_at`/`locked_until`, com
   `FOR UPDATE SKIP LOCKED` — já confirmado suportado pelo PostgreSQL real
   nesta etapa, ao contrário do pg-mem) antes de qualquer operação com mais
   de um worker de fila real.
3. Se/quando o ambiente de rede permitir, considerar validar também contra
   um PostgreSQL instalado "de verdade" (via winget/instalador oficial, ou a
   mesma versão major usada pelo Supabase em produção), para eliminar
   qualquer dúvida remanescente específica do binário embutido.
4. Nenhuma dessas pendências, nem a conclusão desta etapa, autoriza Etapa 6,
   comunicação com a SEFAZ, homologação ou produção — isso permanece uma
   decisão separada, a ser tomada pelo usuário.
