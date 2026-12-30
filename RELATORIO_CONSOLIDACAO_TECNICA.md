# Relatório de Consolidação Técnica — Rodada 8

Escopo: auditoria, análise e documentação (segurança, arquitetura, validação e consistência), preparando o projeto para uma futura decisão sobre a Etapa 6. **Esta rodada não implementa, não habilita RLS, não altera migrations, não instala dependências novas, não transmite nada à SEFAZ e não autoriza a Etapa 6.** Tudo abaixo que não está marcado como "confirmado por execução real" é análise/recomendação, não fato aplicado.

---

## 1. Diagnóstico geral

Situação confirmada nesta rodada, por verificação direta (não por releitura dos relatórios anteriores):

| Item | Verificado agora | Resultado |
|---|---|---|
| Versões de dependências instaladas | `npm ls` + `package-lock.json` | Batem exatamente com o que `RELATORIO_ETAPA_E.md` documenta (`xml-crypto@6.4.0`, `xmlbuilder2@5.1.5`, `node-forge@1.7.0`, `xmllint-wasm@5.3.0`, `typescript@7.1.2`, `zod@4.6.7`, `pg-mem@3.0.14`, `@xmldom/xmldom@0.8.15`) |
| `npm audit` | Reexecutado | 0 vulnerabilidades (23 prod + 62 dev + 21 optional = 84 pacotes) |
| Reprodutibilidade dos testes (Etapas 3, 4, 5) | Reexecutados agora | Todos passam igual ao documentado — ver seção 6 |
| Reprodutibilidade do teste de migration local (pg-mem) | Reexecutado agora | Resultado mudou de **21/25** para **23/27** instruções OK (a migration ganhou `BEGIN;`/`COMMIT;` depois da aplicação no Supabase real — ver seção 6.3 do `RELATORIO_ETAPA_E.md` — e ambos contam como instruções "OK" no pg-mem). As mesmas 4 falhas de sempre continuam, pelas mesmas razões (limitações do pg-mem). **Achado**: o número "21 de 25" em `RELATORIO_ETAPA_E.md` está desatualizado — corrigido com uma nota nesta rodada (seção 7 abaixo). |
| Segredos no repositório GitHub | Árvore completa do repo + histórico completo de commits inspecionados via API | **Nenhum segredo real encontrado** (ver seção 7) |
| Achado de segurança do `@xmldom/xmldom` (registrado em `RELATORIO_ETAPA_E.md`) | Reinvestigado com mais profundidade | **A conclusão anterior estava errada** — ver seção 3. A versão instalada não está vulnerável a nenhum advisory conhecido. |

**Conclusão geral**: a implementação local (Etapas 1–5) e a conexão real (GitHub + Supabase) continuam consistentes e sem segredo exposto. O achado de segurança mais relevante desta rodada não é uma vulnerabilidade nova — é a **correção de um falso positivo** da rodada anterior (seção 3) e a descoberta de uma **lacuna real de isolamento multiempresa** em `sistemas_comerciais` (seção 2, nota após a matriz).

---

## 2. Frente A — Matriz de segurança e RLS (proposta, não aplicada)

### 2.1 Conceitos — como este projeto deve usar os três papéis do Supabase

- **`anon`**: cliente não autenticado. **Recomendação para este projeto: `anon` não deve ter nenhum acesso a nenhuma tabela de negócio.** Não existe, no desenho atual, nenhuma funcionalidade pública que precise ler o Supabase diretamente sem login (a consulta pública de NFC-e, se vier a existir, é feita pelo portal da própria SEFAZ-MG, não pelo nosso Supabase). Trate `anon` como "sem acesso" por padrão em toda tabela.
- **`authenticated`**: usuário logado via Supabase Auth — é quem acessa a **interface administrativa** (`apps/admin`). Todo acesso de `authenticated` deve ser filtrado por `auth.uid()` através de `usuarios_empresas`, nunca por um `empresa_id`/`estabelecimento_id` vindo direto do cliente (ex.: query param), para impedir acesso cruzado entre empresas.
- **`service_role`**: ignora RLS inteiramente. **Uso exclusivo do backend fiscal** (`apps/fiscal-api`, rodando na VPS). A chave nunca deve chegar a nenhum bundle de frontend. Mesmo com `service_role`, a aplicação deve **revalidar o escopo da API key do sistema comercial** antes de qualquer operação — já registrado em `LEVANTAMENTO_TECNICO.md` seção 8.1 ("RLS é a segunda camada de defesa, não a única"), reconfirmado aqui como ainda válido.
- **Sistemas comerciais (clientes da API fiscal)**: **nunca tocam o Supabase diretamente** — autenticam com uma API key própria (hash em `api_keys`) validada pelo backend fiscal, que então usa `service_role` internamente. Portanto `anon`/`authenticated` nunca precisam de policy nenhuma para atender sistemas comerciais.
- **Edge Functions**: a arquitetura do projeto já decidiu **não usar** Supabase Edge Functions para o backend fiscal (`LEVANTAMENTO_TECNICO.md` seção 2 — mTLS, validação XSD e processos de longa duração não combinam bem com elas). Se essa decisão for revista no futuro, qualquer Edge Function que precise de `service_role` herda exatamente o mesmo risco e a mesma obrigação de revalidação de escopo descritas acima — não é uma superfície nova, é a mesma regra aplicada a outro lugar de execução.

### 2.2 Matriz por tabela (proposta — **RLS NÃO foi habilitado nesta rodada**)

Padrão de policy usado como referência na coluna "Condições de acesso": **P1** = `empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid())`; **P2** = mesma ideia, mas chegando a `empresa_id` por um `JOIN` até `estabelecimentos`/`documento_id`/etc., porque a tabela não tem `empresa_id` direto.

| Tabela | RLS? | SELECT (authenticated) | INSERT/UPDATE (authenticated) | DELETE (authenticated) | Condição de acesso | Observação |
|---|---|---|---|---|---|---|
| `empresas` | Sim | Própria(s) empresa(s) | **Não** (só `service_role`) | **Não** | `id IN (SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid())` | Criar/editar empresa é operação administrativa sensível — passa pelo backend, não pela tabela direto |
| `estabelecimentos` | Sim | P1 | **Não** (só `service_role`) | **Não** | P1 via `empresa_id` | Mesmo raciocínio — evita que um usuário crie um estabelecimento com `ambiente_padrao='producao'` sem controle |
| `certificados` | Sim | **Não, nem mesmo scoped** | **Não** | **Não** | — | Zero policy para `authenticated`/`anon`. Só `service_role`. Admin UI, se precisar mostrar "certificado válido até X", consome isso por uma **função/endpoint do backend fiscal** que devolve só os campos não sensíveis — nunca lê a tabela direto do client |
| `csc_historico` | Sim | **Não** | **Não** | **Não** | — | Mesma lógica de `certificados` — `csc_criptografado` nunca trafega para o client |
| `configuracoes_fiscais` | Sim | P2 (via `estabelecimento_id`) | **Não** (só `service_role`) | **Não** | P2 | Mudar `ambiente_ativo` para `producao` é decisão demais sensível para expor como `UPDATE` de tabela — deve ser uma ação de backend com suas próprias validações |
| `produtos_fiscais` | Sim | P1 | **Sim**, P1 | **Não** (ver nota) | P1 | Cadastro de produto é tarefa normal do usuário admin. `DELETE` bloqueado por RLS — produto referenciado em `itens_documento` não pode ser excluído de qualquer forma (viola FK); bloquear por RLS evita até a tentativa |
| `regras_tributarias` | Sim | P2 (via `produto_fiscal_id`→`produtos_fiscais`, ou leitura geral por NCM/UF sem produto) | **Não** (só `service_role`) | **Não** | P2 | Regra tributária errada = NFC-e com imposto errado. Mudança só por processo controlado (não é um CRUD de tela) |
| `series` | Sim | P2 (via `estabelecimento_id`) | **Sim**, P2 | **Não** | P2 | Criar série é operação administrativa normal; excluir série com documentos emitidos quebraria histórico |
| `numeracao_controle` | Sim | P2 (via `serie_id`→`series`) — **somente leitura** | **Não, nunca** | **Não** | P2 | Núcleo do controle antiduplicidade. Nenhum client, nem admin, deve poder escrever aqui — só o incremento atômico do `fiscal-core` via `service_role` |
| `sistemas_comerciais` | Sim | — | — | — | **Ver nota abaixo — tabela não tem `empresa_id`/`estabelecimento_id` no schema atual** | Bloqueador de desenho, não só de RLS |
| `api_keys` | Sim | **Não** | **Não** | **Não** | — | `chave_hash` nunca deve ser legível por nenhum client; gestão de API keys é função administrativa do backend |
| `solicitacoes_emissao` | Sim | **Não** (ou, no máximo, leitura restrita a um papel "auditor") | **Não** | **Não** | — | Escrita é sempre via backend fiscal respondendo a uma chamada de sistema comercial; não é tela de usuário |
| `documentos_fiscais` | Sim | P2 (via `estabelecimento_id`) | **Não** (só `service_role`) | **Não** | P2 | Interface admin só **lê** documentos (consulta/consulta de status); todo o ciclo de vida (emitir/cancelar/inutilizar) é exclusivo do `fiscal-core` |
| `itens_documento` | Sim | P2 (via `documento_id`→`documentos_fiscais`) | **Não** | **Não** | P2 | Mesma lógica |
| `eventos_fiscais` | Sim | P2 (via `documento_id`) | **Não** | **Não** | P2 | Cancelamento/EPEC são fluxo de negócio no backend, nunca `INSERT` direto |
| `protocolos_transmissao` | Sim | P2 (via `documento_id`) — útil para suporte/diagnóstico na tela admin | **Não** | **Não** | P2 | — |
| `logs_transmissao` | Sim | P2 (via `documento_id`), **considerar restringir a um papel específico** (ex.: só `papel='admin'` em `usuarios_empresas`, não qualquer usuário da empresa) | **Não** | **Não** | P2 + checagem de papel | Logs técnicos, mesmo redigidos, são mais sensíveis que o documento em si |
| `fila_processamento` | Sim | **Não, nunca** | **Não** | **Não** | — | Tabela 100% interna/operacional, sem `empresa_id`; não deve ser exposta a nenhum client role |
| `usuarios` | Sim | Própria linha (`id = auth.uid()`) | Própria linha (`UPDATE`, campos não sensíveis) | **Não** | `id = auth.uid()` | **Ver nota abaixo — não existe hoje nenhum gatilho que popule `usuarios` a partir de `auth.users`** |
| `usuarios_empresas` | Sim | Próprias linhas (`usuario_id = auth.uid()`) | **Não** nesta fase (ver nota) | **Não** nesta fase | `usuario_id = auth.uid()` para leitura | Conceder/revogar papel é operação sensível de governança — recomenda-se começar **só leitura** para `authenticated` e toda escrita via `service_role`/backend, evoluindo para um papel `admin` dedicado depois, quando houver mais de um usuário por empresa |

### 2.3 Dois achados que bloqueiam o desenho completo de RLS (não são só "falta habilitar")

1. **`sistemas_comerciais` não tem `empresa_id` nem `estabelecimento_id` no schema atual** (`supabase/migrations/0001_init.sql`, tabela só com `id` e `nome`). Isso contradiz a premissa registrada em `LEVANTAMENTO_TECNICO.md` seção 8.1 ("Isolamento multiempresa: toda tabela de negócio tem `empresa_id` e/ou `estabelecimento_id`. RLS ativo em todas elas."). Sem esse vínculo, não há como escrever uma policy de isolamento correta para essa tabela — e, mais grave, o modelo atual permite (em tese) que `solicitacoes_emissao` associe qualquer `sistema_comercial_id` a qualquer `estabelecimento_id`, sem nenhuma restrição de que aquele sistema comercial *pertence* àquela empresa. **Isso precisa ser corrigido no schema (nova FK ou tabela de vínculo `sistemas_comerciais_empresas`) antes de desenhar RLS para essa tabela — não é algo que RLS sozinho resolve.** Registrado como pendência bloqueante de RLS, não como bug de implementação desta rodada (a tabela já existia assim desde a Etapa 2).
2. **Não existe hoje nenhum mecanismo (trigger ou código de aplicação) que crie uma linha em `usuarios` quando um usuário se cadastra via Supabase Auth** (`auth.users`). O padrão usual do Supabase é um trigger `on auth.users insert` que popula a tabela pública correspondente. Sem isso, toda policy baseada em `auth.uid()` fica sem dado para casar contra, mesmo depois de RLS habilitado. **Pendência a resolver junto com a implementação de RLS, não antes.**

### 2.4 Exemplo ilustrativo de policy (não aplicado nesta rodada)

```sql
-- ilustrativo - NAO executado, NAO commitado nesta rodada
ALTER TABLE produtos_fiscais ENABLE ROW LEVEL SECURITY;

CREATE POLICY produtos_fiscais_select ON produtos_fiscais
  FOR SELECT TO authenticated
  USING (
    empresa_id IN (
      SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid()
    )
  );

CREATE POLICY produtos_fiscais_insert_update ON produtos_fiscais
  FOR ALL TO authenticated
  USING (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid()))
  WITH CHECK (empresa_id IN (SELECT empresa_id FROM usuarios_empresas WHERE usuario_id = auth.uid()));

-- numeracao_controle: so leitura, nenhuma escrita por authenticated
ALTER TABLE numeracao_controle ENABLE ROW LEVEL SECURITY;
CREATE POLICY numeracao_controle_select ON numeracao_controle
  FOR SELECT TO authenticated
  USING (
    serie_id IN (
      SELECT s.id FROM series s
      JOIN estabelecimentos e ON e.id = s.estabelecimento_id
      JOIN usuarios_empresas ue ON ue.empresa_id = e.empresa_id
      WHERE ue.usuario_id = auth.uid()
    )
  );
-- nenhuma policy de INSERT/UPDATE/DELETE para authenticated = negado por padrao
```

**Nenhuma dessas instruções foi executada contra o Supabase real ou local nesta rodada.**

---

## 3. Frente B — `@xmldom/xmldom`: correção de um achado anterior

**O achado registrado em `RELATORIO_ETAPA_E.md` (seção 8, item 6) estava parcialmente errado e é corrigido aqui, com evidência verificável.**

### 3.1 O que foi verificado agora (não presumido)

- Versão efetivamente instalada (via `npm ls @xmldom/xmldom` e `package-lock.json`): **`0.8.15`**, puxada transitivamente só por `xml-crypto@6.4.0`.
- Consulta direta à API do OSV (`api.osv.dev/v1/query`) **filtrando por essa versão específica** (não apenas pelo nome do pacote): **0 advisories afetam `0.8.15`.**
- Consulta direta à API do OSV para a versão mais recente do npm (`0.9.12`): **0 advisories afetam `0.9.12`.**
- Consulta direta à API oficial do GitHub Security Advisories do repositório (`repos/xmldom/xmldom/security-advisories`, não o agregador OSV): **24 advisories publicados no total**, cobrindo toda a história do pacote. Extraído o campo `patched_versions`/`vulnerable_version_range` de cada um: **todos os 24 têm uma versão corrigida**, e **a versão corrigida de cada um (seja na linha 0.8.x ou na 0.9.x) é igual ou anterior a `0.8.15`/`0.9.12`**. Nenhum advisory tem `patched: null` para o pacote `@xmldom/xmldom` (só o pacote antigo, descontinuado, `xmldom` — sem escopo `@xmldom/`— tem advisories sem correção, e esse não é o pacote instalado).

### 3.2 Onde a rodada anterior errou

A rodada anterior concluiu "17 advisories abertos mesmo na versão mais recente (0.9.12), sem versão corrigida disponível". Isso é inconsistente com os dados confirmados agora: a consulta ao OSV **sem especificar a versão** retorna a lista de *todos* os advisories já publicados para o pacote ao longo de toda a sua história — não significa que todos ainda afetam a versão atual. A rodada anterior aparentemente tratou "todos os advisories já publicados" como "todos os advisories ainda abertos", sem cruzar cada um contra a faixa de versão afetada/corrigida. Esse foi o erro metodológico. Corrigido nesta rodada com consulta filtrada por versão + checagem individual de `patched_versions`/`vulnerable_version_range` de cada advisory.

### 3.3 Árvore de dependências

```
xml-crypto@6.4.0
  └── @xmldom/xmldom@0.8.15   (unica ocorrencia no projeto - nao e dependencia direta do nosso codigo)
```

### 3.4 Componentes do projeto que usam a biblioteca

Nenhum arquivo do projeto importa `@xmldom/xmldom` diretamente (confirmado por `git grep -i xmldom` no código-fonte — só aparece em comentários/documentação). O único uso é **interno ao `xml-crypto`**, no momento de `computeSignature()`/`checkSignature()`. O cuidado tomado na Etapa 4 (evitar importar `@xmldom/xmldom` diretamente, usando `loadSignature()` com string em vez de montar um DOM) continua sendo uma boa prática de redução de superfície, mesmo não sendo mais necessário para "escapar" de uma vulnerabilidade real — é defesa em profundidade válida por si só, não decorre de risco comprovado.

### 3.5 Recomendação fundamentada

**Manter `xml-crypto@6.4.0` (e, por consequência, `@xmldom/xmldom@0.8.15` transitivo) sem nenhuma substituição.** Não há vulnerabilidade real a mitigar hoje. Não considerar isso "garantia permanente": `npm audit`/OSV refletem o estado no momento da consulta — recomenda-se reconfirmar antes de cada deploy relevante, como já era a prática do projeto. **Correção de registro**: o "achado de segurança novo" da Etapa E não deveria ter sido registrado como risco real — fica mantido no `RELATORIO_ETAPA_E.md` original (histórico preservado), com uma nota de correção apontando para esta seção (ver seção 7).

---

## 4. Frente C — Validação externa da assinatura digital

### 4.1 O que já foi comprovado localmente (Etapa 4, reexecutado nesta rodada e confirmado)

- Estrutura e algoritmos corretos: C14N plano (não exclusivo), `RSA-SHA1`, digest `SHA-1`, assinatura `enveloped` sobre `infNFe` — exatamente como o MOC 7.0 exige (`LEVANTAMENTO_TECNICO.md` seção 4).
- **Duas implementações independentes** concordam que a assinatura gerada é válida: `xml-crypto.checkSignature()` e uma verificação manual escrita do zero com `crypto.createVerify('RSA-SHA1')` do Node, operando diretamente sobre os bytes extraídos de `SignedInfo`/`SignatureValue`.
- Teste negativo (adulterar `vNF` e revalidar) falha corretamente — a verificação não é "sempre verdadeira".

### 4.2 O que ainda NÃO foi comprovado

- **Validação por uma implementação verdadeiramente externa/independente** — isto é, não escrita por nós, em outra base de código, idealmente em outra linguagem. As duas verificações atuais, embora distintas na implementação, rodam no mesmo processo Node, compartilham o mesmo parsing inicial do XML e foram escritas pela mesma pessoa na mesma sessão — isso é **mais fraco** do que um validador de terceiros.
- **Validação pelo validador oficial de homologação da própria SEFAZ** — o único teste que realmente importa no fim (aceitar/rejeitar de verdade) — depende de transmissão real (Etapa 6), fora de escopo.
- **Nota importante de correção**: o validador do ENCAT citado em `LEVANTAMENTO_TECNICO.md` seção 4.1 ("Validador de SHA1 e HEXA") é para a **fórmula do QR Code**, não para a assinatura XML-DSig do XML em si — não deve ser citado como "o validador externo pendente" da assinatura (uma possível confusão a evitar).

### 4.3 Ferramenta externa recomendada (não executada nesta rodada)

**`xmlsec1`** (implementação de referência em C do padrão XML Security, usada por várias stacks fora do Node — Java, Python, PHP, etc.) rodando **100% localmente, sem rede, sem conta, sem serviço externo** — ex.: `xmlsec1 --verify --id-attr:Id infNFe nfce-exemplo-assinado.xml`. Isso atenderia de forma muito mais forte o critério já escrito em `PLANO_DE_EXECUCAO.md` (seção 6, Etapa 4: "validada contra um validador externo independente") do que a segunda implementação atual, que tecnicamente só satisfaz o piso mínimo descrito em `LEVANTAMENTO_TECNICO.md` seção 12.5 ("ou, no mínimo, uma segunda implementação"). **Não instalado nesta rodada** — instalar um binário de sistema (`xmlsec1` via `apt`/`choco`/`brew`) é alteração de ambiente fora do que esta rodada autoriza ("auditoria e documentação", sem instalação de software de sistema). Fica registrado como **o próximo passo técnico concreto mais barato** para fechar essa pendência, antes mesmo de pensar em Etapa 6.

### 4.4 O que exige certificado ICP-Brasil real

- Confirmar que `node-forge` extrai corretamente chave/certificado de um PFX real emitido por uma AC brasileira (o certificado de teste é autoassinado, de cadeia única — não exercita casos como cadeia intermediária, algoritmos de criptografia do PKCS#12 usados por ACs específicas).
- Confirmar que o `EndCertOnly` (só o certificado-folha, sem cadeia) produzido a partir de uma cadeia real de verdade de 2+ níveis fica correto — o teste atual não tem cadeia para testar isso.
- A prova final e definitiva: envio real a homologação (Etapa 6/7) e aceitação pela SEFAZ-MG.

**Nenhum certificado real foi usado ou solicitado nesta rodada.**

---

## 5. Frente D — Revisão das seis decisões pendentes

| # | Decisão | Recomendação técnica (reafirmada) | Impacto financeiro | Impacto de segurança | Prazo limite | Bloqueia a Etapa 6? |
|---|---|---|---|---|---|---|
| 1 | Supabase único vs. dois projetos (homologação/produção) | Dois projetos separados (seção 8.2 do levantamento) | ~US$0 hoje (Free Plan cobre 2); +US$10/mês só se um deles estourar o Free Plan | Isolamento físico elimina uma classe inteira de bug de mistura homolog./produção | Antes de qualquer dado real de cliente entrar no banco (o projeto Supabase real atual já tem a migration aplicada — se a decisão for "dois projetos", o atual vira um dos dois, sem necessidade de refazer o trabalho) | **Não bloqueia** — pode ser decidido até antes da Etapa 7 |
| 2 | Provedor de VPS | Vultr (`vc2-2c-4gb`, São Paulo) — único com datacenter no Brasil | US$30–36/mês (com backup) | SLA exclui DDoS; add-on separado (decisão 3) | **Antes de qualquer emissão operacional contínua** (Etapa 7+) | **Parcialmente** — a chamada de teste "Status Serviço" (primeiro passo da Etapa 6) pode ser feita a partir da própria máquina de desenvolvimento, sem VPS; uma operação contínua/real já exige a VPS |
| 3 | Add-on de proteção DDoS | Não contratar na fase piloto; reavaliar com mais tráfego | +US$10/mês se contratado | Risco residual aceito nesta fase (nenhum provedor comparado cobre DDoS de camada 7 de graça) | Antes da Etapa 12 (produção) | **Não bloqueia** |
| 4 | `node-forge` vs. `crypto.parsePKCS12()` nativo | Manter `node-forge@^1.7.0` — **reforçado nesta rodada**: a extração já foi exercitada com sucesso (Etapa 4) com o certificado de teste; o nativo ainda exigiria bump de Node (v24.20.0→v24.22.0+) e teste com cert real, nenhum dos dois feito | Nenhum (nativo é grátis, mas custo é o teste/risco de regressão) | `node-forge@1.7.0` sem vulnerabilidade conhecida (reconfirmado nesta rodada) | Pode ser revisitada a qualquer momento, inclusive depois da Etapa 6 | **Não bloqueia** |
| 5 | Estratégia de backup/recuperação da KEK | Cópia cifrada offline para a fase atual (seção 8.1.1 do levantamento) | Baixo custo (processo manual) | **Alto** — perda da VPS sem isso torna todos os certificados/CSC reais permanentemente indecifráveis | **Antes de armazenar qualquer certificado real** — e a Etapa 6 (mesmo "Status Serviço") exige mTLS com certificado real do cliente MG | **Sim, bloqueia** — é a decisão mais urgente das seis em relação à Etapa 6, mais urgente até que a escolha de VPS |
| 6 | Biblioteca de PDF (`PDFKit` vs. alternativa) | Manter `PDFKit` com mitigação (nunca fonte externa embutida) enquanto não há correção publicada para `CVE-2026-151173` | Nenhum custo de licença em qualquer opção | Vulnerabilidade confirmada, sem correção publicada — mitigação documentada reduz o risco prático a baixo nesta arquitetura | Antes da Etapa 8 (DANFE) — bem depois da Etapa 6 | **Não bloqueia** |

**Nenhuma das seis foi aprovada nesta rodada.** A decisão #5 (KEK) é, na prática, a que mais precisa de atenção antes de qualquer avanço real para a Etapa 6 — mais até do que a escolha de VPS, que pode ser adiada para o primeiro teste de conectividade simples.

---

## 6. Frente E — Auditoria de consistência

### 6.1 Documentação vs. código

- Versões de dependências: **consistentes** (seção 1).
- Estrutura de diretórios: **consistente** com `RELATORIO_ETAPA_E.md` seção 2 (conferido via `git ls-tree`/árvore remota).
- `sistemas_comerciais` sem `empresa_id`: **inconsistência real entre a premissa de `LEVANTAMENTO_TECNICO.md` seção 8.1 e o schema implementado** (seção 2.3 acima).

### 6.2 Migrations vs. Supabase real

Reconfirmado via introspecção do PostgREST (`GET /rest/v1/`): **20 de 20 tabelas** presentes no projeto Supabase real, mesmo conjunto exato da migration local. Não foi feita uma comparação coluna-a-coluna completa (seria redundante — a migration é a única fonte que já criou essas tabelas; não há segunda via de alteração do schema no Supabase real até agora).

### 6.3 Segredos no GitHub

- Árvore completa do repositório (`projetosistemas5/projetofiscal`, branch `main`) obtida via API: **nenhum arquivo de certificado/chave (`.pfx`/`.p12`/`.key`/`.crt`/`.pem`) e nenhum `.env`**.
- Histórico completo de commits (`git log --all --full-history`) inspecionado: **`.env` nunca foi commitado**; **nenhum certificado/chave jamais foi commitado**, em nenhum commit.
- `git grep` no conteúdo de todos os arquivos rastreados por padrões de segredo (`sb_secret_`, `sb_publishable_`, `BEGIN PRIVATE KEY`, `service_role`, senhas): **único resultado foi a senha do certificado de teste fictício (`teste1234`)**, já documentada como fictícia em `tests/fixtures/certificado-teste/README.md` — não é um segredo real.
- `.env.example` (conteúdo real do commit, não o arquivo local): **confirmado só com nomes de variáveis, nenhum valor**.
- **Nenhum segredo exposto foi encontrado. Não houve necessidade de interromper o trabalho por esse motivo.**

### 6.4 Configurações de produção indevidas

`git grep` por URLs de produção da SEFAZ ou flags de produção no código: **nenhuma ocorrência** — esperado, já que a Etapa 6 (comunicação SOAP) não foi implementada ainda. `FISCAL_AMBIENTE=homologacao` continua sendo o único valor presente em `.env`/`.env.example`.

### 6.5 Reprodutibilidade dos testes documentados

Todos os comandos de `RELATORIO_ETAPA_E.md` seção 11 foram **reexecutados agora**: Etapas 3, 4 e 5 reproduzem exatamente os resultados documentados (estrutura válida, assinatura aprovada nas duas verificações, XSD válido com 0 erros). O teste de migration local reproduz o mesmo padrão de falhas (as mesmas 4, pelas mesmas razões), mas a contagem mudou de 21/25 para **23/27** depois que `BEGIN;`/`COMMIT;` foram adicionados à migration (ambos contam como instruções "OK" no pg-mem) — correção de número aplicada em `RELATORIO_ETAPA_E.md` (seção 7 abaixo).

---

## 7. Riscos encontrados

| # | Risco | Severidade | Situação |
|---|---|---|---|
| 1 | `sistemas_comerciais` sem `empresa_id`/`estabelecimento_id` — impede RLS correto e, em tese, permite associar um sistema comercial a um estabelecimento de outra empresa via `solicitacoes_emissao` | **Médio-Alto** (isolamento multiempresa) | Novo achado desta rodada — requer ajuste de schema antes do RLS, não é um bug de implementação da Etapa 2 (a tabela já nasceu assim, a lacuna é do desenho, não da execução) |
| 2 | Ausência de trigger/mecanismo que popule `usuarios` a partir de `auth.users` | Médio (bloqueia RLS funcionar na prática, não é vulnerabilidade em si) | Novo achado — necessário antes de RLS ser útil |
| 3 | Backup da KEK ainda não implementado (decisão #5) | **Alto** (perda irreversível de certificados/CSC) | Já conhecido (`LEVANTAMENTO_TECNICO.md` 8.1.1) — reforçado aqui como o item mais urgente frente à Etapa 6 |
| 4 | `PDFKit` com CVE sem correção publicada | Médio (mitigável, sem dado de cliente em risco direto) | Já conhecido — sem mudança nesta rodada |
| 5 | Validação da assinatura só por implementações internas, não por ferramenta externa de terceiros | Médio (gap de robustez de prova, não vulnerabilidade ativa) | Já era pendência — detalhado e com proposta concreta (`xmlsec1`) nesta rodada |
| 6 | Achado anterior sobre `@xmldom/xmldom` | — | **Corrigido — não era um risco real** (seção 3) |

Nenhum risco crítico/urgente além do já conhecido (KEK). Nenhum segredo exposto.

---

## 8. Pendências que bloqueiam a Etapa 6

1. **Decisão #5 (estratégia de backup da KEK)** — resolvida e, idealmente, implementada antes de qualquer certificado real ser carregado, o que a primeira chamada de Etapa 6 (mTLS) já exigiria.
2. **Certificado real + credenciamento do cliente de MG** (CNAE confirmado, SIARE, CSC de homologação) — pendências já registradas em `LEVANTAMENTO_TECNICO.md` seção 9/`PLANO_DE_EXECUCAO.md` seção 5.3, não resolvidas nesta rodada, nem fiscalmente possíveis de resolver por mim.
3. **Validação externa da assinatura por ferramenta de terceiros** (`xmlsec1` ou equivalente) — recomendada, não implementada; não é estritamente bloqueante (o teste de Status Serviço nem assina XML), mas é pré-requisito antes de assinar qualquer XML real de cliente (seção 12.5 do levantamento).
4. **Correção do schema de `sistemas_comerciais`** — não bloqueia tecnicamente uma chamada simples de "Status Serviço" (que nem usa essa tabela), mas bloqueia qualquer fluxo real de emissão via sistema comercial (Etapa 7 em diante) se não for corrigida antes.

**Nada acima impede, por si só, uma chamada de teste simples tipo "Status Serviço" a partir da máquina local, desde que exista um certificado de homologação real do cliente de MG** — mas esse certificado depende das pendências fiscais (item 2), que não são técnicas.

---

## 9. Recomendações priorizadas

1. Resolver a decisão #5 (backup da KEK) — é a única das seis decisões pendentes que bloqueia de verdade o início seguro da Etapa 6.
2. Corrigir o schema de `sistemas_comerciais` (adicionar vínculo com empresa) antes de desenhar RLS para ela, e escrever o trigger `auth.users → usuarios`.
3. Resolver as pendências fiscais não técnicas (CNAE, SIARE, CSC) — sem ação possível da minha parte, dependem de você/cliente/contador.
4. Rodar `xmlsec1` (ou equivalente) como segunda verificação de assinatura verdadeiramente externa, antes de considerar a Etapa 4 definitivamente encerrada.
5. Só depois disso, desenhar e aplicar RLS de fato (seção 2), com teste real de que um usuário de uma empresa não enxerga dados de outra.
6. Decisões #1, #2, #3, #4, #6 podem continuar pendentes sem bloquear o próximo passo técnico.

---

## 10. Estimativa de custos futuros (quando aplicável)

Nenhum valor novo além do já registrado em `LEVANTAMENTO_TECNICO.md` seção 11.7 e `PLANO_DE_EXECUCAO.md` seção 10. Nenhuma contratação foi feita ou é proposta nesta rodada. O único custo potencialmente mais próximo no tempo é o da VPS (decisão #2) — mas, como registrado na seção 5, a primeira chamada de teste da Etapa 6 ("Status Serviço") não exige necessariamente a VPS, podendo ser feita da máquina local primeiro.

---

## 11. Encerramento

**O que foi efetivamente verificado** (execução real, não leitura de relatório anterior): versões de dependências instaladas; `npm audit`; árvore de dependências do `xml-crypto`/`@xmldom/xmldom`; advisories reais (OSV + GitHub Security Advisories, cruzados por versão) do `@xmldom/xmldom`; árvore completa e histórico completo de commits do repositório GitHub real (busca por segredos); schema real das 20 tabelas via PostgREST; reprodutibilidade de todos os testes documentados (Etapas 3, 4, 5 e migration local).

**O que foi apenas recomendado, não executado**: toda a matriz de RLS (seção 2) — nenhuma policy foi criada, nenhuma tabela teve RLS habilitado; a correção de schema de `sistemas_comerciais`; o trigger `auth.users → usuarios`; a instalação/uso de `xmlsec1`; qualquer uma das seis decisões arquiteturais.

**Problemas encontrados**: 1 inconsistência real de schema (`sistemas_comerciais` sem vínculo de empresa); 1 lacuna de infraestrutura de Auth (sem trigger `usuarios`); 1 correção de um achado de segurança anterior que era falso positivo (`@xmldom/xmldom`); números de reprodutibilidade desatualizados em `RELATORIO_ETAPA_E.md` depois da adição de `BEGIN`/`COMMIT` à migration. **Nenhum segredo exposto.**

**Decisões que precisam da sua aprovação**: as seis decisões arquiteturais continuam todas pendentes (seção 5); a proposta de matriz de RLS (seção 2) precisa da sua revisão antes de qualquer implementação; a correção de schema de `sistemas_comerciais` precisa da sua aprovação antes de virar uma migration nova.

**O projeto está tecnicamente preparado para avançar?** Para a Etapa 6 **tecnicamente limitada a um teste de conectividade simples** (Status Serviço, sem assinar/transmitir nada de real), sim, desde que a decisão #5 (KEK) seja ao menos encaminhada e exista um certificado de homologação real do cliente de MG — isso depende de você e do cliente, não de mim. Para qualquer fluxo real de emissão (Etapa 7 em diante), não — faltam RLS, a correção de `sistemas_comerciais`, e as pendências fiscais da seção 5.3 do `PLANO_DE_EXECUCAO.md`.

**Arquivos criados ou alterados nesta rodada**:
- Criado: `RELATORIO_CONSOLIDACAO_TECNICA.md` (este arquivo).
- Alterado (correções pontuais, histórico preservado): `RELATORIO_ETAPA_E.md` (nota de correção sobre o achado `@xmldom/xmldom` e sobre os números de reprodutibilidade da migration).
- Regenerados (efeito colateral de reexecutar os testes documentados para confirmar reprodutibilidade, sem nenhuma mudança de código): `tests/fixtures/xml-exemplos/nfce-exemplo.xml`, `tests/fixtures/xml-exemplos/nfce-exemplo-assinado.xml`, `tests/fixtures/xml-exemplos/resultado-validacao-xsd.txt`, `tests/fixtures/resultado-migration-local.txt`. **Não commitados ainda** — aguardando sua decisão (ver mensagem de encerramento no chat).
- **Nenhuma migration nova, nenhuma policy, nenhuma dependência instalada, nenhuma conexão nova.**

**Esta rodada é de auditoria, análise e documentação. Não representa autorização para avançar para a Etapa 6 ou realizar alterações estruturais.**

---

## 12. Adendo (Rodada 9) — Implementação autorizada e aplicada no Supabase real

Depois da entrega deste relatório, o usuário autorizou explicitamente implementar e aplicar no Supabase real quatro itens que aqui estavam só propostos: a decisão da KEK, a correção de `sistemas_comerciais`, o trigger `auth.users→usuarios` e a matriz de RLS completa.

### 12.1 Decisão da KEK — aprovada, procedimento registrado

Decisão nº 5 aprovada: cópia cifrada offline. Como nenhuma KEK real existe ainda (nenhum certificado real foi armazenado), não havia nada a cifrar/guardar fisicamente — o procedimento (5 passos) foi registrado em `LEVANTAMENTO_TECNICO.md` seção 8.1.1 e `PLANO_DE_EXECUCAO.md` seção 4.5, para ser seguido a partir do momento em que a primeira KEK real for gerada.

### 12.2 Migrations aplicadas no Supabase real

- **`0002_corrige_sistemas_comerciais_e_trigger_auth.sql`**: adiciona `sistemas_comerciais.empresa_id` (NOT NULL, tabela vazia, sem backfill necessário) e cria o trigger `on_auth_user_created` (SECURITY DEFINER) que popula `public.usuarios` a partir de `auth.users`.
- **`0003_habilita_rls.sql`**: habilita RLS nas 20 tabelas e cria as policies da matriz da seção 2.2, com 4 funções auxiliares (`minhas_empresas`, `minhas_empresas_admin`, `meus_estabelecimentos`, `meus_documentos`).
- **`0004_grants_de_base.sql`**: **achado real descoberto durante a verificação**, não previsto nesta proposta original — ver 12.3.

Aplicadas pelo usuário via SQL Editor, na ordem acima.

### 12.3 Achado real durante a verificação: GRANTs de base nunca existiram

Ao testar de fato (não apenas confiar no "sucesso" relatado da migration), uma consulta real via REST a `empresas`/`estabelecimentos` com `service_role` retornou **`permission denied for table empresas` (código Postgres 42501)** — um erro de `GRANT`, não de RLS. Investigação confirmou: **nenhuma migration desde a 0001 jamais deu `GRANT` explícito a nenhum papel** em nenhuma tabela. RLS e `GRANT` são camadas independentes — `service_role` tem o atributo `BYPASSRLS` no Supabase, mas isso só dispensa a filtragem de linhas da RLS, não o `GRANT` de privilégio básico para tocar a tabela. Esse problema **provavelmente existia desde a Etapa 2**, só não havia sido notado porque todas as verificações anteriores usavam apenas a introspecção OpenAPI do PostgREST (que não exige `GRANT` de linha), nunca uma consulta real de dados. Corrigido com a migration `0004`, que também usa `ALTER DEFAULT PRIVILEGES` para que tabelas futuras já nasçam com os grants corretos.

### 12.4 Verificação real de isolamento entre empresas (não apenas assumida)

Criados, via `service_role`, dois registros **fictícios** de teste — "EMPRESA TESTE RLS A" e "EMPRESA TESTE RLS B" — e dois usuários fictícios via Admin Auth API (`teste-rls-a@motor-fiscal-teste.invalid`, `teste-rls-b@motor-fiscal-teste.invalid`), cada um vinculado a uma das empresas via `usuarios_empresas`. Login real de cada um via `/auth/v1/token`, obtendo um JWT de verdade. Testes executados com esses JWTs (resultados reais, não hipotéticos):

| Teste | Resultado esperado | Resultado real |
|---|---|---|
| Trigger `auth.users→usuarios` dispara ao criar os 2 usuários | Linha criada automaticamente em `usuarios` | ✅ Confirmado |
| Usuário A lista `empresas` | Só vê a empresa A | ✅ Confirmado (array com 1 item, a própria) |
| Usuário A busca a empresa B diretamente pelo ID | Lista vazia (não erro) | ✅ Confirmado |
| Usuário B lista `empresas` | Só vê a empresa B | ✅ Confirmado |
| Usuário A lê `certificados` (tabela sem nenhuma policy) | Lista vazia, HTTP 200 | ✅ Confirmado |
| Usuário A tenta `INSERT` em `empresas` (sem policy de insert) | Bloqueado | ✅ Confirmado — HTTP 403, "new row violates row-level security policy" |
| Usuário A insere `produto_fiscal` na própria empresa | Permitido | ✅ Confirmado — HTTP 201 |
| Usuário A tenta inserir `produto_fiscal` na empresa B | Bloqueado | ✅ Confirmado — HTTP 403 |
| `anon` (sem login) lista `empresas` | Bloqueado | ✅ Confirmado — HTTP 401, "permission denied" |

**Todos os 9 testes passaram exatamente como desenhado.** Nenhum resultado foi assumido — cada linha da tabela acima corresponde a uma chamada HTTP real, feita nesta sessão.

### 12.5 Limpeza

Todos os dados fictícios de teste (2 empresas, 1 produto, 2 vínculos `usuarios_empresas`, 2 linhas em `usuarios`, 2 usuários de `auth.users`) foram **excluídos ao final** — confirmado por nova consulta que o projeto Supabase real voltou ao estado vazio (sem dado de teste, sem dado de cliente real).

### 12.6 O que isso muda nas pendências anteriores

- Decisão nº 5 (KEK): de "pendente" para "aprovada" (seção 5 original).
- Achado "sistemas_comerciais sem empresa_id" (seção 2.3, item 1): corrigido.
- Achado "sem trigger auth.users→usuarios" (seção 2.3, item 2): corrigido e testado.
- RLS (proposta da seção 2.2): aplicada e verificada com teste real de isolamento — deixa de ser só proposta.
- **Novo achado, não previsto**: ausência de `GRANT` de base desde a Etapa 2 (seção 12.3) — corrigido.
- Itens que continuam pendentes, sem mudança: as outras 5 decisões arquiteturais; o runbook mais amplo de continuidade (8.1.2); validação externa da assinatura (`xmlsec1`); todas as pendências fiscais não técnicas (CNAE, SIARE, CSC).

**Etapa 6 continua não iniciada.** Esta implementação foi de segurança/infraestrutura do Supabase, não de comunicação com a SEFAZ.
