/**
 * Entrypoint FISICO do runtime OPERACIONAL (Etapa 4.1). Fisicamente separado de `index.ts`
 * (simulacao) - nenhum dos dois importa o outro. Nenhum endpoint de negocio nesta etapa
 * (restricao explicita): so health-check, para confirmar que o bootstrap (PostgreSQL +
 * Supabase Storage + KEK) funciona de ponta a ponta. Os servicos ja existentes
 * (certificados.ts, csc.ts, configuracaoFiscal.ts) continuam sem nenhum endpoint HTTP - serao
 * ligados numa etapa futura.
 */
import { createServer } from "node:http";
import { verificarConsistenciaOperacionalOuFalhar, AMBIENTE_OPERACIONAL } from "./ambiente.js";
import { bootstrapOperacional } from "./runtimeOperacional/bootstrapOperacional.js";
import { rotearV1Operacional, type ContextoServidorOperacional } from "./http/rotasV1Operacional.js";
import { rotearPortal, type ContextoServidorPortal } from "./http/rotasPortal.js";
import { enviarJson } from "./http/respostaJson.js";

verificarConsistenciaOperacionalOuFalhar();

const porta = Number(process.env.PORT ?? 3301);

bootstrapOperacional()
  .then((dependencias) => {
    console.log(`[fiscal-api] Ambiente: ${AMBIENTE_OPERACIONAL.toUpperCase()} (PostgreSQL + Supabase Storage prontos)`);
    console.log(
      "[fiscal-api] Endpoints de negocio (Etapa 4.2): /v1/estabelecimentos/:id/configuracao/sessoes " +
        "e /v1/estabelecimentos/:id/situacao-fiscal. Nenhuma comunicacao com a SEFAZ, nenhuma emissao real.",
    );
    console.log(
      "[fiscal-api] Portal de configuracao fiscal (Etapas 4.3.1/4.3.2): /portal/sessoes/:token/verificacao(/confirmacao), " +
        "/portal/sessoes/atual(/conclusao), /portal/configuracao, /portal/certificado, /portal/csc(/:id/revogacao). " +
        "ENVIADOR DE E-MAIL SIMULADO - nenhum e-mail real sera enviado ate um provedor real ser contratado e autorizado.",
    );

    const ctxV1: ContextoServidorOperacional = {
      db: dependencias.db,
      provedorKek: dependencias.provedorKek,
      portalBaseUrl: dependencias.portalBaseUrl,
    };
    const ctxPortal: ContextoServidorPortal = {
      db: dependencias.db,
      provedorOtpHmac: dependencias.provedorOtpHmac,
      enviadorEmail: dependencias.enviadorEmail,
      provedorKek: dependencias.provedorKek,
      armazenamentoCertificados: dependencias.armazenamentoCertificados,
      origensPermitidas: dependencias.portalCorsOrigensPermitidas,
    };

    const servidor = createServer(async (req, res) => {
      try {
        if (req.method === "GET" && req.url === "/saude") {
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: true, ambiente: AMBIENTE_OPERACIONAL }));
          return;
        }

        const url = new URL(req.url ?? "/", "http://localhost");
        const partes = url.pathname.split("/").filter(Boolean);
        if (partes[0] === "v1") {
          const tratado = await rotearV1Operacional(req, res, ctxV1, req.method ?? "GET", partes, url);
          if (tratado) return;
        }
        if (partes[0] === "portal") {
          const tratado = await rotearPortal(req, res, ctxPortal, req.method ?? "GET", partes);
          if (tratado) return;
        }

        enviarJson(res, 404, { erro: "Rota nao encontrada." }, AMBIENTE_OPERACIONAL);
      } catch (erro) {
        console.error("[fiscal-api] erro nao tratado no runtime operacional:", erro);
        enviarJson(res, 500, { erro: "Erro interno do runtime operacional." }, AMBIENTE_OPERACIONAL);
      }
    });

    // So localhost, mesma decisao de index.ts (Etapa 5.6, achado A2) - nenhuma interface de
    // rede por omissao antes de uma camada de autenticacao real.
    servidor.listen(porta, "127.0.0.1", () => {
      console.log(`[fiscal-api] Servidor operacional ouvindo em http://127.0.0.1:${porta}`);
    });

    const desligar = async () => {
      servidor.close();
      await dependencias.encerrar();
      process.exit(0);
    };
    process.once("SIGINT", desligar);
    process.once("SIGTERM", desligar);
  })
  .catch((erro) => {
    console.error("[fiscal-api] Falha ao iniciar o runtime operacional:", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
