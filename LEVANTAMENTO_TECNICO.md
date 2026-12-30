# Levantamento Técnico — Motor Fiscal

Documento vivo. Gerado na fase de diagnóstico (Etapas A, B e C), antes de qualquer implementação estrutural. Última atualização: 2026-12-30.

## Histórico de alterações deste documento

| Rodada | Data | Escopo |
|---|---|---|
| 1 | 2026-12-30 | Diagnóstico inicial (Etapas A/B/C): ambiente, arquitetura proposta, stack, documentação oficial (primeira leitura), endereços SEFAZ-MG, requisitos de credenciamento, esboço de banco de dados e pendências. |
| 2 | 2026-12-30 | Segunda rodada de análise: confirmação por leitura direta de fontes primárias (MOC, schemas, QR Code, contingência, NT da Reforma Tributária), detalhamento de segurança, modelo de banco de dados completo, pendências por fase e checklist fiscal. Seções de infraestrutura e bibliotecas aprofundadas deixadas pendentes. |
| 3 | 2026-12-30 | Revisão técnica complementar: priorização da contingência offline (`tpEmis=9`) em MG, diferenciação de cenários de contingência, correção de referências a `crypto.parsePKCS12()` e à versão do `xml-crypto`, ajustes no banco de dados (numeração por ambiente, idempotência escopada, outbox com lock), seção de rastreabilidade documental com hashes SHA-256. |
| 4 | 2026-12-30 | Esta revisão: releitura integral da NT 2025.002-RTC v1.62 (corrigindo a data de produção da regra UB12-10, antes citada incorretamente como 03/08/2026 — a versão vigente da NT marca essa exigência como "implementação futura" em produção, e confirma a prorrogação da Reforma Tributária para 01/03/2027 com período de testes até 28/02/2027); CNPJ completo de 14 dígitos em `estabelecimentos` (com nota sobre CNPJ alfanumérico — NT 2026.004); `modelo` incluído na chave de unicidade dos documentos; `payload_hash` para detectar reuso indevido de chave de idempotência; histórico/rotação de CSC em tabela própria (`csc_historico`), separada por ambiente; outbox revisado com `FOR UPDATE SKIP LOCKED`, estados explícitos e recuperação de lock restrita a tarefas efetivamente em processamento; diferenciação de rejeição/ausência de retorno/denegação/documento não utilizado na contingência; correção da URL do manual de contingência offline (espaço literal no HTML de origem, codificado como `%20`). |
| 5 | 2026-12-30 | Conclusão das seções pendentes: **Seção 11 (Infraestrutura)** escrita com comparação de provedores de VPS não gerenciada (dados oficiais consultados em 30/12/2026), configuração mínima vs. ideal, segurança, backups, monitoramento, custos e responsabilidades, cotejada com a decisão preliminar do usuário (2 vCPU/4 GB/50 GB NVMe/Ubuntu 24.04/Docker+Compose); **Seção 12 (Bibliotecas)** escrita com dados primários do registro npm e da base OSV para as 6 bibliotecas avaliadas, corrigindo a referência de versão do `node-forge` (não é 1.6.0, e sim **1.7.0**, publicada em 30/12/2026) e registrando como proposta — não decidida nesta rodada — a opção de usar `crypto.parsePKCS12()` nativo do Node.js (disponível a partir da **v24.22.0 LTS** e também da **v26.10.0**, ambiente atual do projeto em **v24.20.0**, sem alteração nesta rodada) em vez de `node-forge`; confirmação por leitura direta do **Anexo I do MOC** de que a **denegação de uso é exclusiva do modelo 55** (NF-e) e não se aplica à NFC-e (modelo 65), que usa rejeição comum (ex.: código 781); revisão de consistência confirmando, por leitura direta do arquivo (não por resumo), que as correções da Rodada 4 (UB12-10, outbox com `SKIP LOCKED`, `csc_historico`, `payload_hash`, URL de contingência com `%20`) estão de fato presentes no documento. |
| 6 | 2026-12-30 | **Auditoria técnica final e correções decorrentes.** Auditoria completa do documento (18 achados: 4 Altos, 10 Médios, 4 Baixos) seguida desta rodada de correção, com autorização explícita do usuário restrita à documentação (sem implementação/instalação/contratação/conexão). Correções aplicadas: (1) **Seção 4.2**: denegação de uso na NFC-e agora fundamentada primariamente na **NT 2023.002 v1.00** (em produção desde 2023), mais forte que a referência anterior ao Anexo I; adicionado requisito de **autorização síncrona obrigatória** (`indSinc=1`, NT 2023.002 v1.02, regra GAP03a-6) e precedente de eliminação da inutilização em AC/BA/SP (mesma NT). (2) **Seção 4.3**: corrigido — o **Imposto Seletivo (IS) passou a ter cronograma próprio** (NT 2026.013-RTC v1.00, publicada 18/12/2026, homologação 25/01/2027, produção 02/02-15/03/2027), deixando de fazer parte do grupo "sem data fixada"; incorporadas NT 2026.012 (preço de gôndola, novos campos em `itens_documento`) e NT 2026.007 (contribuinte exclusivo do IBS/CBS, não aplicável ao cenário atual). (3) **Seção 8**: adicionado `vigencia_fim` + constraint de exclusão em `regras_tributarias`; detalhado controle de concorrência (lock transacional) para o limite de 2 CSC ativos; registrados os novos campos de preço de gôndola em `itens_documento`; adicionado mecanismo de alerta para `falha_terminal`; nova seção 8.2 avaliando (sem decidir) projeto Supabase único vs. separado para homologação/produção. (4) **Seção 8.1**: novas subseções 8.1.1 (opções de backup/recuperação da KEK, decisão pendente) e 8.1.2 (estratégia de continuidade operacional). (5) **Seção 11**: adicionada nota de câmbio/preços não garantidos; tabela de SLA/DDoS/backup por provedor; nova tabela de custo por fase do projeto (dev local/testes/homologação/produção), com valores mensais e anualizados; add-on de DDoS registrado como decisão pendente. (6) **Seção 12**: `PDFKit` corrigido de "não confirmado" para **vulnerabilidade confirmada** (`CVE-2026-151173`, sem correção publicada, mitigação obrigatória documentada); `node-forge` com alerta de imaturidade (onda de 20+ advisories corrigidos só nas versões 1.5.0-1.7.0, publicadas nos últimos 3 dias); `qrcode` com alerta de manutenção (sem commit desde ago/2024); `xml-crypto` e `xmlbuilder2` reconfirmados sem novidade além do já registrado. (7) **Seção 9**: nova tabela consolidando as **6 decisões pendentes de aprovação explícita** (Supabase único/separado, provedor de VPS, add-on DDoS, `node-forge`/nativo, estratégia de KEK, biblioteca de PDF), cada uma com recomendação técnica não vinculante. (8) **Seção 14**: adicionadas 5 Notas Técnicas com hash SHA-256 (NT 2026.013, NT 2026.011 v1.01, NT 2026.007 v1.12, NT 2026.012, NT 2023.002); esclarecido que a defasagem do pacote de schemas 010i em relação à NT 2026.011 v1.01 não tem impacto prático (NT exclusiva de modelo 55). **Nenhuma implementação, instalação, contratação ou conexão externa foi realizada.** |

---

## 1. Diagnóstico do ambiente (Etapa A)

- Pasta de trabalho (`Projeto Fiscal`) vazia, sem repositório Git iniciado.
- Node.js v24.20.0, npm 11.19.0, Git 2.55.0, VS Code instalado. Python 3.14.6 disponível (não faz parte da stack definida; útil só para scripts auxiliares pontuais, se necessário).
- Nenhum conflito com a stack proposta (Next.js/TS no frontend, Node.js/TS no backend fiscal, Supabase).

---

## 2. Arquitetura recomendada (proposta, aguardando aprovação)

```
/apps
  /admin          -> Next.js + React + TS, deploy na Vercel (interface administrativa)
  /fiscal-api     -> Node.js + TS, backend fiscal dedicado (NÃO em Vercel Functions nem Supabase Edge Functions)
/packages
  /database       -> tipos gerados do Supabase, client de acesso
  /shared         -> schemas (zod), tipos compartilhados, contratos de API
  /fiscal-core    -> motor fiscal: geração XML, validação XSD, assinatura, comunicação SEFAZ, DANFE
/supabase
  /migrations
  /seed
/docs
/tests
```

### Por que o backend fiscal NÃO deve rodar em Vercel Functions / Supabase Edge Functions

- **mTLS com certificado de cliente**: a comunicação SOAP com a SEFAZ exige apresentar o certificado A1 da empresa como certificado de cliente TLS. Isso exige controle fino sobre o agente HTTPS (`https.Agent` com `pfx`/`passphrase`), algo que ambientes serverless de curta duração e cold start dificultam manter de forma confiável.
- **Validação XSD**: a opção mais honesta no Node depende de bindings nativos (`libxmljs2-xsd`, compilação via node-gyp) ou de um binário `xmllint`/wasm — frágil em builds serverless, mais estável em um processo Node próprio e persistente.
- **Processamento assíncrono com retentativas controladas**: emissão, consulta de protocolo e reenvio em contingência pedem um processo de longa duração (fila/worker), não uma function de execução curta.
- **Segurança de certificados**: manter a chave privada descriptografada em memória pelo menor tempo possível, num processo que a equipe controla totalmente, é mais auditável do que em uma function gerenciada por terceiros.

A interface administrativa (Next.js/Vercel) consome a API do backend fiscal, mas não fala diretamente com a SEFAZ nem manipula certificados.

---

## 3. Stack e bibliotecas (Etapa B)

| Necessidade | Biblioteca recomendada | Observação |
|---|---|---|
| Construção de XML | `xmlbuilder2` | TS nativo, builder fluente, bom para documento profundo da NFC-e |
| Assinatura digital XML (XML-DSig) | `xml-crypto` — versão a confirmar na seção 12 | **CVE-2025-29774 e CVE-2025-29775** afetam versões antigas da biblioteca. ⚠️ A versão corrigida exata e a versão estável mais atual disponível **ainda não foram confirmadas por fonte primária** (npm/GitHub advisory) — isso é parte da avaliação aprofundada em andamento (seção 12). Não fixar uma versão aqui até essa confirmação; na implementação, checar o GitHub Security Advisory da biblioteca e usar a versão estável mais recente que já contenha a correção. |
| Leitura de certificado A1 (PFX/P12) | `node-forge` | **Atualizado na auditoria técnica (seção 12.3)**: o ambiente do projeto está em **Node.js v24.20.0**, que **não tem** `crypto.parsePKCS12()` — esse método nativo existe a partir da **v24.22.0 LTS** (e também da v26.10.0), mas nenhuma atualização de ambiente foi feita ou está proposta nesta rodada. `node-forge@^1.7.0` continua sendo a opção adotada; a alternativa nativa fica registrada como proposta a reavaliar no futuro, condicionada a um bump de versão do Node e a testes de compatibilidade com certificado real — ver análise completa (vantagens/limitações/recomendação) na seção 12.3. |
| Comunicação SOAP + mTLS | `https.Agent({ pfx, passphrase })` nativo + envelope SOAP montado manualmente (via axios ou https puro) | Pacotes prontos (`soap`, pacotes de terceiros para SEFAZ) têm suporte fraco a mTLS ou manutenção incerta — implementação própria dá controle total |
| Validação XSD | `xmllint-wasm` (ou subprocesso `xmllint` do libxml2) | Ponto fraco real do ecossistema Node — não existe validador XSD robusto e nativo; não fingir que uma lib incompleta garante conformidade |
| QR Code | `qrcode` (npm) | Usar saída SVG/string se `node-canvas` for problema de build |
| Geração de PDF (DANFE NFC-e) | `PDFKit` | Leve, controle fino de posicionamento, sem dependência de browser — melhor que Puppeteer para hospedagem fora da Vercel |
| Filas / processamento assíncrono | Outbox no próprio Postgres/Supabase (worker com polling) para começar; migrar para **BullMQ** (+Redis) se o volume justificar | Evita dependência operacional de Redis logo de início |

Referências de leitura (não para copiar): `nfephp-org/sped-nfe` (PHP, maduro, já cobre NT da Reforma Tributária) — útil para entender decisões de schema/assinatura/contingência já validadas pela comunidade.

---

## 4. Documentações e fontes consultadas

| Fonte | Status |
|---|---|
| Página de Web Services SEFAZ-MG | ✅ Confirmado por leitura direta |
| FAQ SEFAZ-MG (CSC, credenciamento do contribuinte, credenciamento do desenvolvedor) | ✅ Confirmado por leitura direta |
| Página de legislação e de contingência SEFAZ-MG | ✅ Confirmado por leitura direta |
| Decreto nº 49.127/2025 (MG) | ✅ Texto literal confirmado (§5º/§6º do art. 29) |
| Portaria SRE nº 277/2025 (MG) | ✅ Texto literal confirmado (Art. 2º e 4º) |
| Ato DIAT nº 54/2026 (SC) + Anexos | ✅ Confirmado por leitura direta |
| MOC — Manual de Orientação ao Contribuinte | ✅ **Confirmado por download e leitura direta do PDF oficial**: versão vigente é **7.0** (não 6.0 como constava em fontes secundárias). |
| Pacote de Schemas XML (XSD) | ✅ **Confirmado**: pacote vigente é **nº 010i v.1.03** (NT 2025.002 v.1.60 e NT 2026.011 v.1.00), publicado em **21/12/2026** — portal nacional lista o histórico completo de pacotes anteriores (010h, 010g, 010f...). |
| Manual de Padrões DANFE-NFCe / QR Code | ✅ **Confirmado**: versão vigente é **6.1 (dezembro/2026)**. Introduz o **QR Code versão 3.00** (novo, opcional, dispensa CSC, usa assinatura RSA-SHA1 dos parâmetros) ao lado da versão 2.00 clássica (baseada em CSC + hash SHA-1). Detalhes abaixo. |
| Assinatura digital XML (padrão NFe/NFCe) | ✅ **Confirmado por texto literal do MOC**: Enveloped XML-DSig, canonicalização `C14N` (`xml-c14n-20010315`, não exclusiva), `SignatureMethod` = **rsa-sha1**, `DigestMethod` = **sha1**, Base64, assinatura na tag `<infNFe>`/`<infNFCe>` pelo atributo `Id`, certificado `EndCertOnly` (só o certificado do usuário, sem cadeia). **SHA-1/RSA-SHA1 é exigência do leiaute oficial vigente, não escolha nossa** — confirma a cautela já levantada sobre bibliotecas de assinatura. |
| Manual de Contingência Off-line NFC-e v2.0 | ✅ **Confirmado por leitura direta** — ver seção 4.2 abaixo. |
| Calendário de obrigatoriedade IBS/CBS (NT 2025.002-RTC v1.62) | ✅ Confirmado por leitura direta do PDF oficial, cobrindo explicitamente NFC-e. **Correção de interpretação (revisão técnica incorporada) — três camadas distintas, que não podem ser tratadas como sinônimos:** ver detalhamento abaixo. |
| Imposto Seletivo — cronograma próprio (NT 2026.013-RTC v1.00) | ✅ **Novo nesta auditoria técnica** — confirmado por leitura direta; desmembrado da NT 2025.002 (seção 4.3) |
| Eventos da Reforma Tributária (NT 2026.011-RTC v1.01) | ✅ **Novo nesta auditoria técnica** — confirmado por leitura direta; exclusivo de modelo 55, não afeta NFC-e (seção 14) |
| Emissão por Contribuinte exclusivo do IBS/CBS (NT 2026.007 v1.12) | ✅ **Novo nesta auditoria técnica** — confirmado por leitura direta; não aplicável ao cenário atual, NFC-e vedada para essa categoria até 2033 (seção 4.3) |
| Valor Final do Produto / Preço de Gôndola (NT 2026.012 v1.00) | ✅ **Novo nesta auditoria técnica** — confirmado por leitura direta; aplicável a modelo 55 e 65, novos campos a adicionar (seção 8) |
| Fim da denegação na NFC-e, autorização síncrona, inutilização (NT 2023.002, v1.00-v1.02) | ✅ **Novo nesta auditoria técnica** — confirmado por leitura direta, fortalece achado já registrado sobre denegação (seção 4.2) |

### 4.1. Fórmula do QR Code (confirmada no manual oficial v6.1)

**Versão 2.00 (clássica, a que vamos implementar primeiro — compatível com o fluxo de CSC já confirmado em MG):**

- URL: `http://<dominio>/nfce/qrcode?p=<chave_acesso>|<versao_qrcode>|<tipo_ambiente>|<identificador_csc>|<codigo_hash>`
- Hash: concatenar os parâmetros 1 a 4 (chave de acesso, versão=2, ambiente, identificador do CSC) com `|`, **adicionar o CSC completo ao final** (não o identificador), aplicar **SHA-1** sobre o resultado, converter para **hexadecimal** (40 caracteres).
- Em contingência offline, acrescenta-se à string, antes do CSC: dia da data de emissão, valor total da NFC-e e o `DigestValue` (em hex) do XML.
- Existe um validador de referência oficial em `nfce.encat.org/desenvolvedor/` ("Validador de SHA1 e HEXA") — útil para testes automatizados.

**Versão 3.00 (nova, dezembro/2026 — não obrigatória, avaliar para o futuro):**

- Dispensa CSC. Para emissão online, a URL carrega só `chave_acesso|3|tpAmb` (a autenticidade é garantida pela própria autorização no backend da SEFAZ).
- Para contingência offline, os parâmetros (chave, versão, ambiente, dia de emissão, valor total, tipo/identificação do destinatário) são assinados com **RSA-SHA1 em Base64** usando o mesmo certificado que assina a NFC-e, e a assinatura é anexada como último parâmetro da URL.
- Recomendação: **implementar a versão 2.00 agora** (alinhada ao fluxo de CSC que MG já confirmou no credenciamento) e avaliar a 3.00 só depois, quando houver clareza se/quando MG passa a aceitá-la amplamente.

### 4.2. Contingência da NFC-e (confirmado no Manual de Contingência Off-line v2.0)

- Modalidades válidas **somente para NFC-e**: `tpEmis = 4` (EPEC) ou `tpEmis = 9` (contingência off-line). **FS-DA foi descontinuada**; SVC não se aplica à NFC-e.
- A adoção da contingência off-line **é decisão exclusiva de cada UF** — pode ser aceita ou recusada por regra de validação própria do leiaute.
- **Decisão de implementação (revisão técnica incorporada)**: a primeira implementação em MG deve **priorizar exclusivamente a contingência offline (`tpEmis=9`)**. **EPEC (`tpEmis=4`) não deve ser habilitado em MG sem confirmação específica, junto à SEFAZ-MG, de que essa modalidade é aceita para o estabelecimento emissor** — a página de contingência de MG não nomeou a modalidade aceita, e cada UF decide isso por regra de validação própria do leiaute.
- Não exige autorização prévia do Fisco nem série especial. Prazo de transmissão: até o final do primeiro dia útil subsequente à emissão.
- Deve-se **avançar a numeração** ao entrar em contingência (nunca reutilizar o número de uma tentativa que ficou pendente de retorno) — e, ao transmitir depois, manter a mesma chave de acesso e o mesmo `cNF`.
- Campos obrigatórios no XML: `dhCont` (data/hora de entrada em contingência) e `xJust` (justificativa) — não impressos no DANFE, mas o DANFE deve trazer "EMITIDA EM CONTINGÊNCIA".

**Dois cenários distintos — não confundir (correção incorporada da revisão técnica):**

Conforme o exemplo oficial do manual: uma NFC-e nº 20 é tentada em emissão **normal** (`tpEmis=1`) e fica **sem retorno da SEFAZ** (situação desconhecida); o estabelecimento então emite uma NFC-e nº 21 **em contingência offline** (`tpEmis=9`), que é a que efetivamente circula com o cliente (DANFE impresso). São documentos com naturezas diferentes e desfechos diferentes:

| Cenário | Natureza | Desfecho correto |
|---|---|---|
| **Documento com retorno pendente** (emitido normalmente, `tpEmis=1`, sem confirmação da SEFAZ — ex.: nº 20) | Situação de transmissão desconhecida; **não representa necessariamente uma operação já concluída/entregue ao cliente** se a contingência foi acionada em seguida | Ao normalizar a comunicação, **consultar a situação real** desse número. Se não foi autorizado → **inutilizar**. Se acabou sendo autorizado (duplicando a operação já coberta pela nota de contingência) → **cancelar**. |
| **Documento emitido em contingência** (`tpEmis=9`, ex.: nº 21) | **Já representa uma operação comercial concluída** — DANFE já impresso/entregue ao cliente | **Nunca pode ser inutilizado.** Deve sempre ser transmitido para autorização; se for rejeitado, corrige-se o XML (mesma numeração e série) e retransmite-se até obter autorização. |

Isso implica, no modelo de dados (seção 8), que `documentos_fiscais.status` precisa diferenciar explicitamente **"pendente de retorno" (emissão normal sem confirmação)** de **"aguardando transmissão de contingência"** — são estados com regras de resolução opostas, e tratá-los como o mesmo status seria um erro operacional grave (risco de inutilizar indevidamente um documento que já foi entregue ao cliente).

**Quatro desfechos possíveis — não tratar "não autorizado" como uma categoria única (correção complementar da revisão técnica):**

A versão anterior desta seção já evitava inutilizar automaticamente um documento de contingência, mas ainda tratava implicitamente "não autorizado" como um bloco só. Na prática existem pelo menos quatro situações distintas, com tratamentos diferentes:

| Situação | O que é | Tratamento |
|---|---|---|
| **Rejeição** | A SEFAZ processa o XML e recusa por erro de preenchimento/regra de validação. O documento não chega a ser autorizado, mas **o número não é considerado consumido**. | ✅ Confirmado pelo manual de contingência, para o caso de NFC-e emitida em contingência: corrigir o XML e retransmitir **com a mesma numeração e série**. ⚠️ **Não confirmado nesta sessão** se o mesmo vale, sem ressalvas, para rejeição de uma emissão **normal** (fora de contingência) — depende da tabela de códigos de status (cStat) do Anexo I do MOC, que não foi lida integralmente. Tratar como pendência de leitura antes de implementar essa lógica para emissão normal. |
| **Ausência de retorno** | Timeout/falha de comunicação — situação **desconhecida**, não é rejeição nem autorização. | ✅ Confirmado: **consultar a situação real do número antes de qualquer decisão** (nunca presumir rejeição, nunca presumir autorização, nunca gerar novo número só por causa do timeout). |
| **Denegação de uso** | Situação **diferente de rejeição**: a SEFAZ nega o uso do documento tipicamente por irregularidade cadastral do emitente ou destinatário (ex.: CNPJ não habilitado) — não por erro no conteúdo do XML em si. | ✅ **Confirmado por duas fontes primárias independentes, uma delas anterior e mais direta que a outra (correção da auditoria técnica — a citação principal passa a ser a NT, não o Anexo I).** Fonte primária e mais forte: **NT 2023.002 ("Emitente CPF — NFC-e"), versão 1.00 (publicada em 2023, em produção desde 04/09/2023, base legal no Ajuste SINIEF 10/2023)**, seção "7. Fim da Denegação na NFC-e", texto literal: *"O Ajuste SINIEF 10/2023 publicou a alteração no qual exclui a denegação na NFC-e, portanto, a NFC-e não será mais denegada por irregularidade fiscal do emitente, e passará a ser rejeitada."* — ou seja, essa eliminação está em vigor nacionalmente **desde 2023**, não é um achado novo desta rodada. A regra 1C17-38 confirma a rejeição correspondente: código **781** "Emissor não habilitado para emissão da NFC-e", `Modelo 55/65`, numeração não consumida. Essa confirmação é corroborada pelo Anexo I do MOC (versão 7.00, hash na seção 14), cujas regras de denegação (301/302/303, efeito `cStat 110`) trazem a coluna "Modelo" restrita a `55`, nunca `65`. Portanto, para o motor fiscal de NFC-e, **não há necessidade de implementar lógica de denegação de uso** — apenas o tratamento de rejeição já descrito na linha acima. |
| **Documento não utilizado** | Numeração que nunca teve tentativa de transmissão associada a uma operação real (ex.: pulo de numeração por falha de sistema antes de qualquer venda). | ✅ Confirmado: tratado por **inutilização** — procedimento distinto de cancelamento (que pressupõe documento autorizado) e de denegação (que pressupõe que houve tentativa de transmissão). |

**Correção e retransmissão em contingência depende da preservação dos campos que compõem a chave de acesso.** A chave de acesso da NFC-e é formada por `cUF + AAMM + CNPJ + modelo + série + número + tpEmis + cNF + dígito verificador` — ou seja, **`tpEmis` e `cNF` fazem parte da própria chave**, não são metadados à parte. Isso significa, de forma confirmada pelo manual: ao corrigir e reenviar uma NFC-e emitida em contingência após rejeição, **`tpEmis` deve permanecer `9`** (nunca "voltar" para emissão normal) **e `cNF` deve permanecer idêntico ao original**. Alterar qualquer um desses dois campos gera uma chave de acesso diferente — ou seja, **um documento diferente**, não uma correção do mesmo. Esse é o motivo pelo qual não se pode simplesmente "reemitir normalmente" um documento que começou em contingência: a correção tem que preservar a identidade da chave.

- Nível de serviço de referência da SEFAZ: resposta em menos de 30 segundos em 85% do tempo — relevante para calibrar timeouts e o gatilho de entrada em contingência no nosso motor.

**Achado da auditoria técnica — autorização síncrona obrigatória (correção, requisito antes não documentado).** A **NT 2023.002, versão 1.02** (publicada outubro/2026, regra de validação **GAP03a-6**, aplicável a **modelo 55/65**, nacional) proíbe a solicitação de autorização assíncrona: *"Não aceitar solicitação de autorização assíncrona para a NF-e/NFC-e"* — se `indSinc=0` (assíncrono) for enviado, a rejeição é o código **129** "A autorização deve ser solicitada de forma síncrona". Cronograma: implantação em homologação a partir de **19/01/2026**, em produção a partir de **05/04/2027** (ainda não vigente, mas a NFC-e já opera de forma majoritariamente síncrona na prática nacional, então isso não deve exigir mudança de arquitetura — é um requisito a declarar explicitamente na implementação do serviço de Autorização, seção 13). A mesma NT também cria a regra `GAP03a-4`, que rejeita (código 126) o envio de lote de NFC-e com mais de 1 documento — reforça que a NFC-e deve ser sempre enviada individualmente, nunca em lote.

**Achado da auditoria técnica — precedente de eliminação dos serviços de inutilização (monitoramento, não aplicável a MG agora).** A mesma NT 2023.002 v1.02 também elimina os webservices de Inutilização da NF-e/NFC-e, mas **apenas para os Estados do Acre, Bahia e São Paulo** (Ajustes SINIEF nº 38/2026 e nº 40/2026) — nesses estados, o acesso ao serviço passa a ser bloqueado (HTTP 404 ou rejeição 998 "Serviço Desativado"). **Isso não afeta Minas Gerais nesta data** — o webservice `NFeInutilizacao4` (seção 5) permanece válido para MG. Registra-se como precedente a monitorar: se a SEFAZ-MG aderir à mesma mudança no futuro, o fluxo de "documento não utilizado" (seção 4.2, tabela acima) precisará ser revisto.

**Fonte**: `NT_2023.002` (todas as versões 1.00 a 1.02), hash SHA-256 na seção 14.

### 4.3. IBS/CBS/IS — revisão complementar e correção da auditoria técnica (NT 2025.002-RTC v1.62, NT 2026.013-RTC v1.00, NT 2026.012, NT 2026.007)

**Correção desta rodada (achado F4 da auditoria técnica): o Imposto Seletivo (IS) deixou de fazer parte do grupo "sem data fixada" — tem cronograma próprio e específico, publicado em NT dedicada depois da última revisão deste documento.** A **NT 2026.013-RTC, versão 1.00** (publicada em 18/12/2026, não citada nas rodadas anteriores) desmembrou formalmente o Imposto Seletivo da NT 2025.002, com texto literal: *"esta Nota Técnica passa a disciplinar integralmente os campos do Imposto Seletivo e suas respectivas regras de validação, substituindo, nesse tema específico, todas as versões anteriores das Notas Técnicas 2025.002"*. Ou seja, **a partir desta publicação, qualquer alteração de IS sai pela NT 2026.013, não mais pela 2025.002.** Essa NT é aplicável a **modelo 55 e 65** (confirmado nas regras de validação UB01 a W33, todas marcadas `55/65`). Cronograma confirmado: implantação em **homologação a partir de 25/01/2027**; implantação em **produção a partir de 02/02/2027** (campos novos) e **15/03/2027** (regras de validação de consistência). **Isso é uma data concreta e próxima — diferente do restante do grupo IBS/CBS, que segue sem data fixa (ver abaixo)** — e deve ser tratado como prioridade na implementação do leiaute, não como item de cronograma distante.

**Achado complementar (NT 2026.012, "Valor Final do Produto / Preço de Gôndola", publicada dezembro/2026, aplicável a modelo 55 e 65):** cria novos campos para demonstrar o valor final do produto já com IBS, CBS e IS embutidos no preço — `vUnComFinal`/`vProdFinal` (item) e `vProdFinalTot` (totais), além de versões líquidas/finais de desconto e despesas acessórias (`vDescLiq`, `vFreteLiq`, `vSegLiq`, `vOutroLiq`, `vDescFinal`, `vFreteFinal`, `vSegFinal`, `vOutroFinal`). Cronograma: homologação 25/01/2027 (campos principais) e 15/03/2027 (campos líquidos/finais de desconto/despesas); produção 15/03/2027 e 05/04/2027, respectivamente. **Impacto direto no modelo de dados (seção 8): a tabela `itens_documento` precisará desses campos adicionais antes de fevereiro/março de 2027** — registrado como pendência de schema, não implementado agora.

**Achado complementar (NT 2026.007, "Emissão por Contribuinte exclusivo do IBS/CBS", versão 1.12, dezembro/2026) — confirmado como não aplicável ao nosso cenário atual, mas registrado por cautela:** trata de um emitente que é contribuinte exclusivo do IBS/CBS (ou seja, **não é contribuinte do ICMS**) — uma categoria tributária específica e incomum. A regra de validação `C17-42` desta NT **proíbe expressamente a emissão de NFC-e por esse tipo de contribuinte até 2033** (só pode emitir NF-e modelo 55). **Isso não afeta o projeto a menos que o cliente de MG se enquadre nessa categoria rara** (o que seria incompatível com a premissa de Regime Normal/CRT=3 já assumida) — não exige ação agora, mas reforça a necessidade já registrada de confirmar o regime tributário real do cliente (seção 9).

A versão anterior desta seção já corrigia a confusão entre "obrigatório" e "obrigação legal", mas **citava uma data de produção (03/08/2026) para a regra UB12-10 que não se sustenta numa leitura mais completa do documento** — essa data vinha de uma tabela de cronograma (seção "Histórico de Alterações") cujo próprio texto registra, em bullets subsequentes, pelo menos duas alterações posteriores ("Alteração da data de início da aplicação da regra de validação UB12-10", nas revisões 1.40/1.51) que a tornaram desatualizada. A definição formal e vigente da regra, lida diretamente no corpo normativo da NT (não no changelog), está mais abaixo no mesmo documento e diz o seguinte, **textualmente** (esta parte continua válida apenas para o grupo IBS/CBS "central" — não mais para o IS, que agora tem cronograma próprio conforme acima):

> UB13-10 (grupo de imposto IBS/CBS não informado) — **Observação 1**: implementação em homologação para NFe com data de emissão maior ou igual a **01/07/2026** e emitente com **CRT 3 = Regime Normal**. **Observação 2**: implementação futura para produção.

O mesmo padrão ("implementação futura para produção", sem data definida nesta versão) se repete para outras regras centrais do grupo IBS/CBS (ex.: classificação tributária do IBS/CBS). **Conclusão: a data de 03/08/2026 citada na versão anterior deste documento está superada — na NT 2025.002 v1.62, a exigência em PRODUÇÃO para o grupo central de IBS/CBS ainda não tem data fixada ("futura").** Isso é compatível com a prorrogação registrada na própria NT (ver abaixo). **Correção da auditoria técnica: esse "sem data fixa" não vale mais para o Imposto Seletivo** — como explicado acima, a NT 2026.013 (publicada depois da revisão anterior deste documento) já fixou datas concretas e próximas para o IS, de forma independente do restante do grupo.

**Camadas que continuam distintas e não podem ser confundidas:**

1. **Obrigação legal (tributária)** — existe desde 01/01/2026 por força da LC 214/2025, mas com uma ressalva textual importante encontrada nesta releitura: a própria NT declara, na **Observação 2** anexa ao cronograma de alíquotas (ligada às regras de alíquota de IBS Estadual/Municipal e CBS, Art. 343/344 da LC 214/25): *"O período até 28/02/2027 continua sendo exclusivamente para fins de testes e validação dos sistemas, não implicando efetiva tributação das operações. Portanto, os respectivos valores de IBS e CBS não devem compor o valor a pagar, nem ser cobrados ou repassados ao adquirente."* Ou seja: existe um dever de **declarar corretamente** os valores de teste quando preenchidos (têm "valor jurídico" como dado declarado), mas **não há, durante esse período, efetiva cobrança/tributação** — os valores de IBS/CBS não entram no valor pago pelo consumidor.
2. **Preenchimento técnico dos campos no XML** — facultativo até 30/06/2026; a partir de 01/07/2026 a implementação é formalmente registrada **em homologação** (para CRT=3, Regime Normal); a exigência equivalente **em produção segue classificada como "futura"** na versão vigente da NT, sem data fixa anunciada.
3. **Aplicação das regras de validação (RV)** — sempre que os campos são preenchidos (mesmo no período facultativo), as RV já são aplicadas e podem gerar rejeição se incorretas. Isso vale independentemente da data de exigência formal em produção.
4. **Prorrogação do cronograma geral da Reforma** — a NT confirma, em nota própria, **"a prorrogação do prazo de implantação da Reforma Tributária para 01/03/2027"**, com o ambiente de produção aceitando, até 28/02/2027, tanto as alíquotas de 2026 quanto as de 2027 (IBS Estadual 0,1% ou 0,05%; IBS Municipal 0% ou 0,05%; e a alíquota correspondente de CBS). Essa prorrogação é consistente com a ausência de data fixa de produção para as regras centrais do grupo IBS/CBS (item acima).

**O que ainda depende de interpretação contábil/tributária (não decidido por nós, nem pela leitura técnica da NT) — registrar expressamente como pendência, não como fato resolvido:**

- Se, mesmo sem "efetiva tributação" (Observação 2), existe algum dever de registro contábil/EFD dos valores de teste de IBS/CBS/IS durante o período até 28/02/2027.
- Qual o tratamento correto, para fins de apuração e declarações acessórias, dos valores de IBS/CBS informados no XML durante a fase de testes, inclusive quanto a eventuais reflexos em obrigações estaduais/federais que não o próprio schema da NFC-e.
- Se a prorrogação para 01/03/2027 (nacional) tem algum reflexo específico já divulgado pela SEFAZ-MG, ou se MG segue estritamente o calendário nacional.
- Essas três perguntas **exigem confirmação de contador/tributarista especializado em Reforma Tributária antes da entrada em produção** — este documento não substitui essa consulta.

Para CRT=1/2 (Simples Nacional), CRT=4 (MEI) e tributação monofásica, as regras específicas ainda não foram publicadas (a tributação desses regimes começa em 2027) — isso só é relevante se o cliente-alvo não for Regime Normal, o que precisa ser confirmado no cadastro fiscal real.

**Fonte**: releitura integral de `NT_2025.002_v1.62_RTC_NF-e_IBS_CBS_IS_261223_1900.pdf` (hash na seção 14), incluindo o corpo normativo das regras UB12/UB13 (não apenas a tabela de changelog) e as Observações 1/2 anexas ao cronograma de alíquotas; `NT_2026.013-RTC_v1.00.pdf`, `NT_2026.012_v1.00.pdf` e `NT_2026.007_v1.12.pdf` (hashes na seção 14).

---

## 5. Endereços oficiais SEFAZ-MG (NFC-e)

**Homologação:**
- Autorização: `https://hnfce.fazenda.mg.gov.br/nfce/services/NFeAutorizacao4`
- Retorno Autorização: `https://hnfce.fazenda.mg.gov.br/nfce/services/NFeRetAutorizacao4`
- Recepção de Evento (cancelamento etc.): `https://hnfce.fazenda.mg.gov.br/nfce/services/NFeRecepcaoEvento4`
- Consulta Protocolo: `https://hnfce.fazenda.mg.gov.br/nfce/services/NFeConsultaProtocolo4`
- Status Serviço: `https://hnfce.fazenda.mg.gov.br/nfce/services/NFeStatusServico4`
- Inutilização: `https://hnfce.fazenda.mg.gov.br/nfce/services/NFeInutilizacao4`
- Consulta pública (homolog): `https://hportalsped.fazenda.mg.gov.br/portalnfce/`

**Produção** (mesmos serviços, sem o prefixo `h`, em `nfce.fazenda.mg.gov.br`) — **não usar agora**, só referência futura.

MG tem webservice **próprio** (não depende de SVRS) para NFC-e.

⚠️ Endpoint específico de contingência (SVC) não foi localizado/confirmado — a página de contingência de MG remete ao MOC/NT do ENCAT sem nomear a modalidade.

⚠️ **Achado da auditoria técnica**: o serviço `NFeInutilizacao4` acima segue válido para MG, mas já foi **eliminado para Acre, Bahia e São Paulo** (NT 2023.002 v1.02, Ajustes SINIEF 38/2026 e 40/2026) — precedente a monitorar (ver seção 4.2), sem ação necessária agora.

⚠️ **Achado da auditoria técnica**: a partir da implantação em produção da regra `GAP03a-6` (NT 2023.002 v1.02, 05/04/2027), o serviço `NFeAutorizacao4` deverá ser chamado sempre com **`indSinc=1` (síncrono)** — ver detalhamento na seção 4.2.

---

## 6. Requisitos de credenciamento e homologação

**Empresa contribuinte (cliente, em MG):**
- IE ativa, sem custo, feito 100% no SIARE (`Documentos Eletrônicos → Credenciar Emissor`).
- Homologação libera imediatamente; produção libera 2h depois.
- Certificado ICP-Brasil (A1 ou A3) obtido separadamente em AC autorizada.
- CSC devolvido automaticamente no momento do credenciamento.

**Empresa desenvolvedora (nós):**
- **Não há exigência geral de credenciamento do desenvolvedor em MG hoje.** Confirmado por leitura literal: a Portaria SRE 277/2025 (Art. 2º) restringe isso a contribuintes da **CNAE 4731-8** (varejo de combustíveis). O Decreto 49.127/2025 criou base legal ampla (não restrita a CNAE), mas só foi regulamentado até agora para esse segmento.
- Para **testar** no ambiente de homologação, a desenvolvedora só tem acesso direto se tiver IE própria credenciada em MG — caso contrário, os testes devem ser feitos via empresa cliente já credenciada (nosso caso: o cliente de MG).

---

## 7. Requisitos fiscais e burocráticos — síntese regulatória

- **MG**: sem exigência de credenciamento do desenvolvedor para o nosso cenário (cliente fora de CNAE 4731-8) — **confirmar o CNAE real do cliente antes de prosseguir**. Não existe em MG uma figura de "PAF-NFCe" (homologação por versão de software) como em SC; o controle estadual é via credenciamento do desenvolvedor, hoje restrito a combustíveis.
- **Risco a monitorar**: o Decreto 49.127/2025 é base legal ampla — a SEF/MG pode estender o credenciamento a outros segmentos em portarias futuras. Não é um risco atual, mas a arquitetura já prevê um módulo de credenciamento plugável.
- **SC**: o Ato DIAT 54/2026 não traz exceção clara para uso interno/não comercializado isoladamente — nosso motor **pode** se enquadrar como PAF-NFCe sujeito a credenciamento em SC se/quando um cliente estabelecido lá vier a usá-lo. Por instrução do projeto, nenhuma regra de SC será implementada agora; isso fica registrado como pendência futura.
- **Pontos que exigem confirmação formal** (contador/advogado tributarista ou consulta direta à SEFAZ-MG), não decisão técnica:
  1. CNAE efetivo da empresa cliente de MG.
  2. Interpretação do Decreto 49.127/2025 caso a SEF/MG amplie o escopo de credenciamento no futuro.
  3. Obrigatoriedade (ou não) do Grupo ZD (Responsável Técnico) fora da CNAE 4731-8 — hoje a norma também restringe isso à mesma CNAE.
  4. Calendário de obrigatoriedade dos campos IBS/CBS especificamente para NFC-e modelo 65.

---

## 8. Modelo de banco de dados (proposta detalhada, Supabase/Postgres)

Distinção importante, conforme pedido: **empresa** (pessoa jurídica, CNPJ raiz, pode ter múltiplos estabelecimentos) vs. **estabelecimento** (cada filial/matriz, com sua própria IE, UF, certificado e série — é o estabelecimento que efetivamente emite o documento fiscal).

| Tabela | Responsabilidade | Relacionamentos / chaves relevantes |
|---|---|---|
| `empresas` | Grupo econômico / CNPJ raiz (8 dígitos), razão social, regime tributário | PK `id` |
| `estabelecimentos` | Cada filial emissora: **CNPJ completo (14 posições, próprio de cada estabelecimento — correção da revisão técnica)**, IE, UF, município, código IBGE, endereço, ambiente padrão | FK `empresa_id`; único `(empresa_id, inscricao_estadual, uf)`; `cnpj` com `CHECK` de exatamente 14 caracteres; os 8 primeiros dígitos devem bater com a raiz registrada em `empresas`. **Atenção**: não assumir que CNPJ é só numérico — a Receita Federal já tem NT própria (**NT 2026.004 — CNPJ Alfanumérico**, confirmada na listagem oficial de schemas, seção 4) prevendo caracteres alfanuméricos no CNPJ; a validação deve checar comprimento (14) e formato aceito pela NT vigente, não só dígitos `0-9`. |
| `certificados` | Metadados do certificado A1; o PFX em si fica criptografado em storage restrito | FK `estabelecimento_id`; índice por `validade_fim` (para alertar renovação) |
| `csc_historico` | **CSC com histórico e rotação (correção da revisão técnica — substitui o CSC único em `configuracoes_fiscais`)**: cada linha é um CSC emitido, nunca sobrescrito | FK `estabelecimento_id`; campos: `ambiente` (homologação/produção — **CSC de homologação e de produção são obtidos e armazenados separadamente**, conforme confirmado na seção 6), `identificador_csc`, `csc_criptografado` (mesmo esquema de envelope dos certificados — nunca texto puro), `data_ativacao`, `data_revogacao` (nulável), `status` (ativo/revogado); único `(estabelecimento_id, ambiente, identificador_csc)`; regra de negócio: MG permite no máximo 2 CSC simultaneamente ativos por empresa/UF — **controle de concorrência (correção da auditoria técnica, achado F10)**: como essa regra não é expressável como constraint simples de banco (é uma contagem condicional, não uma unicidade), a aplicação deve contar os CSC `status='ativo'` dentro de uma transação com `SELECT ... FOR UPDATE` travando as linhas do `estabelecimento_id`/`ambiente` antes de inserir um novo CSC ativo — nunca "contar e depois inserir" sem lock, o que permitiria uma condição de corrida criando um 3º CSC ativo sob requisições simultâneas |
| `configuracoes_fiscais` | Versão do QR Code adotada, ambiente ativo, série padrão — **não armazena mais o CSC diretamente** (ver `csc_historico`) | FK `estabelecimento_id` |
| `produtos_fiscais` | NCM, CEST, origem, CST/CSOSN, CFOP padrão, unidades, GTIN | FK `empresa_id`; único `(empresa_id, codigo_interno)` |
| `regras_tributarias` | Alíquotas/CST por tributo (ICMS, PIS, COFINS, IBS, CBS, IS), **versionada por vigência** | FK `produto_fiscal_id` (ou regra geral por NCM/UF); nunca sobrescrita — nova linha com `vigencia_inicio` e **`vigencia_fim` nulável (correção da auditoria técnica, achado F11)**: nulo = regra ainda vigente; uma **constraint de exclusão** (`EXCLUDE USING gist` sobre o intervalo `[vigencia_inicio, vigencia_fim)`, por chave de escopo — produto/NCM/UF/tributo) impede que duas regras fiquem "vigentes" ao mesmo tempo para a mesma chave, evitando ambiguidade no cálculo do item |
| `series` | Série de numeração **lógica** por estabelecimento e modelo (65) | FK `estabelecimento_id`; único `(estabelecimento_id, modelo, serie)` |
| `numeracao_controle` | Último número emitido — **separado por ambiente** (correção da revisão técnica) | FK `serie_id`; **único `(serie_id, ambiente)`**; incremento **atômico** por combinação (transação serializable ou `sequence` do Postgres dedicada); homologação e produção nunca compartilham o mesmo contador, evitando que testes em homologação consumam ou colidam com a numeração real de produção |
| `solicitacoes_emissao` | Registro de cada pedido recebido de um sistema comercial, antes de virar documento | FK `estabelecimento_id`, `sistema_comercial_id`; **único composto `(sistema_comercial_id, estabelecimento_id, identificador_idempotencia)`** (idempotência escopada por sistema comercial **e** estabelecimento, não globalmente); **`payload_hash` (SHA-256 do payload original recebido — correção da revisão técnica)**: se a mesma chave de idempotência chegar de novo mas com `payload_hash` **diferente**, isso é reutilização indevida da chave (não um reenvio legítimo) — a aplicação deve rejeitar com erro de conflito, nunca processar como se fosse a mesma solicitação original nem silenciosamente sobrescrever |
| `documentos_fiscais` | O documento fiscal em si: status, protocolo, chave de acesso, caminhos de XML/DANFE | FK `solicitacao_id`, `serie_id`; **único `chave_acesso`**; **único composto `(estabelecimento_id, modelo, serie, numero, ambiente)`** — `modelo` incluído explicitamente (correção da revisão técnica) para blindar a unicidade mesmo antes de a NF-e modelo 55 (seção 21 do documento original do projeto) ser implementada, sem depender só da cadeia de FKs até `series`; `status` deve distinguir explicitamente `pendente_retorno` (emissão normal sem confirmação) de `aguardando_transmissao_contingencia` (ver seção 4.2) |
| `itens_documento` | Itens da venda, com os valores de tributo já calculados **no momento da emissão** (snapshot — nunca recalcular depois). **Campos adicionais previstos (achado da auditoria técnica, NT 2026.012 — "Preço de Gôndola"), ainda não implementados**: a partir de homologação 25/01/2027 / produção 15/03/2027, o leiaute passa a exigir `vUnComFinal`, `vProdFinal` (por item) e `vProdFinalTot` (totais do documento), além das versões líquidas/finais de desconto e despesas acessórias (`vDescLiq`, `vFreteLiq`, `vSegLiq`, `vOutroLiq`, `vDescFinal`, `vFreteFinal`, `vSegFinal`, `vOutroFinal` — estes com homologação 15/03/2027 / produção 05/04/2027); **não implementado nesta rodada** — registrado como pendência de schema | FK `documento_id`, `produto_fiscal_id` |
| `eventos_fiscais` | Cancelamento, EPEC e outros eventos pós-autorização | FK `documento_id` |
| `protocolos_transmissao` | Histórico de **cada tentativa** de transmissão (permite reenvio seguro sem perder rastreabilidade) | FK `documento_id`; campos: tentativa, enviado_em, resposta_bruta, código, sucesso |
| `logs_transmissao` | Log técnico da comunicação SOAP, com dados sensíveis sempre redigidos antes de persistir | FK `documento_id` nullable |
| `fila_processamento` (outbox) | Fila de tarefas assíncronas (emitir, cancelar, consultar, reenviar) processada por worker com **lock transacional** (correção complementar da revisão técnica) | payload jsonb, **`status` com estados explícitos** (`pendente`, `processando`, `concluida`, `falha_terminal`), tentativas, próxima_tentativa_em, `worker_id`, `locked_at`, `locked_until` — ver detalhamento abaixo |
| `usuarios` / `usuarios_empresas` | Usuários da interface administrativa e seu vínculo N:N com empresas/papéis | FK composta |
| `sistemas_comerciais` / `api_keys` | Credenciais dos sistemas comerciais que consomem a API fiscal | chave armazenada **hasheada**, nunca em texto puro |

### Como evitamos duplicidade de numeração e de documentos

1. **Idempotência na entrada, escopada corretamente e com verificação de payload**: `solicitacoes_emissao` tem constraint única em `(sistema_comercial_id, estabelecimento_id, identificador_idempotencia)`. Se o sistema comercial reenviar a mesma requisição com o **mesmo** `payload_hash`, a constraint rejeita a duplicata e devolvemos o resultado já existente. Se a mesma chave vier com um `payload_hash` **diferente**, é tratado como erro de conflito (uso indevido da chave de idempotência), nunca como reenvio legítimo.
2. **Numeração atômica e separada por ambiente**: o próximo número de uma série é obtido por incremento atômico (transação com `SELECT ... FOR UPDATE` ou `sequence` dedicada) na combinação `(serie_id, ambiente)` — nunca por "ler o último número e calcular +1" em código de aplicação (causa clássica de corrida/duplicidade), e nunca compartilhando contador entre homologação e produção.
3. **Unicidade em três níveis no documento**: `chave_acesso` única, `(estabelecimento_id, modelo, serie, numero, ambiente)` único, e a própria `solicitacao_id` única por documento — mesmo que algo falhe na camada de numeração ou na aplicação, o banco recusa um documento duplicado.
4. **Nunca gerar novo número só por timeout**: se a transmissão para a SEFAZ não retornar, o fluxo primeiro **consulta o protocolo/situação** antes de decidir reemitir — isso é obrigação de workflow no `fiscal-core`, não só constraint de banco (conforme item 10 do documento original do projeto). Documentos "pendentes de retorno" (emissão normal sem confirmação) e documentos "aguardando transmissão de contingência" seguem fluxos de resolução diferentes (seção 4.2) — nunca tratar os dois como o mesmo caso.
5. **Fila outbox com lock transacional, estados explícitos e recuperação correta de tarefas abandonadas (detalhamento complementar da revisão técnica)**:
   - **Estados explícitos** em `status`: `pendente` → `processando` → `concluida` **ou** `falha_terminal` (esgotadas as tentativas). Nunca usar um único campo booleano "processado sim/não" — a máquina de estados precisa ser explícita para a regra de recuperação abaixo funcionar corretamente.
   - **Captura da tarefa sem corrida**: um worker reivindica uma tarefa com `SELECT ... FOR UPDATE SKIP LOCKED` dentro de uma transação, filtrando por `status='pendente'`, atribuindo seu próprio `worker_id`, `status='processando'`, `locked_at=now()` e `locked_until=now() + intervalo`. `SKIP LOCKED` garante que múltiplos workers concorrentes nunca disputem a mesma linha nem fiquem bloqueados esperando uns pelos outros.
   - **Recuperação de tarefas abandonadas — só no estado correto (correção central deste item)**: a recuperação por `locked_until` vencido se aplica **exclusivamente a tarefas com `status='processando'`** cujo lock expirou (worker caiu/travou antes de concluir). **Nunca** reabrir tarefas em `concluida` (já terminaram com sucesso) nem em `falha_terminal` (já exauriram as tentativas e exigem intervenção/alerta, não reprocessamento automático). Reabrir uma tarefa concluída por engano poderia causar uma segunda transmissão/cancelamento indevido do mesmo documento.
   - **Renovação de lock para operações demoradas**: se uma tarefa (ex.: aguardando resposta lenta da SEFAZ) ainda está em andamento mas se aproxima de `locked_until`, o próprio worker deve renovar o lock (`UPDATE ... SET locked_until = now() + intervalo WHERE worker_id = <seu id> AND status='processando'`) antes de expirar — evita que outro worker reivindique uma tarefa que na verdade ainda está sendo processada normalmente, só que demorando mais que o previsto.
   - **Proteção contra processamento simultâneo**: a combinação de `FOR UPDATE SKIP LOCKED` na captura inicial e da condição `worker_id = <seu id>` em toda renovação/conclusão garante que só quem efetivamente reivindicou a tarefa pode alterá-la — qualquer outra instância tentando agir sobre a mesma linha falha silenciosamente a condição do `WHERE` e simplesmente não afeta nenhuma linha.
   - **Alerta para `falha_terminal` (correção da auditoria técnica, achado F14)**: o estado `falha_terminal` por si só não notifica ninguém — uma tarefa presa nesse estado (ex.: uma venda feita mas nunca transmitida/documentada à SEFAZ) é um risco de negócio e fiscal silencioso. A aplicação deve disparar um alerta (e-mail ou webhook) no momento em que uma tarefa transita para `falha_terminal`, conectado ao mesmo canal de monitoramento da seção 11.6 — não basta o monitoramento externo de uptime (que não enxerga esse tipo de falha de negócio).

### 8.2. Isolamento entre homologação e produção — decisão pendente de aprovação (achado F2 da auditoria técnica)

**Esta decisão NÃO foi tomada.** O documento, até a rodada anterior, assumia implicitamente **um único projeto Supabase**, com homologação e produção diferenciadas pela coluna `ambiente` presente em `numeracao_controle`, `csc_historico` e `documentos_fiscais` (seção 13, passo 3, dizia "criar projeto Supabase" no singular, sem essa decisão ter sido discutida explicitamente). Você sinalizou preferência preliminar por **manter homologação e produção isoladas, preferencialmente em projetos Supabase separados** — avaliação abaixo, decisão ainda pendente da sua aprovação final.

| Critério | Projeto Supabase único (+ coluna `ambiente`) | Dois projetos Supabase separados |
|---|---|---|
| **Isolamento de dados** | Depende de disciplina de código: toda query precisa filtrar por `ambiente`; um bug (`WHERE` esquecido) pode misturar dado de teste com dado fiscal real na mesma tabela física. RLS pode reforçar isso, mas é uma camada adicional, não a separação física. | Isolamento físico real: impossível misturar dados de homologação com os de produção, porque estão em bancos (e credenciais) completamente diferentes — elimina essa classe de bug por construção. |
| **Simplicidade operacional** | Uma única base de credenciais, uma única migration a aplicar, um único schema a manter sincronizado. | Duas bases de credenciais e dois conjuntos de migrations a aplicar/manter sincronizados (risco de *drift* se as migrations não forem aplicadas de forma idêntica nos dois projetos). |
| **Custo (Supabase)** | **Confirmado em pesquisa (`supabase.com/pricing`, FAQ oficial, consultado 30/12/2026)**: o **Free Plan já inclui 2 projetos gratuitos** — a própria Supabase recomenda esse padrão na sua FAQ ("What if I need one project for development and one for production?"). Ou seja, **para a fase de testes/homologação com baixo volume, separar em dois projetos não tem custo adicional** enquanto ambos couberem no Free Plan. | Custo só aparece quando um dos ambientes (tipicamente produção) ultrapassar os limites do Free Plan e precisar do **Pro Plan (~US$25/mês por organização, inclui crédito de computação para 1 projeto)** — nesse caso, manter o segundo projeto (homologação) ativo e além do crédito incluso custaria um add-on de computação adicional, estimado em **~US$10/mês por projeto extra** (não confirmado com precisão para o tamanho exato do projeto — variável conforme uso). Ou seja: hoje, custo adicional ≈ **US$0**; se/quando produção crescer a ponto de exigir Pro Plan, o custo incremental de manter homologação separada seria da ordem de **+US$10/mês**, não uma duplicação total do custo. |
| **Rastreabilidade/auditoria fiscal** | Mistura física entre ambientes é uma preocupação legítima para um sistema fiscal — mesmo com `ambiente` em toda tabela, um auditor externo pode questionar por que dados de teste e dados reais convivem na mesma base. | Separação física é o padrão mais defensável para um sistema fiscal diante de auditoria — reduz a superfície de explicação. |
| **Recomendação técnica** | — | **Dois projetos separados é tecnicamente a opção mais segura e, para o volume atual (1 cliente piloto), não tem custo adicional hoje** — alinhado com sua preferência preliminar. A ressalva é operacional (manter migrations sincronizadas entre os dois projetos), não financeira. |

**Esta recomendação não substitui sua aprovação.** Caso você confirme a preferência por dois projetos, isso deve ser refletido na seção 13 (plano de implementação) antes de criar qualquer projeto Supabase real — o que ainda não foi feito.

---

## 8.1. Segurança (detalhamento)

| Requisito | Como implementar |
|---|---|
| **Armazenamento criptografado do certificado A1** | O arquivo PFX nunca fica em texto puro. Criptografia em envelope: uma chave de dados (DEK) por certificado cifra o PFX com AES-256-GCM; a DEK é cifrada por uma chave mestra (KEK) que mora **só** no backend fiscal (variável de ambiente/secret da plataforma de hospedagem, nunca no Supabase, nunca no repositório). O blob cifrado fica em bucket do Supabase Storage com acesso restrito ao `service_role`. |
| **Proteção de senhas** | Senha do certificado: cifrada com o mesmo esquema de envelope, nunca armazenada em texto puro, nunca devolvida por nenhum endpoint da API. Senha de usuário da interface administrativa: delegada ao Supabase Auth (hash próprio, não reinventamos isso). Chave de API dos sistemas comerciais: armazenada como hash (ex.: SHA-256 ou similar), comparada em tempo constante. |
| **Separação de certificados por empresa** | Certificado é FK de `estabelecimento_id` (não de `empresa_id` — cada estabelecimento tem o seu). Caminho no Storage namespaced por estabelecimento. Toda operação no backend fiscal resolve o contexto do estabelecimento **antes** de tocar em qualquer certificado — nunca aceitar um `estabelecimento_id` vindo do cliente sem validar que a API key autenticada tem permissão sobre ele. |
| **Comunicação com certificado de cliente (mTLS)** | `https.Agent({ pfx, passphrase })` é instanciado **por operação de assinatura/transmissão**, nunca cacheado entre estabelecimentos diferentes; o buffer do PFX descriptografado vive o mínimo de tempo possível em memória, só dentro do processo do backend fiscal. |
| **Gestão de segredos** | Chaves do Supabase (anon/service_role), KEK, credenciais de banco, CSC — todos via variáveis de ambiente/secret manager da hospedagem (nunca commitados). `.env.example` só com nomes, sem valores. Rotação documentada para KEK, CSC e credenciais de banco. |
| **Autenticação da API fiscal** | Sistemas comerciais autenticam com API key própria (não é a `anon key` do Supabase), validada no backend fiscal, escopada a empresa(s)/estabelecimento(s) específicos, com rate limiting. |
| **Isolamento multiempresa** | Toda tabela de negócio tem `empresa_id` e/ou `estabelecimento_id`. RLS ativo em todas elas. O `service_role` (que ignora RLS) só é usado dentro do backend fiscal, e mesmo ali a aplicação revalida o escopo da API key antes de qualquer query — RLS é a segunda camada de defesa, não a única. |
| **RLS no Supabase** | Policies da interface administrativa baseadas em `auth.uid()` → tabela `usuarios_empresas`. A `anon key` não é usada para nenhum dado fiscal sensível. |
| **Logs sem informações sensíveis** | Logging por **lista de permissão** (log só os campos conhecidos como seguros), não por lista de bloqueio: nunca logar bytes de certificado, senha de certificado, CSC, chave de API, nem o XML assinado completo em nível INFO (no máximo em DEBUG local, nunca em produção). |

### 8.1.1. Backup e recuperação da KEK — decisão pendente de aprovação (achado F3 da auditoria técnica)

**Problema identificado nesta auditoria, ainda sem solução definitiva escolhida**: a KEK (chave mestra que descriptografa todos os certificados A1 e CSC armazenados) "mora só no backend fiscal" (variável de ambiente/secret da VPS, seção 8.1) — mas **nenhuma seção do documento trata do backup da própria KEK**. Se a VPS for perdida (falha de hardware, erro operacional, etc.) sem um backup seguro da KEK, **todos os certificados e CSC de todos os clientes tornam-se permanentemente indecifráveis**, mesmo que o blob cifrado em si esteja seguro no Supabase Storage — não é um vazamento, é uma perda de disponibilidade total e irreversível, que obrigaria cada cliente a regerar/reenviar certificado e credenciamento.

**Opções técnicas (nenhuma decidida — aguardando sua aprovação):**

| Opção | Como funciona | Vantagem | Desvantagem |
|---|---|---|---|
| **Cópia cifrada offline** | Backup da KEK cifrado com uma senha/chave diferente, guardado fora da VPS (ex.: em um cofre de senhas, pendrive cifrado, ou repositório privado separado) | Simples de implementar, baixo custo | Depende de disciplina manual; se o processo de backup for esquecido após uma rotação de KEK, o backup fica desatualizado |
| **Secret manager dedicado** (ex.: AWS Secrets Manager, HashiCorp Vault, Supabase Vault) | A KEK passa a viver num serviço com durabilidade/replicação própria, não só na VPS | Backup e versionamento automáticos, auditoria de acesso nativa | Custo adicional recorrente; mais um serviço externo a gerenciar e confiar |
| **Particionamento tipo Shamir (secret sharing)** | A KEK é dividida em N partes, só reconstituível com K delas, guardadas em locais/pessoas diferentes | Nenhum ponto único de falha ou de comprometimento | Mais complexo de operar; recuperação exige coordenar múltiplas partes — pode ser excessivo para o estágio atual (1 cliente piloto) |

**Recomendação técnica, não decisão**: para o volume atual (fase de testes/piloto), a opção mais proporcional é a **cópia cifrada offline**, com rotina documentada de atualização a cada rotação de KEK — evoluindo para um secret manager dedicado se/quando o número de clientes crescer. **Esta recomendação está pendente da sua aprovação** antes de armazenar qualquer certificado real.

**✅ Decisão aprovada pelo usuário (Rodada 9) — procedimento registrado, ainda não executável na prática**: adotada a cópia cifrada offline. Como **nenhuma KEK real existe ainda** (nenhum certificado de cliente foi armazenado até o momento), não há nada para gerar/cifrar/guardar hoje — este é o procedimento a seguir **no momento em que a primeira KEK real for gerada**, não uma ação já realizada:

1. Gerar a KEK com um gerador criptograficamente seguro (ex.: `openssl rand -base64 32`), fora de qualquer repositório de código.
2. Armazenar a KEK em uso como variável de ambiente/secret do backend fiscal (VPS), nunca no Supabase, nunca no GitHub — já era regra fixada (seção 8.1).
3. Fazer uma cópia da KEK cifrada com uma senha/chave **diferente** da própria KEK (ex.: `gpg --symmetric` ou um cofre de senhas com cifragem própria), guardada **fora da VPS** — ex.: um cofre de senhas da equipe, ou um repositório privado separado do código (nunca no mesmo repositório do Motor Fiscal).
4. Repetir o passo 3 a cada rotação de KEK — uma cópia desatualizada de uma KEK já rotacionada não serve para decifrar certificados cifrados com a KEK nova.
5. Testar a restauração da cópia **pelo menos uma vez**, antes de depender dela de verdade (um backup nunca restaurado em teste não é um backup confiável — mesmo princípio já registrado na seção 11.8 para a VPS).

**Pendência que continua em aberto, não resolvida por esta aprovação**: o runbook completo de continuidade operacional (seção 8.1.2) é mais amplo que só o backup da KEK (cobre também backup do banco e da VPS) — continua não escrito.

### 8.1.2. Estratégia de recuperação e continuidade operacional (achado complementar da auditoria técnica)

Além do backup da KEK, a continuidade do Motor Fiscal depende de: (1) backup do banco de dados (Supabase, gerenciado pelo próprio provedor — ver seção 11.5/11.9); (2) backup/snapshot da VPS (seção 11.5); (3) um runbook simples de recuperação (ainda não escrito) cobrindo: o que fazer se a VPS cair (restaurar snapshot + reconfigurar segredos), o que fazer se a KEK for perdida sem backup (cenário de pior caso: todos os certificados precisam ser re-cadastrados pelos clientes), e um teste periódico de restauração (um backup nunca restaurado em teste não é um backup confiável — já registrado na seção 11.8). **O runbook em si ainda não foi escrito** — fica registrado como pendência antes de operar com clientes reais, não antes do desenvolvimento local.

### 8.1.3. Exclusão de usuário da interface administrativa — procedimento manual (achado da Rodada 10, `RELATORIO_AUDITORIA_PRIVILEGIOS.md` seção 3.3)

**Problema identificado**: `public.usuarios.id` não tem `REFERENCES auth.users(id)` — é só uma convenção respeitada pelo trigger que sincroniza a criação de usuário (migration 0002), não uma constraint de integridade referencial. Confirmado por teste real: excluir um usuário pelo Supabase Auth (painel ou Admin API) **não remove automaticamente** a linha correspondente em `public.usuarios`, que fica órfã indefinidamente.

**Decisão do usuário (Rodada 10)**: não criar um trigger automático de exclusão (`AFTER DELETE ON auth.users`). Motivo: `usuarios_empresas.usuario_id` referencia `usuarios(id)` com FK sem `ON DELETE CASCADE` — se um usuário excluído ainda tivesse vínculo ativo com alguma empresa, um trigger automático de exclusão falharia por violação de FK **dentro da mesma transação** da exclusão em `auth.users`, fazendo a própria exclusão do usuário no Supabase Auth falhar de forma inesperada. Risco considerado maior que o benefício, para o estágio atual (nenhum usuário real cadastrado, Etapa 6 não iniciada).

**Procedimento manual a seguir sempre que um usuário for excluído** (até que exista uma tela/rotina administrativa dedicada que automatize isso com as validações corretas):
1. Verificar antes se o usuário tem vínculo em `usuarios_empresas` (`SELECT * FROM usuarios_empresas WHERE usuario_id = '<id>'`). Se tiver, decidir primeiro se o vínculo deve ser removido (revogar acesso à empresa) antes de excluir o usuário.
2. Excluir o usuário no Supabase Auth (painel ou Admin API).
3. Excluir manualmente a linha correspondente em `public.usuarios` (`DELETE FROM public.usuarios WHERE id = '<id>'`), já que o passo 2 não faz isso sozinho.
4. Confirmar que a linha não existe mais antes de considerar a exclusão concluída.

**Pendência registrada para quando a Etapa 6 avançar**: quando existir uma tela/rotina real de administração de usuários, esse procedimento deve virar parte do fluxo da aplicação (validar vínculos, excluir em `usuarios_empresas` se aplicável, excluir em `auth.users`, excluir em `public.usuarios`, tudo numa única operação orquestrada pelo backend) — não deve continuar sendo manual em produção.

---

## 9. Pendências — organizadas por fase

### Obrigatórias antes de desenvolver (Etapa E)
- [x] Pesquisa de hospedagem do backend fiscal concluída (seção 11) — decisão preliminar do usuário (VPS 2 vCPU/4 GB/50 GB NVMe, Ubuntu 24.04, Docker+Compose) documentada e compatível com a pesquisa; **falta escolher e contratar o provedor** — contratação não autorizada nesta rodada.
- [x] Avaliação aprofundada de bibliotecas concluída (seção 12) — ver decisões pendentes abaixo (`node-forge` vs. nativo; biblioteca de PDF).
- [x] **Auditoria técnica completa realizada (esta rodada)** — 18 achados identificados e corrigidos/documentados (ver seção "Decisões pendentes de aprovação (auditoria técnica)" abaixo e histórico de alterações).
- [ ] Teste de compatibilidade de assinatura (`xml-crypto` + XML de referência, seção 12.5) — só pode ser feito na fase de implementação (envolve código real), não nesta fase de pesquisa.
- [ ] Runbook de recuperação/continuidade operacional (seção 8.1.2) — ainda não escrito.
- [ ] Nenhuma outra pendência bloqueia o início do desenvolvimento **em ambiente local simulado** (dados fictícios, sem assinatura/transmissão real, sem certificado real) — a documentação técnica (MOC 7.0, Anexo I, schemas 010i, assinatura RSA-SHA1/SHA-1, QR Code v2.00, contingência, NT 2023.002, NT 2026.013) já está confirmada por fonte primária.

### Decisões pendentes de aprovação explícita do usuário (consolidado da auditoria técnica)

Nenhuma das seis decisões abaixo foi tomada. Para cada uma, a recomendação técnica, vantagens/desvantagens e impacto de custo estão detalhados na seção indicada — **nenhuma será assumida como aprovada por omissão**.

| # | Decisão | Recomendação técnica (não aprovada) | Seção com detalhamento |
|---|---|---|---|
| 1 | Projeto Supabase único vs. dois projetos separados (homologação/produção) | Dois projetos separados — sem custo adicional hoje (Free Plan cobre 2 projetos), mais seguro para um sistema fiscal | 8.2 |
| 2 | Provedor de VPS a contratar | Nenhuma recomendação de provedor único — Vultr é o único com região São Paulo; ver comparação completa | 11.1 |
| 3 | Contratar add-on de proteção DDoS (Vultr: ~US$10/mês) | Avaliar aceitar o risco residual na fase piloto de baixo tráfego, revisar antes de produção com mais clientes | 11.4 |
| 4 | `node-forge` vs. `crypto.parsePKCS12()` nativo | Manter `node-forge@^1.7.0` por ora (nativo exige bump do Node e testes com certificado real ainda não feitos) | 12.3 |
| 5 | Estratégia definitiva de backup da KEK | **✅ Aprovada (Rodada 9)**: cópia cifrada offline para a fase atual, evoluindo para secret manager dedicado se o número de clientes crescer — ver procedimento em 8.1.1 | 8.1.1 |
| 6 | Biblioteca definitiva de geração de PDF (`PDFKit` vs. alternativa) | Manter `PDFKit`, mitigando a CVE aberta (nunca embutir fontes não controladas pelo projeto) — reavaliar se uma correção oficial não sair antes da implementação | 12.4 |

### Obrigatórias antes da homologação real com a SEFAZ-MG (Etapa G)
- [ ] Confirmar o **CNAE real** da empresa cliente de MG (decide se a Portaria SRE 277/2025 se aplica).
- [ ] Confirmar se o cliente já possui (ou pode obter) **credenciamento SIARE + certificado digital A1** — sem isso, a desenvolvedora não consegue acessar o ambiente de homologação nem obter CSC para teste.
- [ ] A implementação inicial usará **só a contingência offline (`tpEmis=9`)**. Confirmar com a SEFAZ-MG, antes de habilitar EPEC (`tpEmis=4`) em qualquer momento futuro, se essa modalidade adicional é de fato aceita para o estabelecimento emissor — a decisão é por UF e a página de MG não nomeou a modalidade.
- [ ] Confirmar se o regime tributário do cliente é CRT=3 (Regime Normal) — se for Simples Nacional/MEI, os campos de IBS/CBS seguem cronograma ainda não publicado (tributação só a partir de 2027).

### Obrigatórias antes da produção (Etapa H)
- [ ] Autorização expressa do usuário (já é regra fixada no projeto).
- [ ] Confirmação formal (contador/advogado tributarista) sobre o risco de extensão futura do credenciamento de desenvolvedor pelo Decreto 49.127/2025, caso ainda não resolvido.
- [ ] Validação de que o calendário de obrigatoriedade do IBS/CBS está corretamente implementado, conforme a data de produção real do primeiro cliente: preenchimento facultativo até 30/06/2026; implementação em **homologação** a partir de 01/07/2026 (CRT=3); implementação em **produção** ainda sem data fixa ("futura" na NT 2025.002 v1.62) — acompanhar novas NTs antes de assumir qualquer data específica. **Confirmar com contador/tributarista** o tratamento contábil dos valores de teste durante o período de prorrogação (até 28/02/2027), já que a própria NT afirma que esses valores não devem compor o valor a pagar nem ser cobrados do consumidor nesse período.
- [ ] Teste completo de contingência e cancelamento em homologação antes de liberar o fluxo em produção.

### Pendências futuras para outras UFs
- [ ] **Santa Catarina**: o Ato DIAT 54/2026 não prevê exceção para uso interno — nosso motor pode se enquadrar como PAF-NFCe sujeito a credenciamento lá. Nenhuma ação agora; revisitar e ler o Anexo II (especificação técnica completa) antes de aceitar qualquer cliente estabelecido em SC.
- [ ] Demais UFs: nenhuma pesquisa feita ainda — repetir o processo de descoberta de web services/credenciamento por UF antes de expandir.

---

## 10. Checklist de requisitos fiscais (síntese executiva)

| Requisito | Situação |
|---|---|
| Leiaute XML vigente | ✅ MOC 7.0 + Pacote de Schemas 010i v1.03 (NT 2025.002 v1.60, NT 2026.011 v1.00) |
| Assinatura digital | ✅ Confirmada: Enveloped XML-DSig, C14N, RSA-SHA1, digest SHA-1, certificado ICP-Brasil A1 |
| QR Code | ✅ Confirmada fórmula v2.00 (CSC + SHA-1); v3.00 nova e opcional, avaliar depois |
| Contingência | ✅ Confirmadas regras nacionais; **implementação inicial restrita a offline (`tpEmis=9`)**; ⚠️ EPEC não habilitado até confirmação específica de MG |
| Web services de homologação MG | ✅ Confirmados (webservice próprio, não SVRS) |
| Credenciamento do contribuinte (cliente MG) | ✅ Confirmado: SIARE, gratuito, liberação imediata |
| Credenciamento do desenvolvedor em MG | ✅ Não exigido no cenário atual (restrito a CNAE 4731-8) — ⚠️ confirmar CNAE do cliente |
| IBS/CBS (Reforma Tributária) | ⚠️ Calendário parcialmente confirmado para NF-e/NFC-e (CRT=3): homologação a partir de 01/07/2026; **produção ainda "futura" / sem data fixa** na NT 2025.002 v1.62; prorrogação nacional da Reforma para 01/03/2027 confirmada na própria NT (seção 4.3). Tratamento contábil dos valores de teste **pendente de confirmação com contador/tributarista**. |
| Imposto Seletivo (IS) | ✅ **Corrigido nesta auditoria — tem cronograma próprio**, diferente do IBS/CBS: NT 2026.013 (publicada 18/12/2026), homologação a partir de 25/01/2027, produção a partir de 02/02-15/03/2027 (seção 4.3) |
| Preço de gôndola (NT 2026.012) | ⚠️ Novos campos (`vProdFinal` etc.) a adicionar ao schema antes de 15/03-05/04/2027 — não implementado (seção 8) |
| Autorização síncrona obrigatória (`indSinc`) | ✅ Confirmado (NT 2023.002 v1.02) — requisito a declarar na implementação do serviço de Autorização, sem data imediata (produção 05/04/2027) |
| PAF-NFCe / SC | ⚠️ Risco identificado, sem ação necessária agora |
| Produtos fiscais (NCM/CST/CFOP/alíquotas) | ⏳ Depende do cadastro real do cliente — nunca inventar |
| Denegação de uso vs. rejeição (NFC-e) | ✅ Confirmado primariamente pela **NT 2023.002 v1.00** (em produção desde 04/09/2023, Ajuste SINIEF 10/2023) e corroborado pelo Anexo I do MOC: denegação é exclusiva do modelo 55; NFC-e usa rejeição comum (ex.: código 781) |
| Hospedagem do backend fiscal | ✅ Pesquisa concluída (seção 11, com custo por fase/SLA/DDoS); ⚠️ provedor ainda não contratado |
| Bibliotecas do backend fiscal | ✅ Avaliação concluída (seção 12); 🔴 **PDFKit 0.21.0 tem CVE confirmada sem correção publicada (CVE-2026-151173)** — mitigação registrada, sem fix definitivo; ⚠️ `node-forge` com onda recente de patches (até 1.7.0, publicada no dia da consulta) — risco de imaturidade; ⚠️ `qrcode` sem commit desde ago/2024 — risco de manutenção; ⚠️ teste de compatibilidade de assinatura (`xml-crypto`) ainda não realizado |
| Isolamento Supabase homologação/produção | 🔴 Decisão não tomada — ver seção 8.2 |
| Backup da KEK | 🔴 Procedimento não definido — ver seção 8.1.1 |

---

## 11. Infraestrutura — VPS não gerenciada para o backend fiscal (fase de testes)

**Decisão preliminar do usuário (registrada aqui; nenhum servidor foi contratado ou configurado nesta rodada)**: VPS não gerenciada e econômica, com **2 vCPU, 4 GB RAM, 50 GB NVMe, Ubuntu 24.04 LTS, Docker + Docker Compose**, API fiscal e worker da fila no mesmo VPS, Supabase como banco gerenciado (fora da VPS), backup externo da VPS e dos dados necessários. Sem alta disponibilidade ou infraestrutura enterprise nesta fase — coerente com a decisão já registrada (seção 3) de não usar Redis sem necessidade comprovada e manter a fila outbox no próprio Postgres/Supabase.

**Nota sobre moeda e preços (achado da auditoria técnica)**: todos os valores desta seção estão nas moedas originais cotadas pelos provedores (US$ ou €) e em suas páginas públicas de preço, consultadas em 30/12/2026. **Nenhum valor abaixo é um preço garantido ou contratado** — provedores de cloud/VPS reajustam preços sem aviso prévio padronizado, e nenhuma conversão cambial foi aplicada (evite somar valores em moedas diferentes sem antes fixar uma taxa de câmbio na data real da contratação). Reconfirme os valores diretamente com o provedor antes de qualquer decisão de compra.

### 11.1. Comparação de provedores (dados oficiais/públicos, consultados em 30/12/2026)

| Provedor | Plano mínimo viável | Specs | Preço/mês | Preço/ano (sem desconto) | Desconto por contrato longo? | Datacenter no Brasil/América do Sul? | Fonte |
|---|---|---|---|---|---|---|---|
| **Vultr** | `vc2-1c-2gb` | 1 vCPU, 2 GB RAM, 55 GB disco, 2 TB banda | US$ 15,00 (São Paulo) | US$ 180,00 | Não há — cobrança só por hora/mês | ✅ **Sim — São Paulo** | `vultr.com/company/sla/`, API pública `api.vultr.com/v2/plans` |
| **Vultr** | `vc2-2c-4gb` | 2 vCPU, 4 GB RAM, 80 GB disco, 3 TB banda | US$ 30,00 (São Paulo) | US$ 360,00 | Não há | ✅ Sim | idem |
| **Hetzner Cloud** | CAX11 (ARM) | 2 vCPU, 4 GB RAM, 40 GB NVMe | €6,49 (UE) | €77,88 | Não há | ❌ Não (Alemanha/Finlândia/EUA/Singapura) — ⚠️ vários planos marcados "indisponível no momento" na própria página no momento da consulta | hetzner.com/cloud/cost-optimized/ |
| **Hetzner Cloud** | CPX22 | 2 vCPU AMD, 4 GB RAM, 80 GB NVMe | €16,99–19,99 (UE, varia por região) | €203,88–239,88 | Não há | ❌ Não | idem |
| **DigitalOcean** | Basic 2GB/2vCPU | 2 vCPU, 2 GB RAM, 60 GB SSD, 3 TB banda | US$ 18,00 | US$ 216,00 | Não há plano anual para Droplets | ❌ Não | digitalocean.com/pricing/droplets, digitalocean.com/sla/cpu-droplets |
| **Contabo** | Cloud VPS 4 | 4 vCPU, 8 GB RAM, 100 GB SSD | ~€5,76 (preço fixo por **contrato de 12/24 meses**, não mensal avulso — modelo diferente dos demais provedores) | ~€69,12 (durante o período promocional do contrato) | Sim, mas **Contabo anunciou em 07/12/2026 reajuste de preços e redução dos descontos de contrato longo** — valor sobe após o período promocional, não confirmado com precisão o novo patamar | ❌ Não (EU/UK/EUA/Singapura/Japão/Índia/Austrália) | contabo.com/en/vps/, contabo.com/en/locations |

**Observação**: nenhum plano comercial encontrado corresponde exatamente, posição por posição, à configuração preliminar do usuário (2 vCPU/4 GB/50 GB NVMe) — o mais próximo comercialmente é o `vc2-2c-4gb` da Vultr (2 vCPU/4 GB/80 GB, US$ 30/mês, São Paulo) ou um plano equivalente de outro provedor. **A escolha final de provedor é uma decisão pendente da sua aprovação** (ver tabela de decisões pendentes na seção 9) e depende de contratação, fora do escopo autorizado nesta rodada.

**Por que considerar a região São Paulo**: menor latência até os webservices da SEFAZ-MG (relevante frente ao SLA de referência de <30s em 85% do tempo, citado na seção 4.2) e melhor alinhamento com boas práticas de localização de dados, ainda que isso não seja uma exigência fiscal confirmada nesta pesquisa — apenas Vultr, entre os provedores comparados, tem datacenter confirmado em São Paulo. Hetzner e Contabo são mais baratos, mas sem região brasileira (latência Europa↔Brasil tipicamente mais alta, não medida nesta pesquisa) e, no caso da Hetzner, com disponibilidade de estoque instável no momento da consulta.

### 11.1.1. SLA, proteção DDoS, backup/snapshot e limitações de cada provedor (achado/aprofundamento da auditoria técnica)

| Provedor | SLA de uptime declarado | O que o SLA cobre/exclui | Proteção DDoS | Backup/snapshot da VM |
|---|---|---|---|---|
| **Vultr** | 100% | Cobre rede e host físico; **exclui explicitamente API, painel, DNS e ataques DDoS** | ❌ **Não incluída no preço base** — add-on pago de **US$10/mês por instância** (10 Gbps de mitigação) | Backup automático: **+20%** do preço da instância; snapshot avulso: **US$0,05/GB/mês** |
| **Hetzner** | 99,9% | Créditos proporcionais por indisponibilidade | ⚠️ Não encontrei confirmação explícita de SLA/cobertura de DDoS na página oficial — a verificar diretamente com o suporte antes de decidir | Backup automático: **20% flat** do preço do servidor (7 slots inclusos); preço de snapshot avulso não confirmado com certeza na página oficial |
| **DigitalOcean** | 99,99% por Droplet | Cobre perda de conectividade de rede/disco por falha de infraestrutura DO; exclui manutenção programada e erro de configuração do cliente; créditos só para uso futuro | ✅ Incluída gratuitamente para **camadas 3/4** (rede/transporte); **não cobre camada 7** (aplicação) — recomenda WAF/Cloudflare adicional | Backup semanal: **+20%**; backup diário: **+30%** do custo mensal |
| **Contabo** | 99,9% (declarado em páginas de produto/terceiros — **texto formal do SLA não localizado com o mesmo detalhamento dos concorrentes**, a confirmar diretamente) | Não confirmado com a mesma precisão dos demais | ✅ "Always-on" **incluída gratuitamente** em todos os planos, segundo página oficial | 1 snapshot grátis incluso; "Auto Backup" é add-on separado, entre **€1,15 e €12,00/mês** conforme plano/armazenamento |

**Acesso root e maturidade operacional**: os quatro provedores confirmam acesso root/sudo completo (nenhuma restrição encontrada — é VPS/cloud compute não gerenciada). Vultr, Hetzner e DigitalOcean têm documentação pública extensa, API REST e CLI oficial (`vultr-cli`, `hcloud`, `doctl`); DigitalOcean tem o ecossistema mais maduro. Contabo tem API própria, mas documentação pública mais enxuta, sem CLI oficial amplamente divulgado, e painel (CCP) considerado menos moderno em comparativos — uma ressalva operacional, não impeditiva.

**Mudanças de mercado relevantes identificadas nesta auditoria**: Contabo anunciou reajuste de preços e redução de descontos de contrato longo em 07/12/2026; Hetzner tem tabela de reajuste vigente desde 15/06/2026 (os valores aqui já refletem isso); Vultr e DigitalOcean sem mudanças relevantes recentes nos planos avaliados.

### 11.2. Configuração mínima vs. configuração para testes

- **Mínima pesquisada para um único cliente em fase de testes**: 1 vCPU / 2 GB RAM / 25–55 GB SSD. Justificativa: o banco de dados fica no Supabase (gerenciado, fora da VPS), então o disco local só guarda a imagem Docker, logs, e arquivos temporários de XML/PDF antes do upload ao Supabase Storage — não precisa de muito espaço. A RAM mínima de 2 GB evita OOM do Docker rodando Node.js + processo de validação XSD (`xmllint-wasm`, que carrega o engine WASM do libxml2) + geração de PDF (DANFE) simultaneamente.
- **Configuração preliminar do usuário (2 vCPU/4 GB/50 GB NVMe)** já está **acima** desse mínimo pesquisado, dando folga confortável para: o overhead do próprio daemon Docker, picos de memória durante a geração de PDF, o segundo núcleo liberando a API enquanto o worker da fila processa uma tarefa, e espaço de sobra em disco para logs e crescimento sem precisar redimensionar cedo. **A pesquisa não encontrou motivo para alterar essa configuração** — ela é adequada e levemente folgada para a fase de testes com um cliente piloto.
- Se os testes de carga (ainda não realizados — são etapa de implementação) mostrarem que 1 vCPU seria suficiente, a configuração do usuário continua sendo uma escolha segura, só com uma margem maior do que o estritamente necessário.

### 11.3. Sistema operacional e runtime

- **Ubuntu 24.04 LTS** (decisão do usuário) — suporte de segurança de longo prazo, pacotes Docker oficiais bem mantidos, maior familiaridade da comunidade para troubleshooting. Compatível com a pesquisa (Debian 12 seria alternativa igualmente válida, mas não há motivo para mudar a decisão já tomada).
- **Docker + Docker Compose**: um `docker-compose.yml` com, no mínimo, dois serviços — API fiscal (`fiscal-api`) e worker da fila (`fiscal-worker`) — rodando no mesmo host, como já decidido. Se a API precisar ser exposta publicamente para os sistemas comerciais clientes, um terceiro serviço de proxy reverso com TLS automático (ex.: Caddy) é a forma mais simples de obter HTTPS sem gerenciar certificados manualmente — isso é uma sugestão de pesquisa, não uma decisão tomada.

### 11.4. Segurança e firewall

- Firewall: `ufw` (ou firewall nativo do provedor) liberando só as portas necessárias (22/SSH, 80/443 se a API for exposta via proxy reverso). Nenhuma porta de banco de dados exposta (não há banco local).
- **fail2ban** para banir tentativas de força bruta em SSH.
- SSH: **somente chave pública**, login root desabilitado, porta não padrão como medida opcional adicional.
- Atualizações automáticas de segurança do SO (`unattended-upgrades` no Ubuntu).
- Containers Docker rodando como usuário não root (`USER` no Dockerfile), nunca com `--privileged`.
- Segredos (chaves de certificado, KEK, credenciais de banco) nunca em variável de ambiente visível a todos os processos do host — usar Docker secrets ou um arquivo `.env` com permissão `600`, lido só pelo processo da aplicação, nunca commitado (já alinhado com a seção 8.1).
- **Proteção DDoS — decisão pendente de aprovação (achado F13 da auditoria técnica)**: nenhum dos provedores comparados inclui proteção DDoS de camada 7 (aplicação) de forma gratuita e confirmada (ver 11.1.1); a Vultr, especificamente, cobra um add-on de US$10/mês para mitigação de camada 3/4, e seu SLA de 100% **exclui explicitamente** ataques DDoS. **Recomendação técnica, não decisão**: para a fase piloto de baixo tráfego, aceitar o risco residual sem o add-on é razoável; reavaliar antes de operar com mais clientes ou volume de tráfego relevante.

### 11.5. Backups e recuperação

- **Dado fiscal em si (banco de dados) fica no Supabase e é backupeado lá** — não há necessidade de backup de banco de dados na própria VPS.
- Snapshot do provedor (ex.: snapshot pago por GB/mês na Vultr), agendado e, no mínimo, antes de qualquer mudança estrutural na VPS.
- Backup lógico dos arquivos locais relevantes: configuração do Docker Compose, logs, e eventuais artefatos locais — certificados, se algum dia precisarem de cópia local, só **já criptografados** (nunca em texto puro, mesmo em backup).
- Backup externo à VPS (fora do próprio provedor) para os itens acima, conforme já indicado pelo usuário — ex.: repositório privado de configuração (sem segredos) e um local de armazenamento separado para os backups cifrados.

### 11.6. Monitoramento

- Monitoramento externo simples e gratuito, adequado à fase inicial: **UptimeRobot** ou **Healthchecks.io** (ping externo, alerta se a API cair) — mais simples do que hospedar uma ferramenta própria (ex.: Uptime Kuma) nesta VPS pequena, o que seria mais um serviço para manter.
- Recuperação automática local: política `restart: unless-stopped` no Docker Compose (reinicia o container se cair) + `systemd` supervisionando o Docker Compose como serviço do sistema operacional, para sobreviver a um reboot da VPS.
- Alertas de disco cheio/CPU/memória: ferramentas gratuitas como o próprio painel do provedor, ou um script simples de verificação periódica — não é necessário, nesta fase, um stack de observabilidade dedicado (Grafana/Prometheus).

### 11.7. Custos estimados por fase do projeto (achado/aprofundamento da auditoria técnica — valores não garantidos, ver nota de moeda acima)

| Fase | Configuração | Mensal | Anual | Observação |
|---|---|---|---|---|
| **Desenvolvimento local** | Sem VPS — máquina do próprio desenvolvedor | ~US$0 | ~US$0 | Único custo indireto eventual é domínio, se necessário (~US$10-15/ano) |
| **Testes (configuração mínima pesquisada)** | Vultr `vc2-1c-2gb`, São Paulo, sem backup | US$15 | US$180 | Abaixo da decisão preliminar do usuário |
| **Testes (decisão do usuário, sem backup)** | Vultr `vc2-2c-4gb`, São Paulo | US$30 | US$360 | Plano comercial mais próximo de 2 vCPU/4 GB/50 GB NVMe |
| **Testes/Homologação (decisão do usuário, com backup)** | Vultr `vc2-2c-4gb` + backup automático (+20%) | US$36 | US$432 | Recomendável manter a mesma VPS de testes para a homologação — nenhum indício de necessidade de upgrade só por entrar em homologação |
| **Produção inicial (sem HA dupla, com backup + DDoS)** | Vultr `vc2-2c-4gb` + backup + add-on DDoS (US$10) | US$46 | US$552 | Add-on de DDoS é decisão pendente (ver acima) |
| **Produção com alta disponibilidade básica (2ª instância)** | 2x Vultr `vc2-2c-4gb` (ativo + standby) + backup | US$72–92 | US$864–1.104 | Decisão sobre HA dupla é arquitetural e depende da sua aprovação — para poucos clientes iniciais, backup + snapshot pode bastar sem dobrar o custo |

**Custo adicional de isolamento Supabase (ligado à decisão pendente da seção 8.2)**: com o volume atual (1 cliente piloto), manter homologação e produção em **dois projetos Supabase separados** não tem custo adicional (Free Plan cobre 2 projetos). Custo só aparece quando um dos ambientes ultrapassar os limites do Free Plan — então o Pro Plan (~US$25/mês por organização) mais um add-on de computação para o segundo projeto (~US$10/mês, estimativa não confirmada com precisão) tornam o custo incremental de manter os dois ambientes separados da ordem de **+US$10/mês**, não uma duplicação total.

- Monitoramento externo (UptimeRobot/Healthchecks.io, plano gratuito): **US$0**.
- **Nenhum valor acima foi contratado** — são apenas preços de tabela pública consultados em 30/12/2026, para orçamento, não compromissos. Câmbio não aplicado (ver nota no início da seção 11).

### 11.8. Responsabilidades de uma VPS não gerenciada (o que o provedor NÃO faz por nós)

Numa VPS não gerenciada, ficam por conta da equipe do projeto, sem SLA do provedor além da disponibilidade do hardware/rede:
- Todas as atualizações de segurança do sistema operacional e do kernel.
- Instalação, atualização e hardening do Docker/Docker Compose.
- Configuração e manutenção do firewall e de ferramentas de proteção (fail2ban).
- Monitoramento de intrusão e resposta a incidentes.
- Execução e teste periódico dos backups (um backup nunca testado não é um backup confiável).
- Renovação de certificados TLS do próprio endpoint da API, se exposta publicamente (mitigável com Caddy/Let's Encrypt automatizado).
- Rotação e gestão de espaço em disco dos logs locais.
- Qualquer recuperação de desastre (reinstalação, restauração de snapshot) — o provedor só garante a infraestrutura bruta (VM, rede, disco), não a aplicação nem o sistema operacional dentro dela.

### 11.9. Agora vs. depois (evitar infraestrutura além do necessário)

| Agora (fase de testes, 1 cliente) | Depois (produção, mais clientes) |
|---|---|
| 1 VPS pequena, não gerenciada | Avaliar load balancer + múltiplas instâncias, se o volume justificar |
| Sem alta disponibilidade | Réplica/failover do backend fiscal, se necessário |
| Monitoramento externo gratuito (UptimeRobot/Healthchecks.io) | Observabilidade dedicada (ex.: Grafana/Prometheus), se a escala justificar |
| Snapshot manual antes de mudanças estruturais | Backup automatizado e testado em rotina |
| Deploy manual via SSH + Docker Compose | CI/CD (ex.: GitHub Actions) para o backend fiscal |
| Outbox no Postgres, sem Redis | BullMQ + Redis, só se o volume de filas justificar a complexidade operacional adicional |

**Fontes**: API pública da Vultr (`api.vultr.com/v2/plans`, `vultr.com/company/sla/`, `docs.vultr.com`), páginas públicas de preço/SLA/DDoS/backup da Hetzner Cloud (`hetzner.com/cloud/`, `docs.hetzner.com/cloud/billing/faq/`), DigitalOcean (`digitalocean.com/pricing/droplets`, `digitalocean.com/sla/cpu-droplets`, `docs.digitalocean.com/products/networking/ddos/`, `docs.digitalocean.com/products/backups/details/pricing/`) e Contabo (`contabo.com/en/vps/`, `contabo.com/en/auto-backup`) — todas consultadas em 30/12/2026. Preço/plano do Supabase: `supabase.com/pricing`, FAQ oficial, consultado em 30/12/2026. Nenhum provedor foi contratado, nenhuma conta foi criada, nenhuma VPS foi provisionada.

---

## 12. Bibliotecas — avaliação técnica aprofundada

Dados primários consultados em 30/12/2026: registro npm (`registry.npmjs.org/<pacote>`) para versão/licença/data/`engines`, e a base **OSV** (`api.osv.dev/v1/query`) para vulnerabilidades conhecidas. As referências de versão fornecidas pelo usuário (via pesquisa complementar externa) foram conferidas contra essas fontes primárias, não copiadas diretamente — ver correções abaixo.

### 12.1. Tabela consolidada

| Biblioteca | Versão atual (npm) | Licença | Compatibilidade Node 24.x | Vulnerabilidades conhecidas (OSV) | Decisão |
|---|---|---|---|---|---|
| `xmlbuilder2` | **5.1.5** (28/12/2026) | MIT | `engines.node >= 22` — ✅ compatível | Nenhuma encontrada | ✅ Mantido |
| `xml-crypto` | **6.4.0** (14/10/2026) | MIT | `engines.node >= 16` — ✅ compatível | 4 advisories históricos, todos com versão corrigida (ver 12.2) — versão atual está além de todas | ✅ Recomendado, **com pendência de teste** (ver 12.5) |
| `node-forge` | **1.7.0** (publicada 30/12/2026, **mesmo dia desta consulta**) | **(BSD-3-Clause OR GPL-2.0)** — dupla, não BSD pura | Sem restrição de `engines` declarada | **Correção da auditoria técnica**: onda de ~20+ advisories novos publicados entre 14-30/12/2026 (bypass de verificação TLS, DoS, bypass de name constraints X.509, parsing PEM/ASN.1/PKCS#12, entre outros) — correção completa só nas versões **1.5.0/1.6.0/1.7.0**, todas publicadas nos **últimos 3 dias**. Reconfirmado por consulta OSV própria: 1.7.0 não consta afetada por nenhum advisory conhecido até o momento. | ✅ Mantido nesta rodada, **com alerta de imaturidade** (ver 12.3) — alternativa nativa registrada como proposta, não decidida |
| `xmllint-wasm` | **5.3.0** (05/08/2026) | MIT | `engines.node >= 16` — ✅ compatível | Nenhuma encontrada | ✅ Mantido |
| `qrcode` (soldair/node-qrcode) | **1.5.4** (05/08/2024) | MIT | Sem restrição relevante | Nenhuma vulnerabilidade conhecida, **mas nenhum commit no repositório desde 05/08/2024 (~2,5 anos)** — ver 12.4a | ⚠️ Mantido, com ressalva de manutenção (correção da auditoria técnica) |
| `PDFKit` | **0.21.0** (20/11/2026) | MIT | Sem restrição relevante | **Correção da auditoria técnica — CONFIRMADO, não é mais "não confirmado"**: `CVE-2026-151173` (injeção de objetos PDF via nome PostScript de fonte embutida), confirmado por fonte primária (NVD, API oficial), publicado 14/12/2026, CVSS 3.1 = 6.1 (Média). **Afeta a versão 0.21.0 e todas as anteriores. Correção existe só como commit não lançado em nenhuma versão npm até o momento.** | 🔴 Mantido **com risco de segurança aberto e sem correção publicada** — mitigação obrigatória (ver 12.4) |
| `BullMQ` (referência futura, não usar agora) | **6.9.10** | MIT | — | Nenhuma vulnerabilidade direta conhecida na versão atual | Não adotado nesta fase — outbox no Postgres continua sendo a decisão (seção 3) |

**Correção de referência importante**: o usuário citou `node-forge` "1.6.0 anunciada" como referência a conferir. A versão realmente vigente no npm, consultada em 30/12/2026, é **1.7.0** (publicada no mesmo dia da consulta) — a referência de 1.6.0 está desatualizada e não deve ser usada como base para qualquer decisão. **Achado adicional da auditoria técnica**: essa sequência (1.5.0, 1.6.0 e 1.7.0, todas publicadas nos últimos 3 dias corridos) não é coincidência — é resposta a uma onda de disclosures de segurança em massa que atingiu várias bibliotecas do ecossistema npm simultaneamente nesta mesma semana (ver 12.3). Trate a maturidade dessas correções como baixa até haver alguns dias/semanas de estabilização.

### 12.2. `xml-crypto` — confirmação das CVEs e adequação ao leiaute fiscal

- CVE-2025-29774 (GHSA-9p8x-f768-wp2g, verificação de assinatura via múltiplas referências em `SignedInfo`) e CVE-2025-29775 (GHSA-x3m8-899r-f7c3, bypass via comentário em `DigestValue`): confirmadas via consulta direta ao OSV e corroboradas por NVD/Snyk/IBM na pesquisa complementar — **corrigidas nas versões 6.0.1, 3.2.1 e 2.1.6** (conforme a linha principal). Há ainda CVE-2024-32962 (corrigida em 6.0.0) e um advisory sem CVE rotulado, de confusão de chave HMAC-SHA1 (corrigido em 2.0.0).
- A versão atual recomendada (**6.4.0**) está muito além de todas essas correções — **segura quanto às CVEs conhecidas até esta data**. **Reconfirmado nesta auditoria**, por consulta direta ao GitHub Security Advisories do repositório (`node-saml/xml-crypto`): a lista de advisories é exatamente essa (4 no total, nenhum posterior a março/2025) — **sem novidade**, diferente do que ocorreu com `node-forge` e `xmlbuilder2` (ver 12.3 e abaixo).
- **Nota sobre `xmlbuilder2`**: também foi atingida pela mesma onda de disclosures de dezembro/2026 (6 advisories novos entre 16-28/12/2026), mas a versão já recomendada por este documento (**5.1.5**) já é a versão corrigida para o mais grave deles (`GHSA-2gpf-44qx-3qx7`, severidade Alta) — nenhuma mudança de recomendação necessária, só registro do contexto de maturidade (ver alerta em 12.3).
- **Compatibilidade com o leiaute NFe/NFCe, confirmada por leitura direta do README oficial do projeto** (`node-saml/xml-crypto`): a biblioteca suporta nativamente tanto a canonicalização **inclusiva/plana** (`http://www.w3.org/TR/2001/REC-xml-c14n-20010315`) quanto a exclusiva, e o algoritmo **RSA-SHA1** (`http://www.w3.org/2000/09/xmldsig#rsa-sha1`) — exatamente os dois requisitos confirmados no MOC 7.0 (seção 4) para a assinatura de `<infNFe>`/`<infNFCe>`. Esses valores são parâmetros explícitos (`canonicalizationAlgorithm`, `signatureAlgorithm`) do construtor `SignedXml` — ou seja, não é um comportamento implícito/frágil, é uma opção de configuração documentada.
- **Recomendação registrada, não uma aprovação definitiva** — ver pendência obrigatória em 12.5.

### 12.3. `node-forge` — licenciamento, histórico de CVEs e alternativa nativa (achado desta rodada)

- **Licenciamento**: a licença declarada no npm é `(BSD-3-Clause OR GPL-2.0)` — uma escolha dupla, não BSD pura. Para uso em software proprietário fechado (conforme a natureza do projeto, seção inicial), a opção a adotar formalmente é a **BSD-3-Clause** (permissiva, compatível com uso fechado), nunca a GPL-2.0 (copyleft). Isso deve ser registrado num documento de atribuições de terceiros (`THIRD-PARTY-LICENSES` ou equivalente) no momento da implementação — é uma formalidade de conformidade, não uma decisão técnica.
- **Histórico de vulnerabilidades (atualizado nesta auditoria)**: consulta direta ao OSV, nesta rodada, encontrou **67 advisories históricos**, todos com versão de correção listada, a mais alta sendo **1.5.0**. A pesquisa complementar confirmou, via NVD/CERT/Snyk, três CVEs específicos de 2026 (CVE-2026-33891, CVE-2026-33894 — forjamento de assinatura RSA-PKCS#1 v1.5 com expoente público baixo `e=3`, e CVE-2026-33895 — falta de checagem de canonicidade em Ed25519) corrigidos na versão **1.4.0** (05/04/2026). **Achado adicional confirmado diretamente no GitHub Security Advisories do repositório (`digitalbazaar/forge`) nesta auditoria**: além dos três CVEs acima, há **mais de 20 advisories adicionais publicados entre 14 e 30/12/2026** (dias antes desta consulta) — cobrindo bypass de verificação TLS, DoS via verificação de cadeia de certificados, bypass de name constraints X.509, problemas de parsing PEM/ASN.1/PKCS#12 e uso de RC2 com chave fixa, entre outros. Exemplo confirmado: `GHSA-6jp5-wpxx-g65c` / CVE-2026-159083 (CVSS 7.5, Alta), afeta versões <1.5.0, corrigida na 1.5.0, publicada 27/12/2026. **Ou seja, a correção completa de todos os problemas conhecidos só está disponível a partir da 1.5.0/1.6.0/1.7.0 — citar só a 1.4.0 como "corrigida" (como constava antes desta auditoria) está desatualizado.** A versão atual (**1.7.0**, publicada no mesmo dia desta consulta) está além de todas as correções conhecidas — reconfirmado por consulta OSV direta (`api.osv.dev`, versão 1.7.0, zero vulnerabilidades retornadas).
- **Alerta de imaturidade (achado da auditoria técnica)**: a onda de ~20+ advisories em 2 semanas, corrigida em 3 versões lançadas em 3 dias corridos, é consistente com uma campanha de pesquisa de segurança em massa atingindo várias bibliotecas do ecossistema simultaneamente (o mesmo padrão foi observado em `xmlbuilder2` e `pdfkit`, ver 12.4). Uma correção lançada há horas/dias não teve tempo de maturação em produção por terceiros — risco real, ainda que não quantificável, de regressão ou de uma vulnerabilidade ainda não descoberta nessas correções apressadas. **Recomendação**: reconfirmar OSV/GHSA imediatamente antes do `npm install` real na implementação, não confiar apenas nesta auditoria datada de 30/12/2026.
- Diante desse histórico extenso, a recomendação é **restringir o uso do node-forge estritamente à extração de chave/certificado a partir do arquivo PFX/P12** — nunca usar seus módulos de validação de cadeia de certificados TLS ou outras funções mais amplas da biblioteca, que concentram boa parte do histórico de CVEs.

**Achado novo relevante sobre a alternativa nativa (`crypto.parsePKCS12()`) — registrado como proposta, nenhuma mudança efetivada:**

- **Versão mínima necessária**: confirmado por leitura direta do changelog oficial do Node.js (`nodejs/node`, `CHANGELOG_V24.md`, commit `ddbf974b47`, PR [#65627](https://github.com/nodejs/node/pull/65627), texto literal *"crypto: add `crypto.parsePKCS12()`"*) que o método foi introduzido como *SEMVER-MINOR* na linha LTS "Krypton" a partir da **v24.22.0** (lançada em 14/10/2026). O usuário indicou ainda que o recurso também está disponível a partir da **v26.10.0** (linha Current/26.x) — compatível com o padrão usual do Node.js de lançar um recurso primeiro numa linha mais nova e depois fazer backport para a LTS vigente; as duas versões citadas não são contraditórias, são as duas linhas de lançamento em que o recurso existe.
- **Compatibilidade com a linha Node 24 LTS atual do projeto**: o ambiente do projeto está hoje em **v24.20.0** (confirmado na Etapa A) — ou seja, **o método NÃO está disponível no ambiente atual**. Alcançá-lo exigiria um upgrade dentro da própria linha LTS 24.x (24.20.0 → 24.22.0 ou mais recente; a mais recente confirmada nesta consulta ao changelog oficial é a 24.24.0, de 09/12/2026) — um ajuste de versão **menor/patch dentro da mesma LTS**, não uma troca de major version. **Nenhuma atualização do ambiente foi feita ou é proposta para esta rodada**, conforme instrução explícita do usuário.
- **Vantagens em relação a bibliotecas externas**: elimina uma dependência de terceiros (e todo o histórico de CVEs do item anterior) para uma função pontual, reduzindo superfície de ataque e também a necessidade de registrar/gerenciar a licença dupla do node-forge.
- **Limitações**: é um recurso recente (poucos meses de uso em produção por terceiros até a data desta consulta), sem o mesmo volume de uso real documentado que o node-forge tem há anos; esta pesquisa não verificou se a API nativa cobre todos os casos de uso necessários para certificados ICP-Brasil reais (ex.: todas as combinações de algoritmo/curva usadas pelas Autoridades Certificadoras brasileiras, extração conjunta de chave privada e cadeia de certificados) — essa verificação só pode ser feita na prática, na fase de implementação, com um certificado de teste real.
- **Recomendação sobre a utilização desse método para os certificados A1 do Motor Fiscal**: **não é recomendável adotar agora**. Adotá-lo exigiria (a) atualizar o Node do ambiente — ainda que dentro da mesma LTS — e (b) testar a API nativa contra certificados ICP-Brasil reais antes de qualquer decisão, o que está fora do escopo desta rodada (só levantamento técnico, sem alteração de ambiente nem implementação). **Fica registrada como opção a reavaliar no futuro, condicionada a essa atualização e a esse teste** — a decisão atual permanece `node-forge@^1.7.0`, com o uso restrito descrito acima.

### 12.4. `PDFKit` — vulnerabilidade confirmada, sem correção publicada (achado F1 da auditoria técnica — CORRIGE a avaliação anterior)

**A avaliação anterior deste documento tratava uma menção de uma fonte secundária (OX Security) como "não confirmada". Isso estava errado — a vulnerabilidade é real e foi confirmada por fonte primária nesta auditoria.**

- **`CVE-2026-151173`** (atribuído pela VulnCheck, CNA — `disclosure@vulncheck.com`), confirmado por consulta direta à **API oficial do NVD** (`services.nvd.nist.gov`): publicado 14/12/2026, status "Awaiting Analysis", CVSS 4.0 = 5.3 (Média) / CVSS 3.1 = 6.1 (Média).
- **Descrição**: `PDFKit` até a versão 0.21.0 (inclusive) escreve o nome PostScript de uma fonte incorporada sem escapar, em `/FontName` e `/BaseFont` (função `EmbeddedFont.embedProgram()`) — um nome de fonte malicioso contendo delimitadores como `>>` ou `endobj` pode fechar o dicionário do objeto PDF e injetar objetos/anotações/ações arbitrárias no documento gerado.
- **Versão afetada**: `<= 0.21.0` — ou seja, **a versão atualmente recomendada por este documento está afetada**.
- **Versão corrigida**: **nenhuma publicada no npm até o momento desta auditoria** (30/12/2026). Existe um commit de correção já mesclado no branch `master` do repositório oficial (`foliojs/pdfkit`), mas ainda não lançado em nenhuma versão/tag publicada.
- O GitHub Security Advisories do próprio repositório **ainda não lista este CVE** (por isso a consulta anterior ao OSV não retornou nada) — a vulnerabilidade existe e está confirmada no NVD, só ainda não foi formalizada como GHSA.

**Avaliação de risco para o Motor Fiscal e mitigação obrigatória**: a vulnerabilidade depende de uma **fonte maliciosa** ser embutida no PDF gerado (o vetor de ataque é o nome PostScript da fonte, não o conteúdo do documento fiscal em si). Como o DANFE NFC-e usa fontes definidas e controladas pelo próprio projeto (não fontes enviadas por terceiros/usuários), o risco prático é **baixo nesta arquitetura específica — desde que essa premissa seja respeitada**. **Mitigação obrigatória, a documentar como regra de implementação**: nunca permitir que uma fonte de origem externa/não controlada pelo projeto seja embutida na geração do PDF; usar só as fontes estáticas já incluídas no repositório do projeto. Monitorar o repositório oficial para uma versão corrigida antes de considerar o risco encerrado. **Decisão sobre manter `PDFKit` ou buscar uma biblioteca alternativa de geração de PDF enquanto não há correção publicada é uma decisão pendente da sua aprovação** (seção 9).

Tipagem TypeScript: o pacote `@types/pdfkit` (versão 0.17.6, atualizado em 16/04/2026) deve ser instalado separadamente — não há confirmação de que o próprio `PDFKit` inclua tipos nativos.

### 12.4a. `qrcode` (soldair/node-qrcode) — risco de manutenção (achado F6 da auditoria técnica)

**Confirmado nesta auditoria, por consulta direta ao histórico de commits do repositório**: não há **nenhum commit** desde **05/08/2024** (a mesma data da versão 1.5.0, atualmente recomendada) — ou seja, quase 2,5 anos sem nenhuma atividade de manutenção até a data desta auditoria (30/12/2026). Não há vulnerabilidade conhecida associada, mas a ausência total de atividade por esse período é, em si, um sinal de manutenção baixa ou possível abandono — sem garantia de que um problema futuro (de segurança ou compatibilidade com versões futuras do Node.js) seria corrigido em tempo. **Recomendação**: manter o pacote por ora (ainda funcional e sem vulnerabilidade conhecida), mas identificar desde já uma alternativa de fallback (ex.: `qr-code-styling`, ou geração manual via uma biblioteca de baixo nível) para o caso de o pacote ficar definitivamente sem resposta diante de um problema futuro.

### 12.5. Pendência transversal obrigatória antes de aprovar a biblioteca de assinatura

Conforme instrução expressa do usuário, **a aprovação de `xml-crypto` para uso real não está completa só com a confirmação de versão/CVE/algoritmos suportados acima**. Antes de assinar qualquer XML real (mesmo em homologação), é obrigatório um **teste de compatibilidade com um XML de referência**: assinar um XML de exemplo (idealmente um exemplo oficial do leiaute, se disponível, ou um XML de teste estruturalmente idêntico ao de uma NFC-e real) usando `xml-crypto` configurado com `canonicalizationAlgorithm` = C14N plano e `signatureAlgorithm` = RSA-SHA1, e então validar a assinatura resultante — contra um validador externo independente (ex.: o validador de referência do ambiente de homologação, quando disponível) ou, no mínimo, uma segunda implementação. **Esse teste ainda não foi realizado nesta rodada** (é uma etapa de implementação com código real, fora do escopo de pesquisa documental) e deve ser o primeiro passo técnico do plano de implementação (seção 13), antes de qualquer assinatura em XML real de cliente.

### 12.6. Camada de transporte (SOAP/mTLS) — confirmação já registrada

Confirmado em rodada anterior e reafirmado aqui: `https.Agent`/`tls.createSecureContext` nativos do Node.js já aceitam o buffer do PFX diretamente via opções `pfx`/`passphrase`, sem necessidade de `node-forge` (ou de `crypto.parsePKCS12()`) para a camada de transporte mTLS. `node-forge` (ou a alternativa nativa, se futuramente adotada) é necessário **apenas** para extrair o material de chave/certificado usado na **assinatura do XML**, não para a comunicação SOAP em si.

---

## 13. Plano de implementação proposto (após aprovação)

1. Fechar as pendências "obrigatórias antes de desenvolver" e as 6 decisões pendentes consolidadas na seção 9: provedor de VPS, add-on DDoS, `node-forge` vs. `crypto.parsePKCS12()` nativo, estratégia de backup da KEK, biblioteca definitiva de PDF — **e, antes do passo 3 abaixo, a decisão sobre projeto Supabase único vs. separado (seção 8.2), pois isso muda como o passo 3 é executado**.
2. Criar estrutura do monorepo e iniciar repositório Git.
3. Criar projeto(s) Supabase (um ou dois, conforme decisão do passo 1) + migrations iniciais (empresas, estabelecimentos, usuários, produtos fiscais, certificados) — ainda sem conectar a nenhum serviço externo de verdade. **Antes de escrever a migration de `itens_documento`**, confirmar se os campos de "preço de gôndola" (NT 2026.012, seção 8) já devem entrar no schema inicial ou ficar para uma migration futura (cronograma começa em 25/01/2027).
4. Implementar geração de XML da NFC-e em ambiente de teste local, com dados fictícios claramente identificados como simulação — sem assinatura/transmissão real.
5. **Antes de qualquer assinatura em XML de cliente real**: executar o teste de compatibilidade de `xml-crypto` com um XML de referência (seção 12.5) — pré-requisito obrigatório, ainda não realizado. Em seguida, implementar validação XSD (schemas 010i — **reconfirmar se ainda é a versão vigente, ou se um pacote mais novo foi publicado desde 21/12/2026**, seção 14) e assinatura digital (RSA-SHA1/SHA-1) com certificado de teste.
6. Implementar comunicação SOAP com SEFAZ-MG homologação, começando por "Status Serviço" (mais simples, sem risco de gerar documento). **A chamada ao serviço de Autorização deve usar `indSinc=1` (síncrono) desde o início** (seção 4.2/5), mesmo a exigência formal ainda não estando em produção.
7. Interface administrativa mínima (cadastro de empresa/estabelecimento, produtos, visualização de documentos).
8. Resolver as pendências "obrigatórias antes da homologação" (CNAE do cliente, credenciamento SIARE, modalidade de contingência aceita por MG).
9. Testes completos em homologação real — só após essas pendências resolvidas.
10. Produção — **só mediante autorização expressa**, conforme instrução do projeto.

---

## 14. Rastreabilidade documental

Para cada documento oficial efetivamente baixado e lido byte a byte (não apenas citado por busca/snippet), registro de nome, versão, publicação, URL, data de consulta e hash SHA-256 do arquivo obtido:

| Documento | Versão | Publicação | URL oficial | Consultado em | SHA-256 do arquivo baixado |
|---|---|---|---|---|---|
| Manual de Orientação ao Contribuinte (MOC) — NF-e e NFC-e | 7.0 | Base Nov/2020, consolidada com NTs até out/2020 (texto estrutural — leiaute/assinatura/web services; ainda listada como vigente no portal nacional em 30/12/2026) | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=LrBx7WT9PuA=` | 30/12/2026 | `f664dcf94b77cabb32311620d85a7eb02cdf86adb2d4632ce178af2572dd2ad1` |
| Manual de Padrões DANFE-NFC-e e QR Code | 6.1 | Dezembro/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=Dw3K4SSf2zg=` | 30/12/2026 | `1be8ec3ac448c955965f9ecd54a11f6ffe283f430e0af09247e3b9a5de157af3` |
| Nota Técnica 2025.002-RTC (IBS/CBS/IS) | v1.62 | 24/12/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=jSbrC2dPO8M=` | 30/12/2026 | `31e2a73c09055732d8c7098539be674485badbe7d3d324670a52ff777b5fbc4e` |
| Manual de Especificações Técnicas da Contingência Off-line NFC-e | 2.0 | 16/12/2016 (sem revisão posterior — ainda vigente no portal em 30/12/2026) | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=tG8%20fKpcfbM=` (correção da revisão técnica: o HTML de origem traz um byte de espaço literal 0x20 nessa posição do parâmetro `conteudo` — confirmado por inspeção byte a byte; a forma corretamente codificada para uso em requisição é `%20`, usada aqui e é a mesma que foi efetivamente utilizada para baixar o arquivo e calcular o hash abaixo) | 30/12/2026 | `5ff5c8fdc8a55ae91f2f6e7c29566a45ca7e3867c7b76877deb48911071cf06c` |
| Pacote de Schemas XML (XSD) NF-e/NFC-e | nº 010i v.1.03 (NT 2025.002 v1.60, NT 2026.011 **v1.00** — ⚠️ ver nota de auditoria abaixo) | 21/12/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=2ZYbFrRFKL8=` | 30/12/2026 (metadado confirmado na listagem oficial; reconfirmado como ainda o mais recente em nova checagem às 14h30 do mesmo dia) | **Pendente** — o arquivo ainda não foi baixado nesta rodada; baixar e hashear antes de implementar a validação XSD (seção 13, passo 5). **Reconfirmar a versão vigente imediatamente antes de baixar**, já que pacotes são publicados sem aviso prévio. |
| Anexo I do MOC — Leiaute e Regras de Validação da NF-e e da NFC-e | 7.00 | Novembro/2020 (ainda listada como vigente no portal nacional em 30/12/2026) | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=J%20I%20v4eN00E=` (mesmo padrão de espaço literal 0x20 no HTML de origem já registrado para o manual de contingência — confirmado por redownload e conferência de hash nesta rodada) | 30/12/2026 | `5eb4cf2010b10b0b62f78197c4eb64025f24535d4c6e61158bc7806dd008f55d` |
| NT 2026.013-RTC (Imposto Seletivo) | v1.00 | 18/12/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=BEIigWk%20JUg=` (espaço literal 0x20 no HTML de origem, mesmo padrão já registrado para outros documentos desta tabela) | 30/12/2026 | `33db71a95ab7f119da17c6a4945baf754c26bc6add425ee766c5b18a9b45a69d` |
| NT 2026.011-RTC (Eventos da Reforma Tributária) | v1.01 | 24/12/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=8//E5DW4zYk=` | 30/12/2026 | `c4c43c3cb3cc48a4ad556b455f223a27c9b2cd5e661e2547e593acf222c084da` |
| NT 2026.007 (Emissão por Contribuinte exclusivo do IBS/CBS) | v1.12 | Dezembro/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=nr7t7tVofDY=` | 30/12/2026 | `a993974f005b165f5400cb06b7178bf03ee63db092d8822cee9f2cd88d7ab44d` |
| NT 2026.012 (Valor Final do Produto / Preço de Gôndola) | v1.00 | Dezembro/2026 | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=90Ia5C7KrH0=` | 30/12/2026 | `83b4270a7ae82beead97a007e74f691dcb236a9ae9b8461cf79d135fed48ae98` |
| NT 2023.002 (Emitente CPF — NFC-e; fim da denegação; autorização síncrona) | v1.02 (histórico: v1.00 maio/2023, v1.01 novembro/2025, v1.02 outubro/2026) | Outubro/2026 (versão vigente) | `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=DCFRgnlk4g8=` | 30/12/2026 | `e375b487fdb38c0f114dbc9fd4a0b109151d0a21e1770d738f5c5f9597758202` |
| Decreto nº 49.127/2025 (MG) | — | 15/11/2025 | `https://www.fazenda.mg.gov.br/empresas/legislacao_tributaria/decretos/2025/d49127_2025.html` | 30/12/2026 | Não aplicável (página HTML, texto citado literalmente na seção 7) |
| Portaria SRE nº 277/2025 (MG) | — | DOE 10/12/2025; efeitos a partir de 02/02/2026 | `https://www.fazenda.mg.gov.br/empresas/legislacao_tributaria/portarias/2025/port_subsec277_2025.html` | 30/12/2026 | Não aplicável (página HTML) |
| Ato DIAT nº 54/2026 (SC) | — | 2026 | `https://legislacao.sef.sc.gov.br/html/atos_diat/2026/atodiat_26_054.htm` | 30/12/2026 | Não aplicável (página HTML) |
| Página de Web Services SEFAZ-MG (NFC-e) | — | — | `https://portalsped.fazenda.mg.gov.br/spedmg/nfce/web-services/` | 30/12/2026 | Não aplicável (página HTML) |
| FAQ SEFAZ-MG (CSC / credenciamento) | — | — | `https://portalsped.fazenda.mg.gov.br/spedmg/nfce/Perguntas-Frequentes/respostas_vi/index.html` | 30/12/2026 | Não aplicável (página HTML) |

**Nota sobre o MOC 7.0**: o corpo do manual (estrutura de assinatura digital, arquitetura de web services, conceitos gerais) tem base de novembro/2020 e não foi substituído por uma versão 8.0 — as atualizações de leiaute desde então são publicadas separadamente como Notas Técnicas e Pacotes de Liberação de Schema (tabela acima e seção 4), que são a fonte de verdade para o leiaute XML corrente. Isso é o funcionamento normal do processo: o MOC descreve a arquitetura estável; NTs e schemas descrevem o detalhe técnico vigente.

**Pendências de rastreabilidade**: hash do pacote de schemas 010i ainda não calculado (ver tabela); demais fontes citadas no documento original do projeto (RICMS/MG vigente, Ajustes SINIEF, páginas de legislação da SEFAZ-MG) foram lidas por conteúdo mas não tiveram hash calculado por serem páginas HTML, não arquivos — se forem convertidas em PDF/download para arquivamento, calcular o hash na ocasião.

**Nota de auditoria sobre o pacote de schemas 010i (achado F8, esclarecido nesta rodada)**: o pacote vigente (010i v1.03, 21/12/2026) referencia "NT 2026.011 v1.00", mas essa NT já foi atualizada para **v1.01 em 24/12/2026** — 3 dias depois da publicação do pacote. **Esclarecimento que reduz a severidade deste achado**: li a NT 2026.011 integralmente nesta auditoria e confirmei que ela trata exclusivamente de **eventos pós-autorização da NF-e modelo 55** (créditos presumidos, estornos, atualização de entrega etc.) — toda regra de validação relevante da NT rejeita explicitamente esses eventos quando o modelo é 65-NFCe (código de rejeição 491). **Ou seja, essa defasagem entre o pacote e a NT não tem impacto prático no Motor Fiscal de NFC-e.** Ainda assim, recomenda-se reconfirmar a versão vigente do pacote de schemas imediatamente antes de implementar a validação XSD, já que pacotes novos podem ser publicados a qualquer momento sem aviso prévio padronizado.
