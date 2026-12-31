# Etapa 5.7 — Validação com PostgreSQL real e testes de integração locais

Este documento descreve a infraestrutura de testes de integração contra um
PostgreSQL **real**, local, exclusiva da Etapa 5.7. Ela existe **ao lado** da
simulação com pg-mem (Etapa 5.5/5.6) — nenhuma substitui a outra.

Resumo do que esta etapa prova, e do que ela não prova: os testes aqui
confirmam comportamento real de locks/transações/constraints do Postgres.
Eles **não** autorizam Etapa 6, comunicação com a SEFAZ, homologação ou
produção, e **não** usam nenhum dado real de cliente, certificado real ou
conexão com o Supabase.

> **ATUALIZAÇÃO — Etapa 5.10 (precisão sobre "conexões simultâneas")**: onde
> este documento ou os comentários dos testes mencionam "N requisições
> simultâneas" (2/10/50/100), isso sempre significou N chamadas **lógicas**
> disparadas ao mesmo tempo via `Promise.all`/`Promise.allSettled` contra o
> mesmo `pg.Pool` — nunca N conexões físicas simultâneas. O pool é criado sem
> `max` configurado (`new Pool({ connectionString })`,
> `packages/database/src/postgresReal/conexaoTeste.ts`), portanto usa o
> padrão da biblioteca `pg`: **10 conexões físicas simultâneas**. Com 50 ou
> 100 chamadas lógicas, até 10 rodam com conexão própria ao mesmo tempo; as
> demais ficam na fila interna do driver (`waitingCount`) até uma conexão
> ser liberada — confirmado por instrumentação direta
> (`pool.totalCount`/`waitingCount`) na Etapa 5.10
> (`idempotenciaConcorrente.test.ts`). Isso nunca invalidou nenhum teste de
> concorrência já aprovado: a atomicidade testada (`UNIQUE` + `ON CONFLICT`,
> `FOR UPDATE`) não depende de quantas conexões físicas existem ao mesmo
> tempo, só de que a concorrência lógica seja real — e é.

## 1. Preparação do ambiente — diagnóstico e decisão

Diagnóstico inicial deste ambiente (antes de qualquer implementação):

| Item | Resultado |
|---|---|
| `psql`/`pg_ctl` no PATH | Não encontrados |
| Instalação do PostgreSQL em `C:\Program Files\PostgreSQL` | Não encontrada |
| Serviço Windows de PostgreSQL / processo `postgres` | Nenhum |
| Docker | Não instalado |
| WSL | Não instalado |
| Dependência `pg` (driver real) no projeto | Não estava instalada (só `pg-mem`) |

Como nem PostgreSQL nem Docker/WSL estavam presentes, a primeira tentativa foi
instalar o PostgreSQL 17 via `winget` (`winget install PostgreSQL.PostgreSQL.17`,
em modo não assistido). **Essa instalação falhou**: o download do instalador
oficial, hospedado em `get.enterprisedb.com` (CloudFront/S3), retornou
`403 Forbidden` a partir desta rede — confirmado que não é um problema geral
de conectividade (GitHub, npm, Google e até `ftp.postgresql.org` respondem
normalmente; é especificamente o CDN da EnterpriseDB que está bloqueado aqui).

Diante disso, as opções foram apresentadas e a escolha confirmada foi: usar um
PostgreSQL real **embutido via pacote npm** (`embedded-postgres`), que baixa
binários oficiais do PostgreSQL a partir do projeto `zonkyio/embedded-postgres-binaries`
(distribuídos via GitHub Releases e Maven Central — domínios não bloqueados
nesta rede), sem precisar de instalador de sistema, admin, Docker ou WSL.

## 2. Banco de testes

- Nome fixo: `motor_fiscal_testes` (nunca outro nome é aceito).
- Host: exclusivamente `127.0.0.1` (nunca outro host é aceito).
- Validação (`packages/database/src/postgresReal/conexaoTeste.ts`):
  qualquer string de conexão (`TEST_DATABASE_URL`) é checada ANTES de
  qualquer uso — host fora de `localhost`/`127.0.0.1`, ou banco diferente de
  `motor_fiscal_testes`, interrompe a execução imediatamente, lançando
  `DestinoDeTesteInvalidoError`, sem tentar conectar. A validação é repetida
  em toda operação destrutiva (`limparBancoDeTeste`, `prepararSchemaReal`),
  nunca confiando só em quem criou o pool ter validado antes.
- Nenhuma senha ou string de conexão completa é impressa em log — só
  `host:porta/banco` (função `descreverDestinoSemSenha`), e mesmo isso nunca
  aparece nos testes normais.
- Nenhuma variável de ambiente do Supabase é lida ou reaproveitada.
- Limpeza (`limparBancoDeTeste`): `DROP TABLE ... CASCADE` restrito às 12
  tabelas do schema simulado — nunca `DROP DATABASE`, nunca atinge nada fora
  dessas tabelas nomeadas.

### Dois modos de uso

1. **Automático (padrão, zero configuração)**: se a variável de ambiente
   `TEST_DATABASE_URL` não estiver definida, o orquestrador
   (`apps/fiscal-api/scripts/executarTestesPostgres.mjs`) sobe um PostgreSQL
   real embutido (`embedded-postgres`) em `127.0.0.1:55432`, cria o banco
   `motor_fiscal_testes`, roda os testes, e **derruba e apaga** essa instância
   ao final (dados ficam numa pasta temporária do sistema, nunca dentro do
   repositório, removida automaticamente mesmo se os testes falharem).
2. **Manual (Postgres local já existente, instalado por fora)**: crie um
   arquivo `.env.test.local` (não versionado — já listado em `.gitignore`) na
   raiz de `apps/fiscal-api/` com uma linha:
   ```
   TEST_DATABASE_URL=postgres://usuario:senha@127.0.0.1:5432/motor_fiscal_testes
   ```
   Nesse caso, o orquestrador **nunca** inicia nem apaga nenhum servidor —
   só valida o destino e roda os testes contra o Postgres já existente.

## 3. Como executar

```
cd apps/fiscal-api
npm run test:postgres
```

Isso builda o projeto e roda `node --test --test-concurrency=1 "dist/testeIntegracaoPg/**/*.test.js"`.
Se o Postgres (embutido ou externo) não estiver disponível, ou se qualquer
teste falhar, o comando termina com código de saída diferente de zero — nunca
reporta sucesso sem ter executado os testes de verdade.

`--test-concurrency=1` é obrigatório aqui: todos os arquivos deste diretório
compartilham o MESMO banco `motor_fiscal_testes`, e cada um recria o schema
(`DROP`/`CREATE TABLE`) no próprio setup — rodar arquivos em paralelo faz dois
arquivos derrubarem/recriarem o schema um por cima do outro ao mesmo tempo
(erro real observado nesta etapa: `duplicate key value violates unique
constraint "pg_type_typname_nsp_index"`). A concorrência REAL que esta etapa
testa é **dentro** de cada teste (via `Promise.all` contra o mesmo pool),
nunca entre arquivos de teste diferentes.

A suíte original com pg-mem continua intacta e é executada separadamente:

```
npm test
```

## 4. Como limpar os dados de teste

- **Modo automático**: nada a fazer — a instância embutida e sua pasta de
  dados são sempre temporárias e removidas ao final da execução (sucesso ou
  falha).
- **Modo manual**: cada execução já limpa (`DROP TABLE ... CASCADE`) e recria
  o schema simulado no início de cada teste (`montarContextoPgReal()`), então
  o banco externo fica sempre em estado conhecido na próxima execução. Para
  apagar manualmente: `DROP TABLE ... CASCADE` nas 12 tabelas, ou apagar e
  recriar o banco `motor_fiscal_testes` inteiro (nunca `DROP DATABASE` é
  executado pelo código deste projeto — isso é responsabilidade exclusiva de
  quem administra esse Postgres externo).

## 5. Estrutura dos testes

```
packages/database/src/postgresReal/conexaoTeste.ts   - validacao + conexao real (pg)
apps/fiscal-api/scripts/executarTestesPostgres.mjs    - orquestrador (sobe/derruba o embutido)
apps/fiscal-api/src/testeIntegracaoPg/
  apoioPg.ts                     - equivalente de testSupport/apoio.ts contra PG real
  integridade.test.ts            - item A: tabelas, PK, FK, UNIQUE, NOT NULL, CHECK
  numeracaoConcorrente.test.ts   - item B: 50 chamadas REALMENTE concorrentes
  idempotenciaConcorrente.test.ts- item C: idempotencia sob corrida real
  isolamentoMultiempresa.test.ts - item D: duas empresas ficticias independentes
  transacoesFalhas.test.ts       - item E: commit, rollback, erro no meio, falhas parciais
  recuperacaoFila.test.ts        - item F: fila contra Postgres real (pendente/retentativa/terminal)
  concorrenciaWorkers.test.ts    - item G: dois/tres "workers" reais disputando a mesma fila
```

Os serviços de produção (`emissao.ts`, `fila.ts`, `numeracao.ts`,
`seedFicticio.ts`) são usados **sem nenhuma alteração** nesta etapa — eles já
eram escritos contra a interface abstrata `PgLike`/`PgClientLike`
(`packages/database/src/simulacao/db.ts`), que o driver real `pg` (via
`criarPoolPostgresReal`) satisfaz estruturalmente. Isso confirma, na prática,
que o código de serviço nunca dependeu de uma peculiaridade do pg-mem.

## 6. Resultados (ver RELATORIO_ETAPA_5_7.md para os números completos)

- 26/26 testes de integração PostgreSQL real aprovados (estado original da
  Etapa 5.7).
- 33/33 testes da suíte pg-mem continuam aprovados (nenhuma regressão).
- Build (`tsc`) limpo em todos os workspaces.
- `npm audit` (produção e completo): 0 vulnerabilidades, mesmo após adicionar
  `pg`, `@types/pg` e `embedded-postgres`.

> **Atualização — Etapa 5.8**: a suíte PostgreSQL real cresceu de 26 para
> **33 testes** (6 novos testes de idempotência concorrente — achado P1,
> parametrizados em 2/10/50 requisições simultâneas, mais cenários de
> conteúdo diferente, chaves diferentes e repetição após resolução — e 1
> novo teste de `CHECK` em `cenario_simulado`, achado M6). A suíte pg-mem
> cresceu de 33 para **37 testes** (1 novo teste M5 em `fila.test.ts`, 3
> novos testes M6 em `validacaoCenarioSimulado.test.ts`). Todos aprovados.
> Ver `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md` e `RELATORIO_ETAPA_5_8.md`
> para a correção do achado P1 (idempotência concorrente, descrito como
> limitação na seção 7 abaixo) e dos achados M5/M6.

## 7. Limitações encontradas

- **Idempotência sob corrida real (achado P1) — CORRIGIDO na Etapa 5.8**:
  `emitirDocumentoSimulado` (`apps/fiscal-api/src/servicos/emissao.ts`) fazia
  "verificar se já existe" e só depois "inserir" — não atômico (sem
  `SELECT ... FOR UPDATE`, sem `INSERT ... ON CONFLICT`). Na Etapa 5.8 isso
  foi substituído por `INSERT ... ON CONFLICT (...) DO NOTHING RETURNING id`
  (resolvido atomicamente pelo próprio banco), com um polling curto e
  limitado para as chamadas perdedoras aguardarem o documento da vencedora.
  Testado contra PostgreSQL real com 2, 10 e 50 requisições simultâneas: zero
  duplicidade, zero erro bruto, todas as chamadas recebem o mesmo documento
  lógico. Ver `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md` e
  `RELATORIO_ETAPA_5_8.md` para a descrição completa da correção.
- **M1 (achado já conhecido da Etapa 5.5, reconfirmado aqui)**: um item de
  fila que fica preso em `'processando'` (processo anterior interrompido)
  nunca é reprocessado automaticamente — confirmado contra Postgres real, não
  só contra pg-mem. `worker_id`/`locked_at`/`locked_until` continuam **não
  implementados**, por decisão explícita de escopo desta etapa.
- **COMMIT após erro dentro de uma transação não lança exceção** (achado
  informativo, comportamento documentado do próprio PostgreSQL, não um bug):
  depois de um erro dentro de um bloco de transação, a transação fica
  "abortada" — mas um `COMMIT` emitido nesse estado **não** lança exceção;
  o PostgreSQL o trata como um `ROLLBACK` silencioso. Código que confia
  apenas em "`COMMIT` não lançou erro" para concluir que os dados foram
  persistidos estaria errado — `numeracao.ts` já usa o padrão correto
  (try/catch com `ROLLBACK` explícito em caso de erro), confirmado por este
  próprio teste.
- `embedded-postgres` adiciona ~113 MB em `node_modules` (binário completo do
  PostgreSQL para Windows x64) — nunca versionado (dentro de
  `node_modules/`, já ignorado pelo `.gitignore`).
- A suíte PostgreSQL real precisa ser executada com `--test-concurrency=1`
  (arquivos de teste não podem rodar em paralelo entre si, só a concorrência
  **dentro** de cada teste é real) — ver seção 3.
- **M5 e M6 (achados da auditoria da Etapa 5.6) — CORRIGIDOS na Etapa 5.8**:
  a guarda de "já resolvido" em `fila.ts` agora inclui `situacao_desconhecida`
  (antes não incluía); `cenario_simulado` agora tem um `CHECK` no schema
  simulado, e o mock nunca mais resolve um cenário desconhecido para
  sucesso. Ver `docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md` para detalhes.

## 8. Diferenças confirmadas entre pg-mem e PostgreSQL real

| Comportamento | pg-mem | PostgreSQL real (confirmado nesta etapa) |
|---|---|---|
| `SELECT ... FOR UPDATE` | Sintaxe aceita, mas não bloqueia de verdade (motor single-threaded) | Bloqueia de verdade — confirmado pelos itens B e G: 50 chamadas concorrentes nunca duplicam número, e dois/três "workers" reais disputando o mesmo item de fila nunca processam o mesmo item duas vezes |
| `FOR UPDATE SKIP LOCKED` | Não suportado (erro "AST não totalmente lido") | Suportado nativamente (não usado ainda em `fila.ts` — ver recomendação M1) |
| `repeat(text, integer)` (SQL) | Não implementado | Funciona normalmente |
| RLS | Não suportado | Suportado (não testado nesta etapa — schema simulado nunca teve RLS) |
| COMMIT após erro em transação | Não testado | Age como ROLLBACK silencioso, sem lançar exceção (comportamento documentado do Postgres) |
| Isolamento MVCC / reavaliação de `WHERE` após lock liberado (EvalPlanQual) | Não aplicável (sem lock real) | Confirmado pelo item G: o segundo worker, ao ganhar o lock liberado pelo primeiro, reavalia o `WHERE status = 'pendente'` contra o valor já atualizado e corretamente não encontra mais o item |
| `INSERT ... ON CONFLICT DO NOTHING ... RETURNING id` (achado Etapa 5.8) | `RETURNING` relata incorretamente a linha como inserida mesmo em conflito real (a supressão da inserção em si continua correta — nunca duplica) | Comporta-se corretamente: `RETURNING` vazio quando há conflito real |
| `CHECK` com valor `NULL` na coluna (achado Etapa 5.8) | Rejeita incorretamente `NULL` como violação do `CHECK` | Comporta-se corretamente: `NULL` nunca viola um `CHECK` comum (lógica de três valores do SQL) |

Todas as linhas desta tabela, exceto RLS, foram confirmadas empiricamente
nesta própria etapa, não apenas documentadas por suposição.
