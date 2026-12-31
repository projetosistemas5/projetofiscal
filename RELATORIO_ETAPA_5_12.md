# RELATÓRIO — Etapa 5.12: Ajustes finais pós-auditoria da Etapa 5.11

> Ver também `docs/ETAPA_5_12_AJUSTES_POS_AUDITORIA.md` para a descrição
> técnica completa. Este relatório foca em resultados, testes e pendências.

## 1. Resumo técnico

Esta etapa aplicou exclusivamente as correções documentais, defensivas e de
cobertura de testes identificadas pela auditoria técnica independente da
Etapa 5.11 (veredito: **APROVADA COM RESSALVAS**). Nenhuma funcionalidade
fiscal nova foi implementada; nenhuma arquitetura ou contrato público foi
alterado sem necessidade demonstrada.

Achados da auditoria e o que foi feito a respeito:

| Achado da auditoria | Severidade | Ação nesta etapa |
|---|---|---|
| Documentação atribui ao fencing token garantia que pertence ao `ON CONFLICT` | MÉDIO | Corrigido em `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md`, `RELATORIO_ETAPA_5_11.md` e no comentário de `recuperacaoOrfas.ts` |
| Janela TOCTOU entre checagem de posse e operação protegida | MÉDIO | Documentada explicitamente como **não eliminada** (e não eliminável sem reverter a decisão da Etapa 5.8); contida pelo `ON CONFLICT` |
| Testes C e F não verificavam o desperdício de numeração que causam | MÉDIO | Corrigido — ambos agora verificam `numeracao_controle` explicitamente |
| Ausência de guard defensivo em `existente.rows[0]` no ramo de conflito | BAIXO | Corrigido — guard adicionado em `emissao.ts`, com erro interno claro |
| Nenhum teste cobria falha entre reserva de número e `INSERT` | BAIXO | Novo cenário M, determinístico, PostgreSQL real |
| Nomenclatura dos testes B e D sugeria concorrência real inexistente | BAIXO | Títulos corrigidos |
| Oportunidade: checar documento existente antes de numerar (achado 2) | INFORMATIVO | Não implementada — otimização fora do pedido desta etapa, numeração continua aceitando o gap documentado |
| `provider.autorizar()` sem try/catch | INFORMATIVO | Não alterado — comportamento preexistente desde a Etapa 5.5/5.6, fora do pedido explícito desta etapa (restrição 1: "não alterar o comportamento de autorização do provider, salvo se algum teste demonstrar um defeito") |
| Duplicidade histórica 5.8/5.9 | INFORMATIVO | Reafirmada como inconclusiva — nenhuma evidência nova |

## 2. Arquivos criados/modificados

| Arquivo | Mudança |
|---|---|
| `apps/fiscal-api/src/servicos/emissao.ts` | Guard defensivo no ramo de conflito de `criarEAutorizarDocumento` (lança erro interno claro em vez de permitir um `TypeError` bruto em um caminho teoricamente inatingível) |
| `apps/fiscal-api/src/servicos/recuperacaoOrfas.ts` | Comentário de `recuperarUmaSolicitacaoOrfa` corrigido — distingue explicitamente o papel do fencing token do papel do `ON CONFLICT` |
| `apps/fiscal-api/src/testeIntegracaoPg/fencingRecuperacaoOrfas.test.ts` | Cenários C e F passaram a verificar numeração explicitamente; novo cenário M (falha entre reserva de número e `INSERT`); títulos de B e D corrigidos; cabeçalho do arquivo atualizado |
| `docs/ETAPA_5_11_EXCLUSIVIDADE_RECUPERACAO.md` | Seções 2.2 e 4 corrigidas — papel real do fencing token vs. `ON CONFLICT`, janela TOCTOU explícita e não eliminada |
| `RELATORIO_ETAPA_5_11.md` | Nova seção 8, nota de atualização — nenhum conteúdo histórico reescrito |
| `docs/ETAPA_5_12_AJUSTES_POS_AUDITORIA.md` (novo) | Documentação técnica completa desta etapa |
| `RELATORIO_ETAPA_5_12.md` (novo) | Este relatório |

Nenhuma migration real foi criada ou alterada. Nenhuma política RLS/GRANT
foi tocada. Nenhuma credencial, certificado ou segredo foi introduzido.
Nenhum arquivo de `packages/database/src/postgresReal/` ou
`supabase/migrations` foi tocado. `M5`/`M6` (`fila.ts`) permanecem intactos.

## 3. Testes executados e resultados

- **Build limpo** dos 4 workspaces (`shared`, `database`, `fiscal-core`,
  `fiscal-api`) via `tsc`, sem erros.
- **`npm test` (pg-mem)**: **53/53** — nenhuma regressão.
- **`npm run test:postgres` (PostgreSQL real, `embedded-postgres`
  descartável)**: **51/51**, em **3 execuções completas e independentes**
  (nenhuma falha em nenhuma delas) — 39 testes preexistentes (Etapas
  5.7–5.10) + 12 testes de fencing (Etapa 5.11 + cenário M novo desta etapa).
  Na primeira rodada desta etapa, uma asserção nova do cenário C (que
  assumia incorretamente qual dos dois workers em disputa ficaria com o
  número mais recente) falhou e foi corrigida para não depender da ordem
  relativa de execução entre os dois workers — ver seção 3.1.
- `npm audit --omit=dev`: **0 vulnerabilidades**.
- `npm audit` (completo): **0 vulnerabilidades**.
- `git status`: confirmado que somente os arquivos listados na seção 2 foram
  tocados nesta etapa.

### 3.1 Nota sobre a correção durante a validação

A primeira versão da asserção de numeração do cenário C presumia que o
documento final sempre ficaria com o número **mais recente** reservado (o
do worker vencedor, assumido como o último a numerar). A execução real
mostrou o oposto nesta rodada: como o worker "antigo" fica bloqueado em um
portão determinístico até o worker vencedor completar seu ciclo inteiro, o
vencedor na verdade numerou **primeiro**, e o worker antigo só numerou (e
desperdiçou) depois de ser liberado do portão — exatamente antes de ser
detectado stale na segunda checagem. A asserção foi corrigida para verificar
apenas o que é de fato garantido: o documento final recebe exatamente um dos
dois números consumidos nesta disputa, nunca um terceiro, nunca os dois.
Isso não é um defeito do sistema sob auditoria — era uma suposição
incorreta na própria asserção do novo teste, corrigida antes da entrega.

### 3.2 Os 12 testes de `fencingRecuperacaoOrfas.test.ts` (A-M)

| Cenário | Resultado |
|---|---|
| A — dois workers reivindicam a mesma órfã simultaneamente (concorrência real) | ✔ exatamente 1 documento, provider chamado 1x |
| B — simulação de estado (cooldown parece expirado, época nunca diverge) | ✔ conclui normalmente |
| C — cooldown expira durante processamento, segundo worker reivindica (concorrência real via portão determinístico) | ✔ worker antigo aborta; **novo**: exatamente 2 números consumidos, documento final com um deles |
| D — manipulação sequencial simula crash; ON CONFLICT recupera o existente | ✔ 1 número desperdiçado, nunca reutilizado |
| E — worker já sabe que perdeu antes de qualquer trabalho | ✔ zero numeração consumida |
| F — recuperação pública de documento existente não vinculado | ✔ **novo**: 1 número desperdiçado e verificado, documento mantém seu número original |
| G — Situação 2 nunca tocada, mesmo sob disputa | ✔ |
| H — cenário simulado `timeout` tratado normalmente | ✔ |
| I — esgotamento de tentativas | ✔ |
| K — duas órfãs diferentes recuperadas simultaneamente | ✔ |
| L — falha de conexão durante reivindicação (ROLLBACK) | ✔ |
| **M (novo)** — interrupção entre reserva de número e `INSERT`, sem conflito | ✔ número desperdiçado nunca reutilizado; recuperação posterior cria exatamente 1 documento, chama o provider 1x |

## 4. Limitações remanescentes (inalteradas desde a Etapa 5.11, agora documentadas com mais precisão)

- A janela TOCTOU entre qualquer checagem de `confirmarPosse` e a operação
  protegida seguinte **não foi eliminada** — contida, de forma absoluta,
  pelo `UNIQUE(solicitacao_id) + ON CONFLICT DO NOTHING`, nunca pelo
  fencing token isoladamente. Ver `docs/ETAPA_5_12_AJUSTES_POS_AUDITORIA.md`
  seção 3.
- Situação 2 (documento vinculado, nunca autorizado) continua fora de
  escopo — depende do achado M4, não implementado.
- A duplicidade de solicitações da Etapa 5.8/5.9 permanece formalmente
  inconclusiva.
- `COOLDOWN_REIVINDICACAO_MS` continua hardcoded (achado BAIXO conhecido
  desde a Etapa 5.10, não corrigido).
- O guard defensivo adicionado em `emissao.ts` (seção 1.4 do documento
  técnico) não tem teste dedicado — reproduzir seu gatilho exigiria violar a
  própria garantia estrutural que ele protege; documentado como limitação em
  vez de simulado de forma enganosa.
- A oportunidade de evitar o desperdício de numeração também no caminho de
  recuperação de documento existente (checar antes de numerar) permanece uma
  melhoria possível, não implementada nesta etapa.

## 5. Confirmações

- **Nenhuma conexão real com Supabase, SEFAZ ou certificado real foi feita.**
- **Nenhuma migration real foi criada, alterada ou executada.**
- **Nenhuma política RLS/GRANT foi alterada.**
- **Nenhuma credencial ou segredo real foi utilizado.**
- **Nenhum commit ou push foi feito nesta rodada.**
- **Etapa 6 permanece bloqueada e não autorizada.**

## 6. Conclusão

As ressalvas da auditoria independente da Etapa 5.11 foram tratadas: a
documentação agora distingue corretamente o papel do fencing token (detecção
precoce/eficiência) do papel do `ON CONFLICT` (barreira estrutural final), a
janela TOCTOU está documentada como reconhecida e não eliminada, os testes
de numeração dos cenários C e F passaram a verificar explicitamente o que
antes só afirmavam, um novo teste determinístico cobre a interrupção entre
reserva de número e `INSERT`, um guard defensivo foi adicionado no ramo de
conflito, e a nomenclatura de dois testes foi corrigida para não sugerir
concorrência real onde há manipulação sequencial de estado. Nenhuma
regressão foi introduzida nos 51 testes PostgreSQL reais (3 execuções
independentes) nem nos 53 testes pg-mem.

Aguardando avaliação do usuário antes de qualquer próximo passo. A aprovação
final e a autorização para a Etapa 6 ou qualquer etapa posterior permanecem
exclusivamente do usuário.
