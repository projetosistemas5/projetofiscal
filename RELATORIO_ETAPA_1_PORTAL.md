# Relatório — Etapa 1: Banco de Dados e Estrutura de Segurança (Portal de Configuração Fiscal por Link Seguro)

Referência: `LEVANTAMENTO_PORTAL_CONFIGURACAO_FISCAL.md` e as decisões aprovadas na etapa de planejamento.

Escopo desta etapa: **apenas banco de dados** (migration 0009) e sua validação em PostgreSQL 16.16 real. Nenhum código de aplicação, endpoint, tela, envio de e-mail, KEK real ou módulo de criptografia foi criado — exatamente como pedido.

---

## 1. Arquivos criados ou alterados

| Arquivo | Situação |
|---|---|
| `supabase/migrations/0009_portal_configuracao_fiscal.sql` | **Criado, depois revisado no próprio arquivo** (4 ajustes pontuais pedidos após revisão adicional — seção 2.5). Não aplicada a nenhum Supabase real em nenhum momento. |

Nenhum outro arquivo do repositório foi alterado. Em especial: nenhum arquivo em `apps/fiscal-api/src`, `apps/admin/src`, `packages/**` ou `emissao.ts` foi tocado — confirmado via `git status` antes da entrega (únicas alterações pendentes no repositório: esta migration e o `LEVANTAMENTO_PORTAL_CONFIGURACAO_FISCAL.md` já existente da etapa de planejamento).

Os scripts de teste (seeds e script Node/`pg`) foram escritos no diretório de trabalho temporário da sessão (`scratchpad`), fora do repositório, seguindo o mesmo padrão usado nas validações das migrations 0006/0007/0008 — não fazem parte do projeto e não foram commitados.

---

## 2. Estrutura da migration 0009

### 2.1 Três tabelas novas

**`sessoes_configuracao_fiscal`** — uma sessão de configuração aberta para um estabelecimento, em um ambiente (homologação/produção) específico. Campos principais:

- `token_hash` (`UNIQUE`) — nunca o token em texto puro, mesmo padrão CSPRNG + SHA-256 já usado por `api_keys`/`seguranca/apiKeys.ts`.
- `situacao` — `pendente` → `aguardando_verificacao` → `em_andamento` → `concluida` / `cancelada` / `expirada` / `revogada`.
- `criado_por_tipo` (`sistema_comercial` ou `admin`) com `CONSTRAINT ... criador_consistente`: exatamente um dos dois criadores (`criado_por_sistema_comercial_id` ou `criado_por_usuario_id`) deve estar preenchido — nunca os dois, nunca nenhum.
- `email_destino` **`NOT NULL`**, sempre recalculado por um **trigger `BEFORE INSERT`** (`trg_sessoes_configuracao_fiscal_email_destino`, adicionado na revisão — seção 2.5) a partir de `estabelecimentos.email` no momento da criação — impede estruturalmente tanto a criação de sessão para estabelecimento sem e-mail cadastrado quanto uma inserção direta informar um e-mail diferente do cadastrado. Testado e confirmado (seção 3).
- `expira_em` com `CONSTRAINT ... expiracao_valida CHECK (expira_em > criado_em AND expira_em <= criado_em + interval '7 days')` — piso e teto (48h padrão / 7 dias teto) garantidos pelo banco, não só pela aplicação.

**`eventos_sessao_configuracao_fiscal`** — histórico de criação, acesso, verificação, conclusão, cancelamento e revogação, exigido pelos princípios arquiteturais aprovados. Tabela separada da sessão porque uma sessão pode gerar vários eventos do mesmo tipo (ex.: várias tentativas inválidas de verificação).

**`codigos_verificacao_identidade`** — código de verificação por e-mail (decisão aprovada: link + código). Tabela separada da sessão (não colunas da própria sessão) porque o cliente pode solicitar reenvio mais de uma vez durante a vida de uma sessão — cada código é uma linha própria, com seu próprio relógio e contador. `CHECK`s garantem os limites aprovados diretamente no banco: `tentativas BETWEEN 0 AND 5` e `expira_em > criado_em AND expira_em <= criado_em + interval '10 minutes'`, mais o `CHECK` de formato do hash e o `invalidado_em`/índice único parcial adicionados na revisão (seção 2.5).

### 2.2 Extensão de `certificados` (nunca recriada)

A tabela `certificados`, existente desde a migration 0001, foi **apenas estendida** via `ALTER TABLE`:

- `ambiente` e `situacao` — adicionadas como colunas anuláveis, com backfill (`homologacao` / `ativo`) e só então marcadas `NOT NULL`, exatamente o mesmo padrão seguro já usado pela migration 0007 para `razao_social` — seguro mesmo que a tabela já tenha dados reais (hoje está confirmadamente vazia em produção, mas a migration não presume isso).
- **Índice único parcial** `idx_certificados_ativo_unico (estabelecimento_id, ambiente) WHERE situacao = 'ativo'` — garante estruturalmente "um certificado ativo por estabelecimento+ambiente por vez". Testado: uma segunda tentativa de `ativo` simultâneo é rejeitada pelo banco; marcar o certificado antigo como `substituido` antes libera a inserção do novo.
- `fingerprint` (anulável, `UNIQUE (estabelecimento_id, ambiente, fingerprint)`) — decisão aprovada "incluir fingerprint do certificado". Anulável porque não há como recalculá-lo para um eventual registro legado sem o arquivo original; `NULL`s não colidem entre si no `UNIQUE`, testado explicitamente.
- **Metadados de criptografia** (`dek_criptografada`/`dek_iv`/`dek_tag_autenticacao`/`versao_kek`, `pfx_iv`/`pfx_tag_autenticacao`, `senha_criptografada`/`senha_iv`/`senha_tag_autenticacao`) — apenas o **contrato de colunas**, todas anuláveis. Nenhuma KEK real foi gerada, nenhum módulo de criptografia foi implementado, exatamente como pedido. Um `CHECK` garante que estes campos estão **todos nulos juntos ou todos preenchidos juntos** — nunca um registro parcialmente gravado. A estratégia de envelope (AES-256-GCM, DEK por certificado, KEK no backend) já aprovada em `LEVANTAMENTO_TECNICO.md` §8.1/8.1.1 **não foi reaberta** — só recebeu as colunas que vai precisar.

`csc_historico` e `configuracoes_fiscais` **não foram alteradas** — já estão corretamente modeladas (CSC já é `ambiente`-scoped com `status`; `configuracoes_fiscais` já tem `ambiente_ativo` por estabelecimento).

### 2.3 RLS

As três tabelas novas têm RLS habilitado e **nenhuma policy** para `authenticated`/`anon` — mesmo critério já usado em `certificados`/`csc_historico` (0003) e em `api_keys`/`autorizacoes_estabelecimento` (0008): sessão, evento e código de verificação são sempre operação de backend, nunca tela de CRUD exposta diretamente, mesmo para o titular dono do estabelecimento. Só `service_role` (que ignora RLS) acessa.

### 2.4 Compatibilidade

Nenhuma tabela, coluna, trigger ou policy das migrations 0001–0008 foi alterada ou removida — apenas adições (`CREATE TABLE`, `ALTER TABLE ... ADD COLUMN`).

### 2.5 Revisão (4 ajustes pontuais, aplicados diretamente no mesmo arquivo)

Após a entrega inicial, uma revisão adicional apontou 4 pontos a reforçar. Como a migration 0009 nunca havia sido aplicada a nenhum ambiente persistente, os ajustes foram feitos **diretamente no arquivo existente** (mesmo critério já usado pela 0007 quando revisada antes de ser considerada definitiva) — não foi criada uma migration 0010.

1. **Garantia do e-mail cadastrado.** `email_destino NOT NULL` sozinho não impedia que uma inserção direta informasse um e-mail diferente do cadastrado. Avaliada a alternativa de uma **função controlada** (gatekeeper com `REVOKE` de `INSERT` direto do `service_role`) contra um **trigger** — optado por **trigger**, porque introduzir uma função gatekeeper quebraria o padrão já usado por todas as outras tabelas `service_role`-only do projeto (`api_keys`, `autorizacoes_estabelecimento` etc., onde o `service_role` sempre insere direto), sem necessidade concreta, já que nenhuma das 3 tabelas desta migration tem ou terá acesso direto de `authenticated`/`anon`. O trigger `trg_sessoes_configuracao_fiscal_email_destino` (`BEFORE INSERT`, mesmo padrão já usado por `trg_valida_cnpj_raiz` da 0001) agora **sempre recalcula** `email_destino` a partir de `estabelecimentos.email`, ignorando qualquer valor informado, e rejeita a inserção se o estabelecimento não tiver e-mail.

2. **Segurança dos códigos OTP.** Avaliado HMAC-SHA-256 com segredo mantido só no backend em vez de SHA-256 simples — a geração em si é decisão de aplicação (fora do escopo de uma migration, que nunca guarda o segredo), mas a coluna nova `versao_segredo_hmac` (`NOT NULL DEFAULT 1`) viabiliza rotacionar esse segredo no futuro sem invalidar códigos já gravados com a versão anterior — mesmo raciocínio já usado por `versao_kek` em `certificados`. Também foi adicionado um `CHECK` de formato (`codigo_hash ~ '^[0-9a-f]{64}$'`) para `codigo_hash`. **Descoberta durante a implementação**: o tipo `char(64)`, usado pelo precedente `payload_hash` (migration 0001), foi deliberadamente **não reaproveitado** aqui — o Postgres faz *blank-padding* de valores mais curtos que `n` em vez de rejeitá-los (só erra se o valor for mais longo, descontados espaços finais), então um código de 6 dígitos em texto puro seria silenciosamente aceito como `"123456" + 58 espaços`, exatamente o erro que essa garantia deveria impedir. A coluna ficou como `text` com o `CHECK` de regex, que rejeita de verdade qualquer valor mal formado — testado explicitamente (seção 3).

3. **Invalidação de códigos anteriores.** Adicionada a coluna `invalidado_em` (anulável) e o índice único parcial `idx_codigos_verificacao_identidade_ativo_unico (sessao_id) WHERE invalidado_em IS NULL AND verificado_em IS NULL` — garante que só pode existir **um** código "vivo" (nem invalidado, nem já verificado) por sessão a qualquer momento. O fluxo futuro que gerar um código novo precisará invalidar o anterior na **mesma transação** do `INSERT` do novo código, ou a inserção é rejeitada pela constraint — atomicidade garantida pelo banco, não por disciplina de aplicação. Testado: inserir um segundo código "vivo" é rejeitado; invalidar o anterior e inserir o novo na mesma transação funciona. Quanto ao **limite de reenvios** (distinto do limite de 5 tentativas de validação de um mesmo código): a tabela já suporta contá-los (basta contar linhas por `sessao_id`) — mesmo caso já documentado pelo "máximo 2 CSC ativos" da migration 0001, não expresso como constraint de banco (exigiria `SELECT ... FOR UPDATE` antes do `INSERT` no código de aplicação). **O número desse limite é uma decisão de negócio ainda não aprovada** — fica pendente de definição do usuário (ver seção 5), não foi inventado.

4. **Constraints de validade.** `expira_em > criado_em` passou a ser exigido tanto em `sessoes_configuracao_fiscal` quanto em `codigos_verificacao_identidade` (antes só havia o teto máximo, nunca o piso mínimo) e `tentativas` passou a exigir também `>= 0` (antes só havia o teto de 5). Em ambos os casos, nada impedia uma data invertida/igual ou um contador negativo antes desta revisão.

Todos os 4 ajustes são só modelagem/constraint — nenhuma mudança de comportamento de aplicação, nenhuma KEK, nenhum módulo de criptografia.

---

## 3. Resultado dos testes

Validação feita em PostgreSQL 16.16 real (via `embedded-postgres`), no mesmo padrão já usado para as rodadas 0006/0007/0008: banco descartável, bootstrap do stub Supabase, aplicação sequencial das migrations 0001 a 0009, seed de dados fictícios (incluindo um **seed legado aplicado antes da 0009**, no formato de colunas pré-existente, para comprovar preservação de dados), e um script de verificações automatizadas.

A validação foi executada **duas vezes**: uma antes da revisão (61 verificações) e outra, completa, depois dos 4 ajustes, com a cadeia inteira reaplicada do zero em banco descartável e o script de testes ampliado especificamente para cobrir cada correção (não apenas reexecutar o que já passava):

```
===== RESULTADO: 75 ok, 0 falha(s) =====
```

Nenhuma falha, nenhuma correção foi necessária em nenhuma das duas rodadas. As 14 verificações novas desta revisão testam, cada uma, um comportamento que **não existia** antes do ajuste (não apenas confirmam que o que já passava continua passando):

- Trigger rejeita sessão para estabelecimento sem e-mail (agora via `RAISE EXCEPTION`, não mais via `NOT NULL`) e, separadamente, **sobrescreve** um `email_destino` forjado (`atacante@evil.example`) pelo e-mail verdadeiro do estabelecimento — confirmado lendo o valor realmente persistido.
- `CHECK` de formato do hash rejeita especificamente: o próprio código de 6 dígitos em texto puro, um valor de 64 caracteres não-hexadecimal, e um hash válido porém com 63 caracteres; aceita um hash de 64 caracteres hex minúsculos.
- `versao_segredo_hmac` tem `DEFAULT 1` quando não informado.
- Índice único parcial rejeita um segundo código "vivo" para a mesma sessão; o fluxo de invalidar o anterior e inserir o novo na mesma transação é aceito, e a contagem pós-reenvio confirma exatamente um código vivo.
- `expira_em > criado_em` rejeitado quando igual/invertido, tanto em sessões quanto em códigos.
- `tentativas < 0` rejeitado.

Cobertura completa, por exigência do pedido original:

1. **Estrutura criada**: as 3 tabelas novas e as 12 colunas novas de `certificados` existem; `pfx_criptografado_path` (0001) permanece intacta.
2. **Constraints e índices**: `UNIQUE(token_hash)`, `CHECK` de criador consistente, `CHECK` de teto de 7 dias (na inserção **e** na atualização), `CHECK` de ambiente/situação, índice único parcial de certificado ativo, `UNIQUE` de fingerprint (com não-colisão de `NULL`s testada), `CHECK` de tentativas (limite de 5, inclusive) e de validade do código (10 minutos), `CHECK` "tudo-ou-nada" dos metadados de criptografia.
3. **Isolamento entre titulares**: confirmado que dois estabelecimentos de empresas diferentes resolvem para titulares distintos, e que uma consulta escopada pelo titular de um nunca traz sessões do outro.
4. **Separação homologação/produção**: um mesmo estabelecimento com sessão e certificado ativo simultâneos em ambos os ambientes, sem conflito.
5. **Expiração, consumo e revogação de sessões**: sessão concluída (consumida, com identidade verificada), sessão expirada, sessão pendente vencida capturável pelo índice parcial de expiração, revogação administrativa com `revogada_por_usuario_id`.
6. **Limite de tentativas de código**: exatamente 5 aceito, a 6ª rejeitada pelo `CHECK`.
7. **Preservação de dados legados**: o certificado inserido no formato pré-0009 recebeu corretamente o backfill (`ambiente='homologacao'`, `situacao='ativo'`), manteve seu `pfx_criptografado_path` original, e ficou com `fingerprint`/metadados de criptografia `NULL` (nunca inventados); `csc_historico` e `configuracoes_fiscais` legados permaneceram intocados.
8. **Usuários comuns não acessam dados sensíveis**: `authenticated` sem policy própria recebe zero linhas (nunca erro) nas 3 tabelas novas e em `certificados` (RLS pré-existente intacta); a RLS de `estabelecimentos` (0007) continua funcionando (usuário vinculado ao titular A vê A, nunca B).
9. **`service_role` realiza as operações previstas**: `SELECT` enxergando todos os titulares, `INSERT` de evento e `UPDATE` de código de verificação bem-sucedidos.

## 4. Testes afetados executados

Por esta etapa ser exclusivamente de schema (nenhum arquivo `.ts` foi alterado), não havia testes de aplicação a repetir. Ainda assim, como precaução (não exigida por esta etapa ter gerado nenhuma regressão de código), foram executados:

- Suíte de testes de `@motor-fiscal/fiscal-api`: **78/78 passando**.
- Build completo do workspace (`admin`, `fiscal-api`, `database`, `fiscal-core`, `shared`): **compilação limpa em todos os pacotes**.

Nenhuma auditoria geral do projeto foi feita, e nenhum teste de funcionalidade não afetada foi repetido, conforme pedido.

## 5. Pronta para aplicação no Supabase?

**Sim, tecnicamente pronta** — validada de ponta a ponta em PostgreSQL 16.16 real, sem exigir nenhuma migration de correção. Pendências que não bloqueiam a aplicação desta migration, mas que são o próximo trabalho (fora do escopo desta etapa):

- **Nenhuma KEK real existe ainda** — os campos de criptografia de `certificados` ficarão `NULL` até o módulo de criptografia (etapa futura) ser implementado e autorizado.
- **`emissao.ts` continua usando o certificado fictício hardcoded** — a integração com certificados reais por estabelecimento é uma etapa futura, deliberadamente não antecipada aqui.
- **Limite de reenvios de código OTP — decisão de negócio pendente de aprovação.** A estrutura já suporta contar/limitar reenvios (contagem de linhas de `codigos_verificacao_identidade` por sessão), mas o **número** desse limite (quantos reenvios permitir por sessão) não foi definido nem inventado aqui — precisa da sua decisão antes de a etapa de endpoints implementar o bloqueio.
- Como em todas as rodadas anteriores (0006/0007/0008), a aplicação real no Supabase (colar o SQL no SQL Editor) continua sendo uma ação manual do usuário — **não foi realizada nesta etapa**, conforme restrição explícita.

## 6. Restrições respeitadas

Não foi desenvolvido `apps/portal`, nem telas, nem envio de e-mail, nem endpoints HTTP. `emissao.ts` não foi alterado. Os certificados fictícios de simulação não foram substituídos. Nenhuma comunicação com a SEFAZ foi iniciada. Nenhum serviço foi contratado. Nenhuma configuração de infraestrutura foi alterada. A migration **não foi aplicada** a nenhum Supabase real. Nenhum commit ou push foi feito.
