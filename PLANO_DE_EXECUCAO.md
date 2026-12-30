# Plano de Execução — Motor Fiscal

Documento complementar ao `LEVANTAMENTO_TECNICO.md` (fonte de toda a fundamentação técnica, fiscal e regulatória — este plano não repete evidências já registradas lá, apenas referencia as seções pertinentes). Elaborado na Rodada 7, exclusivamente como planejamento — **nenhum código foi escrito, nenhuma dependência instalada, nenhum serviço externo conectado ou contratado**.

**Status do projeto: em planejamento. Este documento não constitui aprovação para iniciar a implementação — a aprovação é exclusiva do usuário.**

---

## 1. Objetivo e escopo do Motor Fiscal

**Objetivo**: motor de emissão fiscal (NFC-e, modelo 65) de uso próprio, a ser integrado aos sistemas de gestão do próprio desenvolvedor — não é um produto comercializado isoladamente a terceiros.

**Escopo desta fase**:
- Emissão de NFC-e (modelo 65) para SEFAZ-MG, ambiente de **homologação**.
- Cliente-piloto: empresa estabelecida em Minas Gerais.
- Contingência: apenas offline (`tpEmis=9`); EPEC não habilitado sem confirmação específica de MG.
- QR Code versão 2.00 (CSC), não a 3.00.

**Fora de escopo nesta fase** (registrado para evitar expansão indevida):
- Emissão em produção (só mediante autorização expressa — Etapa H).
- NF-e modelo 55.
- Regras fiscais de qualquer UF além de MG (inclusive SC, onde o desenvolvedor está sediado).
- Regimes tributários diferentes de CRT=3 (Regime Normal) — Simples Nacional/MEI ficam fora até confirmação do regime real do cliente.
- Qualquer das 6 decisões pendentes de aprovação (seção 4 abaixo) sendo tratada como decidida.

---

## 2. Arquitetura — aprovada ou pendente de aprovação

**A arquitetura proposta na seção 2 do `LEVANTAMENTO_TECNICO.md` está, até o momento, apenas proposta — não há aprovação formal registrada.** Resumo:

- Monorepo com `/apps/admin` (Next.js/React/TS, Vercel), `/apps/fiscal-api` (Node.js/TS, backend fiscal dedicado — **não** Vercel Functions nem Supabase Edge Functions), `/packages` (database, shared, fiscal-core), `/supabase` (migrations/seed), `/docs`, `/tests`.
- Justificativa já documentada (mTLS com certificado de cliente, validação XSD, processamento assíncrono com fila, segurança de certificados) — ver seção 2 do levantamento.

**Pendência que afeta diretamente a arquitetura**: a decisão sobre projeto Supabase único vs. dois projetos separados (homologação/produção — seção 8.2 do levantamento, decisão pendente nº 1 abaixo) muda como o `/supabase` do monorepo é estruturado e como as migrations são aplicadas. **Recomendação técnica**: tratar a arquitetura acima como aprovada **na sua estrutura geral** (monorepo, separação de responsabilidades, backend fiscal fora de serverless), mas manter a decisão de 1 ou 2 projetos Supabase como aberta até aprovação explícita — ela não exige redesenhar a arquitetura, só muda a quantidade de credenciais/migrations a manter.

---

## 3. Tecnologias previstas

Resumo do que está detalhado na seção 3 e seção 12 do levantamento. Nenhuma versão abaixo foi instalada.

| Camada | Tecnologia | Observação de status |
|---|---|---|
| Frontend administrativo | Next.js + React + TypeScript (Vercel) | Sem ressalvas |
| Backend fiscal | Node.js (ambiente atual: v24.20.0) + TypeScript | `crypto.parsePKCS12()` nativo não disponível nesta versão (precisa v24.22.0+); não há bump de versão previsto nesta fase |
| Banco de dados | Supabase (Postgres, Auth, Storage, RLS) | Estrutura de 1 ou 2 projetos pendente (decisão nº 1) |
| Construção de XML | `xmlbuilder2` 5.1.5 | Sem pendência |
| Assinatura XML-DSig | `xml-crypto` 6.4.0 | **Pendente de teste de compatibilidade com XML de referência** (seção 12.5) antes de assinar qualquer documento real |
| Leitura de certificado A1 | `node-forge` 1.7.0 (restrito à extração de chave/PFX) | Alternativa nativa registrada, não decidida (decisão nº 4) |
| Validação XSD | `xmllint-wasm` 5.3.0 | Reconfirmar versão do pacote de schemas (010i ou mais novo) antes de implementar |
| QR Code | `qrcode` 1.5.4 | Sem vulnerabilidade conhecida, mas sem commits desde 08/2024 — identificar fallback (seção 12.4a) |
| Geração de PDF (DANFE) | `PDFKit` 0.21.0 | **CVE-2026-151173 sem correção publicada** — mitigação obrigatória (nunca embutir fonte externa); decisão de manter ou trocar pendente (decisão nº 6) |
| Filas/processamento assíncrono | Outbox no próprio Postgres/Supabase (sem Redis nesta fase) | Sem pendência |
| Hospedagem do backend fiscal | VPS não gerenciada, 2 vCPU/4 GB/50 GB NVMe, Ubuntu 24.04, Docker+Compose | Provedor não contratado (decisão nº 2) |

---

## 4. Decisões pendentes — recomendação técnica (não aprovação)

As seis decisões da seção 9 do levantamento, revisadas para o estágio atual do projeto. **Nenhuma está aprovada. A coluna "Decisão" é sempre "pendente" até manifestação explícita do usuário.**

### 4.1. Projeto Supabase único vs. dois projetos separados (homologação/produção)

- **Recomendação**: dois projetos separados.
- **Por quê**: isolamento físico de dados (elimina por construção o risco de um `WHERE ambiente=...` esquecido misturar dado de teste com dado fiscal real), mais defensável perante auditoria fiscal, e **sem custo adicional hoje** — o Free Plan do Supabase já inclui 2 projetos (confirmado em `supabase.com/pricing`).
- **Risco de não decidir**: continuar com a arquitetura implícita de projeto único por omissão, sem essa ter sido uma escolha deliberada.
- **Consequência de adotar**: duas bases de credenciais e dois conjuntos de migrations a manter sincronizados (risco operacional de *drift*, mitigável com disciplina de CI/CD futura).
- **Decisão**: pendente.

### 4.2. Provedor de VPS

- **Recomendação**: entre os quatro provedores comparados (seção 11.1), **Vultr** é o único com datacenter em São Paulo, relevante para latência frente ao SLA de referência da SEFAZ (<30s em 85% do tempo). Plano mais próximo da configuração definida pelo usuário: `vc2-2c-4gb` (2 vCPU/4 GB/80 GB, US$30/mês).
- **Risco**: SLA de 100% da Vultr exclui explicitamente API/painel/DNS/DDoS; Hetzner/DigitalOcean/Contabo são mais baratos mas sem região no Brasil.
- **Consequência financeira**: ver tabela de custos por fase (seção 8 abaixo).
- **Decisão**: pendente — nenhum provedor contratado.

### 4.3. Contratação do add-on de proteção DDoS

- **Recomendação**: não contratar nesta fase piloto de baixo tráfego; aceitar o risco residual e reavaliar antes de operar com mais clientes ou volume relevante.
- **Risco de não contratar**: exposição a indisponibilidade por ataque DDoS sem cobertura de SLA (nenhum provedor comparado cobre DDoS de camada 7 de forma gratuita).
- **Custo se contratado**: +US$10/mês (Vultr).
- **Decisão**: pendente.

### 4.4. `node-forge` vs. `crypto.parsePKCS12()` nativo

- **Recomendação**: manter `node-forge@^1.7.0` (uso restrito à extração de chave/certificado) nesta fase.
- **Por quê**: o nativo exige atualização do Node (v24.20.0 → v24.22.0+, dentro da mesma LTS, mas ainda uma mudança de ambiente não autorizada nesta rodada) e testes de compatibilidade com certificado ICP-Brasil real, que só podem ser feitos na implementação.
- **Risco de manter node-forge**: histórico extenso de CVEs, com onda recente de ~20+ advisories corrigidos apenas nas versões 1.5.0–1.7.0 publicadas nos últimos dias — maturidade da correção ainda não comprovada em produção por terceiros.
- **Decisão**: pendente — pode ser revisitada **durante a implementação**, após teste com certificado real, sem bloquear o início do desenvolvimento.

### 4.5. Estratégia definitiva de backup/recuperação da KEK

- **Recomendação**: cópia cifrada offline (fora da VPS), com rotina documentada de atualização a cada rotação de KEK, para o volume atual (1 cliente piloto).
- **Risco de não ter backup**: perda da VPS sem backup da KEK torna **todos** os certificados e CSC de todos os clientes permanentemente indecifráveis — perda de disponibilidade irreversível, não um vazamento.
- **Evolução futura**: migrar para secret manager dedicado se o número de clientes crescer.
- **Decisão**: **✅ Aprovada (Rodada 9)** — procedimento (5 passos) registrado em `LEVANTAMENTO_TECNICO.md` seção 8.1.1. Ainda não executável fisicamente (nenhuma KEK real existe, nenhum certificado real foi armazenado) — passa a valer a partir do momento em que a primeira KEK real for gerada. O runbook mais amplo de continuidade operacional (8.1.2) continua pendente.

### 4.6. Biblioteca definitiva de geração de PDF (`PDFKit` vs. alternativa)

- **Recomendação**: manter `PDFKit`, com a mitigação obrigatória (nunca embutir fonte de origem externa/não controlada pelo projeto) enquanto não há correção publicada para `CVE-2026-151173`.
- **Risco**: vulnerabilidade confirmada (NVD), sem versão corrigida publicada no npm até a data da auditoria.
- **Gatilho de reavaliação**: se uma versão corrigida não for publicada antes do início da geração real de DANFE, reavaliar troca de biblioteca.
- **Decisão**: pendente.

---

## 5. Pendências documentais — classificação por fase

### 5.1. Obrigatórias antes do desenvolvimento local (Etapa E)

**Nenhuma pendência documental bloqueia o início do desenvolvimento local simulado** (dados fictícios, sem certificado real, sem assinatura real, sem transmissão real, sem conexão a serviços externos). Confirmado: pesquisa de hospedagem (seção 11), avaliação de bibliotecas (seção 12) e auditoria técnica completa (Rodada 6) já concluídas. As seis decisões pendentes (seção 4 acima) **não bloqueiam** código e testes locais — elas bloqueiam apenas as ações que dependem diretamente delas (criar projeto Supabase real, contratar VPS, decidir biblioteca definitiva antes de testar com certificado real).

### 5.2. Podem ser resolvidas durante a implementação (não são pendência documental antecipada)

- Teste de compatibilidade de assinatura (`xml-crypto` + XML de referência, seção 12.5) — exige código real; é o primeiro passo técnico da Fase 4 abaixo, não uma exigência a cumprir nesta fase de planejamento.
- Decisão final `node-forge` vs. nativo — pode ser confirmada após o teste acima, com certificado de teste real.
- Runbook de recuperação/continuidade operacional (seção 8.1.2) — a redigir antes de operar com clientes reais, pode acompanhar o desenvolvimento.
- Reconfirmação da versão vigente do pacote de schemas (010i ou mais recente) imediatamente antes de implementar a validação XSD (pacotes são publicados sem aviso prévio padronizado).

### 5.3. Obrigatórias antes da homologação real com a SEFAZ-MG (Etapa G)

- Confirmar o CNAE real da empresa cliente de MG.
- Confirmar credenciamento SIARE do cliente e disponibilidade de certificado digital A1.
- Obter CSC de homologação do cliente.
- Confirmar que a contingência offline (`tpEmis=9`) é de fato a modalidade aceita para o estabelecimento emissor, antes de considerar habilitar EPEC no futuro.
- Confirmar o regime tributário do cliente (CRT=3, Regime Normal) — se for Simples Nacional/MEI, os campos de IBS/CBS seguem cronograma ainda não publicado.

### 5.4. Obrigatórias antes da produção (Etapa H)

- Autorização expressa do usuário (regra fixa do projeto).
- As seis decisões pendentes resolvidas e aprovadas — em particular, a estratégia de backup da KEK deve estar implementada e testada, e o risco do `PDFKit` deve estar mitigado ou formalmente aceito.
- Confirmação formal de contador/tributarista sobre o tratamento contábil dos valores de teste de IBS/CBS durante o período de prorrogação (até 28/02/2027) e sobre o risco de extensão futura do credenciamento de desenvolvedor (Decreto 49.127/2025).
- Validação do calendário de obrigatoriedade do IBS/CBS/IS conforme a data real de entrada em produção do cliente (a NT 2026.013-RTC já fixa datas próximas para o Imposto Seletivo — homologação 25/01/2027, produção 02/02–15/03/2027 — que podem anteceder a própria entrada em produção do projeto).
- Teste completo de contingência e cancelamento aprovado em homologação.

---

## 6. Etapas de desenvolvimento (ordem lógica, entregáveis e critérios de conclusão)

Cada etapa só avança para a seguinte quando seu critério de conclusão for atendido. Etapas marcadas "(local)" não exigem nenhuma das seis decisões pendentes nem conexão externa.

| # | Etapa | Entregável | Critério objetivo de conclusão | Pré-requisitos |
|---|---|---|---|---|
| 1 | Estrutura do monorepo e Git local **(local)** | Estrutura de pastas da seção 2, repositório Git inicializado localmente | Estrutura criada e versionada; nenhum push a remoto; nenhum serviço externo conectado | Nenhum |
| 2 | Modelagem de dados em ambiente local **(local)** | Scripts de migration (SQL) para as tabelas da seção 8 do levantamento, aplicados a um Postgres local (ex.: via Docker), não ao Supabase real | Schema local criado e migrations versionadas; nenhuma migration aplicada a projeto Supabase real | Etapa 1 |
| 3 | Geração de XML da NFC-e com dados fictícios **(local)** | Módulo `fiscal-core` gerando XML estruturalmente conforme o leiaute (schemas 010i), com dados de teste claramente identificados como simulação | XML gerado passa por revisão estrutural documentada; nenhuma assinatura ou transmissão | Etapa 2 |
| 4 | Teste de compatibilidade de assinatura digital **(local)** | Assinatura de um XML de referência com `xml-crypto` (C14N plano + RSA-SHA1), validada contra um validador externo independente | Assinatura validada com sucesso por pelo menos uma fonte externa à própria implementação | Etapa 3; decisão nº 4 pode ser confirmada aqui |
| 5 | Validação XSD **(local)** | Integração do validador (`xmllint-wasm`) com a versão vigente reconfirmada do pacote de schemas | XML de teste válido é aceito; XML malformado é corretamente rejeitado | Etapa 3 |
| 6 | Comunicação SOAP com SEFAZ-MG homologação — "Status Serviço" | Client SOAP com mTLS, usando certificado de teste, consultando o serviço mais simples (`NFeStatusServico4`) | Resposta válida do webservice de homologação recebida e interpretada corretamente | Etapas 4 e 5; certificado de teste disponível |
| 7 | Autorização de NFC-e em homologação | Emissão de NFC-e de teste autorizada pela SEFAZ-MG, com `indSinc=1` desde o início | Documento autorizado com sucesso em homologação real | Etapa 6; pendências da seção 5.3 resolvidas (CNAE, SIARE, CSC) |
| 8 | DANFE e QR Code | Geração de DANFE (`PDFKit`, com mitigação de fontes aplicada) e QR Code v2.00 | DANFE conforme o Manual de Padrões 6.1; QR Code validado no validador de referência ENCAT | Etapa 7 |
| 9 | Contingência offline | Fluxo completo de emissão em `tpEmis=9`, retransmissão e resolução de rejeição preservando `cNF`/numeração | Documento de contingência emitido, retransmitido e autorizado corretamente em teste | Etapa 7 |
| 10 | Interface administrativa mínima | Cadastro de empresa/estabelecimento, produtos, visualização de documentos (Next.js) | Fluxo administrativo básico funcional em ambiente de teste | Etapa 2 (pode ocorrer em paralelo às etapas 3–9) |
| 11 | Testes completos em homologação real | Bateria de casos de teste (emissão, cancelamento, contingência, rejeição, inutilização) | Todos os casos de teste executados com resultado esperado, documentado | Etapas 6–10 |
| 12 | Produção | — | **Só mediante autorização expressa do usuário** e cumprimento integral da seção 5.4 | Etapa 11 concluída |

---

## 7. Estratégia de testes locais com dados fictícios

- Todo dado usado antes da Etapa 6 (CNPJ, produtos, valores) deve ser **fictício e claramente identificado como simulação** no código/dados de teste (ex.: CNPJs de teste reconhecidos, nunca dados reais do cliente de MG).
- Nenhuma assinatura real, nenhuma transmissão real, nenhum certificado real até a Etapa 6.
- A partir da Etapa 6, usar exclusivamente o **ambiente de homologação** da SEFAZ-MG (prefixo `h` nas URLs — seção 5 do levantamento) com certificado de teste do cliente, nunca o ambiente de produção.
- Casos de teste mínimos antes de considerar a Etapa 11 concluída: emissão simples autorizada; rejeição por erro de preenchimento (corrigir e reenviar mantendo numeração); ausência de retorno (consulta de situação antes de qualquer nova ação); contingência offline completa (emissão, retransmissão, resolução); cancelamento; inutilização de numeração não utilizada.

## 8. Estratégia de homologação com a SEFAZ-MG

1. Confirmar as pendências da seção 5.3 (CNAE, SIARE, CSC de homologação, regime tributário) com o cliente de MG.
2. Validar conectividade mTLS com "Status Serviço" antes de qualquer tentativa de emissão (Etapa 6).
3. Emitir documentos de teste em homologação, sempre com `indSinc=1` (síncrono), nunca em lote (NT 2023.002 v1.02).
4. Executar a bateria de casos de teste da seção 7 acima.
5. Documentar os resultados de cada caso de teste (protocolo, código de retorno, XML/DANFE gerado) como evidência de homologação concluída.
6. Só considerar a homologação concluída quando todos os casos mínimos da seção 7 tiverem sido executados com sucesso e documentados.

## 9. Critérios para autorização de produção

A transição para produção depende de **todos** os itens abaixo, além da autorização expressa do usuário (que nenhum critério técnico substitui):

1. Homologação completa (Etapa 11) concluída e documentada.
2. As seis decisões pendentes (seção 4) resolvidas e aprovadas pelo usuário — não apenas recomendadas.
3. Backup/recuperação da KEK implementado e testado (não só decidido).
4. Risco do `PDFKit` mitigado (correção publicada e adotada) ou formalmente aceito pelo usuário com a mitigação documentada em vigor.
5. Confirmação formal de contador/tributarista sobre os pontos fiscais listados na seção 5.4.
6. Calendário IBS/CBS/IS validado contra a data real de entrada em produção.
7. Infraestrutura de produção (VPS, backup, monitoramento) efetivamente contratada e configurada — não apenas pesquisada.
8. Runbook de recuperação/continuidade escrito e, idealmente, testado ao menos uma vez (restauração de backup).

---

## 10. Custos previstos por etapa — estimados vs. efetivamente contratados

**Nenhum valor abaixo foi contratado. Todos são preços de tabela pública, sem conversão cambial fixada, consultados em 30/12/2026 (ver seção 11 do levantamento para a tabela completa e fontes).**

| Etapa do plano (seção 6) | Fase de custo correspondente | Custo estimado (mensal) | Status |
|---|---|---|---|
| 1–5 (desenvolvimento local) | Desenvolvimento local | ~US$0 | Nenhum custo — roda na máquina do desenvolvedor |
| 6–9 (homologação técnica) | Testes/Homologação (config. do usuário, com backup) | US$36/mês estimado (Vultr `vc2-2c-4gb` + backup) | **Estimado — nenhum provedor contratado** |
| 10 (interface administrativa) | Mesma fase acima (pode rodar junto) | Incluído acima | Estimado |
| 11 (testes completos em homologação) | Mesma fase acima | Incluído acima | Estimado |
| 12 (produção inicial, sem HA) | Produção inicial (backup + DDoS) | US$46/mês estimado | **Estimado — condicionado às decisões nº 2 e nº 3 (seção 4)** |
| 12 (produção com alta disponibilidade) | Produção com HA básica (2 instâncias) | US$72–92/mês estimado | **Estimado — decisão arquitetural futura, não necessária para o volume inicial** |
| Isolamento Supabase (transversal) | — | ~US$0 hoje (Free Plan cobre 2 projetos); +US$10/mês estimado só se algum ambiente ultrapassar o Free Plan | **Estimado — decisão nº 1 ainda pendente** |

---

## 11. Riscos técnicos e fiscais relevantes

**Técnicos:**
- `PDFKit` 0.21.0 com CVE confirmada e sem correção publicada — mitigado apenas por disciplina de não embutir fontes externas; risco residual até correção oficial.
- `node-forge` com onda recente de ~20+ advisories corrigidos em versões publicadas há poucos dias — maturidade da correção ainda não comprovada em produção por terceiros.
- `qrcode` sem atividade de manutenção há ~2,5 anos — risco de abandono futuro, sem alternativa de fallback ainda escolhida.
- Teste de compatibilidade de assinatura (`xml-crypto`) ainda não realizado — é pré-requisito técnico antes de qualquer assinatura real (Etapa 4).
- Perda da KEK sem backup = perda irreversível de acesso a todos os certificados/CSC armazenados — risco crítico enquanto a decisão nº 5 não for implementada.
- Ausência de proteção DDoS de camada 7 em qualquer provedor comparado — risco residual aceito preliminarmente para a fase piloto.

**Fiscais/regulatórios:**
- EPEC (`tpEmis=4`) não pode ser habilitado sem confirmação específica da SEFAZ-MG sobre aceitação para o estabelecimento emissor.
- Calendário IBS/CBS (grupo "central") ainda sem data fixa de produção na NT vigente — acompanhar novas NTs antes de assumir qualquer data.
- Imposto Seletivo (IS) já tem datas concretas e próximas (homologação 25/01/2027, produção 02/02–15/03/2027) — risco de perder o prazo se a implementação não priorizar esse campo a tempo.
- Preço de gôndola (NT 2026.012) exige novos campos em `itens_documento` antes de 15/03–05/04/2027.
- Autorização síncrona obrigatória (`indSinc=1`) entra em produção nacionalmente em 05/04/2027 — já adotada desde o início da implementação (Etapa 7) para evitar retrabalho.
- Tratamento contábil dos valores de teste de IBS/CBS/IS durante o período de prorrogação (até 28/02/2027) depende de confirmação de contador/tributarista — não resolvido por este documento.
- Risco de extensão futura do credenciamento de desenvolvedor pelo Decreto 49.127/2025 (MG) para segmentos além da CNAE 4731-8 — não é risco atual, mas monitorado.

---

## 12. Regras permanentes deste plano

- Nenhum código foi escrito nesta rodada.
- Nenhuma dependência foi instalada.
- Nenhum serviço externo (Supabase, GitHub, Vercel, VPS) foi conectado, criado ou contratado.
- Nenhuma das seis decisões pendentes foi assumida como aprovada.
- O escopo do projeto permanece o definido na seção 1.
- O `LEVANTAMENTO_TECNICO.md` permanece a fonte de verdade técnica/fiscal; este plano não o substitui.
- **O projeto permanece em fase de planejamento. A aprovação para iniciar a implementação (mesmo a local, simulada) e qualquer decisão da seção 4 pertencem exclusivamente ao usuário.**
