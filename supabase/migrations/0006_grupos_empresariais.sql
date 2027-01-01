-- Migration 0006.
--
-- Modelagem de Grupo Empresarial (ajuste solicitado apos a Etapa 5 do painel
-- administrativo): estrutura OPCIONAL e puramente administrativa/organizacional
-- para agrupar estabelecimentos de um mesmo grupo economico, com uma empresa
-- controladora escolhida entre os proprios estabelecimentos do grupo.
--
-- IMPORTANTE - NAO APLICADA a nenhum projeto Supabase real nesta etapa (ver
-- pedido de ajuste de modelagem, secao 8: "nao executar migrations no
-- Supabase real"). Arquivo local apenas, no mesmo espirito das migrations
-- 0001-0005 antes de a Etapa E ganhar um projeto Supabase real.
--
-- Deliberadamente NAO altera nenhuma tabela/trigger/RLS existente: Grupo
-- Empresarial e aditivo e ortogonal a `empresas` (que continua sendo a
-- titularidade/tenant, usada por usuarios_empresas e pelas policies de RLS -
-- ver secao 6 do pedido e o relatorio desta etapa para a justificativa
-- completa de por que os dois conceitos NAO sao redundantes).
--
-- Nao propaga para packages/database/src/simulacao/schema.ts (schema usado
-- pelos testes do fiscal-api, inclusive pg-mem): nenhuma funcionalidade do
-- simulador fiscal (apps/fiscal-api, packages/fiscal-core) le ou escreve
-- grupo empresarial - nao ha necessidade tecnica comprovada de alterar o
-- simulador (secao 7 do pedido: "nao alterar o simulador fiscal, salvo
-- necessidade tecnica comprovada").

BEGIN;

CREATE TABLE grupos_empresariais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  descricao text,
  -- Referencia estabelecimentos(id) diretamente - FK so e adicionada apos a
  -- criacao da coluna em estabelecimentos (ver ALTER TABLE abaixo), e so pode
  -- ser deixada NOT NULL depois que o primeiro estabelecimento for vinculado.
  estabelecimento_controlador_id uuid,
  situacao text NOT NULL DEFAULT 'ativo' CHECK (situacao IN ('ativo', 'arquivado')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE estabelecimentos
  ADD COLUMN grupo_empresarial_id uuid REFERENCES grupos_empresariais(id);

ALTER TABLE grupos_empresariais
  ADD CONSTRAINT fk_grupos_empresariais_controladora
    FOREIGN KEY (estabelecimento_controlador_id) REFERENCES estabelecimentos(id);

-- A controladora deve SEMPRE ser um estabelecimento vinculado ao proprio
-- grupo (secao 5 do pedido). Nao pode ser um CHECK simples (Postgres nao
-- permite subquery em CHECK) - mesma tecnica ja usada em
-- trg_valida_cnpj_raiz (migration 0001).
CREATE OR REPLACE FUNCTION trg_valida_controladora_pertence_ao_grupo() RETURNS trigger AS $$
BEGIN
  IF NEW.estabelecimento_controlador_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM estabelecimentos
      WHERE id = NEW.estabelecimento_controlador_id AND grupo_empresarial_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'A controladora (%) deve ser um estabelecimento vinculado ao proprio grupo (%).',
        NEW.estabelecimento_controlador_id, NEW.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_grupos_empresariais_valida_controladora
  BEFORE INSERT OR UPDATE ON grupos_empresariais
  FOR EACH ROW EXECUTE FUNCTION trg_valida_controladora_pertence_ao_grupo();

-- Historico de alteracao de controladora (secao 3 do pedido). So registra
-- alteracoes efetivas - o estado transitorio "sem controladora" fica visivel
-- em grupos_empresariais.estabelecimento_controlador_id (null), nunca aqui.
CREATE TABLE historico_controladora_grupo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_empresarial_id uuid NOT NULL REFERENCES grupos_empresariais(id),
  controladora_anterior_id uuid REFERENCES estabelecimentos(id),
  nova_controladora_id uuid NOT NULL REFERENCES estabelecimentos(id),
  alterado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_historico_controladora_grupo ON historico_controladora_grupo (grupo_empresarial_id);

-- RLS: pendente, no mesmo espirito das migrations 0001-0005 (RLS so existe a
-- partir de um projeto Supabase real com auth.uid() - ver migration 0003).
-- Quando existir, a policy desta tabela deve seguir a MESMA regra de
-- isolamento ja usada por estabelecimentos (via usuarios_empresas -> empresa_id),
-- percorrendo grupos_empresariais -> estabelecimentos.grupo_empresarial_id ->
-- estabelecimentos.empresa_id. Grupo empresarial NUNCA deve, por si so, ampliar
-- o acesso de um usuario a dados de uma empresa que ele nao pertence.

COMMIT;
