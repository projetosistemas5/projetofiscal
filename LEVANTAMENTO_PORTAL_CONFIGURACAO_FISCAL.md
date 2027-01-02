# Levantamento Técnico — Portal de Configuração Fiscal por Link Seguro

Documento de planejamento. **Nenhuma linha de código, migration ou configuração foi
criada ou alterada para produzir este documento** — só leitura do código já
existente. Nenhuma aprovação aqui é definitiva; cada decisão que precisa da sua
confirmação está marcada explicitamente na seção 9.

Este levantamento reaproveita, sem reabrir, decisões já tomadas em
`LEVANTAMENTO_TECNICO.md` (seção 8.1 e 8.1.1): a estratégia de criptografia em
envelope (DEK por certificado + KEK única do backend) e o procedimento de backup
da KEK já estão aprovados — o portal é construído **em cima** dessa base, não a
substitui.

---

## 0. O que já existe hoje (base real, não suposta)

Antes de propor qualquer coisa nova, isto é o que o código já tem, confirmado por
leitura direta (não por memória de conversas anteriores):

| Item | Estado real |
|---|---|
| `certificados` (migration 0001) | Existe: `estabelecimento_id`, `pfx_criptografado_path`, `validade_inicio/fim`. **Não tem** `ambiente`, **não tem** situação (ativo/revogado/substituído), **não tem** campo de senha (nem cifrada), **não tem** fingerprint/identificador do certificado. |
| `csc_historico` (migration 0001) | Já é escopado por `ambiente` (homologação/produção) e já tem `status` (ativo/revogado) — modelo mais maduro que `certificados` hoje. |
| `configuracoes_fiscais` (migration 0001) | Uma linha por estabelecimento (`PRIMARY KEY (estabelecimento_id)`), com `ambiente_ativo` indicando qual ambiente está "ligado" — não há, hoje, necessidade de duas linhas por ambiente: `numeracao_controle` já é `(serie_id, ambiente)`, isto é, **a separação de numeração entre homologação e produção já existe e está correta** (mesma série, contadores independentes — é assim que a própria SEFAZ trata). Nenhuma mudança necessária aqui. |
| `packages/fiscal-core/src/signing/certificado.ts` | `extrairChaveECertificadoDePfx(caminhoPfx, senha)` lê de um **caminho de arquivo em disco** (`node-forge`). Hoje só é usado com um PFX fictício fixo de teste (`tests/fixtures/certificado-teste`), nunca por estabelecimento. Para uso real, precisa de uma variante que aceite um **Buffer em memória** (`node-forge` já suporta isso — `forge.asn1.fromDer` não exige leitura de disco, é só como a função atual está escrita). |
| `apps/fiscal-api/src/servicos/emissao.ts` | Usa um PFX/senha **fictícios e fixos** (`PFX_CAMINHO`/`PFX_SENHA`, linhas 37-38) para **toda** emissão simulada, independente do estabelecimento. Para o motor buscar o certificado real de cada estabelecimento, esta função precisará de um novo serviço de "obter credencial ativa do estabelecimento" — tratado na seção 8 (etapas), não implementado agora. |
| `apps/admin` (certificados/CSC/configurações fiscais) | Telas existem, mas rodam 100% sobre `localStorage` (`certificadoService.ts`, `cscService.ts`) — nenhuma tem backend real hoje. Mesmo padrão que `sistemasComerciais` tinha antes da Etapa 6. |
| API `/v1` (Etapa 6) | 7 endpoints, autenticação por API Key, motor de permissões de duas pernas (`autorizarOperacaoHttp`), catálogo de operações em `packages/shared/src/operacoesProtegidas.ts`. Tudo isso é **reaproveitável diretamente** pelo portal — não precisa ser recriado. |
| Criptografia/segredos | **Nenhum código de criptografia existe ainda** no projeto (nenhuma KEK real foi gerada, nenhum módulo `seguranca/criptografia.ts` existe). A estratégia (envelope AES-256-GCM, KEK em variável de ambiente do backend, Supabase Storage para o blob) está **desenhada e aprovada** em `LEVANTAMENTO_TECNICO.md` §8.1/8.1.1, mas **nada foi implementado**. |
| E-mail do estabelecimento | Migration 0007 já adicionou `estabelecimentos.email` (nullable) — existe uma coluna onde guardar o contato, mas nenhum fluxo a usa ainda. |

Conclusão desta seção: o portal não parte do zero — reaproveita `certificados`/
`csc_historico`/`configuracoes_fiscais` (estendidos, nunca recriados), a API `/v1`
e seu motor de permissões, e a estratégia de KEK já aprovada. O que falta é
genuinamente novo: sessão de configuração com link seguro, verificação de
identidade, upload real de certificado, e uma superfície web pública.

---

## 1. Arquitetura proposta

### 1.1. Três domínios de confiança, nunca misturados

```
┌─────────────────────┐     API Key      ┌──────────────────────────┐
│  Sistema Comercial   │ ───────────────► │   API /v1 (fiscal-api)   │
│  (do cliente/terceiro)│ ◄─────────────── │  (já existe, Etapa 6)    │
└─────────────────────┘   status, nunca   └──────────────────────────┘
                           segredos                  │
                                                      │ reaproveita o mesmo
                                                      │ motor de permissões
                                                      ▼
┌─────────────────────┐   token do link   ┌──────────────────────────┐
│   Cliente final      │ ───────────────► │  Portal de Configuração  │
│  (lojista/operador)  │ ◄─────────────── │  (novo: apps/portal)     │
└─────────────────────┘   sessão (cookie)  └──────────────────────────┘
                                                      │
                                                      │ chama endpoints
                                                      │ novos, NUNCA /v1
                                                      ▼
                                           ┌──────────────────────────┐
                                           │  fiscal-api (backend)    │
                                           │  sessões, criptografia,  │
                                           │  validação de PFX/CNPJ   │
                                           └──────────────────────────┘
                                                      │
                                                      ▼
                                           ┌──────────────────────────┐
                                           │  Supabase (Postgres +    │
                                           │  Storage, blob cifrado)  │
                                           └──────────────────────────┘
```

**Decisão proposta (precisa da sua aprovação, seção 9):** o portal é um **novo
app Next.js** (`apps/portal`), separado de `apps/admin`, hospedado também na
Vercel (mesma stack já definida). Motivo: é uma superfície **pública**, visitada
por pessoas fora da sua organização, com upload de arquivo e formulário
sensível — misturar isso com o painel administrativo (ferramenta interna)
aumentaria a superfície de ataque do painel e complicaria permissões/CSP sem
necessidade. Um app dedicado, com seu próprio domínio/subdomínio (ex.:
`config.seu-dominio.com.br`), mantém os dois mundos isolados — exatamente o
mesmo raciocínio que já levou a separar `fiscal-api` de `apps/admin` desde o
início do projeto.

O app `apps/portal` **nunca** guarda nem processa o PFX/senha no seu próprio
servidor Next.js — ele é só a interface (formulários, validação client-side,
feedback visual). O navegador do cliente envia o arquivo e a senha **diretamente**
para um endpoint do `fiscal-api` (o mesmo backend dedicado que já existe, só com
novas rotas), que é o único lugar que efetivamente lê, valida, cifra e persiste
o certificado. Isso reduz o número de componentes que "tocam" o segredo a um só.

### 1.2. Dois tipos de autenticação completamente diferentes

| | Sistema comercial (`/v1`) | Cliente final (portal) |
|---|---|---|
| Credencial | API Key (Bearer, já existe) | Token do link (novo) |
| Identifica | Um **software** | Uma **pessoa** acessando em nome de um estabelecimento |
| Vida útil | Longa (até revogação manual) | Curta, configurável (ex.: 24-72h), expira sozinha |
| Uso | Múltiplo, continuado | Único para abrir a sessão; depois vira uma sessão de trabalho própria (cookie), nunca o token cru de novo |
| Onde loga | Nenhuma tela — é API pura | Páginas web reais, com wizard |

Isto responde diretamente ao princípio do pedido: o portal **nunca** é acessado
com a API Key do sistema comercial, e o sistema comercial **nunca** vê o token
do link depois de entregá-lo ao cliente (o token é devolvido uma única vez pela
API, exatamente como já acontece hoje com a API Key — mesmo padrão, já aprovado
e testado).

---

## 2. Fluxo completo

### 2.1. Abertura da sessão (dois caminhos possíveis para o mesmo resultado)

**Caminho A — via sistema comercial:**
1. Sistema comercial chama `POST /v1/estabelecimentos/:id/configuracao/sessoes` (novo endpoint, autenticado por API Key, sujeito ao motor de permissões já existente).
2. `fiscal-api` confirma titularidade/autorização (reaproveita `autorizarOperacaoHttp`, nenhuma lógica nova de autorização).
3. `fiscal-api` gera o token (CSPRNG, mesmo padrão de `seguranca/apiKeys.ts`), grava **só o hash**, devolve `{ sessaoId, link, expiraEm }` — o token cru só existe nesta resposta.
4. O sistema comercial entrega o link ao cliente pelo canal que já usa com ele (e-mail, WhatsApp, SMS, tela própria) — o Motor Fiscal não dita esse canal, propositalmente, para não criar dependência de implementação em nenhum sistema comercial.

**Caminho B — manual, pelo painel administrativo:**
1. Administrador abre a tela de configuração fiscal do estabelecimento no painel.
2. Clica em "Gerar link de configuração", escolhe ambiente (homologação/produção) e validade.
3. Mesmo serviço de backend do Caminho A é chamado (o painel também vira, neste ponto, um "solicitante" — registrado como tal no histórico), mas por uma rota administrativa, não por `/v1`.
4. Administrador copia o link e o envia ao cliente pelo meio que preferir.

### 2.2. Uso do link pelo cliente

```
Cliente abre o link
   │
   ▼
GET /portal/sessoes/:token  (valida hash, expiração, uso único, estabelecimento ativo)
   │  mostra: nome do estabelecimento, CNPJ parcialmente mascarado, UF
   │  (nada sensível, nada de configuração ainda)
   ▼
"Confirme seu acesso" → cliente pede o código
   │
   ▼
POST /portal/sessoes/:token/verificacao/solicitar
   │  dispara código de 6 dígitos para o e-mail JÁ CADASTRADO do estabelecimento
   │  (nunca para um e-mail informado livremente nesta tela — ver seção 3)
   ▼
POST /portal/sessoes/:token/verificacao/confirmar  { codigo }
   │  valida código (hash, expiração curta, tentativas limitadas)
   │  CONSOME o token do link (uso único) e emite uma SESSÃO DE TRABALHO
   │  (cookie httpOnly, curta duração, ex.: 60 min de inatividade)
   ▼
A partir daqui, toda tela usa a SESSÃO (cookie), nunca mais o token na URL:
   ├─ conferir dados cadastrais do estabelecimento
   ├─ escolher ambiente (se não fixado na criação da sessão) e modelo fiscal
   ├─ upload do certificado A1 + senha  → POST direto pro fiscal-api
   ├─ cadastro de CSC + identificador
   ├─ configuração de série/numeração (só leitura/seleção - nunca o cliente
   │  define numeração manualmente, ver seção 4)
   ▼
POST /portal/sessao-ativa/concluir
   │  fiscal-api valida tudo, persiste configuração/certificado/CSC,
   │  marca sessão "concluida", registra evento
   ▼
Sistema comercial consulta GET /v1/.../situacao-fiscal (nunca segredos)
```

### 2.3. Por que o token "na URL" não é, sozinho, suficiente (ponto 2 do pedido)

A posse do link abre a sessão de **visualização** (nome do estabelecimento,
nada sensível) mas **não basta** para chegar ao formulário de configuração —
entre esses dois pontos existe obrigatoriamente a verificação por código de
e-mail (seção 3.3). Isso cobre o requisito "o link não deve ser suficiente para
autorizar alterações sensíveis sem uma proteção adicional adequada de
identidade" de forma direta: link = "eu fui convidado"; código de e-mail = "eu
sou quem deveria estar respondendo a este convite".

---

## 3. Segurança do link e da sessão

### 3.1. Desenho do token

Reaproveita **exatamente** o padrão já implementado e testado em
`seguranca/apiKeys.ts` (CSPRNG de 256 bits, `base64url`, só o hash SHA-256
persistido, comparação por busca indexada no hash — nunca por laço de
comparação de caracteres):

```ts
// mesma função, outro uso
gerarApiKey() // vira, aqui, gerarTokenSessaoConfiguracao()
hashApiKey()  // idem, reaproveitado
```

Não crio um segundo mecanismo de geração/hash de segredo — é o mesmo, com outro
nome de domínio. Isso também significa que qualquer auditoria de segurança
futura sobre "como o Motor Fiscal gera segredos" cobre os dois casos de uma vez.

### 3.2. Tabela de sessões — campos que resolvem cada requisito do pedido

| Requisito do pedido | Como o campo resolve |
|---|---|
| Token criptograficamente aleatório | `token_hash` (SHA-256 de 256 bits de entropia) |
| Armazenamento só do hash | Nenhuma coluna guarda o token em texto puro, em nenhum lugar |
| Expiração configurável | `expira_em` (definido na criação, com um teto máximo fixo no backend para impedir um token "eterno") |
| Uso único / controle de sessão | `consumido_em` (preenchido na primeira verificação de identidade bem-sucedida); depois disso, o token **nunca** mais autentica nada — só a sessão de trabalho (cookie) derivada dele |
| Vinculação a estabelecimento/titularidade/solicitante | `estabelecimento_id`, `ambiente`, `criado_por_tipo` (`sistema_comercial`\|`admin`), `criado_por_sistema_comercial_id`, `criado_por_usuario_id` |
| Proteção contra reutilização | Qualquer tentativa de usar um token já `consumido_em` ou `revogado_em` é rejeitada **e registrada como evento de segurança** — reuso de um token consumido é, por definição, suspeito (o dono original já entrou) |
| Revogação administrativa | `revogado_em`, `revogado_por_usuario_id` |
| Situação | `situacao`: `pendente` \| `aguardando_verificacao` \| `em_andamento` \| `concluida` \| `cancelada` \| `expirada` \| `revogada` |

### 3.3. Verificação adicional de identidade — análise das opções

| Opção | Análise |
|---|---|
| **Código por e-mail (recomendado)** | Autocontido — não depende de o sistema comercial implementar nada. Usa `estabelecimentos.email` (já existe na coluna, migration 0007). Custo: precisa de **um serviço de envio de e-mail** — dependência nova, possivelmente paga (ver seção 9). |
| Confirmação pelo sistema comercial (callback assinado) | Contradiz diretamente o objetivo "funcionar independentemente do sistema comercial" e "sem criar dependência de implementação específica em nenhum deles" — viraria **opcional**, nunca obrigatório, para sistemas que queiram uma camada extra. |
| SMS / WhatsApp OTP | Mesmo princípio do e-mail, mas exige campo de telefone (não existe hoje) **e** um provedor pago adicional (custo maior que e-mail transacional, tipicamente). Fica como evolução futura, não como baseline. |
| Link mágico por e-mail (sem código, só outro link) | Reduz fricção, mas reintroduz o mesmo problema ("posse de um link basta?") um nível acima — o código numérico, digitado manualmente, é uma prova de posse mais forte do que clicar em outro link. |

**Recomendação**: código de 6 dígitos por e-mail como obrigatório/padrão (único
mecanismo que não depende do sistema comercial nem de canais pagos além de
e-mail), com expiração curta (ex.: 10 minutos), máximo de tentativas (ex.: 5) e
bloqueio temporário da sessão após excedido.

### 3.4. Demais itens do pedido — onde cada um é resolvido

| Requisito | Solução |
|---|---|
| Rate limiting | Mesmo limitador em memória já usado em `http/rotasV1.ts` (`dentroDoLimite`), aplicado por IP e por token — mesma limitação conhecida já documentada lá (memória de processo, não distribuído) |
| CSRF | App Next.js novo com proteção padrão (cookies `SameSite=Lax/Strict`, origem validada nos endpoints de mutação) |
| XSS | CSP restritiva própria do `apps/portal` (sem necessidade de herdar a política do admin); nunca refletir o token/senha em nenhuma mensagem de erro renderizada |
| Não exposição de segredos na URL | O token aparece na URL **só** na primeira abertura; a partir da verificação de identidade, tudo passa a usar a sessão (cookie) — nenhuma etapa sensível do wizard tem o token na URL. Header `Referrer-Policy: no-referrer` nas páginas do portal. Logs de acesso do `fiscal-api` nunca gravam o token em texto puro (gravam o hash, se precisarem gravar algo) |
| HTTPS obrigatório | Vercel (portal) e o backend já operam só sobre HTTPS em qualquer ambiente real; em desenvolvimento local, sem mudança (já é HTTP local, como o resto do projeto) |

---

## 4. Funcionalidades do portal (estrutura das telas)

1. **Boas-vindas** — nome do estabelecimento, CNPJ mascarado, ambiente da sessão. Sem dados sensíveis.
2. **Verificação de identidade** — solicitar/confirmar código por e-mail.
3. **Conferência cadastral** — dados do estabelecimento (somente leitura; qualquer correção cadastral continua sendo um processo administrativo, fora do portal — o portal não é uma tela de CRUD de estabelecimento).
4. **Configuração fiscal** — modelo (65, fixo para NFC-e), UF (já definida pelo cadastro), ambiente (herdado da sessão, não escolhido livremente pelo cliente sem uma sessão própria por ambiente).
5. **Certificado digital** — upload do `.pfx`/`.p12`, campo de senha (nunca exibido depois, nunca devolvido em nenhuma resposta), validação imediata (ver 4.1).
6. **CSC** — identificador + código, com a mesma regra de "no máximo 2 ativos" já modelada em `csc_historico` (comentário na migration 0001 já previa essa regra, nunca implementada em código — esta seria a primeira vez).
7. **Série/numeração** — **somente seleção** de uma série já existente (criada administrativamente) para aquele ambiente; nunca um campo livre de "próximo número" — reforça o requisito do pedido de que a numeração continua sob controle transacional do Motor Fiscal (`numeracao_controle`, já atômico, nunca tocado por este fluxo).
8. **Revisão e confirmação** — resumo final antes de concluir.
9. **Situação** (tela de retorno, se o cliente reabrir um link já usado, ou consultar depois) — mostra se está completo, pendente ou com certificado vencendo, nunca o conteúdo do certificado.

### 4.1. Validação do certificado no upload

Na mesma chamada de upload, o backend:
1. Extrai chave privada + certificado do PFX com a senha informada (`node-forge`, variante em memória — ver seção 0).
2. Confirma que o **CNPJ do certificado** bate com o CNPJ do estabelecimento da sessão (proteção contra o cliente enviar, por engano ou má-fé, o certificado de outra empresa).
3. Confirma que a validade do certificado ainda não expirou.
4. Só então cifra (envelope AES-256-GCM, KEK já aprovada) e persiste — nada é salvo se qualquer validação falhar, e a senha nunca é ecoada de volta em caso de erro (mensagens de erro genéricas: "certificado ou senha inválidos", nunca detalhar qual dos dois).

---

## 5. Integração com a API `/v1`

### 5.1. Novos endpoints em `/v1` (sistema comercial, API Key)

| Endpoint | Operação protegida (nova) | Descrição |
|---|---|---|
| `POST /v1/estabelecimentos/:id/configuracao/sessoes` | `solicitar_configuracao_fiscal` | Abre uma sessão, devolve o link (uma única vez) |
| `GET /v1/estabelecimentos/:id/configuracao/sessoes/:sessaoId` | `consultar_situacao_fiscal` | Situação da sessão (pendente/concluída/expirada/...), nunca segredos |
| `POST /v1/estabelecimentos/:id/configuracao/sessoes/:sessaoId/cancelamento` | `gerenciar_sessao_configuracao_fiscal` | Cancela uma sessão ainda não concluída |
| `GET /v1/estabelecimentos/:id/situacao-fiscal` | `consultar_situacao_fiscal` | "Está configurado? Certificado válido até quando? CSC ativo?" — nenhum segredo, nunca o PFX/senha/CSC em si |

As três operações entram no mesmo catálogo `OPERACOES_SISTEMA_COMERCIAL`
(`packages/shared/src/operacoesProtegidas.ts`), passando pelo **mesmo**
`avaliarPermissaoOperacionalSistemaComercial` já existente — nenhuma lógica de
autorização nova é escrita, só mais 3 valores no enum e 4 rotas que a chamam.

**Isto já resolve, por construção, o ponto do pedido "não exponha
funcionalidades administrativas sensíveis... sem autorização específica":**
como toda operação precisa estar em `sistemas_comerciais.permissoes` **e** ter
autorização individual ativa, um sistema comercial só consegue
`gerenciar_sessao_configuracao_fiscal` se isso for explicitamente concedido a
ele pelo administrador — por padrão (ausência de configuração = bloqueado,
regra já aprovada no motor de permissões), nenhum sistema tem essa operação.

### 5.2. Novos endpoints fora de `/v1` (cliente final, token/sessão)

Prefixo próprio (`/portal/*`), middleware de autenticação **completamente
diferente** do de `/v1` (nunca API Key aqui):

```
GET  /portal/sessoes/:token
POST /portal/sessoes/:token/verificacao/solicitar
POST /portal/sessoes/:token/verificacao/confirmar
GET  /portal/sessao-ativa/estabelecimento
PUT  /portal/sessao-ativa/configuracao
POST /portal/sessao-ativa/certificado        (multipart: arquivo + senha)
POST /portal/sessao-ativa/csc
POST /portal/sessao-ativa/concluir
```

---

## 6. Painel administrativo — alterações propostas

| Funcionalidade pedida | Onde entra |
|---|---|
| Situação da configuração fiscal por estabelecimento | Extensão da tela de "Configurações Fiscais" já existente (hoje só localStorage) — passa a consultar o mesmo endpoint que o `/v1` usa (`situacao-fiscal`), reaproveitado, não duplicado |
| Gerar link manualmente | Botão novo na mesma tela, chama o mesmo serviço de criação de sessão do Caminho B (seção 2.1) |
| Copiar link / ver validade e situação do convite | Lista de sessões do estabelecimento, com status e contagem regressiva de expiração |
| Revogar convites | Ação administrativa sobre `sessoes_configuracao_fiscal.revogado_em` |
| Histórico de configurações | Nova aba consumindo `eventos_sessao_configuracao` |
| Certificados próximos do vencimento | Consulta cross-estabelecimento por `certificados.validade_fim`, já indexada (`idx_certificados_validade_fim` já existe desde a migration 0001 — feito exatamente para isso, nunca usado até agora) |
| Configurações incompletas | Consulta (não uma coluna nova) que cruza `configuracoes_fiscais` + `certificados` ativo + `csc_historico` ativo por estabelecimento — evita um campo de status redundante que poderia dessincronizar |

**Observação importante**: `apps/admin` roda inteiramente sobre `localStorage`
hoje — nenhuma dessas telas pode de fato "funcionar" sem que o painel ganhe,
pelo menos para esta área, uma chamada real ao backend (`fiscal-api`) em vez de
dados de demonstração. Isto é uma decisão maior que extrapola o escopo deste
portal e está registrada como pendência na seção 9, não decidida aqui.

---

## 7. Estratégia de segurança e armazenamento de certificados

Reaproveita integralmente o desenho já aprovado (`LEVANTAMENTO_TECNICO.md`
§8.1/8.1.1), sem reabrir a decisão:

- **Envelope**: DEK por certificado (AES-256-GCM) cifra o PFX; KEK única cifra a DEK; KEK só existe como variável de ambiente do backend `fiscal-api`, nunca no Supabase, nunca no repositório.
- **Blob**: Supabase Storage, acesso só por `service_role`, caminho namespaced por estabelecimento.
- **Senha do certificado**: cifrada com o mesmo esquema de envelope (nunca texto puro, nunca devolvida por nenhum endpoint, nunca logada).
- **Backup da KEK**: procedimento já aprovado (cópia cifrada offline, fora da VPS/Storage) — a executar quando a **primeira** KEK real for gerada, o que só acontece quando este portal for implementado de fato (hoje nenhuma KEK real existe).
- **Acréscimo proposto (não uma mudança de estratégia, um refinamento)**: guardar também o **fingerprint** (hash do certificado público, que não é segredo) para permitir detectar duplicidade/reenvio do mesmo certificado e para telas administrativas ("qual certificado está em uso"), sem expor nenhuma informação sensível adicional.

---

## 8. Etapas sugeridas de implementação (com dependências)

```
1. Migration 0009 (schema: sessões, eventos, códigos de verificação,
   ALTER em `certificados` para ambiente/situação/fingerprint)
        │
        ▼
2. Módulo de criptografia (seguranca/criptografia.ts) + geração/validação
   de KEK de DESENVOLVIMENTO (nunca a KEK real de produção nesta etapa)
        │
        ▼
3. Serviços de backend: sessões (criar/validar/consumir/expirar),
   verificação por e-mail (requer decisão de provedor, seção 9),
   upload/validação de certificado, CSC
        │
        ├──────────────┬───────────────────────┐
        ▼              ▼                       ▼
4. Novos endpoints  5. Novos endpoints    6. Extensão do catálogo de
   /v1 (sessões,       /portal/* (token,     operações protegidas
   situação fiscal)    verificação, wizard)   (packages/shared)
        │              │
        │              ▼
        │         7. Novo app apps/portal (telas do wizard)
        │              │
        └──────┬───────┘
               ▼
8. Telas do painel administrativo (situação, gerar/revogar link,
   vencimentos, incompletas) — depende da decisão sobre dar
   backend real a estas telas específicas (seção 9)
               │
               ▼
9. Integração real em emissao.ts (buscar certificado do
   estabelecimento em vez do fixture de teste) — SEM alterar o
   comportamento de simulação atual; ativação controlada, nunca
   automática, e nunca em produção sem autorização expressa
               │
               ▼
10. Testes fim a fim + documentação (docs/ETAPA_7_PORTAL_CONFIGURACAO.md)
```

Os passos 4, 5 e 6 podem ser feitos em paralelo (dependem só do passo 3); o
passo 7 depende do 5; os passos 8-9 são os únicos que tocam, ainda que
indiretamente, comportamento hoje "fixo" (simulação) — por isso ficam
deliberadamente por último e sujeitos a nova aprovação explícita antes de
qualquer mudança de comportamento em `emissao.ts`.

---

## 9. Riscos técnicos e decisões que precisam da sua aprovação

| # | Decisão | Recomendação técnica (não vinculante) |
|---|---|---|
| 1 | **Provedor de envio de e-mail** (necessário para o código de verificação) — dependência externa nova, possivelmente paga | Avaliar um provedor transacional com free tier (ex.: Resend, AWS SES) antes de contratar qualquer plano pago; nenhuma contratação sem sua autorização explícita, como já é regra do projeto |
| 2 | **App dedicado `apps/portal`** vs. reaproveitar `apps/admin` com rotas públicas | Recomendo app separado (seção 1.1) — isola o domínio público-facing do domínio administrativo interno |
| 3 | **TTL padrão do link** e teto máximo configurável | Proposta inicial: 48h padrão, teto de 7 dias, configurável por sessão dentro desse teto |
| 4 | **O que fazer se o estabelecimento não tiver e-mail cadastrado ainda** | Bloquear a abertura da sessão até o e-mail ser cadastrado administrativamente (mais seguro) vs. permitir informar um e-mail na hora (mais flexível, mas reabre a pergunta "é realmente o dono?") — recomendo a primeira opção |
| 5 | **Dar ao painel administrativo um backend real**, ao menos para as telas deste portal (hoje 100% localStorage) | Necessário para estas telas funcionarem de verdade — decisão maior, que extrapola o portal em si |
| 6 | **Quando liberar `emissao.ts` para buscar certificado real** (em vez do fixture de teste), e sob qual gate | Manter comportamento de simulação intacto por padrão; qualquer mudança de comportamento real exige nova aprovação explícita, nunca automática com a chegada deste portal |
| 7 | **Fingerprint do certificado** (acréscimo proposto na seção 7) | Recomendo incluir — é metadado público, não segrego, e tem valor operacional direto |

Nenhuma dessas decisões foi tomada nesta rodada — todas aguardam sua resposta
antes de qualquer implementação.
