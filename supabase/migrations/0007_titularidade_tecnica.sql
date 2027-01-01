-- Migration 0007 - PROPOSTA, NAO APLICADA a nenhum projeto Supabase real.
--
-- Reestruturacao arquitetural pedida pelo usuario (secao 9, marcada por ele
-- como "uma das partes mais importantes"): o cadastro de Empresa deixa de ser
-- OBRIGATORIO no painel administrativo (ver src/lib/cadastros/types.ts no
-- app/admin) - Estabelecimento passa a carregar sua propria identidade
-- (razao social, nome fantasia, contato) e a ser a unidade PRINCIPAL de
-- cadastro. Esta migration e a contrapartida de banco dessa mudanca.
--
-- IMPORTANTE - mesmo espirito das migrations 0001-0006: arquivo local apenas,
-- nunca executado contra producao/homologacao real nesta etapa (pedido,
-- secao 8 e 10: "nao executar migrations no Supabase real", "nao alterar
-- RLS/GRANTs/policies no Supabase real"). NAO reescreve nenhuma migration
-- anterior - so soma colunas/tabelas e troca definicoes de FUNCTION (que sao
-- sempre versionadas pela ultima CREATE OR REPLACE, nunca pelo texto da
-- migration que as criou pela primeira vez).
--
-- REVISAO (verificacao pontual pedida pelo usuario apos a entrega inicial):
-- esta versao substitui a anterior deste MESMO arquivo (nunca aplicado em
-- lugar nenhum) - nao e uma nova migration incremental porque o arquivo
-- original nunca chegou a ser "historico" de verdade. 4 problemas concretos
-- foram corrigidos (ver cada seção abaixo para o raciocínio completo):
--   1. Backfill ignorava grupos_empresariais JA EXISTENTES (ex.: criados
--      manualmente antes desta migration rodar) - agora ha um passo
--      dedicado, que roda ANTES do auto-agrupamento.
--   2. O auto-agrupamento por empresa legada SOBRESCREVIA qualquer
--      grupo_empresarial_id ja atribuido manualmente - agora so considera
--      estabelecimentos AINDA sem grupo.
--   3. `ALTER COLUMN titular_id SET NOT NULL` quebraria a migration inteira
--      diante de dados legados incompletos (produto/sistema comercial de uma
--      empresa sem nenhum estabelecimento) - essa coluna NAO fica NOT NULL;
--      em vez disso, um diagnostico (RAISE NOTICE) aponta o que ficou sem
--      resolver, para decisao manual.
--   4. Quando uma empresa legada tinha estabelecimentos espalhados por MAIS
--      DE UM titular (ex.: parte ja estava num grupo manual, parte nao) o
--      backfill de produtos_fiscais/sistemas_comerciais escolhia um titular
--      arbitrariamente - agora so atribui titular_id quando TODOS os
--      estabelecimentos da empresa resolvem para o MESMO titular; caso
--      contrario fica NULL (ver diagnostico acima) em vez de adivinhar.
--   Alem disso, foram adicionados triggers para que TODO estabelecimento
--   independente novo e TODO grupo empresarial novo, criados DEPOIS desta
--   migration, ganhem automaticamente sua linha em `titulares` - sem isso, a
--   garantia "estabelecimento independente possui titularidade propria" so
--   valeria para dados que ja existiam no backfill, nunca para dados novos.
--
-- NAO apaga a tabela `empresas` (pedido, secao 9 e verificacao pontual,
-- secao 5: "nao apagar a tabela empresas deixando referencias quebradas" /
-- "nao manter um cadastro obrigatorio de Empresa so para preservar a
-- arquitetura antiga"). Ela fica como histórico/legado, orfa de qualquer
-- tela de cadastro no painel - a decisao de dropar de vez fica para uma
-- migration futura, SEPARADA e aprovada explicitamente.
--
-- =============================================================================
-- POR QUE UMA TABELA NOVA (titulares) EM VEZ DE SO TORNAR estabelecimentos.
-- empresa_id OPCIONAL
-- =============================================================================
-- Simplesmente tornar `empresa_id` opcional em estabelecimentos/produtos_fiscais/
-- sistemas_comerciais NAO resolve o problema de fundo (o pedido explicitamente
-- avisa: "nao presuma que uma simples troca de FK resolve o problema"):
-- titularidade hoje precisa responder "quem e o dono administrativo destes
-- dados" para DOIS casos bem diferentes:
--   1) estabelecimento independente (sem grupo)  -> ele mesmo e seu titular.
--   2) estabelecimento integrante de um grupo    -> a titularidade e do
--      GRUPO (nunca da controladora especifica - ver nota de seguranca em
--      app/admin/src/lib/gruposEmpresariais/titularidade.ts: trocar a
--      controladora NUNCA pode mover silenciosamente quem tem acesso aos
--      dados - esta migration nunca escreve em `titulares` quando a
--      controladora muda, so quando o GRUPO em si e criado).
-- Uma FK direta so aponta para UMA tabela. `titulares` e um nivel de
-- indirecao minimo (so 1 linha por estabelecimento independente OU por
-- grupo) que deixa produtos_fiscais/sistemas_comerciais referenciarem "o
-- titular", seja ele qual for, sem se importar com qual dos dois casos é.
--
-- =============================================================================
-- ESTRATEGIA DE MIGRACAO DOS DADOS EXISTENTES (secao 9 e 10 do pedido)
-- =============================================================================
-- Passo A - grupos_empresariais que JA existiam antes desta migration (de
--   qualquer origem) ganham titular - sempre, independente de empresa.
-- Passo B - para cada empresa legada, SO entre os estabelecimentos AINDA sem
--   grupo (nunca mexe em quem ja foi agrupado manualmente): se sobrar mais
--   de 1, cria um grupo empresarial automatico (nome = razao_social da
--   empresa), com o estabelecimento mais antigo (menor criado_em) como
--   controladora inicial - escolhido em vez de separar em titularidades
--   independentes para preservar o MESMO resultado de acesso que esses
--   usuarios ja tinham (nenhuma regressao).
-- Passo C - todo estabelecimento que, depois do passo B, continua sem grupo
--   (incluindo os que ja eram independentes antes desta migration) vira
--   titular_independente - um unico INSERT em lote, sem loop.
-- Passo D - produtos_fiscais/sistemas_comerciais ganham titular_id SOMENTE
--   quando todos os estabelecimentos da empresa legada correspondente
--   resolvem para o MESMO titular (ver problema 4 acima).
-- Passo E - usuarios_titulares: um usuario pode ganhar acesso a MAIS DE UM
--   titular a partir de uma unica empresa legada (se ela ficou dividida
--   entre titulares diferentes) - nunca perde acesso que tinha.
--
-- =============================================================================
-- IMPACTO EM RLS (secao 10 do pedido - nao aplicado, so documentado aqui)
-- =============================================================================
-- As policies de 0003/0005 majoritariamente filtram por
-- `estabelecimento_id IN (SELECT meus_estabelecimentos())` ou por
-- `minhas_empresas()`/`meus_documentos()` (que dependem de
-- meus_estabelecimentos() por tabela). Como essas sao FUNCTIONS (nao texto
-- embutido em cada policy), basta REDEFINI-LAS (CREATE OR REPLACE) para que
-- toda policy que already as usa (configuracoes_fiscais, documentos_fiscais,
-- series, numeracao_controle etc.) passe a refletir a nova regra
-- automaticamente, SEM editar essas policies uma a uma. So os 3 lugares que
-- filtravam DIRETO por `empresa_id` (sem passar por uma dessas functions)
-- precisam de policy nova: `empresas` (fica como estava - continua restrita a
-- quem tinha acesso legado), `produtos_fiscais` e `sistemas_comerciais`
-- (ambos precisam passar a filtrar por `titular_id`).
--
-- =============================================================================
-- LIMITACOES EXPLICITAS DESTA PROPOSTA (nao escondidas)
-- =============================================================================
-- - So cobre a MODELAGEM e a RLS que dependia diretamente do empresa_id
--   trocado. Nao reescreve policies nao relacionadas (certificados,
--   csc_historico etc. continuam identicas - nao dependem de empresa_id).
-- - Nao remove `empresas`/`usuarios_empresas` fisicamente - mantidas de
--   proposito (ver acima).
-- - produtos_fiscais.titular_id / sistemas_comerciais.titular_id PODEM ficar
--   NULL para dados legados incompletos ou ambiguos (ver problemas 3 e 4) -
--   isto e deliberado, nao um bug: a RLS trata NULL como "ninguem ve" (uma
--   comparacao `NULL IN (...)` nunca e verdadeira), entao o dado fica
--   seguro (inacessivel) ate ser resolvido manualmente, em vez de adivinhar
--   um titular errado. A aplicacao (fora desta migration) e quem deve EXIGIR
--   titular_id ao criar um produto/sistema comercial NOVO.
-- - `sistemas_comerciais` em si (a linha do cadastro, nao suas autorizacoes
--   por estabelecimento) ainda nao tem titular_id refletido no modelo do
--   painel admin (so nesta migration) - isso e intencional: a REAL fronteira
--   de autorizacao operacional ja e, hoje, por estabelecimento
--   (AutorizacaoEstabelecimento), e o motor de permissoes
--   (avaliarPermissaoOperacionalSistemaComercial) nao depende de
--   titular_id nenhum. titular_id em sistemas_comerciais serve so para
--   escopo administrativo de CRUD num backend multiempresa real - fica como
--   pendencia explicita para quando a API /v1 existir, nao inventado agora
--   sem necessidade concreta.
-- - Nao propaga nada disto para packages/database/src/simulacao/schema.ts:
--   o simulador fiscal (apps/fiscal-api) nao usa Grupo Empresarial nem
--   titularidade tecnica em nenhum teste existente - alterar o schema de
--   simulacao sem necessidade tecnica comprovada violaria o pedido (secao 13:
--   "nao altere o fluxo de emissao fiscal sem necessidade comprovada").

BEGIN;

-- =========================================================================
-- 1) Estabelecimento ganha identidade propria (hoje so em `empresas`)
-- =========================================================================

ALTER TABLE estabelecimentos
  ALTER COLUMN empresa_id DROP NOT NULL,
  ADD COLUMN razao_social text,
  ADD COLUMN nome_fantasia text,
  ADD COLUMN inscricao_municipal text,
  ADD COLUMN email text,
  ADD COLUMN telefone text;

-- Backfill: estabelecimentos ja existentes herdam a identidade da empresa
-- legada (unica fonte disponivel hoje) - preserva o dado, nunca o perde.
UPDATE estabelecimentos e
SET razao_social = emp.razao_social
FROM empresas emp
WHERE e.empresa_id = emp.id AND e.razao_social IS NULL;

ALTER TABLE estabelecimentos
  ALTER COLUMN razao_social SET NOT NULL;

-- =========================================================================
-- 2) Titularidade tecnica
-- =========================================================================

CREATE TABLE titulares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('estabelecimento_independente', 'grupo_empresarial')),
  estabelecimento_id uuid REFERENCES estabelecimentos(id),
  grupo_empresarial_id uuid REFERENCES grupos_empresariais(id),
  criado_em timestamptz NOT NULL DEFAULT now(),
  -- Exclusividade mutua garantida por CHECK (sem subquery, valido em CHECK
  -- comum) + UNIQUE em cada FK (nunca duas linhas titulares para o mesmo
  -- estabelecimento/grupo).
  CONSTRAINT chk_titulares_tipo_exclusivo CHECK (
    (tipo = 'estabelecimento_independente' AND estabelecimento_id IS NOT NULL AND grupo_empresarial_id IS NULL)
    OR
    (tipo = 'grupo_empresarial' AND grupo_empresarial_id IS NOT NULL AND estabelecimento_id IS NULL)
  ),
  UNIQUE (estabelecimento_id),
  UNIQUE (grupo_empresarial_id)
);

-- Resolve o titular de QUALQUER estabelecimento (independente ou integrante
-- de grupo) - ponto unico de verdade, usado pelas RLS functions abaixo, pelo
-- backfill de dados abaixo, e pensado para ser o equivalente SQL de
-- app/admin/src/lib/gruposEmpresariais/titularidade.ts (resolverTitularidade).
-- Retorna NULL se o estabelecimento ainda nao tem titular resolvivel (nunca
-- deveria acontecer depois do passo C, exceto por dado incompleto).
CREATE OR REPLACE FUNCTION public.titular_do_estabelecimento(p_estabelecimento_id uuid)
RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT t.id
  FROM estabelecimentos e
  JOIN titulares t
    ON (e.grupo_empresarial_id IS NOT NULL AND t.grupo_empresarial_id = e.grupo_empresarial_id)
    OR (e.grupo_empresarial_id IS NULL AND t.estabelecimento_id = e.id)
  WHERE e.id = p_estabelecimento_id;
$$;

-- =========================================================================
-- 3) usuarios_titulares substitui usuarios_empresas (mesmo papel que antes:
--    base da funcao minhas_* usada pelas policies de RLS)
-- =========================================================================

CREATE TABLE usuarios_titulares (
  usuario_id uuid NOT NULL REFERENCES usuarios(id),
  titular_id uuid NOT NULL REFERENCES titulares(id),
  papel text NOT NULL,
  PRIMARY KEY (usuario_id, titular_id)
);

-- =========================================================================
-- 4) produtos_fiscais e sistemas_comerciais passam a apontar para o titular,
--    nao mais direto para empresa_id (colunas ficam NULLABLE de proposito -
--    ver "LIMITACOES EXPLICITAS" no cabecalho do arquivo)
-- =========================================================================

ALTER TABLE produtos_fiscais ADD COLUMN titular_id uuid REFERENCES titulares(id);
ALTER TABLE sistemas_comerciais ADD COLUMN titular_id uuid REFERENCES titulares(id);

-- =========================================================================
-- DADOS - Passo A: titular para todo GRUPO EMPRESARIAL ja existente antes
-- desta migration (de qualquer origem - 0006 ou outra), independente de ter
-- ou nao relacao com alguma empresa legada. Precisa rodar ANTES do passo B,
-- senao o passo B poderia tentar auto-agrupar estabelecimentos que, na
-- verdade, ja pertencem a um grupo manual sem titular ainda.
-- =========================================================================

INSERT INTO titulares (tipo, grupo_empresarial_id)
SELECT 'grupo_empresarial', g.id
FROM grupos_empresariais g
ON CONFLICT (grupo_empresarial_id) DO NOTHING;

-- =========================================================================
-- DADOS - Passo B: para cada empresa legada, SO entre os estabelecimentos
-- AINDA sem grupo, decide se auto-agrupa (N>1) - nunca toca em quem ja foi
-- vinculado a um grupo por fora desta migration (correcao do problema 2).
-- =========================================================================

DO $$
DECLARE
  rec RECORD;
  v_grupo_id uuid;
  v_controladora_id uuid;
BEGIN
  FOR rec IN
    SELECT emp.id AS empresa_id, emp.razao_social, count(est.id) AS qtd_sem_grupo
    FROM empresas emp
    LEFT JOIN estabelecimentos est
      ON est.empresa_id = emp.id AND est.grupo_empresarial_id IS NULL
    GROUP BY emp.id, emp.razao_social
    HAVING count(est.id) > 1
  LOOP
    -- Varios estabelecimentos AINDA sem grupo -> grupo empresarial
    -- automatico, controladora inicial = estabelecimento mais antigo
    -- (criterio estavel e auditavel).
    INSERT INTO grupos_empresariais (nome, situacao)
    VALUES (rec.razao_social, 'ativo')
    RETURNING id INTO v_grupo_id;

    UPDATE estabelecimentos
    SET grupo_empresarial_id = v_grupo_id
    WHERE empresa_id = rec.empresa_id AND grupo_empresarial_id IS NULL;

    SELECT id INTO v_controladora_id
    FROM estabelecimentos
    WHERE grupo_empresarial_id = v_grupo_id
    ORDER BY criado_em ASC
    LIMIT 1;

    UPDATE grupos_empresariais SET estabelecimento_controlador_id = v_controladora_id WHERE id = v_grupo_id;

    -- Mesma semantica ja usada pela aplicacao
    -- (gruposEmpresariaisService.definirControladora): toda definicao de
    -- controladora gera uma linha de historico, mesmo a primeira.
    INSERT INTO historico_controladora_grupo (grupo_empresarial_id, controladora_anterior_id, nova_controladora_id)
    VALUES (v_grupo_id, NULL, v_controladora_id);

    INSERT INTO titulares (tipo, grupo_empresarial_id)
    VALUES ('grupo_empresarial', v_grupo_id)
    ON CONFLICT (grupo_empresarial_id) DO NOTHING;
  END LOOP;
END $$;

-- =========================================================================
-- DADOS - Passo C: todo estabelecimento que CONTINUA sem grupo (ja era
-- independente antes desta migration, OU era o unico "sem grupo" da sua
-- empresa legada e por isso nao foi auto-agrupado no passo B) vira titular
-- independente - um unico INSERT em lote, sem loop.
-- =========================================================================

INSERT INTO titulares (tipo, estabelecimento_id)
SELECT 'estabelecimento_independente', e.id
FROM estabelecimentos e
WHERE e.grupo_empresarial_id IS NULL
ON CONFLICT (estabelecimento_id) DO NOTHING;

-- =========================================================================
-- DADOS - Passo D: produtos_fiscais/sistemas_comerciais ganham titular_id
-- SOMENTE quando TODOS os estabelecimentos da empresa legada correspondente
-- resolvem para o MESMO titular - nunca adivinha quando a empresa ficou
-- dividida entre titulares diferentes (correcao do problema 4). Cobre
-- automaticamente o caso "empresa sem nenhum estabelecimento" (nao aparece
-- em titular_por_empresa, titular_id fica NULL - ver diagnostico abaixo).
-- =========================================================================

WITH titular_por_empresa AS (
  SELECT e.empresa_id, array_agg(DISTINCT public.titular_do_estabelecimento(e.id)) AS titulares_distintos
  FROM estabelecimentos e
  WHERE e.empresa_id IS NOT NULL
  GROUP BY e.empresa_id
),
titular_unico_por_empresa AS (
  SELECT empresa_id, titulares_distintos[1] AS titular_id
  FROM titular_por_empresa
  WHERE array_length(titulares_distintos, 1) = 1 AND titulares_distintos[1] IS NOT NULL
)
UPDATE produtos_fiscais pf
SET titular_id = tue.titular_id
FROM titular_unico_por_empresa tue
WHERE pf.empresa_id = tue.empresa_id AND pf.titular_id IS NULL;

WITH titular_por_empresa AS (
  SELECT e.empresa_id, array_agg(DISTINCT public.titular_do_estabelecimento(e.id)) AS titulares_distintos
  FROM estabelecimentos e
  WHERE e.empresa_id IS NOT NULL
  GROUP BY e.empresa_id
),
titular_unico_por_empresa AS (
  SELECT empresa_id, titulares_distintos[1] AS titular_id
  FROM titular_por_empresa
  WHERE array_length(titulares_distintos, 1) = 1 AND titulares_distintos[1] IS NOT NULL
)
UPDATE sistemas_comerciais sc
SET titular_id = tue.titular_id
FROM titular_unico_por_empresa tue
WHERE sc.empresa_id = tue.empresa_id AND sc.titular_id IS NULL;

-- =========================================================================
-- DADOS - Passo E: usuarios_titulares. Um usuario que tinha acesso a uma
-- empresa legada ganha acesso a TODOS os titulares em que ela se desdobrou
-- (pode ser mais de um, se a empresa ficou dividida - ver passo D) - nunca
-- perde acesso que ja tinha.
-- =========================================================================

INSERT INTO usuarios_titulares (usuario_id, titular_id, papel)
SELECT DISTINCT ue.usuario_id, td.titular_id, ue.papel
FROM usuarios_empresas ue
JOIN (
  SELECT e.empresa_id, public.titular_do_estabelecimento(e.id) AS titular_id
  FROM estabelecimentos e
  WHERE e.empresa_id IS NOT NULL
) td ON td.empresa_id = ue.empresa_id
WHERE td.titular_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- =========================================================================
-- DADOS - diagnostico (nao falha a migration - so avisa o que precisa de
-- resolucao manual: empresas legadas sem nenhum estabelecimento que ainda
-- tinham produto/sistema comercial cadastrado, ou cuja empresa ficou
-- dividida entre titulares diferentes).
-- =========================================================================

DO $$
DECLARE
  v_qtd int;
BEGIN
  SELECT count(*) INTO v_qtd FROM produtos_fiscais WHERE titular_id IS NULL;
  IF v_qtd > 0 THEN
    RAISE NOTICE 'ATENCAO: % produto(s) fiscal(is) ficaram sem titular_id (empresa legada sem estabelecimento, ou dividida entre titulares diferentes) - resolver manualmente antes de uso real.', v_qtd;
  END IF;

  SELECT count(*) INTO v_qtd FROM sistemas_comerciais WHERE titular_id IS NULL;
  IF v_qtd > 0 THEN
    RAISE NOTICE 'ATENCAO: % sistema(s) comercial(is) ficaram sem titular_id (empresa legada sem estabelecimento, ou dividida entre titulares diferentes) - resolver manualmente antes de uso real.', v_qtd;
  END IF;
END $$;

-- =========================================================================
-- 5) Triggers: garantem a invariante "todo estabelecimento independente tem
-- titular proprio, todo grupo tem titular proprio" tambem para dados NOVOS,
-- criados depois desta migration (o backfill acima so cobre o que ja
-- existia - sem isto, a garantia pedida na verificacao, secao 1, so valeria
-- retroativamente, nunca dali para frente).
-- =========================================================================

CREATE OR REPLACE FUNCTION public.trg_garante_titular_estabelecimento() RETURNS trigger AS $$
DECLARE
  v_titular_independente_id uuid;
BEGIN
  IF NEW.grupo_empresarial_id IS NULL THEN
    INSERT INTO titulares (tipo, estabelecimento_id)
    VALUES ('estabelecimento_independente', NEW.id)
    ON CONFLICT (estabelecimento_id) DO NOTHING;
  ELSE
    -- Estabelecimento passou a pertencer a um grupo: titular_do_estabelecimento
    -- passa a resolver pelo grupo, entao um titular 'estabelecimento_independente'
    -- anterior para ele (criado quando ainda era independente) deixa de
    -- corresponder a titularidade real e vira lixo se permanecer na tabela -
    -- achado concreto de execucao (teste pratico desta validacao), nao
    -- decisao arquitetural nova. So remove quando nada mais referencia esse
    -- titular (produtos_fiscais/sistemas_comerciais/usuarios_titulares);
    -- caso contrario preserva intacto, visivel para correcao manual, em vez
    -- de falhar a transacao por violacao de FK.
    SELECT id INTO v_titular_independente_id
      FROM titulares
      WHERE tipo = 'estabelecimento_independente' AND estabelecimento_id = NEW.id;

    IF v_titular_independente_id IS NOT NULL THEN
      DELETE FROM titulares
        WHERE id = v_titular_independente_id
          AND NOT EXISTS (SELECT 1 FROM produtos_fiscais WHERE titular_id = v_titular_independente_id)
          AND NOT EXISTS (SELECT 1 FROM sistemas_comerciais WHERE titular_id = v_titular_independente_id)
          AND NOT EXISTS (SELECT 1 FROM usuarios_titulares WHERE titular_id = v_titular_independente_id);
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- AFTER INSERT: todo estabelecimento novo criado ja independente (caso mais
-- comum, ja que Empresa deixou de ser pre-requisito) ganha titular na hora.
-- AFTER UPDATE OF grupo_empresarial_id: cobre tanto o estabelecimento
-- SAIR de um grupo e voltar a ser independente (pode nunca ter tido titular
-- proprio, se foi criado ja dentro de um grupo) quanto ENTRAR em um grupo
-- (limpa o titular independente agora obsoleto, quando nada mais o usa).
CREATE TRIGGER trg_estabelecimentos_garante_titular
  AFTER INSERT OR UPDATE OF grupo_empresarial_id ON estabelecimentos
  FOR EACH ROW EXECUTE FUNCTION trg_garante_titular_estabelecimento();

CREATE OR REPLACE FUNCTION public.trg_garante_titular_grupo() RETURNS trigger AS $$
BEGIN
  INSERT INTO titulares (tipo, grupo_empresarial_id)
  VALUES ('grupo_empresarial', NEW.id)
  ON CONFLICT (grupo_empresarial_id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_grupos_empresariais_garante_titular
  AFTER INSERT ON grupos_empresariais
  FOR EACH ROW EXECUTE FUNCTION trg_garante_titular_grupo();

-- =========================================================================
-- 6) RLS - funcoes auxiliares redefinidas (quem so consumia
--    meus_estabelecimentos()/meus_documentos() nao precisa de nenhuma
--    mudanca de policy, só estas duas funcoes).
-- =========================================================================

CREATE OR REPLACE FUNCTION public.meus_titulares()
RETURNS SETOF uuid
LANGUAGE sql STABLE AS $$
  SELECT titular_id FROM usuarios_titulares WHERE usuario_id = auth.uid();
$$;

-- Achado concreto desta validacao pratica: estabelecimentos_select (abaixo)
-- passa a delegar para esta funcao - mas esta funcao faz "FROM estabelecimentos",
-- que reaciona a propria RLS de estabelecimentos, que chama esta funcao de
-- novo => recursao infinita ("stack depth limit exceeded") na primeira
-- execucao real contra Postgres. SECURITY DEFINER quebra o ciclo: a consulta
-- interna passa a rodar com o privilegio do dono da funcao (quem aplica a
-- migration, dono das tabelas), que ignora RLS - o filtro por usuario
-- continua vindo do proprio WHERE (titular_do_estabelecimento(...) IN
-- meus_titulares()), que ja usa auth.uid() internamente (inalterado por
-- SECURITY DEFINER), entao nenhum isolamento e enfraquecido. Mesmo padrao
-- ja usado por sincroniza_usuario_auth (migration 0002).
CREATE OR REPLACE FUNCTION public.meus_estabelecimentos()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id
  FROM estabelecimentos e
  WHERE public.titular_do_estabelecimento(e.id) IN (SELECT meus_titulares());
$$;

-- produtos_fiscais, sistemas_comerciais e estabelecimentos filtravam DIRETO
-- por empresa_id - essas policies precisam ser substituidas (as demais, que
-- so dependem de meus_estabelecimentos()/meus_documentos(), nao precisam,
-- pois essas duas funcoes ja foram redefinidas acima).
--
-- Achados concretos desta validacao pratica (execucao real contra Postgres
-- local, nao suposicao): os dois paragrafos abaixo, no rascunho original
-- desta secao, partiam de uma leitura incorreta da 0003 e foram corrigidos
-- aqui, sem alterar a 0003 em si:
-- 1) "sistemas_comerciais nunca teve policy para authenticated" estava
--    errado - a 0003 (linhas ~147-157) cria sistemas_comerciais_select/
--    insert/update para authenticated via empresa_id/minhas_empresas(), que
--    ficaram orfas (nunca substituidas) apos o titular_id ser adicionado a
--    essa tabela nesta propria migration - um sistema comercial com
--    titular_id preenchido simplesmente nunca era filtrado por ele.
-- 2) estabelecimentos_select (0003) tambem continuava direto em empresa_id,
--    nunca redirecionado para meus_estabelecimentos() (que esta propria
--    migration ja redefine corretamente acima) - um estabelecimento
--    criado sem empresa_id (o caso central desta reestruturacao) ficava
--    invisivel via RLS mesmo para um usuario com grant valido em
--    usuarios_titulares.
DROP POLICY IF EXISTS produtos_fiscais_select ON produtos_fiscais;
DROP POLICY IF EXISTS produtos_fiscais_insert ON produtos_fiscais;
DROP POLICY IF EXISTS produtos_fiscais_update ON produtos_fiscais;

CREATE POLICY produtos_fiscais_select ON produtos_fiscais
  FOR SELECT TO authenticated
  USING (titular_id IN (SELECT meus_titulares()));
CREATE POLICY produtos_fiscais_insert ON produtos_fiscais
  FOR INSERT TO authenticated
  WITH CHECK (titular_id IN (SELECT meus_titulares()));
CREATE POLICY produtos_fiscais_update ON produtos_fiscais
  FOR UPDATE TO authenticated
  USING (titular_id IN (SELECT meus_titulares()))
  WITH CHECK (titular_id IN (SELECT meus_titulares()));
-- Nota: com titular_id NULL (produto legado nao resolvido - ver passo D),
-- "NULL IN (...)" nunca e verdadeiro -> a linha fica invisivel/inacessivel
-- para authenticated ate alguem resolver manualmente o titular_id dela.
-- Isso e seguro por padrao (nunca exposicao), nunca bloqueante da migration.

DROP POLICY IF EXISTS sistemas_comerciais_select ON sistemas_comerciais;
DROP POLICY IF EXISTS sistemas_comerciais_insert ON sistemas_comerciais;
DROP POLICY IF EXISTS sistemas_comerciais_update ON sistemas_comerciais;

CREATE POLICY sistemas_comerciais_select ON sistemas_comerciais
  FOR SELECT TO authenticated
  USING (titular_id IN (SELECT meus_titulares()));
CREATE POLICY sistemas_comerciais_insert ON sistemas_comerciais
  FOR INSERT TO authenticated
  WITH CHECK (titular_id IN (SELECT meus_titulares()));
CREATE POLICY sistemas_comerciais_update ON sistemas_comerciais
  FOR UPDATE TO authenticated
  USING (titular_id IN (SELECT meus_titulares()))
  WITH CHECK (titular_id IN (SELECT meus_titulares()));
-- Mesma nota de seguranca-por-padrao do produtos_fiscais acima: titular_id
-- NULL (sistema comercial ambiguo - ver passo D) fica invisivel ate
-- resolucao manual, nunca exposto por engano.

DROP POLICY IF EXISTS estabelecimentos_select ON estabelecimentos;
CREATE POLICY estabelecimentos_select ON estabelecimentos
  FOR SELECT TO authenticated
  USING (id IN (SELECT meus_estabelecimentos()));

ALTER TABLE titulares ENABLE ROW LEVEL SECURITY;
CREATE POLICY titulares_select ON titulares
  FOR SELECT TO authenticated
  USING (id IN (SELECT meus_titulares()));
-- sem policy de escrita para authenticated: titular e criado/alterado so
-- pelo backend (service_role), nunca diretamente pela tela do usuario.

ALTER TABLE usuarios_titulares ENABLE ROW LEVEL SECURITY;
-- Achado concreto desta validacao: diferente do que o rascunho original
-- desta secao afirmava, usuarios_empresas (0003) NAO fica sem nenhuma
-- policy para authenticated - ela tem usuarios_empresas_select_proprio
-- (USING usuario_id = auth.uid()). Sem o equivalente aqui, meus_titulares()
-- (que faz SELECT ... FROM usuarios_titulares como a propria role
-- authenticated, nao SECURITY DEFINER) sempre batia em RLS e retornava
-- vazio para QUALQUER usuario - quebrando titulares_select e as tres
-- policies de produtos_fiscais/sistemas_comerciais acima por tabela.
CREATE POLICY usuarios_titulares_select_proprio ON usuarios_titulares
  FOR SELECT TO authenticated
  USING (usuario_id = auth.uid());
-- sem policy de escrita: conceder/revogar vinculo usuario-titular continua
-- sendo governanca sensivel, restrita a service_role (mesmo criterio ja
-- aplicado a usuarios_empresas em 0003).

GRANT EXECUTE ON FUNCTION public.meus_titulares() TO authenticated;
GRANT EXECUTE ON FUNCTION public.titular_do_estabelecimento(uuid) TO authenticated;

COMMIT;
