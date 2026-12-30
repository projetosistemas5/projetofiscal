-- Migration 0002.
--
-- Corrige um achado real da auditoria tecnica da Rodada 8
-- (RELATORIO_CONSOLIDACAO_TECNICA.md, secao 2.3, item 1): a tabela
-- sistemas_comerciais nao tinha nenhum vinculo com empresa_id/estabelecimento_id,
-- contrariando a premissa de isolamento multiempresa registrada em
-- LEVANTAMENTO_TECNICO.md secao 8.1 ("toda tabela de negocio tem empresa_id
-- e/ou estabelecimento_id"). Sem esse vinculo nao ha como escrever uma policy
-- de RLS correta para essa tabela, nem como impedir, em tese, que uma
-- solicitacao de emissao associe um sistema comercial de uma empresa a um
-- estabelecimento de outra.
--
-- A tabela esta vazia em producao/homologacao (nenhum sistema comercial real
-- cadastrado ainda) - seguro adicionar a coluna como NOT NULL diretamente,
-- sem necessidade de backfill.
--
-- Tambem cria o trigger de sincronizacao auth.users -> public.usuarios,
-- cuja ausencia foi o segundo achado da mesma auditoria (secao 2.3, item 2):
-- sem ele, nenhuma policy de RLS baseada em auth.uid() tem dado para casar,
-- mesmo depois de RLS habilitado.

BEGIN;

ALTER TABLE sistemas_comerciais
  ADD COLUMN empresa_id uuid NOT NULL REFERENCES empresas(id);

-- SECURITY DEFINER e necessario: o trigger roda no momento do cadastro em
-- auth.users, antes de existir qualquer sessao autenticada do proprio usuario
-- que permitiria a ele inserir sua propria linha em public.usuarios sob RLS.
CREATE OR REPLACE FUNCTION public.sincroniza_usuario_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.usuarios (id, email)
  VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.sincroniza_usuario_auth();

COMMIT;
