-- Migration 0004.
--
-- Achado real, descoberto ao testar de fato (nao so assumir sucesso) o acesso via
-- REST apos a Migration 0003: mesmo com service_role, uma consulta real a
-- "empresas"/"estabelecimentos" retornou "permission denied for table empresas"
-- (codigo Postgres 42501) - erro de GRANT, nao de RLS. Nenhuma das migrations
-- anteriores (0001-0003) deu GRANT explicito a nenhum papel (anon/authenticated/
-- service_role) em nenhuma tabela - RLS e uma camada separada que so filtra
-- LINHAS; sem o GRANT de base, nenhum papel consegue tocar a tabela, nem mesmo
-- service_role (que ignora RLS pelo atributo BYPASSRLS do papel, mas ainda
-- depende do GRANT de privilegio SQL normal).

BEGIN;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- service_role: GRANT total a nivel de privilegio SQL. BYPASSRLS (ja configurado
-- pelo proprio Supabase nesse papel) cuida de ignorar as policies - o GRANT aqui
-- so da a permissao de base para tocar a tabela.
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- authenticated: GRANT amplo a nivel de privilegio SQL - a restricao real de
-- linha e de operacao continua sendo feita pelas policies de RLS da Migration
-- 0003. Uma tabela com RLS habilitado e sem nenhuma policy para authenticated
-- (ex.: certificados, csc_historico, api_keys, solicitacoes_emissao,
-- fila_processamento, numeracao_controle em escrita) continua negando tudo,
-- mesmo com esse GRANT.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- anon: nenhum GRANT em nenhuma tabela - mantem o acesso zero ja decidido na
-- Migration 0003, reforcado aqui tambem na camada de privilegio (nao so na
-- camada de RLS).

-- Para que tabelas/funcoes de migrations FUTURAS ja nasçam com os grants
-- corretos, sem repetir este passo manualmente a cada nova tabela.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated;

COMMIT;
