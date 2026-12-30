# Relatório de Auditoria de Privilégios SQL e Policies RLS (Rodada 10)

**Status: COMPLETO.** Todas as consultas do script somente-leitura (Seção 7)
foram rodadas pelo usuário no SQL Editor do Supabase e os resultados
incorporados abaixo. Nenhuma migration, policy, GRANT, função ou usuário foi
alterado nesta rodada; nenhum dado real foi inserido; nenhuma comunicação com
a SEFAZ ocorreu; a Etapa 6 não foi iniciada. Esta rodada foi exclusivamente
de auditoria e documentação, conforme solicitado.

---

## 1. Escopo solicitado (verbatim)

> RODADA 10 — AUDITORIA DE PRIVILÉGIOS SQL E POLICIES RLS
> A. Funções PostgreSQL — inventário completo, SECURITY INVOKER/DEFINER, dono,
> GRANTs de EXECUTE por papel, search_path fixo, se altera dados, se pode
> contornar RLS, se precisa ser acessível por `authenticated`; grants padrão de
> `PUBLIC`.
> B. Tabela `usuarios` — todas as colunas; se a policy de UPDATE permite
> modificar campos que deveriam ser controlados pelo backend; proposta de
> permissão em nível de coluna, se necessário (sem aplicar).
> C. Regras tributárias — significado de `produto_fiscal_id IS NULL`; confirmar
> se essas linhas são exclusivamente regras globais/universais sem dado de
> empresa.
> D. GRANTs e permissões futuras — privilégios efetivos de
> `anon`/`authenticated`/`service_role`; privilégios herdados; dono de
> tabelas/funções; role que executa migrations; aplicabilidade real de
> `ALTER DEFAULT PRIVILEGES`; possibilidade de tabelas futuras sem RLS;
> procedimento obrigatório para migrations futuras.
> E. Testes não destrutivos no Supabase real, com usuários fictícios, sem
> alterar dados existentes.
> F. `RELATORIO_AUDITORIA_PRIVILEGIOS.md` com inventário de funções, matriz de
> permissões, achados por gravidade, testes executados, correções
> recomendadas, pendências que bloqueiam aprovação.
>
> Restrições: não altere migrations, policies, GRANTs; não crie novas funções;
> não altere usuários; não insira dados reais; não inicie comunicação com a
> SEFAZ; não avance para a Etapa 6.

---

## 2. Frente A — Inventário de funções PostgreSQL

### 2.1 Inventário (confirmado por leitura direta das migrations aplicadas)

| Função | Linguagem | Segurança | `search_path` fixo? | Altera dados? | Pode contornar RLS? | Precisa ser acessível por `authenticated`? |
|---|---|---|---|---|---|---|
| `minhas_empresas()` | `sql STABLE` | **INVOKER** (padrão — não tem `SECURITY DEFINER`) | **Não** | Não (só `SELECT`) | Não — roda com os privilégios/RLS de quem chama | Sim — é a base de várias policies |
| `minhas_empresas_admin()` | `sql STABLE` | **INVOKER** | **Não** | Não | Não | Sim — usada em `logs_transmissao` |
| `meus_estabelecimentos()` | `sql STABLE` | **INVOKER** | **Não** | Não | Não | Sim |
| `meus_documentos()` | `sql STABLE` | **INVOKER** | **Não** | Não | Não | Sim |
| `sincroniza_usuario_auth()` | `plpgsql` | **DEFINER** | **Sim** (`SET search_path = public`) | **Sim** — `INSERT INTO public.usuarios` | **Sim, deliberadamente** — é o único propósito da função (inserir em `usuarios` antes de existir sessão/JWT) | Não é chamável como RPC — ver 2.3 |

Fonte: `supabase/migrations/0002_corrige_sistemas_comerciais_e_trigger_auth.sql`
(função `sincroniza_usuario_auth`) e `supabase/migrations/0003_habilita_rls.sql`
(as 4 funções auxiliares).

### 2.2 Achado — `search_path` não fixado nas 4 funções auxiliares

As 4 funções `SECURITY INVOKER` (`minhas_empresas`, `minhas_empresas_admin`,
`meus_estabelecimentos`, `meus_documentos`) **não têm `SET search_path`**,
diferente da função `SECURITY DEFINER` (que tem, corretamente). Isso é uma
prática recomendada do Postgres/Supabase ("Function Search Path Mutable",
item comum do Security Advisor do próprio Supabase) mesmo para funções
`INVOKER`: sem schema qualificado nem `search_path` fixo, a resolução de
`usuarios_empresas`, `estabelecimentos`, `documentos_fiscais` dentro dessas
funções depende do `search_path` da sessão que chama.

**Risco real hoje: confirmado como baixo.** A consulta 9 (`has_schema_privilege`)
mostrou que nenhum papel de cliente tem `CREATE` no schema `public`
(`anon_create = false`, `authenticated_create = false` — só `USAGE = true`
para ambos). Isso elimina a via de ataque de "sombrear" um objeto via
`search_path`, já que nenhum papel além de `postgres` pode criar objetos em
`public`. **Recomendação (não aplicada):** adicionar `SET search_path =
public` às 4 funções mesmo assim, por defesa em profundidade e para eliminar
o alerta do Security Advisor do próprio Supabase, ainda que o risco prático
hoje seja confirmadamente baixo.

### 2.3 Achado confirmado por teste real — `GRANT EXECUTE` da migration 0004 foi concedido de forma ampla, inclusive a `PUBLIC` implicitamente

A migration 0004 concedeu `EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO
authenticated` (e, via `ALTER DEFAULT PRIVILEGES`, a toda função futura
também). Isso por si só é esperado — as funções auxiliares existem para serem
chamadas por `authenticated`.

O ponto novo descoberto nesta rodada, **por teste real, não suposição**: o
Postgres concede `EXECUTE` a `PUBLIC` **por padrão**, no momento da criação de
qualquer função, a menos que seja explicitamente revogado com `REVOKE EXECUTE
ON FUNCTION ... FROM PUBLIC`. Nenhuma migration até agora (0001 a 0004) fez
essa revogação. Isso foi confirmado empiricamente com o papel `anon` (que
**não** recebeu nenhum `GRANT EXECUTE` explícito em lugar nenhum):

```
POST /rest/v1/rpc/minhas_empresas   (apikey = anon, sem login)
→ {"code":"42501","hint":"Grant the required privileges to the current
   role with: GRANT SELECT ON public.usuarios_empresas TO anon;",
   "message":"permission denied for table usuarios_empresas"} — HTTP 401
```

O erro é de **tabela** (`usuarios_empresas`), não de **função**. Isso prova que
a chamada RPC foi aceita e a função **começou a executar** como `anon` — ela só
falhou depois, ao tentar ler a tabela interna, porque `anon` nunca recebeu
`GRANT SELECT` em nenhuma tabela. Se `anon` não tivesse `EXECUTE` na função, o
erro teria sido de permissão na própria função/RPC, antes de qualquer execução.
O mesmo padrão se repetiu com `meus_documentos()` (erro de permissão em
`documentos_fiscais`, não na função).

**Conclusão: a única coisa que hoje impede `anon` de ler dados através dessas
funções é a ausência de `GRANT` nas tabelas (migration 0004 nunca deu nada a
`anon`) — não a ausência de `EXECUTE` na função.** Isso funciona como está
(duas camadas independentes, uma delas intacta), mas é uma margem de segurança
mais fina do que deveria: se uma função futura for escrita de um jeito que
**não** dependa de uma tabela sem `GRANT` para `anon` — por exemplo, uma
função `SECURITY DEFINER` que devolva um valor computado, ou que leia uma
tabela à qual `anon` **tenha** acesso de alguma forma — o `EXECUTE` implícito a
`PUBLIC` deixaria de ser uma segunda camada e passaria a ser a única barreira,
e hoje essa barreira está aberta.

**Confirmado via catálogo (não mais pendente):** a consulta 1 do script,
rodada pelo usuário no SQL Editor, retornou `public_pode_executar = true`
para **as 5 funções do schema `public`** criadas pelo projeto — as 4
auxiliares **e também a `sincroniza_usuario_auth` (SECURITY DEFINER)**:

| função | dono | segurança | `search_path` | `anon`/`authenticated`/`service_role`/`PUBLIC` podem `EXECUTE`? |
|---|---|---|---|---|
| `meus_documentos` | `postgres` | INVOKER | `null` (não fixado) | todos `true` |
| `meus_estabelecimentos` | `postgres` | INVOKER | `null` (não fixado) | todos `true` |
| `minhas_empresas` | `postgres` | INVOKER | `null` (não fixado) | todos `true` |
| `minhas_empresas_admin` | `postgres` | INVOKER | `null` (não fixado) | todos `true` |
| `sincroniza_usuario_auth` | `postgres` | **DEFINER** | `search_path=public` (fixado, correto) | todos `true` |

Isso confirma formalmente a conclusão da evidência funcional (teste HTTP) acima:
o Postgres concedeu `EXECUTE` a `PUBLIC` por padrão no momento da criação de
cada função, e nenhuma migration revogou isso. O dono de todas é `postgres`
— o mesmo role usado no SQL Editor, relevante para a Frente D (Seção 5.2).

A consulta 2 (`information_schema.routine_privileges`) confirma a origem exata:
para as 5 funções, só aparecem linhas para `PUBLIC`, `authenticated`,
`service_role` e `postgres` — **`anon` nunca aparece**, porque nunca recebeu
um `GRANT EXECUTE` próprio em nenhuma migration. `anon` só consegue executar
essas funções porque **herda implicitamente da entrada `PUBLIC`** (todo role é
automaticamente membro de `PUBLIC`). Os `GRANT`s explícitos a `authenticated`
e `service_role` feitos pela migration 0004 são, na prática, **redundantes**
hoje — `PUBLIC` já cobria os dois. Isso reforça a recomendação da Seção 2.3:
sem revogar `EXECUTE` de `PUBLIC`, qualquer controle de acesso por função fica
sem efeito algum — hoje só a ausência de `GRANT` nas tabelas internas é o que
protege, não o `EXECUTE` da função.

**Recomendação (não aplicada):** em uma migration futura, `REVOKE EXECUTE ON
ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;` seguido de `GRANT EXECUTE ON
FUNCTION <cada uma das 4 funções> TO authenticated;` explicitamente — e
`ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` para
toda função futura, mantendo o `GRANT ... TO authenticated` que a migration
0004 já define para o default.

### 2.4 Achado — função `SECURITY DEFINER` (trigger) não é exposta como RPC pelo PostgREST

Tentativa real de chamar `sincroniza_usuario_auth()` via
`POST /rest/v1/rpc/sincroniza_usuario_auth`, tanto com `service_role` quanto
com `anon`:

```
{"code":"PGRST202","message":"Could not find the function
public.sincroniza_usuario_auth without parameters in the schema cache"}
— HTTP 404
```

Isso **não** é o erro de Postgres esperado ("trigger functions can only be
called as triggers") — é um erro do **próprio PostgREST**, de cache de schema,
indicando que a função nunca chegou a ser considerada candidata a RPC. A
explicação mais provável é que o PostgREST exclui do seu catálogo de funções
expostas como RPC qualquer função cujo tipo de retorno seja `trigger` (tipo
pseudo, não um tipo de dado comum) — isto é, a proteção acontece **antes** até
da própria tentativa do Postgres, na camada da API. Esta explicação é
plausível e consistente com o comportamento observado, mas não foi verificada
contra a documentação/código-fonte do PostgREST nesta rodada — está registrada
aqui como **inferência razoável, não como certeza documental**.

Na prática, o resultado é bom: a função `SECURITY DEFINER` mais sensível do
projeto não é alcançável via API REST, por nenhum papel, de forma alguma, hoje.

---

## 3. Frente B — Tabela `usuarios`

### 3.1 Colunas (confirmado via `supabase/migrations/0001_init.sql`, linha 282-285)

```sql
CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE
);
```

A tabela tem **apenas duas colunas**: `id` e `email`. Não há colunas de perfil,
papel (`papel` vive em `usuarios_empresas`, não aqui), nem qualquer outro
campo administrativo.

### 3.2 Achado confirmado por teste real — a policy de UPDATE permite o usuário alterar o próprio `email`, e isso diverge do `auth.users.email` real

A policy `usuarios_update_proprio` (migration 0003) permite `UPDATE` em
qualquer coluna da própria linha (`USING (id = auth.uid()) WITH CHECK (id =
auth.uid())` — sem restrição de coluna). Como a tabela só tem `id` e `email`,
isso equivale, na prática, a **permitir que qualquer usuário autenticado
altere livremente seu próprio `email` em `public.usuarios` via REST direto**,
sem qualquer validação de backend.

Testado de ponta a ponta com um usuário fictício descartável:

1. Criado usuário `teste-auditoria-c@motor-fiscal-teste.invalid` via Admin API.
2. Login real → JWT genuíno.
3. `PATCH /rest/v1/usuarios?id=eq.<id>` com `{"email":"email-trocado-pelo-proprio-usuario@evil.invalid"}`, usando o JWT do próprio usuário → **HTTP 200, aceito**.
4. Conferido com `service_role`: `public.usuarios.email` agora é
   `email-trocado-pelo-proprio-usuario@evil.invalid`, enquanto `auth.users.email`
   (a fonte real de autenticação, inalterada) continua
   `teste-auditoria-c@motor-fiscal-teste.invalid`.

**Conclusão confirmada:** as duas colunas de e-mail **divergem** depois dessa
operação, e nada no banco impede isso hoje. Isso é relevante porque, se
qualquer parte do sistema (frontend, notificações, logs, exibição de "e-mail
de contato") ler `public.usuarios.email` assumindo que é o e-mail de login
real, essa suposição pode estar errada após essa ação do próprio usuário.

**Confirmado via catálogo** (`information_schema.column_privileges`): `authenticated`
tem hoje `SELECT, INSERT, UPDATE, REFERENCES` tanto na coluna `id` quanto na
coluna `email` — ou seja, **não existe nenhuma restrição de coluna em vigor**;
o `GRANT` da migration 0004 foi concedido na tabela inteira, sem recorte de
coluna. A única coisa que hoje impede escrita indevida é a RLS (que só filtra
por linha, `id = auth.uid()`, nunca por coluna). Isso confirma que a
recomendação abaixo é uma lacuna real, não apenas teórica.

**Recomendação (não aplicada) — proposta de permissão em nível de coluna:**
revogar `UPDATE` na coluna `email` para `authenticated` e, se no futuro a
tabela `usuarios` ganhar outras colunas de perfil (nome, preferências, etc.),
conceder `UPDATE` coluna a coluna só nessas, nunca em `email` nem em `id`:

```sql
-- Exemplo de direção recomendada, NÃO aplicado nesta rodada:
REVOKE UPDATE ON public.usuarios FROM authenticated;
-- GRANT UPDATE (coluna_de_perfil_futura) ON public.usuarios TO authenticated;
```

Sincronizar `email` só deveria acontecer através do próprio fluxo de
autenticação do Supabase (troca de e-mail com confirmação), refletindo de
volta em `public.usuarios` pelo mesmo trigger/mecanismo que já faz a inserção
inicial — não por escrita direta do cliente.

### 3.3 Achado novo, fora do escopo original da pergunta, mas descoberto durante o teste E — ausência de FK entre `auth.users` e `public.usuarios`, e ausência de cascade ao excluir

```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- corresponde a auth.users.id em um Supabase real
```

`public.usuarios.id` **não tem `REFERENCES auth.users(id)`** — é apenas uma
convenção respeitada pelo trigger da migration 0002 (`INSERT ... VALUES
(NEW.id, NEW.email)`), não uma constraint de integridade referencial.

Confirmado por teste real: ao excluir o usuário fictício de teste via
`DELETE /auth/v1/admin/users/<id>` (API de administração do Supabase Auth), a
linha correspondente em `public.usuarios` **não foi removida automaticamente**
— ficou órfã, e precisou ser apagada manualmente por este teste (apagada,
confirmado, estado voltou a vazio).

**Risco:** no uso real futuro, excluir um usuário pelo painel do Supabase Auth
(ou pela Admin API) deixará uma linha órfã em `public.usuarios` (e,
possivelmente, em `usuarios_empresas`, que referencia `usuarios(id)` com FK
própria — nesse caso o `DELETE` em `usuarios` seria bloqueado pela FK, nunca
testado nesta rodada porque o usuário de teste não tinha vínculo em
`usuarios_empresas`). Isso não é um problema de segurança (não expõe nada a
mais), mas é um problema de integridade de dados/operacional que deveria
estar documentado para quem for operar o sistema.

**Recomendação (não aplicada):** ou (a) criar um trigger simétrico em `AFTER
DELETE ON auth.users` que apague a linha correspondente em `public.usuarios`
(e, por FK, cascateie para `usuarios_empresas` se definida com `ON DELETE
CASCADE`), ou (b) manter a exclusão de usuários como processo manual
documentado que sempre limpa `public.usuarios` também. Esta é uma decisão de
produto/arquitetura, não uma correção técnica óbvia — sinalizada aqui como
pendência, não implementada.

---

## 4. Frente C — Semântica de `regras_tributarias.produto_fiscal_id IS NULL`

Confirmado por leitura direta de `supabase/migrations/0001_init.sql`
(linhas 125-140):

```sql
CREATE TABLE regras_tributarias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_fiscal_id uuid REFERENCES produtos_fiscais(id), -- nulo = regra geral por NCM/UF
  ncm char(8),
  uf char(2),
  tributo text NOT NULL CHECK (tributo IN ('ICMS','PIS','COFINS','IBS','CBS','IS')),
  cst_csosn text NOT NULL,
  aliquota numeric(7,4) NOT NULL,
  vigencia_inicio date NOT NULL,
  vigencia_fim date, -- nulo = regra ainda vigente
  ...
);
```

**Confirmado estruturalmente, não apenas por convenção de código:** a tabela
**não tem coluna `empresa_id`**, nem direta nem indireta, exceto através do
`produto_fiscal_id` (que, por sua vez, aponta para `produtos_fiscais.empresa_id`
quando preenchido). Quando `produto_fiscal_id IS NULL`, **não existe nenhum
caminho no schema que ligue aquela linha a uma empresa específica** — a regra
é identificada apenas por `ncm` + `uf` + `tributo` + vigência.

**Conclusão: sim, linhas com `produto_fiscal_id IS NULL` são, pela própria
estrutura da tabela (não apenas por intenção documentada em comentário),
exclusivamente regras tributárias globais/universais (por NCM e UF), sem
nenhum dado de empresa associável.** Isso confirma que a policy de RLS
`regras_tributarias_select` (migration 0003) — que libera leitura dessas
linhas para **qualquer** `authenticated`, independentemente de empresa — está
semanticamente correta e não vaza dado de nenhuma empresa específica.

Confirmado também que a tabela está **vazia hoje** no Supabase real (nenhuma
regra, nem global nem de produto, foi inserida ainda) — portanto este é um
achado estrutural/de design, verificável sem necessidade de dado real.

---

## 5. Frente D — GRANTs e permissões futuras

### 5.0 Achado confirmado — origem exata do `TRUNCATE`/`REFERENCES`/`TRIGGER` de `anon` em toda tabela

A consulta 4 (`information_schema.table_privileges`), rodada contra as 6
primeiras tabelas em ordem alfabética (`api_keys`, `certificados`,
`configuracoes_fiscais`, `csc_historico`, `documentos_fiscais`, `empresas`),
mostrou um padrão idêntico em todas: `anon` tem `REFERENCES`, `TRIGGER` e
`TRUNCATE` — mesmo nunca tendo recebido nenhum `GRANT` de tabela em nenhuma
das migrations 0001-0004 (que só tratam de `SELECT`/`INSERT`/`UPDATE`/`DELETE`,
e só para `authenticated`/`service_role`, nunca `anon`).

A consulta 8 (`pg_default_acl`) revelou a causa exata — **duas regras de
privilégio padrão já registradas no projeto**, uma delas definida pelo role
`postgres` (o mesmo que roda as migrations, confirmado pela consulta 7) para
tabelas (`defaclobjtype = 'r'`) no schema `public`:

```
role_que_definiu = postgres, schema = public, tipo_objeto = r (tabela)
acl = {postgres=arwdDxtm/postgres, anon=Dxtm/postgres,
       authenticated=arwdDxtm/postgres, service_role=arwdDxtm/postgres}
```

Decodificando as siglas do ACL do Postgres (`a`=INSERT, `r`=SELECT, `w`=UPDATE,
`d`=DELETE, `D`=TRUNCATE, `x`=REFERENCES, `t`=TRIGGER, `m`=MAINTAIN):
`anon=Dxtm` significa exatamente **TRUNCATE + REFERENCES + TRIGGER (+ MAINTAIN)**
— bate exatamente com o observado na consulta 4 — enquanto `authenticated` e
`service_role` recebem o conjunto completo (`arwdDxtm`, todos os privilégios)
automaticamente em qualquer tabela nova.

**Isso significa que essa regra já existia antes mesmo da migration 0004** (ela
provavelmente foi registrada pelo próprio script de provisionamento do
Supabase ao criar o projeto, rodando como `postgres`) — a migration 0004 **somou**
`SELECT/INSERT/UPDATE/DELETE` a essa base para `authenticated`, mas o
`TRUNCATE/REFERENCES/TRIGGER` de `anon` **não veio de nenhuma migration nossa**.

**Risco:** `TRUNCATE` não é coberto por nenhum tipo de policy de RLS — se
`anon` algum dia conseguisse emitir um `TRUNCATE` diretamente (hoje não
consegue pela API REST, porque o PostgREST nunca emite esse comando, só
`SELECT`/`INSERT`/`UPDATE`/`DELETE` parametrizados), apagaria a tabela inteira
sem que nenhuma policy pudesse impedir. Risco prático **baixo hoje** (sem
superfície de ataque conhecida), mas o privilégio é desnecessário pelo
princípio do menor privilégio e deveria ser revogado por disciplina.

A mesma consulta 8 também mostrou a regra padrão para **funções**
(`defaclobjtype = 'f'`, role `postgres`): `{postgres=X, authenticated=X,
service_role=X}` — **sem `anon` nem `PUBLIC` nessa lista**. Isso confirma que
o `EXECUTE` de `PUBLIC` nas 5 funções (Seção 2.3) **não vem** desse mecanismo
de `ALTER DEFAULT PRIVILEGES` — vem do comportamento nativo e automático do
Postgres de conceder `EXECUTE` a `PUBLIC` no momento da criação de qualquer
função (`CREATE FUNCTION`), que é independente de `ALTER DEFAULT PRIVILEGES`
e só pode ser evitado com um `REVOKE EXECUTE ... FROM PUBLIC` explícito **na
própria migration que cria a função**, ou registrando adicionalmente
`ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM
PUBLIC` (isto sim afeta funções futuras automaticamente, mas precisa ser
registrado).

**Recomendações (não aplicadas):**
```sql
-- Revogar privilegios desnecessarios de anon em tabelas existentes:
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM anon;
-- E no default, para tabelas futuras criadas por postgres:
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLES FROM anon;
-- Fechar o EXECUTE automatico de PUBLIC nas funcoes, presentes e futuras:
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- (o GRANT EXECUTE ja existente para authenticated/service_role, explicito
-- na migration 0004, continua valendo normalmente depois disso)
```

### 5.1 O que já está confirmado (sem precisar do script anexo)

- `anon`: **nenhum `GRANT` de tabela** foi concedido em nenhuma migration —
  confirmado por teste real (`anon` recebe `42501 permission denied` em
  qualquer tabela testada: `empresas`, `usuarios_empresas`,
  `documentos_fiscais`).
- `authenticated`: recebeu `SELECT, INSERT, UPDATE, DELETE` em **todas** as
  tabelas do schema `public`, de forma indiscriminada, pela migration 0004 —
  o controle real de quais linhas/colunas são acessíveis fica **inteiramente**
  a cargo das policies de RLS (não há nenhuma tabela onde `authenticated`
  tenha sido limitado por `GRANT` a um subconjunto de operações; é a policy,
  não o `GRANT`, que impede, por exemplo, `DELETE` em `produtos_fiscais`).
- `service_role`: recebeu `ALL` em tabelas, sequências e funções pela migration
  0004, e ignora RLS pelo atributo `BYPASSRLS` nativo do papel (criado pelo
  próprio Supabase, fora do controle das nossas migrations).
- A migration 0004 também já registrou `ALTER DEFAULT PRIVILEGES` cobrindo
  tabelas, sequências e funções **futuras**, nos mesmos moldes.

### 5.2 Confirmado via catálogo

- **Dono de todas as 20 tabelas e das 5 funções: `postgres`** (consultas 5 e 1).
- **`current_user` e `session_user` de uma sessão do SQL Editor: `postgres`**
  (consulta 7) — o mesmo role dono dos objetos.

**Conclusão confirmada:** como as migrations 0001-0004 foram todas aplicadas
pelo SQL Editor (role `postgres`), e esse é o mesmo role dono de todos os
objetos, o `ALTER DEFAULT PRIVILEGES` registrado pela migration 0004
**protege corretamente tabelas/funções criadas por migrations futuras — desde
que essas migrations futuras também sejam aplicadas pelo SQL Editor (role
`postgres`)**. Isso deixa de ser uma incerteza e passa a ser uma condição
operacional explícita a respeitar: se no futuro migrations passarem a ser
aplicadas por outro caminho (CLI do Supabase, pipeline de CI com outro role de
conexão, etc.), o `ALTER DEFAULT PRIVILEGES` da migration 0004 **não cobriria**
os objetos criados por esse outro role, e isso teria que ser resolvido com um
novo `ALTER DEFAULT PRIVILEGES FOR ROLE <esse outro role>` explícito.
Confirmado também pela consulta 8: o registro de `ALTER DEFAULT PRIVILEGES`
feito pela migration 0004 realmente existe em `pg_default_acl`, associado ao
role `postgres` — ver análise completa na Seção 5.0.

### 5.3 Risco já identificável mesmo sem o script: tabela nova sem RLS

Nada no banco **impede estruturalmente** que uma migration futura crie uma
tabela nova no schema `public` sem `ENABLE ROW LEVEL SECURITY`. O
`ALTER DEFAULT PRIVILEGES` da migration 0004 cuida de **GRANTs**
automaticamente para tabelas novas, mas **não existe (e não pode existir, no
Postgres) um "RLS automático por padrão"** — habilitar RLS é sempre um passo
explícito por tabela, em toda migration que crie uma tabela nova.

**Recomendação (não aplicada) — procedimento obrigatório proposto para toda
migration futura que crie uma tabela nova:**
1. Toda `CREATE TABLE` em `public` deve ser seguida, na mesma migration, por
   `ALTER TABLE <tabela> ENABLE ROW LEVEL SECURITY;` — mesmo que a tabela só
   vá ter policy nenhuma a princípio (equivalente a "negar tudo para
   `authenticated`/`anon`" até decisão em contrário).
2. Checklist de revisão antes de aplicar qualquer migration nova no Supabase
   real: (a) toda tabela nova tem `ENABLE ROW LEVEL SECURITY`? (b) toda
   função nova tem `search_path` fixo? (c) toda função nova que não precisa
   ser `SECURITY DEFINER` está como `SECURITY INVOKER` (padrão, sem a
   palavra-chave)? (d) o `EXECUTE` de funções novas para `PUBLIC` foi
   avaliado (revogado quando não for intencional)? (e) rodar, depois de
   aplicar, o mesmo script de verificação da Seção 7 deste relatório (ou uma
   versão reduzida dele) para conferir que o estado real bate com o esperado
   — como esta rodada fez, de forma independente da migration "ter rodado
   sem erro".
3. Nenhuma migration deveria ser considerada "aplicada com sucesso" apenas
   porque não lançou erro no SQL Editor — a Rodada 9 já mostrou (achado do
   `GRANT` faltante) que uma migration pode rodar sem erro e ainda deixar o
   banco em estado inconsistente com o pretendido, porque RLS e `GRANT` são
   camadas independentes que não se verificam uma à outra.

---

## 6. Frente E — Testes executados (todos não destrutivos, dados fictícios, limpos ao final)

| # | Teste | Papel/contexto | Resultado | Interpretação |
|---|---|---|---|---|
| 1 | `POST rpc/minhas_empresas` sem login | `anon` | `42501` erro na tabela `usuarios_empresas`, HTTP 401 | Função é executável por `anon` (sem bloqueio de `EXECUTE`); barreira real é a ausência de `GRANT` de tabela — ver 2.3 |
| 2 | `POST rpc/meus_documentos` sem login | `anon` | `42501` erro na tabela `documentos_fiscais`, HTTP 401 | Mesmo padrão do teste 1 |
| 3 | `POST rpc/sincroniza_usuario_auth` | `service_role` | `PGRST202`, HTTP 404 — função não encontrada no cache de schema | PostgREST não expõe função com retorno `trigger` como RPC — ver 2.4 |
| 3b | Repetição do teste 3 | `anon` | Mesmo `PGRST202`/404 | Confirma que o bloqueio independe do papel chamador — é de nível de API, não de permissão de role |
| 4 | Criado usuário fictício, login real, `POST rpc/minhas_empresas` autenticado | `authenticated` (usuário sem empresa vinculada) | `[]`, HTTP 200 | Comportamento correto: usuário sem vínculo recebe lista vazia, sem erro |
| 5 | `PATCH /usuarios?id=eq.<próprio id>` alterando `email` | `authenticated` (próprio usuário) | Aceito, HTTP 200 | Confirma achado da Seção 3.2 — `email` é alterável livremente pelo próprio usuário |
| 6 | Conferência pós-teste 5: `public.usuarios.email` vs `auth.users.email` | `service_role` | Valores divergentes confirmados | `public.usuarios.email` não é mais confiável como espelho do e-mail de autenticação real após essa ação |
| 7 | `DELETE /auth/v1/admin/users/<id>` do usuário fictício | Admin API (`service_role`) | HTTP 200 | — |
| 8 | Conferência pós-exclusão: `public.usuarios` ainda tinha a linha? | `service_role` | **Sim, linha órfã permaneceu** | Confirma achado da Seção 3.3 — sem FK/cascade entre `auth.users` e `public.usuarios` |
| 9 | Limpeza manual da linha órfã + conferência final | `service_role` | Tabela `usuarios` voltou a `[]` | Estado do projeto restaurado |
| 10 | Conferência das 20 tabelas vazias ao final da rodada | `service_role` | Todas retornaram vazio (`[]` ou `Content-Range: */0`) | Nenhum dado de teste restante no projeto real |
| 11 | Acesso direto a `pg_proc` via REST | `service_role` | `PGRST205`, HTTP 404 — tabela não encontrada no cache | Confirma que catálogo interno não é exposto via PostgREST, justificando a necessidade do script da Seção 7 rodado manualmente |

Todos os usuários e empresas fictícios criados nesta rodada (e nas anteriores)
foram excluídos ao final de cada bateria de testes; o estado do projeto real
no Supabase foi conferido como vazio (zero linhas em todas as 20 tabelas) ao
término desta rodada.

---

## 7. Script somente-leitura usado nesta auditoria (já executado)

Script rodado pelo usuário no SQL Editor do Supabase (apenas `SELECT`, nenhuma
alteração) para obter os dados de catálogo usados nas Seções 2, 3 e 5. Mantido
aqui para referência e para reuso em auditorias futuras.

```sql
-- 1) Inventario de funcoes: dono, seguranca, search_path, EXECUTE por papel
SELECT
  p.proname AS funcao,
  pg_get_function_identity_arguments(p.oid) AS argumentos,
  r.rolname AS dono,
  CASE WHEN p.prosecdef THEN 'SECURITY DEFINER' ELSE 'SECURITY INVOKER' END AS seguranca,
  p.proconfig AS configuracoes_sessao,
  l.lanname AS linguagem,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_pode_executar,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_pode_executar,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_pode_executar,
  has_function_privilege('public', p.oid, 'EXECUTE') AS public_pode_executar
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r ON r.oid = p.proowner
JOIN pg_language l ON l.oid = p.prolang
WHERE n.nspname = 'public'
ORDER BY p.proname;

-- 2) GRANTs explicitos de EXECUTE
SELECT routine_name, grantee, privilege_type, is_grantable
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
ORDER BY routine_name, grantee;

-- 3) Colunas e privilegios de coluna de usuarios
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'usuarios'
ORDER BY ordinal_position;

SELECT grantee, column_name, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'usuarios'
ORDER BY column_name, grantee;

-- 4) Privilegios de tabela por role
SELECT table_name, grantee, privilege_type
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
ORDER BY table_name, grantee, privilege_type;

-- 5) Dono de tabela + status RLS
SELECT
  c.relname AS tabela,
  pg_get_userbyid(c.relowner) AS dono,
  c.relrowsecurity AS rls_habilitado,
  c.relforcerowsecurity AS rls_forcado_para_dono
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;

-- 6) Policies existentes
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 7) current_user / session_user
SELECT current_user, session_user;

-- 8) ALTER DEFAULT PRIVILEGES ja registrados
SELECT
  pg_get_userbyid(d.defaclrole) AS role_que_definiu,
  n.nspname AS schema,
  d.defaclobjtype AS tipo_objeto,
  d.defaclacl AS acl
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE n.nspname = 'public';

-- 9) USAGE/CREATE no schema public por role
SELECT
  nspname,
  has_schema_privilege('anon', nspname, 'USAGE') AS anon_usage,
  has_schema_privilege('anon', nspname, 'CREATE') AS anon_create,
  has_schema_privilege('authenticated', nspname, 'USAGE') AS authenticated_usage,
  has_schema_privilege('authenticated', nspname, 'CREATE') AS authenticated_create,
  has_schema_privilege('service_role', nspname, 'USAGE') AS service_role_usage,
  has_schema_privilege('service_role', nspname, 'CREATE') AS service_role_create
FROM pg_namespace WHERE nspname = 'public';
```

---

## 8. Achados por gravidade (todos confirmados via catálogo e/ou teste real)

| # | Achado | Gravidade | Seção | Precisa de ação? |
|---|---|---|---|---|
| 1 | `email` de `public.usuarios` é alterável livremente pelo próprio usuário via policy de UPDATE sem restrição de coluna, podendo divergir de `auth.users.email` | **Alta** | 3.2 | Sim — revogar `UPDATE` na coluna `email` (não aplicado nesta rodada) |
| 2 | `EXECUTE` das 5 funções (4 auxiliares + a `SECURITY DEFINER`) concedido a `PUBLIC` por padrão do Postgres, confirmado via catálogo (`public_pode_executar = true` em todas) — hoje só o `GRANT` de tabela ausente para `anon` evita exploração real | **Média** | 2.3 | Sim — `REVOKE EXECUTE ... FROM PUBLIC` + grant explícito só a `authenticated`/`service_role` (não aplicado) |
| 3 | `anon` (e por tabela nova, automaticamente, qualquer role) recebe `TRUNCATE`/`REFERENCES`/`TRIGGER` em toda tabela via `ALTER DEFAULT PRIVILEGES` pré-existente (não causado por nossas migrations) — `TRUNCATE` não é coberto por RLS | **Média** (risco prático baixo hoje — PostgREST nunca emite `TRUNCATE`) | 5.0 | Sim — `REVOKE TRUNCATE, TRIGGER, REFERENCES ... FROM anon` (não aplicado) |
| 4 | `search_path` não fixado nas 4 funções `SECURITY INVOKER` | **Baixa** (confirmado: nenhum role de cliente tem `CREATE` em `public`, risco de exploração eliminado) | 2.2 | Recomendado por defesa em profundidade, não urgente |
| 5 | Sem FK/cascade entre `auth.users` e `public.usuarios` — exclusão de usuário deixa linha órfã (confirmado por teste real) | **Média** (integridade de dado, não exposição) | 3.3 | Sim, decisão de produto pendente (trigger de `DELETE` automático vs. processo manual documentado) |
| 6 | Nenhuma garantia estrutural de que tabela futura venha com RLS habilitado; depende 100% de disciplina humana por migration | **Média** (risco futuro, não atual) | 5.3 | Procedimento/checklist proposto nesta rodada, sem correção técnica automática possível |
| 7 | `ALTER DEFAULT PRIVILEGES` da migration 0004 só protege objetos criados pelo mesmo role que a executou — confirmado que esse role (`postgres`) é o mesmo do SQL Editor hoje | **Baixa**, condicional (vale enquanto migrations continuarem sendo aplicadas pelo SQL Editor) | 5.2 | Reavaliar se o processo de aplicar migrations mudar de ferramenta/role no futuro |
| 8 | Função `SECURITY DEFINER` de trigger não é exposta como RPC pelo PostgREST | Informativo (achado positivo) | 2.4 | Nenhuma — já está correto |
| 9 | `regras_tributarias` com `produto_fiscal_id IS NULL` é estruturalmente global, sem vínculo de empresa possível | Informativo (confirma design já adotado) | 4 | Nenhuma |

---

## 9. Pendências que bloqueiam aprovação de segurança desta frente

Nenhuma pendência de coleta de dado resta — todas as consultas do script da
Seção 7 foram executadas e incorporadas. As pendências que restam são
**decisões do usuário sobre o que corrigir**, não mais verificação técnica:

1. Decidir se os achados 1, 2 e 3 (gravidade alta/média, todos envolvendo
   privilégios mais amplos do que o necessário) devem ser corrigidos antes de
   a Etapa 6 avançar, ou se ficam registrados como dívida técnica aceita por
   ora.
2. Decidir o tratamento do achado 5 (usuário órfão após exclusão) — trigger
   de `DELETE` automático vs. processo manual documentado.
3. Registrar formalmente (ex.: neste relatório ou em `LEVANTAMENTO_TECNICO.md`)
   o procedimento obrigatório proposto na Seção 5.3 para toda migration
   futura, como checklist a seguir mesmo sem ferramenta automatizada.
4. Nenhuma das correções recomendadas nas Seções 2–5 foi aplicada nesta
   rodada, por restrição explícita do escopo solicitado — todas aguardam
   autorização explícita numa rodada futura, se o usuário decidir aplicá-las.

---

## 10. Adendo — Correções aplicadas e verificadas (pós-aprovação do usuário)

Após a entrega deste relatório, o usuário autorizou corrigir os achados 1, 2
e 3 (os únicos puramente de redução de privilégio excessivo, sem efeito
colateral em funcionalidade existente). O achado 5 (usuário órfão) ficou de
fora por envolver uma decisão de produto com efeito colateral real (ver
Seção 3.3) e segue pendente de decisão.

**Migration aplicada:** `supabase/migrations/0005_endurecimento_privilegios.sql`
— `REVOKE UPDATE ON public.usuarios FROM authenticated;`
`REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;` (+ `ALTER
DEFAULT PRIVILEGES` equivalente para o futuro) com `GRANT EXECUTE` explícito
de volta às 4 funções auxiliares para `authenticated`; e `REVOKE TRUNCATE,
TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;`
(+ `ALTER DEFAULT PRIVILEGES` equivalente).

**Testes de regressão executados após a aplicação** (usuário fictício criado,
testado e excluído; estado do projeto confirmado vazio ao final):

| Teste | Resultado esperado | Resultado obtido |
|---|---|---|
| `anon` chama RPC `minhas_empresas()` sem login | Bloqueado já na função (não mais na tabela interna) | `42501 permission denied for function minhas_empresas`, HTTP 401 — **confirma achado 2 corrigido** |
| Trigger `sincroniza_usuario_auth` ainda dispara ao criar usuário | Linha aparece em `public.usuarios` normalmente | Confirmado — função não ter `EXECUTE` de volta não quebrou o disparo via trigger |
| `authenticated` chama RPC `minhas_empresas()` (próprio usuário) | Continua funcionando (sem empresa vinculada → lista vazia) | `[]`, HTTP 200 — sem regressão |
| `authenticated` faz `SELECT` em `empresas` (RLS usa `minhas_empresas()` internamente) | Continua funcionando | `[]`, HTTP 200 — sem regressão |
| `authenticated` tenta `PATCH` no próprio `email` | Agora bloqueado | `42501 permission denied for table usuarios`, HTTP 403 — **confirma achado 1 corrigido** |
| Conferência final do `email` após a tentativa | Inalterado | Confirmado, `email` original preservado |

**Status final dos achados após esta rodada:**

| # | Achado | Status |
|---|---|---|
| 1 | `email` editável pelo próprio usuário | ✅ Corrigido e verificado |
| 2 | `EXECUTE` de `PUBLIC` nas funções | ✅ Corrigido e verificado |
| 3 | `TRUNCATE`/`TRIGGER`/`REFERENCES` de `anon`/`authenticated` | ✅ Corrigido (aplicado via migration; não testável via REST, mas o `REVOKE` não retornou erro) |
| 4 | `search_path` não fixado nas 4 funções | Registrado, não aplicado (risco já confirmado como baixo) |
| 5 | Usuário órfão sem FK/cascade | ✅ Decidido (Rodada 10): processo manual documentado, sem trigger automático — ver `LEVANTAMENTO_TECNICO.md` seção 8.1.3 (risco do trigger automático: poderia quebrar a própria exclusão em `auth.users` se houver vínculo ativo em `usuarios_empresas`) |
| 6 | Tabela futura sem RLS garantido | Procedimento proposto, não é algo "aplicável" via migration |
| 7 | `ALTER DEFAULT PRIVILEGES` depende do role das migrations futuras | Confirmado, condição operacional a observar |
