import { test } from "node:test";
import assert from "node:assert/strict";
import {
  carregarConfiguracaoOperacional,
  ConfiguracaoOperacionalInvalidaError,
} from "../runtimeOperacional/configuracaoOperacional.js";

const ENV_VALIDO = {
  DATABASE_URL: "postgres://usuario:senha-secreta-123@db.exemplo.com:5432/postgres",
  SUPABASE_URL: "https://exemplo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "chave-service-role-ficticia-nao-real",
  PORTAL_BASE_URL: "https://portal.exemplo.com",
  PORTAL_CORS_ORIGENS_PERMITIDAS: "https://portal.exemplo.com",
};

test("configuracao valida e carregada corretamente, com o bucket default", () => {
  const config = carregarConfiguracaoOperacional(ENV_VALIDO);
  assert.equal(config.databaseUrl, ENV_VALIDO.DATABASE_URL);
  assert.equal(config.supabaseUrl, ENV_VALIDO.SUPABASE_URL);
  assert.equal(config.supabaseServiceRoleKey, ENV_VALIDO.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(config.bucketCertificados, "certificados-fiscais");
  assert.equal(config.portalBaseUrl, ENV_VALIDO.PORTAL_BASE_URL);
  assert.deepEqual(config.portalCorsOrigensPermitidas, ["https://portal.exemplo.com"]);
});

test("lista de origens CORS aceita multiplas entradas separadas por virgula, com espacos", () => {
  const config = carregarConfiguracaoOperacional({
    ...ENV_VALIDO,
    PORTAL_CORS_ORIGENS_PERMITIDAS: "https://portal.exemplo.com, https://admin.exemplo.com",
  });
  assert.deepEqual(config.portalCorsOrigensPermitidas, ["https://portal.exemplo.com", "https://admin.exemplo.com"]);
});

test("origem CORS com caminho/consulta e rejeitada", () => {
  assert.throws(
    () =>
      carregarConfiguracaoOperacional({
        ...ENV_VALIDO,
        PORTAL_CORS_ORIGENS_PERMITIDAS: "https://portal.exemplo.com/caminho",
      }),
    ConfiguracaoOperacionalInvalidaError,
  );
});

test("bucket customizado via SUPABASE_BUCKET_CERTIFICADOS", () => {
  const config = carregarConfiguracaoOperacional({ ...ENV_VALIDO, SUPABASE_BUCKET_CERTIFICADOS: "outro-bucket" });
  assert.equal(config.bucketCertificados, "outro-bucket");
});

for (const variavel of [
  "DATABASE_URL",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "PORTAL_BASE_URL",
  "PORTAL_CORS_ORIGENS_PERMITIDAS",
]) {
  test(`ausencia de ${variavel} lanca ConfiguracaoOperacionalInvalidaError mencionando o nome da variavel`, () => {
    const env = { ...ENV_VALIDO, [variavel]: undefined };
    try {
      carregarConfiguracaoOperacional(env as NodeJS.ProcessEnv);
      assert.fail("deveria ter lancado ConfiguracaoOperacionalInvalidaError");
    } catch (erro) {
      assert.ok(erro instanceof ConfiguracaoOperacionalInvalidaError);
      assert.ok((erro as Error).message.includes(variavel));
    }
  });
}

test("todas as variaveis ausentes ao mesmo tempo sao reportadas juntas, de uma vez", () => {
  try {
    carregarConfiguracaoOperacional({});
    assert.fail("deveria ter lancado ConfiguracaoOperacionalInvalidaError");
  } catch (erro) {
    const mensagem = (erro as Error).message;
    assert.ok(mensagem.includes("DATABASE_URL"));
    assert.ok(mensagem.includes("SUPABASE_URL"));
    assert.ok(mensagem.includes("SUPABASE_SERVICE_ROLE_KEY"));
    assert.ok(mensagem.includes("PORTAL_BASE_URL"));
    assert.ok(mensagem.includes("PORTAL_CORS_ORIGENS_PERMITIDAS"));
  }
});

test("SUPABASE_URL com formato invalido e rejeitada", () => {
  assert.throws(
    () => carregarConfiguracaoOperacional({ ...ENV_VALIDO, SUPABASE_URL: "isto-nao-e-uma-url" }),
    ConfiguracaoOperacionalInvalidaError,
  );
});

test("PORTAL_BASE_URL com formato invalido e rejeitada", () => {
  assert.throws(
    () => carregarConfiguracaoOperacional({ ...ENV_VALIDO, PORTAL_BASE_URL: "isto-nao-e-uma-url" }),
    ConfiguracaoOperacionalInvalidaError,
  );
});

test("nenhuma mensagem de erro inclui o VALOR de nenhuma variavel (senha, chave etc.)", () => {
  try {
    carregarConfiguracaoOperacional({});
    assert.fail("deveria ter lancado ConfiguracaoOperacionalInvalidaError");
  } catch (erro) {
    const mensagem = (erro as Error).message;
    assert.ok(!mensagem.includes("senha-secreta-123"));
    assert.ok(!mensagem.includes("chave-service-role-ficticia-nao-real"));
  }
});
