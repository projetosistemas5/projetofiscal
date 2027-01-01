# Etapa 6 — API de integração `/v1`

Este documento descreve a API REST versionada `/v1`, que permite a **sistemas
comerciais autorizados** (o software de PDV/ERP de cada estabelecimento)
usar o Motor Fiscal para emitir, consultar e cancelar NFC-e simuladas.

Tudo aqui continua em **ambiente de simulação local** (ver `src/ambiente.ts`,
`AMBIENTE_PERMITIDO`): nenhuma chamada sai da máquina local, nenhuma
comunicação com a SEFAZ, nenhum certificado A1 real, nenhum CSC real. A API
`/v1` é uma **camada fina** sobre a lógica fiscal já existente e já auditada
nas Etapas 5.x (`servicos/emissao.ts`, `consulta.ts`, `cancelamento.ts`,
`fila.ts`) — ela nunca duplica idempotência, numeração atômica, assinatura,
validação XSD ou o provider simulado; só adiciona autenticação, autorização
e padronização HTTP em torno deles.

## 1. Autenticação — API Key

Toda rota `/v1/*` exige o cabeçalho:

```
Authorization: Bearer <API Key>
```

- A API Key é gerada com CSPRNG (`node:crypto randomBytes`, 256 bits de
  entropia) — `src/seguranca/apiKeys.ts`, `gerarApiKey()`.
- Só o **hash SHA-256** da chave é armazenado (coluna `api_keys.chave_hash`,
  `UNIQUE`). A chave completa só é devolvida **uma única vez**, no momento da
  criação (`criarApiKey`) — nenhuma rotina posterior a recupera.
- Um sistema comercial pode ter múltiplas chaves (identificadas por
  `descricao`), cada uma revogável individualmente (`revogarApiKey`, marca
  `revogada_em`). Datas de criação, revogação e último uso são registradas
  (`criado_em`, `revogada_em`, `ultimo_uso_em`).
- A autenticação (`autenticarApiKey`) verifica, nesta ordem: a chave existe
  pelo hash → não está revogada → o sistema comercial está ativo (`situacao
  = 'ativo'`). Qualquer uma dessas falhas devolve **401**.
- **A identidade do sistema comercial vem exclusivamente da API Key
  autenticada.** Um campo `sistemaComercialId` enviado no corpo de uma
  requisição (ex.: `POST /v1/emissoes`) é **sempre ignorado/sobrescrito** —
  nunca determina quem está fazendo a chamada (`http/rotasV1.ts`).

Motivos de falha de autenticação (todos → HTTP 401):

| Motivo | Situação |
|---|---|
| `cabecalho_ausente` | Sem cabeçalho `Authorization` |
| `formato_invalido` | Cabeçalho presente, mas não é `Bearer <token>` |
| `chave_nao_encontrada` | Nenhuma API Key com esse hash |
| `chave_revogada` | A chave existe, mas foi revogada |
| `sistema_inativo` | A chave é válida, mas o sistema comercial está inativo |

## 2. Autorização — duas pernas (Eixo A + Eixo B)

Toda operação sobre um estabelecimento passa por **dois eixos independentes,
combinados por E (AND)** — implementados em `autorizacao/avaliacao.ts`,
porta fiel do motor já aprovado em
`apps/admin/src/lib/permissoes/avaliacao.ts` (nenhuma regra nova foi
inventada aqui):

- **Eixo A — política do próprio estabelecimento** (`avaliarPoliticaDoEstabelecimento`):
  não depende de quem pede. Estabelecimento independente → sempre permitido.
  Estabelecimento em grupo: grupo arquivado → **nunca** permite nada; exceção
  individual do estabelecimento prevalece sobre o padrão do grupo (nos dois
  sentidos); ausência de padrão configurado → bloqueado por segurança (nunca
  libera por omissão).
- **Eixo B — autorização do sistema comercial solicitante** (`avaliarAutorizacaoSistemaComercial`):
  o sistema precisa existir, estar ativo, ter a operação concedida em
  `sistemas_comerciais.permissoes` **e** ter uma autorização individual ativa
  para aquele estabelecimento específico (tabela `autorizacoes_estabelecimento`).
  Uma permissão de grupo nunca concede acesso sozinha — sempre precisa do
  Eixo B também.

O combinador final (`avaliarPermissaoOperacionalSistemaComercial`) nunca
confia em dado vindo do chamador além dos ids — toda checagem busca o estado
atual no banco.

### Mapeamento para HTTP (404 vs. 403)

A tradução do resultado da avaliação para HTTP está isolada em
`autorizacao/decisaoHttp.ts` (`autorizarOperacaoHttp`):

- **404** quando o sistema comercial não tem **nenhum vínculo** de
  autorização com o estabelecimento (`autorizacoes_estabelecimento` sem
  linha `autorizado`) — isso cobre tanto "o sistema nunca foi autorizado
  para esse estabelecimento" quanto "o estabelecimento nem existe": como
  nenhuma linha de `autorizacoes_estabelecimento` pode referenciar um id
  inexistente (chave estrangeira), os dois casos produzem exatamente a
  mesma resposta — **nunca revelando a um sistema sem relação alguma com o
  recurso se ele existe ou não** (seção 8 do pedido da Etapa 6).
- **403** quando existe vínculo, mas a operação específica está bloqueada
  (sistema sem a operação concedida em `permissoes`, grupo arquivado,
  exceção/padrão do grupo bloqueando).

### Autorização individual sistema comercial ↔ estabelecimento

Tabela `autorizacoes_estabelecimento` (migration `0008`,
`autorizacao/autorizacoesEstabelecimento.ts`):

- Um sistema comercial pode ser autorizado para vários estabelecimentos e
  vice-versa; `UNIQUE (sistema_comercial_id, estabelecimento_id)` impede
  duplicatas; `situacao` (`autorizado`/`revogado`) e datas
  (`autorizado_em`/`revogado_em`) são registradas.
- `concederAutorizacao` **valida a titularidade do sistema comercial antes
  de conceder**: um sistema com `titular_id` ainda nulo (titularidade não
  resolvida) nunca pode receber uma nova autorização
  (`SistemaComercialTitularidadeNaoResolvidaError`).
- **Não existe nenhum endpoint HTTP** para conceder/revogar essa
  autorização — gestão é sempre administrativa (painel ou mecanismo
  interno). É essa ausência estrutural, e não uma checagem em tempo de
  execução, que impede "um sistema comercial conceder autorização a si
  próprio": nenhum caminho de requisição autenticada por API Key chega a
  essas funções.

**Autenticação de usuário administrativo não foi implementada nesta etapa**
(fora de escopo — ver seção 4 do pedido da Etapa 6) — é inteiramente
separada da autenticação por API Key descrita aqui.

## 3. Endpoints

Todos devolvem JSON com o envelope padrão já usado pelas rotas de
`/simulacao/*` (`{ "ambiente": "simulacao", ...corpo }`).

| Método | Rota | Operação protegida | Descrição |
|---|---|---|---|
| GET | `/v1/estabelecimentos` | `consultar_estabelecimentos_autorizados` | Lista os estabelecimentos acessíveis ao sistema comercial autenticado |
| GET | `/v1/estabelecimentos/:id/configuracao` | `consultar_configuracoes_fiscais` | Consulta a configuração fiscal de um estabelecimento |
| POST | `/v1/emissoes` | `emitir_nfce` | Solicita a emissão de uma NFC-e simulada |
| GET | `/v1/emissoes/:solicitacaoId` | `consultar_situacao_emissao` | Consulta a situação de uma solicitação de emissão |
| GET | `/v1/documentos/:chaveAcesso` | `consultar_documentos_fiscais` | Consulta a situação de um documento fiscal |
| GET | `/v1/documentos/:chaveAcesso/xml` | `consultar_xml` | Obtém o XML assinado de um documento autorizado |
| POST | `/v1/documentos/:chaveAcesso/cancelamento` | `solicitar_cancelamento` | Solicita o cancelamento de um documento autorizado |

Nenhum endpoint além destes 7 foi criado.

### `GET /v1/estabelecimentos`

Lista só os estabelecimentos onde o sistema comercial tem autorização ativa
**e** a operação `consultar_estabelecimentos_autorizados` permitida pela
política do próprio estabelecimento — mesma avaliação de duas pernas usada
em qualquer outra operação.

```json
200 OK
{
  "ambiente": "simulacao",
  "estabelecimentos": [
    { "id": "…uuid…", "razaoSocial": "COMERCIO EXEMPLO LTDA", "cnpj": "11111111000191", "uf": "MG" }
  ]
}
```

### `GET /v1/estabelecimentos/:id/configuracao`

```json
200 OK
{
  "ambiente": "simulacao",
  "configuracao": {
    "estabelecimentoId": "…uuid…",
    "versaoQrcode": "2.00",
    "ambienteAtivo": "homologacao",
    "seriePadrao": 1
  }
}
```

`404` se o sistema não tem vínculo com o estabelecimento; `404` também se o
estabelecimento existe e está autorizado, mas ainda não tem configuração
fiscal cadastrada; `403` se o vínculo existe mas a operação está bloqueada.

### `POST /v1/emissoes`

**Opção A** (conforme decidido na seção 7 do pedido): o sistema comercial
envia os dados fiscais necessários (emitente, itens com NCM/CFOP/CST/
alíquota etc.) — reaproveita integralmente o contrato já existente
(`SolicitacaoEmissaoSchema`, `packages/shared/src/dadosFicticios.ts`). O
Motor Fiscal continua responsável por toda a validação, montagem de XML,
assinatura, validação XSD e comunicação com o provider. **Resolução
tributária automática (catálogo de produtos/regras) não foi implementada.**

Requisição:

```json
POST /v1/emissoes
Authorization: Bearer mf_v1_...

{
  "estabelecimentoId": "…uuid do estabelecimento…",
  "serieId": "…uuid da série…",
  "identificadorIdempotencia": "pedido-pdv-00042",
  "emitente": {
    "cnpj": "11111111000191",
    "xNome": "EMPRESA FICTICIA DE TESTES LTDA",
    "ie": "0011111110011",
    "crt": "3",
    "endereco": { "xLgr": "RUA DE TESTE", "nro": "100", "xBairro": "CENTRO",
                  "cMun": "3106200", "xMun": "BELO HORIZONTE", "uf": "MG", "cep": "30130000" }
  },
  "itens": [
    { "cProd": "0001", "xProd": "PRODUTO DE TESTE", "NCM": "61091000", "CFOP": "5102",
      "uCom": "UN", "qCom": 2, "vUnCom": 10.5, "vProd": 21.0, "origem": "0", "cst": "00", "pIcms": 18 }
  ]
}
```

Um eventual campo `sistemaComercialId` enviado aqui é **sempre ignorado** —
a identidade vem da API Key.

Resposta (processamento concluído nesta chamada):

```json
201 Created
{
  "ambiente": "simulacao",
  "solicitacaoId": "…uuid…",
  "documentoId": "…uuid…",
  "chaveAcesso": "…44 dígitos…",
  "status": "autorizado",
  "protocolo": "…",
  "reutilizadoPorIdempotencia": false
}
```

Códigos de status HTTP desta rota:

- **202 Accepted** — `status: "processando"` (ainda sem documento resolvido;
  use `GET /v1/emissoes/:solicitacaoId` depois).
- **200 OK** — a mesma solicitação já existia (`reutilizadoPorIdempotencia:
  true`) — nada novo foi criado, o resultado já existente é devolvido.
- **201 Created** — um resultado novo foi produzido nesta chamada
  (`autorizado`, `rejeitado`, `erro_comunicacao` ou `situacao_desconhecida`
  — nunca afirma autorização sem confirmação do provider).
- **400** — payload inválido (`ZodError`) ou `estabelecimentoId` ausente/
  mal formado.
- **404** / **403** — autorização (ver seção 2).
- **409** — reuso indevido da mesma chave de idempotência com payload
  fiscal diferente (`ConflitoIdempotenciaError`).

**Idempotência**: a chave é `(sistemaComercialId autenticado, estabelecimentoId,
identificadorIdempotencia)` — exatamente o mecanismo já existente e já
testado nas Etapas 5.8–5.11 (`UNIQUE` + `ON CONFLICT DO NOTHING`, numeração
atômica, fencing token de recuperação de órfãs). Reenviar a mesma chave com
o mesmo conteúdo fiscal sempre devolve o mesmo documento, nunca duplica.
Reenviar a mesma chave com conteúdo fiscal diferente é um erro (409) — reuso
indevido de idempotência.

### `GET /v1/emissoes/:solicitacaoId`

```json
200 OK
{ "ambiente": "simulacao", "solicitacaoId": "…", "documentoId": "…", "chaveAcesso": "…",
  "status": "autorizado", "protocolo": "…", "codigoRejeicao": null, "motivoRejeicao": null }
```

`404` se a solicitação não existe **ou** pertence a outro sistema comercial
— as duas situações devolvem exatamente a mesma resposta, para nunca revelar
a um sistema a existência de uma solicitação de outro.

### `GET /v1/documentos/:chaveAcesso`

```json
200 OK
{ "ambiente": "simulacao", "encontrado": true, "chaveAcesso": "…", "status": "autorizado", "protocolo": "…" }
```

### `GET /v1/documentos/:chaveAcesso/xml`

```json
200 OK
{ "ambiente": "simulacao", "chaveAcesso": "…", "status": "autorizado", "xml": "<NFe>...</NFe>" }
```

`409 Conflict` se o documento existe mas **ainda não está autorizado**
(`rejeitado`, `erro_comunicacao`, `situacao_desconhecida`, `pendente_retorno`)
— tratado como conflito de estado sobre um recurso existente, nunca 404
(o documento existe) nem 422.

### `POST /v1/documentos/:chaveAcesso/cancelamento`

```json
POST /v1/documentos/:chaveAcesso/cancelamento
{ "justificativa": "Erro de digitação no valor do item, motivo com 15+ caracteres." }
```

```json
200 OK
{ "ambiente": "simulacao", "encontrado": true, "status": "cancelado", "protocoloCancelamento": "…" }
```

`409` se o documento não está em `autorizado` (único status cancelável —
`DocumentoNaoAutorizadoError`, mesma regra já existente em
`servicos/cancelamento.ts`, não alterada).

## 4. Segurança

- Autenticação obrigatória em toda rota `/v1/*`.
- Validação de parâmetros: todo `:id` de path é validado contra um formato
  UUID antes de tocar o banco (evita erros de tipo do driver virando 500);
  o corpo de `POST /v1/emissoes` continua validado pelo mesmo
  `SolicitacaoEmissaoSchema` (Zod) já existente.
- Proteção cross-sistema-comercial: `GET /v1/emissoes/:id` nunca revela uma
  solicitação de outro sistema (404 idêntico ao de "não existe").
- Proteção cross-titularidade: qualquer tentativa de acessar um
  estabelecimento sem autorização individual recebe 404 (nunca confirma a
  existência do recurso para quem não tem relação com ele).
- Nenhum log ou resposta de erro expõe API Keys, hashes, senhas ou stack
  traces ao consumidor (`console.error` só no servidor; a resposta ao
  cliente é sempre uma mensagem curta).
- Limite básico de tamanho de payload: 256 KiB por requisição
  (`http/rotasV1.ts`, `LIMITE_BODY_BYTES`) — acima disso, 400 antes mesmo
  do parse JSON.
- Limitação básica de requisições (rate limiting): janela fixa em memória
  de processo, 60 requisições/minuto por IP e 120/minuto por sistema
  comercial autenticado (`dentroDoLimite`) — acima disso, **429**.

### Limitações de segurança conhecidas, pendentes antes de disponibilização pública

- **Rate limiting em memória de processo**: reinicia ao reiniciar o
  processo e não é compartilhado entre múltiplas instâncias. Precisaria de
  um armazenamento compartilhado (ex.: Redis) antes de rodar com mais de
  uma instância.
- **HMAC de payload e webhooks** foram explicitamente deixados de fora
  desta etapa (seção 9 do pedido).
- **Autenticação de usuário administrativo** não existe ainda — a gestão de
  autorizações/permissões continua um mecanismo interno (scripts/painel),
  nunca exposta por `/v1`.
- **Duplicação deliberada do catálogo de operações** entre
  `packages/shared/src/operacoesProtegidas.ts` e
  `apps/admin/src/lib/permissoes/operacoes.ts` — documentada em ambos os
  arquivos; precisa ser eliminada quando o painel administrativo ganhar um
  backend real e puder importar o pacote compartilhado.

## 5. Como rodar e testar localmente

```bash
npm run build -w @motor-fiscal/fiscal-api
npm run test -w @motor-fiscal/fiscal-api   # build + node --test "dist/test/**/*.test.js"
```

Os testes de `/v1` estão em `src/test/v1.test.ts`, usando a mesma convenção
de `src/test/http.test.ts` (servidor real `node:http` em porta efêmera
local, `fetch` nativo). O helper `src/testSupport/apoioV1.ts` monta um
contexto totalmente autorizado (`montarContextoV1`) sobre o mesmo seed
fictício já usado pelos demais testes (`seedFicticio.ts`), e builders para
os cenários alternativos (chave revogada, sistema inativo, grupo ativo/
arquivado, exceção individual, segundo estabelecimento não autorizado).

Para subir o servidor manualmente e testar com `curl`/Postman, seria
necessário um script de seed equivalente ao de teste (não criado nesta
etapa como processo de linha de comando separado — `index.ts` sobe o
servidor, mas o banco de simulação em memória começa vazio a cada
execução; os testes automatizados já cobrem o ciclo completo).
