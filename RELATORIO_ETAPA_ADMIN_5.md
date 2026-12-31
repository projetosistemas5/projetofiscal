# Relatório — Etapa 5 do Painel Administrativo

## Monitoramento e Operação Fiscal

---

## 1. Resumo

Esta etapa implementou o módulo de **Monitoramento e Operação Fiscal** do painel administrativo: visualização do estado dos documentos fiscais, identificação de falhas e ocorrências, histórico de eventos e visualização de XML de demonstração. O painel **continua desconectado do backend real** (`apps/fiscal-api`, `packages/fiscal-core`, `packages/database`) — nenhum desses pacotes foi lido para fins de alteração, apenas consultados para garantir que o vocabulário usado aqui (status, cenários, campos) seja fiel ao que já existe implementado.

Nenhum commit/push foi realizado. Nenhuma conexão com Supabase, nenhuma migração, nenhuma alteração de RLS/policy/GRANT, nenhuma comunicação com SEFAZ.

---

## 2. Análise prévia — vocabulário real conferido

Antes de desenhar qualquer tipo ou tela, os seguintes arquivos foram lidos para confirmar a nomenclatura real do motor fiscal (nenhum nome foi inventado):

- `packages/database/src/simulacao/schema.ts` — confirma os 6 valores possíveis de `documentos_fiscais.status` (`pendente_retorno`, `autorizado`, `rejeitado`, `cancelado`, `erro_comunicacao`, `situacao_desconhecida`) e as colunas reais de `documentos_fiscais`, `solicitacoes_emissao`, `eventos_fiscais`, `protocolos_transmissao` e `fila_processamento`.
- `packages/fiscal-core/src/autorizacao/tipos.ts` — confirma `CENARIOS_SIMULADOS` (`autorizacao`, `rejeicao_781`, `rejeicao_ficticia_9999`, `timeout`, `indisponivel`, `resposta_invalida`) e o formato de `ResultadoAutorizacao`.
- `packages/fiscal-core/src/autorizacao/MockFiscalAuthorizationProvider.ts` — confirma o comportamento simulado de cada cenário e o formato do protocolo fictício (`SIMULADO-{timestamp}-{id}`).
- `apps/fiscal-api/src/servicos/emissao.ts`, `fila.ts`, `statusErroComunicacao.ts` — confirmam que `pendente_retorno` é a única situação transitória, a regra de escalonamento `erro_comunicacao` → `situacao_desconhecida` (via `transmissaoPotencialmenteRealizada`), e o código de rejeição `XSD` para falhas de validação antes do envio.
- `tests/fixtures/xml-exemplos/nfce-exemplo.xml` e `nfce-exemplo-assinado.xml` — reaproveitados integralmente como os únicos XMLs de demonstração (nenhum XML novo foi gerado).

Essa análise moldou diretamente as decisões abaixo — em especial, o cuidado para nunca apresentar `situacao_desconhecida` como "falhou" ou "pode reemitir com segurança", e para nunca inventar um tipo de evento fiscal além de `cancelamento` (o único permitido hoje pelo CHECK de `eventos_fiscais.tipo_evento`).

---

## 3. Funcionalidades implementadas

### 3.1 Monitoramento de emissões (`/emissoes`, antes placeholder)
Dashboard operacional com: total de documentos, autorizados, rejeitados, pendentes, com falha de comunicação, situações que exigem verificação (cartões separados — uma falha de comunicação NÃO é tratada como sinônimo de "situação desconhecida"), taxa de autorização, gráfico de volume por período e distribuição por situação. Filtros por período, empresa, estabelecimento, sistema comercial, ambiente e situação.

### 3.2 Documentos fiscais (`/documentos` e `/documentos/[id]`)
Listagem com número/série/modelo, empresa, estabelecimento, sistema comercial de origem, ambiente, data/hora da solicitação, situação e chave de acesso (truncada), com busca por número ou chave, os mesmos filtros do item anterior, ordenação por data (mais recentes primeiro) e paginação. Linhas com falha de comunicação ou situação desconhecida recebem um destaque visual discreto para facilitar a identificação.

A tela de detalhe traz: Identificação, Situação (com descrição legível), **Histórico de processamento** (linha do tempo reconstruída — ver seção 5), Informações técnicas (identificador de solicitação, idempotência, tentativas, protocolo, código/origem de rejeição, cenário simulado, mensagem de retorno — nunca certificados, tokens ou segredos) e Visualização de XML.

### 3.3 Falhas e ocorrências (`/rejeicoes`, antes placeholder)
Mostra **apenas** documentos com `erro_comunicacao` ou `situacao_desconhecida` — uma rejeição fiscal (`rejeitado`) é um desfecho normal do fluxo e deliberadamente não aparece aqui. Alerta fixo no topo lembrando que "situação desconhecida" não é sinônimo de falha confirmada nem de que é seguro reemitir sem antes consultar a situação real. Nenhuma ação de reenvio/reemissão/mudança de status é oferecida — tela somente informativa.

### 3.4 Eventos e histórico (`/cancelamentos`, antes placeholder)
Lista cronológica e filtrável cruzando todos os documentos: marcos reconstruídos (recebimento, desfecho) e eventos reais de cancelamento (`eventos_fiscais`), cada linha identificada como "reconstruído" ou "registrado" para nunca confundir os dois. Decisão de reaproveitar o item de menu "Cancelamentos" em vez de "Logs e eventos" (seção Sistema) — ver seção 6.

### 3.5 Visualização de XML (dentro do detalhe do documento)
Abas para XML de entrada, XML gerado, XML assinado e XML de retorno. Gerado/assinado reaproveitam os dois fixtures reais do projeto (mesmo conteúdo para todos os documentos, deixado explícito na tela). Entrada e retorno são marcados como "não aplicável"/"não implementado no simulador", já que o motor real usa payload JSON na entrada e nunca produz um XML de retorno bruto.

### 3.6 Dashboard geral (`/dashboard`, Etapa 1 — refatorado)
Deixou de usar o mock estático (`lib/mocks/dashboard.ts`) e passou a calcular `DashboardResumo` a partir dos mesmos dados de documentos fiscais desta etapa, usando a mesma função de cálculo do item 3.1 (ver seção 5). Também corrigido: `totalEmpresas`/`totalEstabelecimentos` agora vêm de `listarEmpresas()`/`listarEstabelecimentos()` reais (Etapa 2), não mais de números fixos (`3`/`5`) que já estavam fora de sincronia.

---

## 4. Arquivos criados/modificados

**Novo domínio `apps/admin/src/lib/documentosFiscais/`:**
- `types.ts` — `DocumentoFiscal`, `TentativaTransmissao`, `EventoFiscal`, `CenarioSimulado` (espelha `packages/fiscal-core`), `OrigemRejeicao`.
- `xmlFixtures.ts` — os dois XMLs reais inlinados como string.
- `seed.ts` — 8 documentos "de vitrine" (um por situação relevante, incluindo rejeição XSD) + 34 documentos gerados deterministicamente (sem `Math.random()`/`Date.now()`, seguro para hidratação) + tentativas e evento de cancelamento.
- `documentosFiscaisService.ts` — funções **somente leitura** (sem `localStorage` — ver seção 6).
- `apresentacao.ts` — labels, `descreverSituacao`, `ehOcorrencia`.
- `calculos.ts` — `filtrarDocumentos`, `calcularIndicadoresOperacionais`, `construirDashboardResumo`, `construirLinhaDoTempo`, `construirEventosOperacionais`.

**Novos componentes `apps/admin/src/components/documentosFiscais/`:**
`FiltrosOperacionaisBar.tsx`, `DocumentosFiscaisTable.tsx`, `LinhaDoTempoDocumento.tsx`, `InformacoesTecnicasPanel.tsx`, `XmlViewerPanel.tsx`, `FalhasOcorrenciasTable.tsx`, `EventosOperacionaisTable.tsx`.

**Páginas novas/reescritas:** `app/emissoes/page.tsx`, `app/documentos/page.tsx` (reescrita), `app/documentos/[id]/page.tsx` (nova), `app/rejeicoes/page.tsx`, `app/cancelamentos/page.tsx`.

**Modificados:** `app/dashboard/page.tsx` (refatorado para client component), `lib/navegacao.ts` (4 itens passam a `implementado: true`).

Nenhum arquivo de `apps/fiscal-api`, `packages/fiscal-core`, `packages/database` foi alterado.

---

## 5. Decisões arquiteturais

**Uma única fonte de cálculo dos indicadores.** `calcularIndicadoresOperacionais` e `construirDashboardResumo`, em `calculos.ts`, são a única função que computa contagens, taxa de autorização, distribuição por status e série temporal. Tanto o novo Dashboard operacional quanto o Dashboard geral (Etapa 1) chamam essa mesma função sobre o mesmo dataset — eliminando o mock estático antigo e a duplicação de regra que a seção 10 do pedido alertava para evitar.

**Monitoramento é somente leitura, sem persistência local.** Ao contrário dos domínios de cadastro (Empresas, Estabelecimentos, Sistemas Comerciais — Etapas 2-4), que têm formulários e por isso persistem em `localStorage`, este módulo não tem nenhuma tela de criação/edição: documentos fiscais, na versão real, virão de consultas ao backend. Persistir um array mutável em `localStorage` para dados que o administrador nunca edita seria a arquitetura errada e criaria uma terceira fonte de verdade desnecessária. `seed.ts` é um array estático em memória; os "serviços" são funções puras de leitura/filtro.

**Linha do tempo e eventos são reconstruídos, não inventados.** O schema real só persiste `eventos_fiscais.tipo_evento = 'cancelamento'`. Por isso, `construirLinhaDoTempo` e `construirEventosOperacionais` derivam os demais marcos (recebimento, validação, XML gerado, assinatura, tentativas, desfecho) a partir dos próprios campos do documento — nunca de uma tabela de eventos genérica que não existe. Cada passo reconstruído é marcado como tal na interface (`origem: "reconstruido"` vs. `"evento_real"`), para nunca ser confundido com um registro real do banco nem com um log técnico interno.

**"Falha" e "situação desconhecida" são categorias distintas de "rejeição".** `ehOcorrencia()` só considera `erro_comunicacao` e `situacao_desconhecida` como ocorrências que pedem atenção operacional — uma rejeição fiscal é um desfecho normal e esperado do fluxo, não uma falha. A tela de Falhas e Ocorrências reforça visualmente essa distinção e nunca sugere que uma situação desconhecida é segura para reenvio automático.

**Divergência documentada, não resolvida:** o schema real restringe `documentos_fiscais.ambiente` apenas a `'simulacao'` (CHECK). Para manter a experiência do painel coerente com as Etapas 2-3 (que usam `'homologacao' | 'producao'` em Estabelecimento, Sistema Comercial e Credencial), os documentos de demonstração usam essa mesma convenção administrativa em vez do valor literal do banco. A reconciliação fica para quando a integração real existir — registrado em comentário no topo de `documentosFiscais/types.ts`.

**Reaproveitamento de itens de menu existentes.** Em vez de criar 4 itens de navegação novos, as 4 telas desta etapa ocupam os placeholders já existentes em "Operação fiscal" (`Documentos fiscais`, `Emissões`, `Rejeições e erros`, `Cancelamentos`). A escolha de "Cancelamentos" para "Eventos e Histórico" (em vez de "Logs e eventos", na seção Sistema) foi deliberada: a própria Etapa 5 pede para nunca confundir eventos fiscais com logs técnicos internos, e "Logs e eventos" é reservado para esse outro propósito futuro. O nome "Cancelamentos" não descreve perfeitamente o conteúdo (que vai além de cancelamentos); uma renomeação desses rótulos de menu é uma melhoria recomendada, não aplicada aqui sem autorização (mesmo critério já usado na Etapa 3 para a tipografia).

---

## 6. Origem dos dados demonstrativos

42 documentos fictícios no total: 8 "de vitrine" (um por situação relevante — autorizado, rejeitado por código 781, rejeitado fictício 9999, rejeitado por XSD antes da assinatura, pendente, erro de comunicação, situação desconhecida, cancelado) e 34 gerados por uma função determinística (semente fixa, sem `Math.random()`), distribuídos entre 1 e 20 de dezembro de 2025.

Todos os documentos usam apenas combinações estabelecimento+sistema comercial **já autorizadas** na Etapa 4 (`estab-demo-1↔sistema-demo-1`, `estab-demo-2↔sistema-demo-1`, `estab-demo-3↔sistema-demo-2`). Consequência natural, não um caso especial: `sistema-demo-3` (sem nenhum estabelecimento autorizado) e `estab-demo-4` (inativo, sem nenhuma autorização cadastrada) não têm nenhum documento.

Numeração do `estab-demo-1` segue a série real cadastrada na Etapa 3 (`serie-demo-1`, próximo número 1042) — os documentos de demonstração usam números anteriores a esse (1030-1038), para não contradizer esse cadastro.

---

## 7. Validações realizadas

- `npm run build -w @motor-fiscal/admin`: build e checagem de TypeScript concluídos sem erros, nas duas rodadas (antes e depois de um ajuste de simplificação).
- Servidor de desenvolvimento iniciado; todas as rotas novas e modificadas (`/dashboard`, `/emissoes`, `/documentos`, `/documentos/[id]` com múltiplos IDs — de vitrine, gerados e inexistente —, `/rejeicoes`, `/cancelamentos`) retornaram HTTP 200, sem erros no log do servidor.
- Rotas das Etapas 2-4 (`/empresas`, `/estabelecimentos`, `/sistemas-integrados`) testadas novamente e continuam funcionando.
- `git status` confirmado: todas as alterações restritas a `apps/admin/` (mais os relatórios de etapas anteriores, já presentes antes desta etapa).
- Servidor de desenvolvimento encerrado ao final (processo identificado via `netstat`/PID, finalizado explicitamente).

**Limitação honesta:** não há, neste ambiente, uma ferramenta de automação de navegador (Playwright ou similar) já instalada no projeto, e instalar uma não foi autorizado. A validação do comportamento *dentro* do navegador (hooks `useEffect`, cliques, filtros interativos) foi feita por revisão manual do código e por inspeção do HTML/log retornado pelo servidor, não por um teste de navegador real. Caso o usuário tenha o painel aberto no navegador, uma verificação visual rápida das telas novas é recomendada.

---

## 8. Limitações conhecidas

- Dashboard geral e operacional calculam tudo em memória, sobre um array fixo de 42 documentos — adequado para demonstração, não para volume real (ver seção 9).
- "XML de entrada" e "XML de retorno" não têm conteúdo real (marcados como não aplicável/não implementado), por não existir equivalente no motor fiscal atual.
- O rótulo de menu "Cancelamentos" não descreve com precisão o conteúdo de "Eventos e Histórico" (ver seção 5).
- Os filtros das telas novas não ficam refletidos na URL (diferente do padrão `?aba=` usado nas Etapas 2-3) — escolha deliberada para simplificar, já que aqui não há abas, só filtros; pode ser revisitado se for útil compartilhar um link filtrado.

---

## 9. Avaliação crítica — volume e tempo real (pedido explícito da seção 16)

**O modelo atual NÃO está preparado para alto volume de documentos nem para acompanhamento em tempo real, e isso é proposital nesta etapa — não é um defeito a esconder.** Hoje, todas as telas carregam o array completo de documentos para a memória do navegador e filtram/paginam ali mesmo (client-side). Isso é adequado para uma dezena de milhares de registros fictícios de demonstração, mas não escala para produção: filtragem e paginação de verdade, em alto volume, precisam acontecer no servidor (consultas com `WHERE`/`LIMIT`/índices no banco), não em um array JavaScript no cliente.

A boa notícia é que a separação já construída (serviço de leitura → funções puras de cálculo/filtro → componentes de apresentação) é exatamente o que torna essa troca futura barata: `documentosFiscaisService.ts` é hoje a única porta de entrada dos dados; quando a API real existir, só essas funções mudam de implementação (passam a chamar `apps/fiscal-api` com os mesmos filtros já modelados em `FiltrosOperacionais`), e nenhum componente de tela precisa ser reescrito. Da mesma forma, nada aqui impede evoluir para atualização em tempo real (polling periódico ou um canal de eventos) substituindo apenas a forma como `listarDocumentosFiscais()` é alimentado — a interface (retornar um array de `DocumentoFiscal`) não muda.

**Recomendação para quando a integração real existir:** mover `filtrarDocumentos` (ou seu equivalente) para o backend, paginar via API em vez de fatiar um array já carregado, e considerar um mecanismo de atualização incremental (ex.: polling do dashboard a cada N segundos, ou um endpoint de "novidades desde X") em vez de recarregar tudo. Nenhuma dessas mudanças exige reescrever a interface construída nesta etapa — só a camada de serviço.

---

## 10. Melhorias recomendadas (não implementadas sem autorização)

1. Renomear os itens de menu "Cancelamentos" → algo como "Eventos fiscais" e "Rejeições e erros" → "Falhas e ocorrências", para refletir com precisão o conteúdo real de cada tela.
2. Levar os filtros para a URL (query string), permitindo compartilhar um link já filtrado — como já é feito com `?aba=` nas Etapas 2-3.
3. Quando a configuração fiscal de um estabelecimento (Etapa 3) estiver incompleta, considerar impedir/alertar sobre emissões — hoje essa regra não existe nem no painel nem no motor fiscal real, e os dados de demonstração desta etapa não tentam simulá-la.
4. Migrar filtragem/paginação para o servidor assim que a API real existir (ver seção 9).

---

**Nenhum commit ou push foi realizado nesta execução.** Aguardando autorização para prosseguir.
