/**
 * Orquestracao completa de uma emissao simulada (Etapa 5.5):
 * validar -> checar idempotencia -> numerar atomicamente -> montar XML ->
 * assinar (certificado ficticio) -> validar XSD -> chamar o provider
 * (simulado) -> persistir resultado -> (se erro temporario) enfileirar
 * reprocessamento.
 *
 * Esta funcao NUNCA depende de uma implementacao concreta do provider -
 * recebe um FiscalAuthorizationProvider por parametro (injecao de
 * dependencia), hoje sempre MockFiscalAuthorizationProvider.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { PgLike } from "@motor-fiscal/database";
import type { NFCeFicticia } from "@motor-fiscal/shared";
import {
  buildNFCeXml,
  assinarNFCe,
  extrairChaveECertificadoDePfx,
  validarXmlContraSchemaOficial,
  type FiscalAuthorizationProvider,
} from "@motor-fiscal/fiscal-core";
import { obterProximoNumeroAtomico } from "./numeracao.js";
import { statusFinalParaErroComunicacao } from "./statusErroComunicacao.js";
import {
  SolicitacaoEmissaoSchema,
  ConflitoIdempotenciaError,
  type SolicitacaoEmissaoInput,
  type ResultadoEmissao,
} from "./tiposApi.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAIZ_PROJETO = resolve(__dirname, "../../../..");
const RAIZ_SCHEMAS = resolve(RAIZ_PROJETO, "tests/fixtures/schemas");
const PFX_CAMINHO = resolve(RAIZ_PROJETO, "tests/fixtures/certificado-teste/certificado-teste.pfx");
const PFX_SENHA = "teste1234";

/**
 * Representacao canonica de um item, so para fins de hash (Etapa 5.10,
 * Bloco B - RELATORIO_DIAGNOSTICO_ETAPA_5_9.md): serializa as proprias
 * chaves do item em ordem alfabetica, para que o resultado nao dependa da
 * ordem de insercao das propriedades no objeto de entrada.
 */
function canonicalizarItem(item: SolicitacaoEmissaoInput["itens"][number]): string {
  return JSON.stringify(item, Object.keys(item).sort());
}

/**
 * Calcula o hash de idempotencia do conteudo fiscal da solicitacao (Etapa
 * 5.8, achado P1 / Etapa 5.10, Bloco B).
 *
 * Campos propositalmente FORA do hash:
 * - sistemaComercialId / identificadorIdempotencia: ja sao a propria chave
 *   de busca (UNIQUE em solicitacoes_emissao) - nao fazem parte da pergunta
 *   "este e o mesmo CONTEUDO fiscal?", fariam parte da pergunta "e a mesma
 *   CHAVE?", que ja e respondida por buscarSolicitacaoExistente().
 * - cenarioSimulado: e um parametro EXCLUSIVO do ambiente de simulacao/teste
 *   (MockFiscalAuthorizationProvider) - nunca existira com um provider fiscal
 *   real (ver tipos.ts). Incluir cenarioSimulado no hash faria duas chamadas
 *   com o MESMO conteudo fiscal e a MESMA chave, mas cenarios de teste
 *   diferentes, serem tratadas como conflito de idempotencia - o que seria
 *   semanticamente errado: idempotencia responde "e o mesmo PEDIDO de
 *   emissao?", nunca "e o mesmo EXPERIMENTO de teste?". Decisao mantida
 *   deliberadamente (nao alterada nesta etapa), agora documentada
 *   explicitamente aqui. Consequencia aceita e testada: se a mesma chave for
 *   reutilizada com cenarioSimulado diferente, o cenario da PRIMEIRA chamada
 *   prevalece - a segunda e absorvida como idempotente, seu cenarioSimulado
 *   e silenciosamente ignorado (nunca gera um segundo documento nem um erro).
 *
 * `itens` entra no hash de forma CANONICA (ordem dos itens no array nao
 * importa para o hash) - a ORDEM ORIGINAL de `input.itens` nunca e alterada
 * aqui (so uma copia e reordenada, usada so para o calculo do hash); quem
 * monta o XML (emitirDocumentoSimulado) continua recebendo `input.itens` na
 * ordem exatamente como foi enviada, porque a ordem determina o `nItem`
 * (posicional, ver buildNFCe.ts) de cada item no XML - isso TEM efeito no
 * documento fiscal gerado, mas NENHUM efeito tributario/semantico (nItem e
 * so sequenciamento). Por isso a ordem e ignorada para decidir "e a mesma
 * solicitacao?", mas nunca e ignorada ao montar o documento de verdade.
 */
export function calcularPayloadHash(input: SolicitacaoEmissaoInput): string {
  const itensCanonicos = [...input.itens].map(canonicalizarItem).sort();
  const canonico = JSON.stringify({
    estabelecimentoId: input.estabelecimentoId,
    serieId: input.serieId,
    emitente: input.emitente,
    itens: itensCanonicos,
  });
  return createHash("sha256").update(canonico).digest("hex");
}

function obterIdInfNFe(xml: string): string {
  const match = xml.match(/<infNFe[^>]*\sId="([^"]+)"/);
  if (!match) throw new Error("Nao foi possivel localizar o atributo Id de <infNFe>.");
  return match[1];
}

async function buscarSolicitacaoExistente(
  db: PgLike,
  input: SolicitacaoEmissaoInput,
): Promise<{ id: string; payload_hash: string; documento_id: string | null } | null> {
  const r = await db.query<{ id: string; payload_hash: string; documento_id: string | null }>(
    `SELECT id, payload_hash, documento_id FROM solicitacoes_emissao
     WHERE sistema_comercial_id = $1 AND estabelecimento_id = $2 AND identificador_idempotencia = $3`,
    [input.sistemaComercialId, input.estabelecimentoId, input.identificadorIdempotencia],
  );
  return r.rows[0] ?? null;
}

async function montarResultadoDeDocumentoExistente(
  db: PgLike,
  solicitacaoId: string,
  documentoId: string,
): Promise<ResultadoEmissao> {
  const r = await db.query<{
    chave_acesso: string;
    status: string;
    protocolo: string | null;
    codigo_rejeicao: string | null;
    motivo_rejeicao: string | null;
  }>(
    `SELECT chave_acesso, status, protocolo, codigo_rejeicao, motivo_rejeicao
     FROM documentos_fiscais WHERE id = $1`,
    [documentoId],
  );
  const doc = r.rows[0];
  return {
    solicitacaoId,
    documentoId,
    chaveAcesso: doc.chave_acesso,
    status: doc.status,
    protocolo: doc.protocolo ?? undefined,
    codigoRejeicao: doc.codigo_rejeicao ?? undefined,
    motivoRejeicao: doc.motivo_rejeicao ?? undefined,
    reutilizadoPorIdempotencia: true,
  };
}

const TENTATIVAS_AGUARDAR_DOCUMENTO = 40;
const INTERVALO_AGUARDAR_DOCUMENTO_MS = 25; // total maximo ~1s - espera limitada numa unica linha, nunca um lock global.

/**
 * 'pendente_retorno' e o UNICO status de documentos_fiscais que representa
 * "ainda em andamento" - documento ja criado, mas o resultado do provider
 * ainda nao foi aplicado. Todos os demais (autorizado, rejeitado, cancelado,
 * erro_comunicacao, situacao_desconhecida) sao leituras validas e definitivas
 * o suficiente para devolver imediatamente a quem pediu - nao sao "estados
 * transitorios" no sentido em que exigem nova espera.
 */
const STATUS_TRANSITORIO = "pendente_retorno";

interface ResolucaoAguardada {
  /** id do documento, se ja existir (mesmo que ainda em STATUS_TRANSITORIO ao esgotar o prazo). */
  documentoId: string | null;
  /** status atual do documento (null se o documento ainda nem existe). */
  status: string | null;
}

/**
 * Espera (com polling curto e limitado - nunca um lock global, nunca polling
 * infinito) a chamada concorrente que venceu a corrida terminar de criar o
 * documento E de aplicar o resultado da autorizacao desta MESMA solicitacao.
 *
 * Etapa 5.8 (achado P1) cobria so a espera por `documento_id` aparecer.
 * Etapa 5.9 (RELATORIO_DIAGNOSTICO_ETAPA_5_9.md, Bloco B) confirmou, com uma
 * linha do tempo real, uma SEGUNDA janela de corrida: entre o momento em que
 * `documento_id` e vinculado e o momento em que o resultado da autorizacao e
 * de fato aplicado (`aplicarResultadoAutorizacao`), o documento existe mas
 * seu status ainda e 'pendente_retorno' - uma chamada concorrente que lesse
 * esse status e o devolvesse como se fosse definitivo estaria entregando um
 * instantaneo transitorio, nunca o resultado fiscal final.
 *
 * Etapa 5.10 (Bloco A) unifica as duas janelas num UNICO orcamento de espera
 * (as mesmas 40 tentativas de 25ms, ~1s no total - NUNCA dobrado): continua
 * tentando enquanto o documento nao existir OU existir mas ainda estiver em
 * STATUS_TRANSITORIO. So retorna mais cedo quando o status deixa de ser
 * transitorio (documento com um resultado ja aplicado).
 */
async function aguardarResolucaoFinal(db: PgLike, solicitacaoId: string): Promise<ResolucaoAguardada> {
  for (let i = 0; i < TENTATIVAS_AGUARDAR_DOCUMENTO; i++) {
    const r = await db.query<{ documento_id: string | null; status: string | null }>(
      `SELECT s.documento_id, d.status
       FROM solicitacoes_emissao s
       LEFT JOIN documentos_fiscais d ON d.id = s.documento_id
       WHERE s.id = $1`,
      [solicitacaoId],
    );
    const linha = r.rows[0];
    if (linha?.documento_id && linha.status && linha.status !== STATUS_TRANSITORIO) {
      return { documentoId: linha.documento_id, status: linha.status };
    }
    await new Promise<void>((resolvido) => setTimeout(resolvido, INTERVALO_AGUARDAR_DOCUMENTO_MS));
  }
  // Esgotou o prazo - releitura final, so para informar se ja existe um
  // documento (ainda transitorio) ou nenhum. Nunca lanca erro: quem chamou
  // trata o resultado como estado "processando", nunca como falha.
  const r = await db.query<{ documento_id: string | null }>(
    `SELECT documento_id FROM solicitacoes_emissao WHERE id = $1`,
    [solicitacaoId],
  );
  return { documentoId: r.rows[0]?.documento_id ?? null, status: null };
}

interface RegistroSolicitacao {
  solicitacaoId: string;
  /** true: esta chamada e quem acabou de inserir a linha agora (deve prosseguir e criar o documento). */
  criadaAgora: boolean;
}

/**
 * Registra a solicitacao de forma segura sob concorrencia real (Etapa 5.8,
 * achado P1 - RELATORIO_ETAPA_5_7.md).
 *
 * 1) Leitura rapida de sempre (buscarSolicitacaoExistente) - cobre toda
 *    reutilizacao LEGITIMA (chave ja usada antes, resolvida ou nao).
 * 2) So quando essa leitura nao encontra nada, tenta
 *    INSERT ... ON CONFLICT (...) DO NOTHING ... RETURNING id - e essa
 *    clausula, resolvida pelo proprio banco, quem decide atomicamente se
 *    esta chamada "venceu" o direito de criar a solicitacao ou se uma
 *    chamada concorrente venceu primeiro. Nunca um catch generico de
 *    excecao: a ausencia de linha em RETURNING e o proprio sinal
 *    declarativo do SQL.
 *
 * LIMITACAO CONHECIDA DO pg-mem (confirmada nesta etapa, ver
 * docs/ETAPA_5_7_POSTGRESQL_REAL.md e docs/ETAPA_5_8_IDEMPOTENCIA_CONCORRENTE.md):
 * o pg-mem relata incorretamente o RETURNING de um
 * INSERT ... ON CONFLICT DO NOTHING como se a linha tivesse sido inserida,
 * mesmo quando o conflito ocorreu de verdade - a supressao da insercao em si
 * continua correta (a tabela nunca fica com uma linha duplicada), so o
 * RETURNING relatado esta errado. Isso NUNCA afeta o resultado aqui: como o
 * pg-mem e single-threaded (nunca ha concorrencia real), a leitura rapida do
 * passo 1 sempre intercepta qualquer chave ja existente ANTES deste INSERT
 * rodar - o INSERT so e alcancado, contra pg-mem, quando a chave e
 * genuinamente nova, caso em que nao ha conflito e o bug nunca se manifesta.
 * Contra PostgreSQL real, o RETURNING se comporta corretamente (confirmado
 * nesta etapa) - e exatamente onde a corrida de verdade e resolvida.
 */
async function registrarOuRecuperarSolicitacao(
  db: PgLike,
  input: SolicitacaoEmissaoInput,
  payloadHash: string,
): Promise<RegistroSolicitacao> {
  const existente = await buscarSolicitacaoExistente(db, input);
  if (existente) {
    if (existente.payload_hash !== payloadHash) {
      throw new ConflitoIdempotenciaError();
    }
    return { solicitacaoId: existente.id, criadaAgora: false };
  }

  const insercao = await db.query<{ id: string }>(
    `INSERT INTO solicitacoes_emissao
       (sistema_comercial_id, estabelecimento_id, identificador_idempotencia, payload_hash, payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (sistema_comercial_id, estabelecimento_id, identificador_idempotencia) DO NOTHING
     RETURNING id`,
    [
      input.sistemaComercialId,
      input.estabelecimentoId,
      input.identificadorIdempotencia,
      payloadHash,
      JSON.stringify(input),
    ],
  );

  if (insercao.rows.length === 1) {
    return { solicitacaoId: insercao.rows[0].id, criadaAgora: true };
  }

  // Perdeu a corrida: uma chamada concorrente inseriu entre a leitura rapida
  // acima e este INSERT. Releitura (nunca um catch de erro bruto do driver).
  const existenteAposCorrida = await buscarSolicitacaoExistente(db, input);
  if (!existenteAposCorrida) {
    throw new Error(
      "Conflito de idempotencia inesperado: ON CONFLICT DO NOTHING indicou conflito, mas nenhuma linha foi encontrada na releitura (possivel rollback concorrente de outra transacao).",
    );
  }
  if (existenteAposCorrida.payload_hash !== payloadHash) {
    throw new ConflitoIdempotenciaError();
  }
  return { solicitacaoId: existenteAposCorrida.id, criadaAgora: false };
}

export async function emitirDocumentoSimulado(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
  entrada: unknown,
): Promise<ResultadoEmissao> {
  const input = SolicitacaoEmissaoSchema.parse(entrada);
  const payloadHash = calcularPayloadHash(input);

  const registro = await registrarOuRecuperarSolicitacao(db, input, payloadHash);

  if (!registro.criadaAgora) {
    // A solicitacao ja existe (minha, de uma chamada concorrente que venceu
    // a corrida, ou de uma chamada anterior ja totalmente resolvida) - em
    // QUALQUER um desses casos, aguarda (de forma unica e limitada - Etapa
    // 5.10, Bloco A) ate que exista um resultado nao-transitorio para
    // devolver o MESMO documento logico a todas as chamadas concorrentes
    // (Etapa 5.8, achado P1; Etapa 5.9, Bloco B).
    const resolucao = await aguardarResolucaoFinal(db, registro.solicitacaoId);
    if (resolucao.documentoId && resolucao.status) {
      return montarResultadoDeDocumentoExistente(db, registro.solicitacaoId, resolucao.documentoId);
    }
    // Esgotou o prazo sem um resultado definitivo (documento ainda nem
    // existe, ou existe mas ainda esta em STATUS_TRANSITORIO) - devolve
    // sempre o MESMO placeholder "processando" nos dois casos (Etapa 5.10,
    // Bloco A: unifica o que antes podiam ser dois valores distintos -
    // "processando" sintetico ou 'pendente_retorno' lido por acaso). Nunca
    // expõe um documentoId/chaveAcesso ainda nao resolvido.
    return {
      solicitacaoId: registro.solicitacaoId,
      documentoId: null,
      chaveAcesso: null,
      status: "processando",
      reutilizadoPorIdempotencia: true,
    };
  }

  return criarEAutorizarDocumento(db, provider, registro.solicitacaoId, input);
}

export interface OpcoesCriarEAutorizarDocumento {
  /**
   * Etapa 5.11 (correcao do achado critico 1 de
   * RELATORIO_AUDITORIA_ETAPA_5_10.md): callback de reconfirmacao de posse
   * (fencing token), fornecido SOMENTE por quem chama esta funcao para uma
   * solicitacao JA EXISTENTE cuja exclusividade nao vem de um INSERT atomico
   * proprio (hoje, so recuperacaoOrfas.ts) - o fluxo normal
   * (emitirDocumentoSimulado, solicitacao recem-criada por
   * registrarOuRecuperarSolicitacao) nunca precisa passar isto, pois sua
   * exclusividade ja e estrutural (ON CONFLICT DO NOTHING no INSERT da
   * propria solicitacao). Deve lancar (tipicamente ReivindicacaoPerdidaError)
   * se o chamador nao for mais o dono legitimo da reivindicacao; deve
   * resolver normalmente (sem lancar) caso contrario. Chamado duas vezes:
   * antes de consumir numeracao fiscal (evita desperdicio no caso comum) e
   * de novo, logo antes do INSERT do documento (reduz, mas nao elimina, a
   * janela residual entre as duas checagens - ver nota no INSERT abaixo).
   */
  confirmarPosse?: () => Promise<void>;
}

/**
 * Continuacao da criacao de um documento para uma solicitacao JA registrada
 * (numeracao atomica -> XML -> assinatura -> validacao XSD -> provider ->
 * persistencia do resultado). Extraida de emitirDocumentoSimulado (Etapa
 * 5.10, Bloco C) para ser reaproveitada tambem pela retomada de solicitacoes
 * orfas (recuperacaoOrfas.ts) - a MESMA sequencia, nunca uma logica paralela
 * e divergente.
 */
export async function criarEAutorizarDocumento(
  db: PgLike,
  provider: FiscalAuthorizationProvider,
  solicitacaoId: string,
  input: SolicitacaoEmissaoInput,
  opcoes: OpcoesCriarEAutorizarDocumento = {},
): Promise<ResultadoEmissao> {
  await opcoes.confirmarPosse?.();

  const { numero } = await obterProximoNumeroAtomico(db, input.serieId, "simulacao");

  const dadosNFCe: NFCeFicticia = {
    emitente: input.emitente,
    itens: input.itens,
    serie: 1,
    numero,
    // NFCeFicticiaSchema exige este literal por tipo - buildNFCeXml nunca le este
    // campo (so usa emitente/itens/serie/numero); tpAmb no XML gerado fica fixo
    // em "2" (homologacao) independente deste valor - nao e uma afirmacao fiscal,
    // e so para satisfazer o tipo existente sem duplicar o schema de shared.
    ambiente: "homologacao",
  };

  const { xml, chaveAcesso } = buildNFCeXml(dadosNFCe);
  const idInfNFe = obterIdInfNFe(xml);
  const { privateKeyPem, certificatePem } = extrairChaveECertificadoDePfx(PFX_CAMINHO, PFX_SENHA);
  const xmlAssinado = assinarNFCe({ xml, idInfNFe, privateKeyPem, certificatePem });

  const validacaoXsd = await validarXmlContraSchemaOficial(xmlAssinado, RAIZ_SCHEMAS);

  // Reconfirmacao final de posse, logo antes de tocar documentos_fiscais -
  // reduz a janela residual entre a primeira checagem (acima) e o INSERT
  // (o tempo gasto montando/assinando/validando o XML). Nunca elimina a
  // janela por completo (ha sempre um instante entre esta checagem e o
  // INSERT em si) - por isso o INSERT abaixo usa ON CONFLICT DO NOTHING
  // como ultima linha de defesa estrutural, nunca dependente so deste check.
  await opcoes.confirmarPosse?.();

  // Etapa 5.11 (correcao dos achados criticos 1 e 2 de
  // RELATORIO_AUDITORIA_ETAPA_5_10.md): ON CONFLICT (solicitacao_id) DO
  // NOTHING RETURNING id, no MESMO padrao ja usado e comprovado em
  // registrarOuRecuperarSolicitacao() - e o proprio banco, atomicamente, quem
  // decide se esta chamada criou o documento ou se outra ja o fez (seja por
  // uma corrida genuina entre dois workers, seja por uma chamada anterior
  // ter morrido entre este INSERT e o UPDATE de vinculo logo abaixo - achado
  // 2). Nunca mais um catch de excecao bruta do driver (23505): a ausencia de
  // linha em RETURNING e o proprio sinal declarativo do SQL.
  const documento = await db.query<{ id: string }>(
    `INSERT INTO documentos_fiscais
       (solicitacao_id, serie_id, estabelecimento_id, serie, numero, ambiente,
        chave_acesso, status, xml, xml_assinado, cenario_simulado)
     VALUES ($1, $2, $3, 1, $4, 'simulacao', $5, 'pendente_retorno', $6, $7, $8)
     ON CONFLICT (solicitacao_id) DO NOTHING
     RETURNING id`,
    [
      solicitacaoId,
      input.serieId,
      input.estabelecimentoId,
      numero,
      chaveAcesso,
      xml,
      xmlAssinado,
      input.cenarioSimulado ?? "autorizacao",
    ],
  );

  if (documento.rows.length === 0) {
    // Conflito: ja existe um documento para esta solicitacao_id (nao criado
    // por esta chamada). O numero obtido acima foi desperdicado (gap
    // documentado - Etapa 5.11, Bloco E: inevitavel aqui, pois a numeracao
    // roda antes de sabermos se haveria conflito; o UNIQUE de numeracao_controle
    // garante que ele nunca sera reutilizado por outro documento). Nunca cria
    // outro documento, nunca gera outra chave de acesso, nunca chama
    // provider.autorizar() de novo - so recupera o documento existente,
    // cura o vinculo se necessario (achado 2: ele pode ter ficado NULL por
    // uma chamada anterior ter morrido entre o INSERT e este UPDATE) e
    // devolve o resultado dele.
    const existente = await db.query<{ id: string }>(
      `SELECT id FROM documentos_fiscais WHERE solicitacao_id = $1`,
      [solicitacaoId],
    );
    if (existente.rows.length === 0) {
      // Defensivo (Etapa 5.12, achado de auditoria da Etapa 5.11): sob READ
      // COMMITTED, o Postgres so reporta conflito em ON CONFLICT DO NOTHING
      // depois que a transacao concorrente conflitante ja commitou - a linha
      // conflitante deveria ser SEMPRE visivel aqui. Nunca deveria ser
      // alcancado na pratica; existe so para nunca propagar um TypeError
      // bruto (acesso a .id de undefined) caso essa garantia seja violada por
      // algum motivo nao previsto (ex.: rollback concorrente anomalo), no
      // mesmo espirito defensivo ja usado em registrarOuRecuperarSolicitacao.
      throw new Error(
        `Estado inconsistente: INSERT em documentos_fiscais sinalizou conflito para solicitacao_id=${solicitacaoId}, mas nenhum documento foi encontrado na releitura imediata.`,
      );
    }
    const documentoExistenteId = existente.rows[0].id;
    await db.query(
      `UPDATE solicitacoes_emissao SET documento_id = $1 WHERE id = $2 AND documento_id IS NULL`,
      [documentoExistenteId, solicitacaoId],
    );
    const resolucao = await aguardarResolucaoFinal(db, solicitacaoId);
    if (resolucao.documentoId && resolucao.status) {
      return montarResultadoDeDocumentoExistente(db, solicitacaoId, resolucao.documentoId);
    }
    return {
      solicitacaoId,
      documentoId: documentoExistenteId,
      chaveAcesso: null,
      status: "processando",
      reutilizadoPorIdempotencia: true,
    };
  }

  const documentoId = documento.rows[0].id;

  await db.query(`UPDATE solicitacoes_emissao SET documento_id = $1 WHERE id = $2`, [
    documentoId,
    solicitacaoId,
  ]);

  if (!validacaoXsd.valido) {
    // Falha interna de geracao (nao deveria ocorrer com o gerador proprio) -
    // nunca chama o provider com XML invalido.
    await db.query(
      `UPDATE documentos_fiscais SET status = 'rejeitado', codigo_rejeicao = 'XSD',
         motivo_rejeicao = $1, atualizado_em = now() WHERE id = $2`,
      [`Falha de validacao XSD interna: ${validacaoXsd.erros.join("; ").slice(0, 500)}`, documentoId],
    );
    return {
      solicitacaoId,
      documentoId,
      chaveAcesso,
      status: "rejeitado",
      codigoRejeicao: "XSD",
      motivoRejeicao: "Falha de validacao XSD interna (ver logs do servidor).",
      reutilizadoPorIdempotencia: false,
    };
  }

  const resultado = await provider.autorizar({
    chaveAcesso,
    xmlAssinado,
    ambiente: "simulacao",
    cenarioSimulado: input.cenarioSimulado,
  });

  return aplicarResultadoAutorizacao(db, documentoId, solicitacaoId, chaveAcesso, resultado);
}

async function aplicarResultadoAutorizacao(
  db: PgLike,
  documentoId: string,
  solicitacaoId: string,
  chaveAcesso: string,
  resultado: Awaited<ReturnType<FiscalAuthorizationProvider["autorizar"]>>,
): Promise<ResultadoEmissao> {
  if (resultado.tipo === "autorizado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'autorizado', protocolo = $1, atualizado_em = now() WHERE id = $2`,
      [resultado.protocolo, documentoId],
    );
    await db.query(
      `INSERT INTO protocolos_transmissao (documento_id, tentativa, resposta_bruta, codigo, sucesso)
       VALUES ($1, 1, $2, NULL, true)`,
      [documentoId, JSON.stringify(resultado)],
    );
    return {
      solicitacaoId,
      documentoId,
      chaveAcesso,
      status: "autorizado",
      protocolo: resultado.protocolo,
      reutilizadoPorIdempotencia: false,
    };
  }

  if (resultado.tipo === "rejeitado") {
    await db.query(
      `UPDATE documentos_fiscais SET status = 'rejeitado', codigo_rejeicao = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
      [resultado.codigo, resultado.motivo, documentoId],
    );
    await db.query(
      `INSERT INTO protocolos_transmissao (documento_id, tentativa, resposta_bruta, codigo, sucesso)
       VALUES ($1, 1, $2, $3, false)`,
      [documentoId, JSON.stringify(resultado), resultado.codigo],
    );
    return {
      solicitacaoId,
      documentoId,
      chaveAcesso,
      status: "rejeitado",
      codigoRejeicao: resultado.codigo,
      motivoRejeicao: resultado.motivo,
      reutilizadoPorIdempotencia: false,
    };
  }

  // erro_comunicacao: enquanto ainda houver retentativa possivel
  // (temporario=true), o status fica interino em 'erro_comunicacao' - a
  // decisao entre permanecer assim ou avancar para 'situacao_desconhecida'
  // so e tomada quando o erro ja e final (sem mais retentativas previstas
  // aqui, ou ao esgotar a fila em fila.ts). Ver statusErroComunicacao.ts.
  const statusFinal = resultado.temporario
    ? "erro_comunicacao"
    : statusFinalParaErroComunicacao(resultado.transmissaoPotencialmenteRealizada);

  await db.query(
    `UPDATE documentos_fiscais SET status = $1, motivo_rejeicao = $2, atualizado_em = now() WHERE id = $3`,
    [statusFinal, resultado.motivo, documentoId],
  );
  await db.query(
    `INSERT INTO protocolos_transmissao (documento_id, tentativa, resposta_bruta, codigo, sucesso)
     VALUES ($1, 1, $2, NULL, false)`,
    [documentoId, JSON.stringify(resultado)],
  );
  if (resultado.temporario) {
    await db.query(
      `INSERT INTO fila_processamento (payload) VALUES ($1::jsonb)`,
      [JSON.stringify({ tipo: "reprocessar_autorizacao", documentoId, chaveAcesso })],
    );
  }
  return {
    solicitacaoId,
    documentoId,
    chaveAcesso,
    status: statusFinal,
    motivoErroComunicacao: resultado.motivo,
    reutilizadoPorIdempotencia: false,
  };
}
