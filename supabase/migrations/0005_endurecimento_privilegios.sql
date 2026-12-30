-- Migration 0005.
--
-- Correcoes de privilegio recomendadas pela auditoria da Rodada 10
-- (RELATORIO_AUDITORIA_PRIVILEGIOS.md, achados 1, 2 e 3). Todas sao reducoes
-- de privilegio excessivo que nunca foi necessario para o funcionamento atual
-- do sistema - nenhuma delas deveria quebrar nada que ja funciona, e os
-- testes de RLS da Rodada 9 (9 cenarios) continuam validos depois desta
-- migration porque nao mexem em nenhuma policy, so em GRANT/REVOKE.
--
-- O achado 5 (usuario orfao em public.usuarios apos exclusao em auth.users)
-- fica de fora desta migration por ser decisao de produto, nao correcao
-- puramente tecnica - ver RELATORIO_AUDITORIA_PRIVILEGIOS.md secao 3.3.

BEGIN;

-- =========================================================================
-- Achado 1 (gravidade alta): email de usuarios era alteravel livremente
-- pelo proprio usuario via UPDATE direto, podendo divergir do auth.users.email
-- real. A tabela so tem as colunas id e email; nenhuma delas deveria ser
-- escrita pelo cliente (id nunca muda, email so deveria mudar pelo fluxo de
-- autenticacao do Supabase). Revoga UPDATE na tabela inteira para
-- authenticated. A policy usuarios_update_proprio continua existindo (nao
-- foi removida), mas passa a nao ter efeito pratico ate que uma coluna de
-- perfil legitima exista e receba GRANT UPDATE especifica nela.
-- =========================================================================

REVOKE UPDATE ON public.usuarios FROM authenticated;

-- =========================================================================
-- Achado 2 (gravidade media): o Postgres concede EXECUTE a PUBLIC por
-- padrao na criacao de qualquer funcao; nenhuma migration anterior revogou
-- isso. Hoje a unica barreira real para anon e a ausencia de GRANT nas
-- tabelas internas que as funcoes consultam - isso revoga a barreira de
-- EXECUTE tambem, nas 5 funcoes existentes e em qualquer funcao futura.
-- =========================================================================

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- As 4 funcoes auxiliares continuam precisando ser chamaveis por
-- authenticated (sao usadas tanto como RPC direta quanto dentro das
-- policies de RLS, que rodam com o privilegio do role que fez a consulta).
-- service_role ja tem EXECUTE via GRANT ALL ON ALL FUNCTIONS da migration
-- 0004, que nao e afetado por este REVOKE FROM PUBLIC (e um GRANT explicito
-- e independente).
GRANT EXECUTE ON FUNCTION public.minhas_empresas() TO authenticated;
GRANT EXECUTE ON FUNCTION public.minhas_empresas_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.meus_estabelecimentos() TO authenticated;
GRANT EXECUTE ON FUNCTION public.meus_documentos() TO authenticated;

-- sincroniza_usuario_auth NAO recebe EXECUTE de volta para nenhum role de
-- cliente: ela so e (e so deve ser) invocada pelo proprio mecanismo de
-- trigger do Postgres, que nao exige EXECUTE do role que dispara o INSERT em
-- auth.users. service_role continua com EXECUTE por causa do GRANT ALL da
-- migration 0004 (que nao chega a importar, ja que ninguem deveria chamar
-- essa funcao diretamente de qualquer forma).

-- =========================================================================
-- Achado 3 (gravidade media): anon e authenticated tinham TRUNCATE, TRIGGER
-- e REFERENCES em todas as tabelas, vindos de um ALTER DEFAULT PRIVILEGES
-- que ja existia antes de qualquer migration deste projeto (provavelmente do
-- proprio provisionamento do Supabase). TRUNCATE nao e coberto por nenhuma
-- policy de RLS. Nenhum dos dois papeis de cliente precisa desses tres
-- privilegios para o funcionamento atual do sistema.
-- =========================================================================

REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLES FROM anon, authenticated;

COMMIT;
