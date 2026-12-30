# Schemas XSD oficiais (NFe/NFCe)

Arquivos copiados, sem nenhuma alteracao, do **Pacote de Liberacao de Schemas nº 010i, versao 1.03**, publicado oficialmente em 18/12/2026 e baixado nesta rodada (Etapa E) diretamente do Portal Nacional da NF-e.

- **URL oficial**: `https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?conteudo=2ZYbFrRFKL8=`
- **Hash SHA-256 do arquivo .zip baixado**: `dcc86a2234395c6bb8ef8d45ca78adadc41bc384893c96dbf6100bafa134ce61`
- **Baixado em**: 30/12/2026, nesta rodada (Etapa E) — preenche a pendencia de rastreabilidade registrada no `LEVANTAMENTO_TECNICO.md`, secao 14 ("Pendente — o arquivo ainda nao foi baixado").
- **Pasta original no pacote**: `PL_010i_v1.03/NFe/`

**Nenhum destes arquivos foi criado, editado ou simplificado por nos** — sao copias literais dos arquivos oficiais, usados exclusivamente para a validacao XSD da Etapa 5 (`PLANO_DE_EXECUCAO.md`). O arquivo raiz usado na validacao e `NFe/nfe_v4.00.xsd` (define o elemento `NFe`, comum a NF-e modelo 55 e NFC-e modelo 65 - o modelo e distinguido pelo campo `ide/mod`, nao por um schema separado).

Dependencias (via `xs:include`/`xs:import` dentro do proprio `nfe_v4.00.xsd`):
- `leiauteNFe_v4.00.xsd`
- `tiposBasico_v4.00.xsd`
- `DFeTiposBasicos_v1.00.xsd`
- `xmldsig-core-schema_v1.01.xsd`
