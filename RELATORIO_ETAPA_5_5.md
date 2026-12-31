# Relatório — Etapa 5.5: Ambiente de Simulação Fiscal

Relatório final, escrito após a implementação e a execução de todos os testes
automatizados, conforme a ordem de execução definida na autorização desta etapa
(`docs/ETAPA_5_5_SIMULACAO_FISCAL.md`, que registra o objetivo e as decisões
arquiteturais aprovadas **antes** desta implementação).

> **Atualização (Etapa 5.6)**: uma auditoria técnica independente
> (`RELATORIO_AUDITORIA_ETAPA_5_5.md`) revisou esta entrega e algumas correções
> foram aplicadas depois — em especial, a tabela de status de
> `documentos_fiscais` ganhou o valor `'situacao_desconhecida'`, o
> reprocessamento da fila passou a persistir o cenário simulado entre
> retentativas, e o servidor passou a escutar explicitamente em `127.0.0.1`.
> Este relatório permanece como registro histórico do que foi entregue na
> Etapa 5.5; ver `RELATORIO_ETAPA_5_6.md` para o comportamento atualmente
> implementado.

## 1. Escopo e limites respeitados

Nenhuma linha de código desta etapa se comunica com a SEFAZ, usa certificado
real, usa CSC real, usa dados reais de cliente, contrata serviço pago, configura
VPS, ou altera o projeto Supabase real (migrations, RLS, GRANTs). Não houve
avanço para a Etapa 6 (comunicação real com SEFAZ) nem início da Etapa 10
(interface administrativa). Isso é garantido tanto por verificação explícita em
runtime (`apps/fiscal-api/src/ambiente.ts`) quanto, mais fundamentalmente, pela
ausência estrutural de qualquer código que permitisse outra coisa (nenhum import
de `@supabase/supabase-js`, nenhuma `DATABASE_URL` real, um único provider de
autorização no código-fonte — o simulado).

## 2. Arquitetura implementada

```
apps/fiscal-api/
  src/
    ambiente.ts         # guarda de isolamento (ver seção 4)
    db.ts                # obtém a instância pg-mem (singleton de app / nova por teste)
    seedFicticio.ts       # semeia um emissor fictício (empresa/estabelecimento/série/sistema comercial)
    servicos/
      tiposApi.ts          # schema Zod da solicitação de emissão, tipos de resultado
      numeracao.ts          # numeração atômica (BEGIN/SELECT FOR UPDATE/UPDATE/COMMIT)
      emissao.ts             # orquestração completa: validar → idempotência → numerar →
                              #   montar XML → assinar → validar XSD → autorizar (provider) → persistir
      consulta.ts             # consulta de situação por chave de acesso
      cancelamento.ts          # cancelamento (valida status, chama provider, registra evento)
      fila.ts                   # reprocessamento de falhas temporárias (outbox simples)
    http/
      servidor.ts                # roteador mínimo sobre node:http nativo
    index.ts                      # entrypoint (verifica ambiente, semeia, sobe servidor)
    testSupport/apoio.ts            # fixtures de teste (fora de src/test/ de propósito — ver seção 6)
    test/*.test.ts                   # suíte automatizada (node:test)

packages/database/src/simulacao/
  schema.ts   # schema SQL reduzido e isolado, exclusivo da simulação
  db.ts       # criarBancoSimulado(): nova instância pg-mem + gen_random_uuid registrado

packages/fiscal-core/src/autorizacao/
  tipos.ts                         # tipos compartilhados (SolicitacaoAutorizacao, ResultadoAutorizacao, etc.)
  FiscalAuthorizationProvider.ts     # interface (autorizar/consultarSituacao/cancelar)
  MockFiscalAuthorizationProvider.ts  # única implementação desta etapa
```

A camada de serviços (`servicos/*.ts`) nunca depende de HTTP nem de uma
implementação concreta do provider — recebe `FiscalAuthorizationProvider` por
injeção de dependência. Isso é o que torna o provider "trocável": substituir o
mock por uma implementação real de SEFAZ no futuro não deve exigir alterar
`emissao.ts`, `cancelamento.ts` ou `fila.ts`, só trocar o objeto injetado.

## 3. Endpoints disponíveis (HTTP local, só simulação)

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/saude` | Checagem simples, confirma `ambiente: "simulacao"` |
| `POST` | `/simulacao/emissao` | Emite um documento simulado (corpo: ver `SolicitacaoEmissaoSchema`) |
| `GET` | `/simulacao/documentos/:chaveAcesso` | Consulta situação por chave de acesso |
| `POST` | `/simulacao/documentos/:chaveAcesso/cancelamento` | Cancela um documento autorizado |
| `POST` | `/simulacao/fila/processar-um` | Processa manualmente um item pendente da fila de reprocessamento |

Toda resposta JSON inclui `"ambiente": "simulacao"` explicitamente. Erros de
validação (Zod) retornam 400; conflito de idempotência ou tentativa de cancelar
documento não autorizado retornam 409; erro interno retorna 500 (nunca expõe
detalhes internos no corpo).

## 4. Contrato do provider (`FiscalAuthorizationProvider`)

```ts
interface FiscalAuthorizationProvider {
  autorizar(input: SolicitacaoAutorizacao): Promise<ResultadoAutorizacao>;
  consultarSituacao(input: ConsultaSituacaoInput): Promise<ResultadoConsultaSituacao>;
  cancelar(input: CancelamentoInput): Promise<ResultadoCancelamento>;
}
```

`ResultadoAutorizacao` é uma união discriminada (`tipo: "autorizado" | "rejeitado"
| "erro_comunicacao"`), com `temporario: boolean` no caso de erro de comunicação
— é esse campo que decide se o item vai para a fila de reprocessamento. Qualquer
implementação futura (ex.: um provider real de SEFAZ) precisa satisfazer este
mesmo contrato para ser usada pelos serviços sem alteração.

## 5. Cenários de simulação suportados

Controlados pelo campo opcional `cenarioSimulado` na solicitação de emissão (ou
no cancelamento, para os dois primeiros):

| Cenário | Efeito |
|---|---|
| `autorizacao` (padrão) | Autorizado, protocolo fictício `SIMULADO-...` |
| `rejeicao_781` | Rejeitado com código **real** 781 ("Emissor não habilitado") |
| `rejeicao_ficticia_9999` | Rejeitado com código fictício 9999, motivo explicitamente marcado "FICTICIA" |
| `timeout` | Erro de comunicação, `temporario: true` → enfileirado |
| `indisponivel` | Erro de comunicação, `temporario: true` → enfileirado |
| `resposta_invalida` | Erro de comunicação, `temporario: false` → **não** enfileirado |

No cancelamento, o provider usa códigos fictícios 9998 para rejeições internas
(documento inexistente, já cancelado, protocolo divergente) — nunca apresentados
como oficiais.

## 6. Testes automatizados executados e resultados

Suíte `node:test`, executada via `npm test` (compila com `tsc` e roda
`node --test "dist/test/**/*.test.js"` — o glob explícito foi necessário porque,
nesta versão do Node, `node --test dist/test` não descobriu os arquivos de teste
confiavelmente; já o glob funcionou). O helper de fixtures (`apoio.ts`) foi
colocado em `src/testSupport/`, não em `src/test/`, porque o descobridor padrão
do Node varre qualquer `.js` dentro de um diretório chamado `test` — colocá-lo
ali faria o runner tentar executá-lo como um arquivo de teste vazio.

**Resultado final: 28 testes, 28 passando, 0 falhas.**

| Arquivo | Cobre |
|---|---|
| `emissao.test.ts` | Cenário A (autorização), Cenário B (rejeição real 781 e fictícia 9999), Cenário C (timeout/indisponível → fila; resposta inválida → sem fila), Cenário D (idempotência: mesmo payload reaproveita; payload diferente é conflito), validação de entrada |
| `consulta.test.ts` | Cenário E: documento encontrado e não encontrado |
| `cancelamento.test.ts` | Cenário F: cancelamento bem-sucedido, chave inexistente, documento rejeitado não pode ser cancelado, documento já cancelado não pode ser cancelado de novo, erro de comunicação não altera o status, e (direto no provider) protocolo divergente / documento nunca autorizado |
| `fila.test.ts` | Fila vazia, reprocessamento de falha temporária até autorização, item já resolvido por outro caminho não é reprocessado |
| `concorrencia.test.ts` | Cenário G: numeração sequencial sob chamadas sequenciais; limitação documentada de concorrência real sob `pg-mem` (ver seção 7) |
| `http.test.ts` | Ciclo completo via HTTP real (`/saude`, emissão, consulta, cancelamento), payload inválido → 400, documento inexistente → 404, rota desconhecida → 404 |

## 7. Limitações do `pg-mem` confirmadas nesta rodada

Todas verificadas empiricamente (não presumidas) durante a implementação e os
testes:

1. **`gen_random_uuid()` não é nativo** — registrado manualmente via
   `crypto.randomUUID()` do Node (`packages/database/src/simulacao/db.ts`).
2. **`FOR UPDATE` não bloqueia linhas de verdade** — o motor é single-threaded em
   memória. Confirmado concretamente pelo teste de concorrência real
   (`concorrencia.test.ts`): chamadas verdadeiramente paralelas a
   `obterProximoNumeroAtomico` podem ler o mesmo `ultimo_numero` antes de
   qualquer uma commitar, gerando o mesmo número mais de uma vez. A única coisa
   que impede duas linhas persistidas com o mesmo número é a constraint `UNIQUE`
   de `documentos_fiscais`, que rejeita o segundo `INSERT` — ou seja, a
   duplicidade é **detectada e barrada no banco**, mas não é **evitada** pela
   numeração em si, como seria sob o lock real de um Postgres de verdade.
3. **`FOR UPDATE SKIP LOCKED` não é suportado** — lança erro ("AST não
   totalmente lido ao executar"), diferente do `FOR UPDATE` simples, que é
   aceito. `fila.ts` foi ajustado para usar só `FOR UPDATE` nesta etapa.
4. **RLS não existe em `pg-mem`** — não foi usado para validar isolamento aqui;
   o isolamento multiempresa já foi validado à parte contra o Supabase real
   (Rodada 9).
5. **Transações (`BEGIN`/`COMMIT`/`ROLLBACK`) e `CHECK` constraints funcionam
   corretamente** nos testes realizados.
6. **PL/pgSQL (`CREATE FUNCTION ... LANGUAGE plpgsql`) trava o motor** — já
   conhecido de uma rodada anterior (`testarMigrationLocal.mjs`); por isso o
   schema de simulação não usa gatilhos/funções PL/pgSQL, e as migrations reais
   nunca foram (e não deveriam ser) replicadas contra `pg-mem`.

## 8. Testes que precisarão ser repetidos contra PostgreSQL real

Antes de confiar nestas garantias em produção/homologação (Etapa 7+):

- **Numeração atômica sob concorrência real** (`numeracao.ts`,
  `concorrencia.test.ts`): o teste aqui só prova que a lógica de aplicação é
  correta quando as chamadas são serializadas; não prova que o lock
  transacional (`FOR UPDATE`) evita a corrida sob concorrência real de
  processos/conexões distintas. Precisa ser reexecutado contra Postgres real
  (idealmente com vários processos/workers de verdade, não só `Promise.all`
  dentro do mesmo processo Node).
- **Reprocessamento de fila com múltiplos workers** (`fila.ts`): o `FOR UPDATE
  SKIP LOCKED` original (correto para coordenar vários workers reais disputando
  o mesmo item) foi simplificado para `FOR UPDATE` simples porque `pg-mem` não
  suporta `SKIP LOCKED`. Se um worker com múltiplos processos concorrentes for
  implementado, reavaliar a reintrodução de `SKIP LOCKED` e testar contra
  Postgres real.
- **Qualquer garantia de RLS/isolamento multiempresa**: não testada nesta etapa
  (schema de simulação não tem RLS); a garantia real já vem das rodadas de
  auditoria anteriores contra o Supabase real, não desta etapa.

## 9. Pendências para homologação oficial (não resolvidas nem abordadas aqui)

- Credenciamento no SIARE (SEFAZ-MG) do emissor real do cliente.
- Confirmação do CNAE do cliente.
- Obtenção do certificado digital A1 real do cliente (ou, para o teste inicial
  de conectividade de "Status Serviço", confirmação se a SEFAZ-MG aceita
  qualquer certificado ICP-Brasil válido ou exige o do emissor credenciado —
  ainda pendente de confirmação contra o manual oficial).
- CSC (Código de Segurança do Contribuinte) real, liberado após o
  credenciamento — não é necessário até a Etapa 7 (assinatura/transmissão real).
- Implementação de um `FiscalAuthorizationProvider` real, que fale com o
  webservice SOAP da SEFAZ (Etapa 6 em diante) — hoje só existe o mock.
- Repetir os testes listados na seção 8 contra Postgres real antes de confiar
  nas garantias de concorrência em produção.

## 10. Arquivos criados e modificados

**Criados:**
- `docs/ETAPA_5_5_SIMULACAO_FISCAL.md` (decisões, escrito antes da implementação)
- `RELATORIO_ETAPA_5_5.md` (este arquivo)
- `packages/database/tsconfig.json`
- `packages/database/src/simulacao/schema.ts`
- `packages/database/src/simulacao/db.ts`
- `packages/database/src/index.ts`
- `packages/fiscal-core/src/autorizacao/tipos.ts`
- `packages/fiscal-core/src/autorizacao/FiscalAuthorizationProvider.ts`
- `packages/fiscal-core/src/autorizacao/MockFiscalAuthorizationProvider.ts`
- `apps/fiscal-api/package.json`
- `apps/fiscal-api/tsconfig.json`
- `apps/fiscal-api/src/ambiente.ts`
- `apps/fiscal-api/src/db.ts`
- `apps/fiscal-api/src/seedFicticio.ts`
- `apps/fiscal-api/src/servicos/numeracao.ts`
- `apps/fiscal-api/src/servicos/tiposApi.ts`
- `apps/fiscal-api/src/servicos/emissao.ts`
- `apps/fiscal-api/src/servicos/consulta.ts`
- `apps/fiscal-api/src/servicos/cancelamento.ts`
- `apps/fiscal-api/src/servicos/fila.ts`
- `apps/fiscal-api/src/http/servidor.ts`
- `apps/fiscal-api/src/index.ts`
- `apps/fiscal-api/src/testSupport/apoio.ts`
- `apps/fiscal-api/src/test/emissao.test.ts`
- `apps/fiscal-api/src/test/consulta.test.ts`
- `apps/fiscal-api/src/test/cancelamento.test.ts`
- `apps/fiscal-api/src/test/fila.test.ts`
- `apps/fiscal-api/src/test/concorrencia.test.ts`
- `apps/fiscal-api/src/test/http.test.ts`

**Modificados:**
- `packages/database/package.json` (adicionado `main`/`types`/script `build`,
  `pg-mem` movido de `devDependencies` para `dependencies`, adicionado
  `typescript`/`@types/node` como `devDependencies`)
- `packages/fiscal-core/src/index.ts` (adicionados os exports de `signing/`,
  `validation/` e `autorizacao/`, que já existiam como arquivos mas não eram
  reexportados publicamente)

**Não alterados** (confirmado): nenhuma migration em `supabase/migrations/`,
nenhuma policy RLS, nenhum GRANT, `LEVANTAMENTO_TECNICO.md`,
`RELATORIO_AUDITORIA_PRIVILEGIOS.md`.

## 11. Critérios de conclusão

- [x] Ciclo completo de emissão simulada funcionando fim a fim (validação → XML
      → assinatura → XSD → autorização simulada → persistência → consulta →
      cancelamento → reprocessamento).
- [x] Provider de autorização interchangeable por design (interface +
      injeção de dependência), com só uma implementação concreta nesta etapa.
- [x] Isolamento absoluto da simulação garantido estruturalmente, não só por
      configuração.
- [x] 28 testes automatizados cobrindo os cenários A–G, todos passando.
- [x] Limitações do `pg-mem` documentadas, com os testes que precisarão ser
      repetidos contra Postgres real explicitados.
- [x] Nenhum limite de autorização desrespeitado.
