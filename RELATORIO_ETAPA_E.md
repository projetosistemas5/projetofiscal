# Relatório da Etapa E — Implementação Local Controlada (Etapas 1 a 5)

Rodada 8 do projeto Motor Fiscal. Escopo autorizado: **exclusivamente as etapas 1 a 5 do `PLANO_DE_EXECUCAO.md`**, em ambiente local, sem certificado real, sem transmissão, sem conexão a Supabase/GitHub/Vercel/VPS e sem contratação de qualquer serviço. Este relatório documenta o que foi efetivamente executado e testado — nenhum resultado abaixo foi simulado ou assumido sem execução real.

---

## 1. O que foi implementado em cada etapa

### Etapa 1 — Estruturação do monorepo
Criada a estrutura de diretórios prevista na arquitetura (`LEVANTAMENTO_TECNICO.md`, seção 2): `apps/admin` (placeholder — interface administrativa é etapa 10, fora de escopo), `apps/fiscal-api` (placeholder parcial — servidor HTTP é etapa 6+, fora de escopo), `packages/shared`, `packages/fiscal-core`, `packages/database`, `supabase/migrations`, `supabase/seed`, `tests/fixtures`. Configurado `npm workspaces` na raiz, `tsconfig.base.json` compartilhado, `.gitignore` (excluindo certificados/chaves mesmo fictícios) e `.env.example` (só nomes de variáveis, nenhum valor). Repositório Git **inicializado localmente** (`git init`, config local de nome/e-mail só deste repositório) — **nenhum commit foi criado** (não solicitado nesta rodada) e **nenhum remoto foi configurado/conectado** (GitHub permanece fora de escopo).

### Etapa 2 — Modelagem inicial do banco de dados (ambiente local)
Escrita a migration `supabase/migrations/0001_init.sql`, cobrindo todas as 19 tabelas da seção 8 do `LEVANTAMENTO_TECNICO.md` (empresas, estabelecimentos, certificados, csc_historico, configuracoes_fiscais, produtos_fiscais, regras_tributarias, series, numeracao_controle, sistemas_comerciais, api_keys, solicitacoes_emissao, documentos_fiscais, itens_documento, eventos_fiscais, protocolos_transmissao, logs_transmissao, fila_processamento, usuarios/usuarios_empresas), com as correções já documentadas no levantamento (CNPJ 14 dígitos, `payload_hash`, `modelo` na chave de unicidade, `vigencia_fim` + exclusion constraint em `regras_tributarias`, campos de preço de gôndola em `itens_documento`).

**Impedimento registrado**: não há Docker nem Postgres instalado neste ambiente (verificado — ver seção 9). Instalar qualquer um dos dois significaria instalar software de sistema, não autorizado nesta rodada. A migration foi então testada contra **pg-mem** (motor Postgres-compatível em memória, 100% local, dependência apenas de projeto/`npm`, sem Docker, sem serviço externo) — ver resultado detalhado na seção 4 abaixo. **RLS não foi incluído nesta migration**: depende de `auth.uid()` do Supabase Auth, que só existe num projeto Supabase real (ainda não criado — decisão pendente da seção 8.2 do levantamento).

### Etapa 3 — Geração de XML fictício de NFC-e modelo 65
Implementado `packages/fiscal-core/src/xml/buildNFCe.ts`, que monta um XML de NFC-e (grupos `ide`, `emit`, `det`, `total`, `transp`, `pag`) a partir de dados exclusivamente fictícios (`packages/shared/src/dadosFicticios.ts`). A estrutura de campos obrigatórios/opcionais de cada grupo foi levantada por **leitura direta do schema oficial** baixado nesta rodada (não por suposição) — ver seção 5. Emissão simulada como `tpEmis=1` (normal) — o fluxo de contingência (`tpEmis=9`) é a etapa 9 do plano, fora de escopo aqui.

### Etapa 4 — Teste local de assinatura digital do XML
Implementado `packages/fiscal-core/src/signing/` (extração de chave/certificado via `node-forge` + assinatura via `xml-crypto`, C14N plano + RSA-SHA1 + SHA-1, conforme MOC 7.0). Testado com um **certificado autoassinado e fictício**, gerado com `openssl` nesta rodada — nunca um certificado real de cliente. Resultado real na seção 6.

### Etapa 5 — Validação XSD
Implementado `packages/fiscal-core/src/validation/validarXsd.ts` usando `xmllint-wasm` contra os **schemas oficiais reais**, baixados do Portal Nacional da NF-e nesta rodada (pacote 010i v1.03) — nenhum schema inventado ou simplificado. Resultado real na seção 7.

---

## 2. Estrutura final de diretórios

```
Projeto Fiscal/
  LEVANTAMENTO_TECNICO.md
  PLANO_DE_EXECUCAO.md
  RELATORIO_ETAPA_E.md          <- este arquivo
  package.json / tsconfig.base.json / .gitignore / .env.example
  apps/
    admin/README.md              (placeholder - etapa 10, fora de escopo)
    fiscal-api/README.md         (placeholder parcial - etapa 6+, fora de escopo)
  packages/
    shared/            -> @motor-fiscal/shared (tipos/dados fictícios, zod)
    fiscal-core/        -> @motor-fiscal/fiscal-core (XML, assinatura, validação XSD)
    database/           -> @motor-fiscal/database (teste local da migration)
  supabase/
    migrations/0001_init.sql
    seed/                (vazio - sem dados reais a semear nesta fase)
  tests/
    fixtures/
      certificado-teste/   (certificado fictício autoassinado - nao versionado)
      xml-exemplos/        (XML fictício gerado, assinado e relatório de validação XSD)
      schemas/              (cópia dos XSDs oficiais baixados nesta rodada)
      resultado-migration-local.txt
```

---

## 3. Tecnologias e versões utilizadas

Todas reconfirmadas no registro npm e na base OSV **no momento da instalação** (não reaproveitadas de memória/sessões anteriores):

| Pacote | Versão instalada | Licença | Vulnerabilidades (OSV, nesta rodada) |
|---|---|---|---|
| Node.js (ambiente) | v24.20.0 | — | — |
| npm | 11.19.0 | — | — |
| TypeScript | 7.1.2 | Apache-2.0 | 0 |
| zod | 4.6.7 | MIT | 0 |
| xmlbuilder2 | 5.1.5 | MIT | 0 |
| xml-crypto | 6.4.0 | MIT | 0 (ver ressalva sobre dependência transitiva na seção 8) |
| node-forge | 1.7.0 | (BSD-3-Clause OR GPL-2.0) — adotar BSD-3-Clause | 0 |
| xmllint-wasm | 5.3.0 | MIT | 0 |
| pg-mem (devDependency, só teste local) | 3.0.14 | MIT | 0 |
| @types/node | 24.19.5 | — | — |
| @types/node-forge | 1.3.14 | — | — |

`npm audit` ao final da rodada (workspace inteiro): **0 vulnerabilidades**. Ver seção 8 para uma ressalva importante sobre esse resultado.

---

## 4. Modelagem inicial criada e resultado real do teste local (Etapa 2)

Migration completa em `supabase/migrations/0001_init.sql` (25 instruções SQL). Testada em `pg-mem` instrução por instrução, cada uma em **processo filho isolado com timeout** (necessário porque uma primeira tentativa, em processo único, travou ao encontrar um corpo PL/pgSQL, sem erro e sem retorno — risco já eliminado no script final, `packages/database/scripts/testarMigrationLocal.mjs`).

**Resultado real (gravado em `tests/fixtures/resultado-migration-local.txt`): 21 de 25 instruções aplicadas com sucesso.**

As 4 que falharam são, comprovadamente, **limitações do próprio pg-mem** (motor de teste em memória), não erros da migration:
1. `CREATE EXTENSION btree_gist` — pg-mem não implementa extensões.
2. `CREATE FUNCTION ... LANGUAGE plpgsql` — pg-mem não suporta corpos PL/pgSQL.
3. `CREATE TRIGGER` — o parser do pg-mem não reconhece a sintaxe de trigger.
4. `EXCLUDE USING gist (...)` em `regras_tributarias` — o parser do pg-mem não reconhece exclusion constraints.

Todas as 19 tabelas e os 2 índices foram criados com sucesso, incluindo chaves estrangeiras, `UNIQUE`, `CHECK` e `DEFAULT` — ou seja, a **estrutura relacional do schema foi validada**, exceto os 4 recursos acima, que exigem um Postgres real (Supabase) para serem verificados. Isso fica registrado como pendência explícita (seção 9).

Durante este teste, dois **bugs reais da migration** (não do pg-mem) foram encontrados e corrigidos:
- Um `CHECK` constraint usava uma subquery (`CHECK (left(cnpj,8) = (SELECT ... FROM empresas ...))`) — **Postgres não permite subquery em CHECK constraint**, isso falharia da mesma forma num Postgres real. Corrigido substituindo por um trigger (`trg_valida_cnpj_raiz`).
- Um comentário SQL continha um `;` literal no meio do texto, o que confundiu o divisor de instruções do próprio script de teste (não a migration em si) — corrigido reescrevendo o comentário.

---

## 5. Exemplo de XML fictício gerado (Etapa 3)

Arquivo: `tests/fixtures/xml-exemplos/nfce-exemplo.xml` (2010 bytes). Chave de acesso fictícia gerada na última execução: `31261211111111000191650010000000011677252881` (dígito verificador calculado por módulo 11, conforme MOC) — o `cNF` é aleatório a cada execução, então a chave muda a cada vez que o script roda; isso é esperado e não indica inconsistência. Dados fictícios: emitente "EMPRESA FICTICIA DE TESTES LTDA" (CNPJ `11111111000191`), 1 item ("PRODUTO FICTICIO DE TESTE", NCM `61091000`, CFOP `5102`), CRT=3 (Regime Normal, CST=00 no ICMS — corrigido nesta rodada: a primeira versão usava CSOSN, que é exclusivo do Simples Nacional, incompatível com CRT=3).

Comando para reproduzir: `node packages/fiscal-core/dist/scripts/gerarXmlExemplo.js` (após `npm run build -w @motor-fiscal/fiscal-core`).

---

## 6. Resultado real do teste de assinatura (Etapa 4)

Executado com o certificado de teste fictício (`tests/fixtures/certificado-teste/`). Duas verificações independentes, ambas **efetivamente executadas**:

1. **`xml-crypto.checkSignature()`** (valida referência/digest + assinatura): **APROVADA**.
2. **Verificação manual com `crypto` nativo do Node** (RSA-SHA1 sobre o `SignedInfo`/`SignatureValue` extraídos do XML assinado — segunda implementação, independente do caminho interno do xml-crypto): **APROVADA**, após corrigir um bug na minha própria reimplementação da canonicalização (faltava a regra do Canonical XML que expande tags vazias `<X .../>` em pares `<X ...></X>` antes de verificar a assinatura).

**Teste negativo (sanity check)**: alterar um valor no XML assinado (`vNF`) e tentar validar a assinatura resultou corretamente em `false` — confirma que a verificação é real e detecta adulteração, não é um "sempre verdadeiro".

**Não executado nesta rodada**: validação contra um validador de referência **externo** (ex.: validador de homologação/ENCAT) — exige rede/ferramenta de terceiros fora do escopo local autorizado. Fica registrado como pendência obrigatória antes de assinar qualquer XML de cliente real (já estava assim no `LEVANTAMENTO_TECNICO.md`, seção 12.5).

Arquivo gerado: `tests/fixtures/xml-exemplos/nfce-exemplo-assinado.xml`. Reproduzir: `node packages/fiscal-core/dist/scripts/testarAssinatura.js`.

---

## 7. Resultado real da validação XSD (Etapa 5)

Schemas oficiais baixados nesta rodada do Portal Nacional da NF-e (pacote 010i v1.03, publicado 18/12/2026) — hash SHA-256 do `.zip`: `dcc86a2234395c6bb8ef8d45ca78adadc41bc384893c96dbf6100bafa134ce61` (preenche a pendência de rastreabilidade do `LEVANTAMENTO_TECNICO.md`, seção 14, que registrava "arquivo ainda não baixado"). Cópia em `tests/fixtures/schemas/` (ver `README.md` ali).

**Primeira tentativa: REPROVADA** — erro real do `xmllint-wasm`: `verProc` excedia o `maxLength=20` do schema oficial (eu havia usado um valor de 25 caracteres). Corrigido.

**Segunda tentativa, após a correção: APROVADA — 0 erros.**

**Teste negativo (sanity check)**: alterar `<mod>65</mod>` para `<mod>999</mod>` no XML e revalidar resultou corretamente em erro de schema (`enumeration` violado) — confirma que a validação é real.

Relatório completo: `tests/fixtures/xml-exemplos/resultado-validacao-xsd.txt`. Reproduzir: `node packages/fiscal-core/dist/scripts/validarXsd.js`.

---

## 8. Problemas encontrados e soluções (resumo consolidado)

| # | Problema | Como foi encontrado | Solução |
|---|---|---|---|
| 1 | `verProc` excedia `maxLength=20` do schema oficial | Erro real do `xmllint-wasm` (Etapa 5) | Valor encurtado para 18 caracteres |
| 2 | Item usava CSOSN com CRT=3 (Regime Normal) — incompatível (CSOSN é exclusivo do Simples Nacional) | Revisão antes de gerar o XML | Trocado para CST (ICMS00) |
| 3 | `CHECK` com subquery em `estabelecimentos` (Postgres não permite) | Teste local com pg-mem (Etapa 2) | Substituído por trigger |
| 4 | Comentário SQL com `;` interno confundindo o divisor de instruções do script de teste | Teste local com pg-mem (Etapa 2) | Comentário reescrito sem `;` |
| 5 | Minha reimplementação manual de verificação de assinatura (crypto nativo) falhava | Teste negativo intencional (Etapa 4) | Faltava expandir tags vazias por C14N — corrigido |
| 6 | **Achado de segurança novo, não previsto no `LEVANTAMENTO_TECNICO.md`**: `xml-crypto` depende transitivamente de `@xmldom/xmldom@0.8.15`, que tem **17 advisories abertos no OSV mesmo na versão mais recente (0.9.12)** — injeção via serialização (DOCTYPE/comentário/PI/CDATA/nome de elemento-atributo) e DoS/ReDoS. `npm audit` não acusa nada (ver abaixo) | Verificação de dependências antes de importar `@xmldom/xmldom` diretamente no meu próprio código (Etapa 4) | Evitado como dependência direta (usei `loadSignature()` com string, que o `xml-crypto` aceita, em vez de montar um DOM eu mesmo). **Não elimina o risco**: `xml-crypto` usa `@xmldom/xmldom` internamente de qualquer forma. Risco neste teste é baixo (XML gerado por nós, sem DOCTYPE, sem conteúdo de terceiros) — mas deve ser registrado como achado pendente no `LEVANTAMENTO_TECNICO.md` antes de usar `xml-crypto` para validar XML recebido de fontes externas |
| 7 | `npm audit` reporta **0 vulnerabilidades** para o workspace inteiro, mas consulta direta à API do OSV para `@xmldom/xmldom` retorna 17 advisories | Comparação entre as duas fontes nesta rodada | Registrado como discrepância a monitorar — `npm audit` parece não refletir ainda esses advisories específicos; **não tratar "0 vulnerabilidades" do `npm audit` como garantia absoluta**, continuar consultando o OSV/GHSA diretamente antes de decisões de segurança |
| 8 | Ambiente sem Docker/Postgres/psql | Verificação de ferramentas disponíveis antes de iniciar a Etapa 2 | Registrado como impedimento (seção 9); migration validada via pg-mem em vez de Postgres real |
| 9 | pg-mem travou (sem erro, sem retorno) ao processar um corpo PL/pgSQL em processo único | Primeira tentativa de rodar a migration inteira de uma vez | Script reescrito para isolar cada instrução em processo filho com timeout de 8s; o processo filho é encerrado de fora se travar, sem deixar o terminal preso |

---

## 9. Pendências e impedimentos

- **Docker e Postgres/psql não estão instalados neste ambiente** (confirmado por checagem direta). Instalá-los está fora do escopo autorizado (instalação de software de sistema). Consequência: a migration foi validada estruturalmente via pg-mem, não contra um Postgres real — os 4 recursos da seção 4 (extensão `btree_gist`, função/trigger PL/pgSQL, exclusion constraint) **permanecem não verificados** e precisam ser testados contra um Postgres/Supabase real antes da aprovação final da Etapa 2.
- **Achado de segurança novo** (item 6 da tabela acima): `@xmldom/xmldom` com 17 advisories abertos, dependência transitiva de `xml-crypto`. Não estava no `LEVANTAMENTO_TECNICO.md` — recomendo incorporá-lo como um achado adicional (ex.: F19) antes da aprovação final, já que pode mudar a avaliação de risco de `xml-crypto` registrada na seção 12.2 do levantamento.
- **Validação contra um validador externo de referência** (ENCAT/homologação) para a assinatura XML continua pendente — exige rede/ferramenta de terceiros, fora do escopo local desta rodada (já era uma pendência conhecida, seção 12.5 do levantamento).
- **RLS (Row Level Security)** não foi incluído na migration local — depende de um projeto Supabase real (`auth.uid()`), que ainda não existe (decisão pendente, seção 8.2 do levantamento). Fica para quando esse projeto for criado.
- **CNPJ alfanumérico (NT 2026.004)**: a migration ainda assume CNPJ só numérico (`CHECK (char_length(cnpj) = 14)`, sem checar o formato). Registrado como ajuste futuro, não bloqueante nesta fase (já estava anotado no levantamento).

Nenhuma destas pendências foi resolvida nesta rodada — ficam explicitamente em aberto.

---

## 10. O que não foi executado por estar fora do escopo

- Qualquer conexão real a Supabase, GitHub, Vercel ou VPS.
- Qualquer contratação de serviço (VPS, DDoS, hospedagem).
- Qualquer uso de certificado digital real de cliente.
- Qualquer transmissão a SEFAZ (homologação ou produção) — não existe nenhum código de comunicação SOAP nesta rodada (isso é a etapa 6 do `PLANO_DE_EXECUCAO.md`).
- Qualquer emissão fiscal real.
- Interface administrativa (`apps/admin`) — etapa 10, não implementada; só um placeholder foi criado.
- Geração de DANFE/QR Code (`PDFKit`/`qrcode`) — etapa 8, não implementada nesta rodada.
- Fluxo de contingência offline (`tpEmis=9`) — etapa 9, não implementado; o XML de exemplo usa emissão normal (`tpEmis=1`).
- As 6 decisões pendentes de aprovação (Supabase único/separado, provedor de VPS, add-on DDoS, `node-forge`/nativo, estratégia de KEK, biblioteca de PDF) continuam pendentes — nenhuma foi decidida ou assumida nesta rodada.

---

## 11. Como reproduzir os testes localmente

```bash
# 1) instalar dependências do workspace (nenhuma delas contratada/paga - tudo npm publico)
npm install

# 2) build dos pacotes TypeScript
npm run build -w @motor-fiscal/shared
npm run build -w @motor-fiscal/fiscal-core

# 3) Etapa 3 - gerar XML ficticio
node packages/fiscal-core/dist/scripts/gerarXmlExemplo.js

# 4) Etapa 4 - assinar e verificar (duas verificacoes independentes)
node packages/fiscal-core/dist/scripts/testarAssinatura.js

# 5) Etapa 5 - validar contra os schemas oficiais baixados nesta rodada
node packages/fiscal-core/dist/scripts/validarXsd.js

# 2 (banco) - testar a migration local contra pg-mem (sem Docker/Postgres)
# Encerra com exit code 1 propositalmente, porque 4 das 25 instrucoes falham por
# limitacao do pg-mem (secao 4) - isso e o resultado esperado, nao uma falha de execucao.
npm run test:migration-local -w @motor-fiscal/database
```

Todos os comandos acima rodam 100% localmente, sem rede (exceto o download já feito dos schemas oficiais, que ficou salvo em `tests/fixtures/schemas/`) e sem qualquer credencial.

---

## 12. Critério de encerramento

As etapas 1 a 5 do `PLANO_DE_EXECUCAO.md` foram executadas e os resultados reais (não simulados) estão documentados acima. **O trabalho é interrompido aqui, conforme autorizado — a etapa 6 (comunicação SOAP com a SEFAZ) não foi iniciada.**

**Esta rodada não autoriza homologação real nem produção.** O projeto continua em implementação local controlada até nova autorização expressa do usuário.
