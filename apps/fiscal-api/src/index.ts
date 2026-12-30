/**
 * Entrypoint da API de simulacao (Etapa 5.5). So inicia em modo "simulacao" -
 * ver ambiente.ts. Nunca chamado pela Etapa 6 em diante sem reavaliacao.
 */
import { verificarAmbienteOuFalhar } from "./ambiente.js";
import { obterBancoSimulado } from "./db.js";
import { seedEmissorFicticio } from "./seedFicticio.js";
import { criarServidor } from "./http/servidor.js";
import { MockFiscalAuthorizationProvider } from "@motor-fiscal/fiscal-core";

verificarAmbienteOuFalhar();

const db = obterBancoSimulado();
const provider = new MockFiscalAuthorizationProvider();

const porta = Number(process.env.PORT ?? 3300);

seedEmissorFicticio(db)
  .then((seed) => {
    console.log("[fiscal-api] Ambiente: SIMULACAO (nenhuma comunicacao com a SEFAZ nesta etapa)");
    console.log("[fiscal-api] Emissor ficticio semeado:", seed);
    const servidor = criarServidor({ db, provider });
    servidor.listen(porta, () => {
      console.log(`[fiscal-api] Servidor de simulacao ouvindo em http://localhost:${porta}`);
    });
  })
  .catch((erro) => {
    console.error("[fiscal-api] Falha ao iniciar:", erro);
    process.exitCode = 1;
  });
