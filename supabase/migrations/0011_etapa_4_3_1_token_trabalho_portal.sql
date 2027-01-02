-- Migration 0011 - Etapa 4.3.1 (autenticacao do portal de configuracao fiscal por link
-- seguro: token de trabalho, emitido somente apos confirmacao do OTP).
--
-- Adiciona EXCLUSIVAMENTE o que a sessao de trabalho pos-OTP precisa, sem reabrir nenhuma
-- decisao ja aplicada pelas migrations 0001-0010.
--
-- token_trabalho_hash: SHA-256 (hex, hash-only) do segredo independente gerado depois que o
-- OTP e validado (Opcao B aprovada - nunca reaproveita token_hash do link como credencial da
-- sessao de trabalho). Mesmo padrao hash-only ja usado por token_hash nesta mesma tabela e
-- por api_keys.chave_hash - nenhuma tecnica nova introduzida.
--
-- Nulavel: a maior parte da vida de uma sessao (antes da verificacao de identidade) nao tem
-- token de trabalho nenhum. UNIQUE simples, nao indice parcial: Postgres nao colide UNIQUE
-- entre varios NULLs (mesmo raciocinio ja documentado pela propria 0009 para
-- certificados.fingerprint) - um indice parcial so para tratar a nulidade seria redundante.
-- A propria constraint UNIQUE ja cria o indice btree necessario para a busca por
-- token_trabalho_hash - nenhum CREATE INDEX adicional e preciso.
--
-- Nao recebe o mesmo CHECK de formato hexadecimal que codigos_verificacao_identidade.codigo_hash
-- tem: aquele CHECK existe por um motivo especifico (evitar blank-padding de char(64), risco
-- que nao existe aqui porque o tipo ja e `text`) e token_hash (coluna irma, mesma tabela,
-- mesma tecnica) tambem nunca teve esse CHECK - manter os dois consistentes entre si, em vez
-- de aplicar a um so um rigor que o outro nao tem.
--
-- Nenhuma coluna de expiracao propria: a validade do token de trabalho reaproveita
-- sessoes_configuracao_fiscal.expira_em, ja existente e ja validada em toda consulta de
-- sessao - um segundo relogio arriscaria os dois valores divergirem com o tempo, sem
-- necessidade real.
--
-- CHECK sessoes_configuracao_fiscal_token_trabalho_exige_verificacao: impede, no proprio
-- banco (nao so por disciplina do codigo de aplicacao), que um token de trabalho exista sem
-- identidade_verificada_em preenchido - mesma garantia estrutural ja usada pelo trigger de
-- email_destino e pela constraint de criador consistente, ambas da 0009.
--
-- NENHUMA tabela/coluna/trigger/policy ja aplicada (0001-0010) e alterada ou removida aqui -
-- apenas ADICAO (ALTER TABLE ... ADD COLUMN) em sessoes_configuracao_fiscal.

BEGIN;

ALTER TABLE sessoes_configuracao_fiscal
  ADD COLUMN token_trabalho_hash text;

ALTER TABLE sessoes_configuracao_fiscal
  ADD CONSTRAINT sessoes_configuracao_fiscal_token_trabalho_unico
    UNIQUE (token_trabalho_hash);

ALTER TABLE sessoes_configuracao_fiscal
  ADD CONSTRAINT sessoes_configuracao_fiscal_token_trabalho_exige_verificacao
    CHECK (token_trabalho_hash IS NULL OR identidade_verificada_em IS NOT NULL);

COMMIT;
