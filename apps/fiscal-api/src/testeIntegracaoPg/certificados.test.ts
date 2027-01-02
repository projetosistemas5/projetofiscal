/**
 * Testes do servico de certificados (Etapa 3) contra PostgreSQL real, com as migrations
 * REAIS aplicadas (0001..000N) - nao o schema de simulacao. Ver apoioCertificadosPg.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  montarContextoCertificadosPgReal,
  encerrarContextoCertificadosPgReal,
  semearSegundoEstabelecimento,
} from "./apoioCertificadosPg.js";
import { gerarPfxFicticio, SENHA_PFX_FICTICIO } from "../testSupport/pfxFicticio.js";
import {
  substituirCertificado,
  consultarCertificadoAtivo,
  obterCertificadoAtivoDecifrado,
  OrfaoDeArmazenamentoError,
} from "../servicos/certificados.js";
import {
  ArmazenamentoCertificadosMemoria,
  ArmazenamentoCertificadosComFalhaNaRemocao,
  ArmazenamentoCertificadosComFalhaNaLeitura,
} from "../servicos/armazenamentoCertificados.js";
import { criarProvedorKekComChaveUnica } from "@motor-fiscal/fiscal-core";
import { CnpjCertificadoIncompativelError, SenhaCertificadoIncorretaError } from "@motor-fiscal/fiscal-core";

function kekDeTeste() {
  return criarProvedorKekComChaveUnica(randomBytes(32), 1);
}

test("substituirCertificado cadastra o primeiro certificado como ativo e permite decifrar de volta", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();
    const pfx = gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento });

    const resumo = await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx,
      senha: SENHA_PFX_FICTICIO,
    });

    assert.equal(resumo.situacao, "ativo");
    assert.match(resumo.fingerprint ?? "", /^[0-9a-f]{64}$/);

    const ativo = await consultarCertificadoAtivo(ctx.db, ctx.seed.estabelecimentoId, "homologacao");
    assert.equal(ativo?.id, resumo.id);

    const decifrado = await obterCertificadoAtivoDecifrado(
      ctx.db,
      armazenamento,
      provedorKek,
      ctx.seed.estabelecimentoId,
      "homologacao",
    );
    assert.ok(decifrado);
    assert.ok(decifrado!.pfx.equals(pfx));
    assert.equal(decifrado!.senha, SENHA_PFX_FICTICIO);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("substituir certificado existente marca o anterior como substituido e mantem so 1 ativo", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();

    const primeiro = await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });

    const segundo = await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });

    const { rows } = await ctx.db.query<{ id: string; situacao: string }>(
      `SELECT id, situacao FROM certificados WHERE estabelecimento_id = $1 AND ambiente = 'homologacao'`,
      [ctx.seed.estabelecimentoId],
    );
    assert.equal(rows.length, 2);
    const porId = new Map(rows.map((r) => [r.id, r.situacao]));
    assert.equal(porId.get(primeiro.id), "substituido");
    assert.equal(porId.get(segundo.id), "ativo");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("validacao falha (senha incorreta) nao toca Storage nem banco - certificado anterior preservado", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();

    const original = await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });

    await assert.rejects(
      substituirCertificado(ctx.db, armazenamento, provedorKek, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        ambiente: "homologacao",
        cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
        pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
        senha: "senha-errada",
      }),
      SenhaCertificadoIncorretaError,
    );

    assert.equal(armazenamento.listarCaminhos().length, 1); // so o do certificado original
    const ativo = await consultarCertificadoAtivo(ctx.db, ctx.seed.estabelecimentoId, "homologacao");
    assert.equal(ativo?.id, original.id);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("CNPJ incompativel e rejeitado antes de qualquer upload/persistencia", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();

    await assert.rejects(
      substituirCertificado(ctx.db, armazenamento, provedorKek, {
        estabelecimentoId: ctx.seed.estabelecimentoId,
        ambiente: "homologacao",
        cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
        pfx: gerarPfxFicticio({ cnpj: "00000000000191" }),
        senha: SENHA_PFX_FICTICIO,
      }),
      CnpjCertificadoIncompativelError,
    );
    assert.equal(armazenamento.listarCaminhos().length, 0);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("falha na persistencia dos metadados aciona a compensacao (remove o arquivo orfao)", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();

    // estabelecimento_id inexistente: a FK de certificados.estabelecimento_id falha na
    // insercao, depois do upload ja ter acontecido - exercita a compensacao de verdade.
    await assert.rejects(
      substituirCertificado(ctx.db, armazenamento, provedorKek, {
        estabelecimentoId: "00000000-0000-0000-0000-000000000000",
        ambiente: "homologacao",
        cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
        pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
        senha: SENHA_PFX_FICTICIO,
      }),
    );

    assert.equal(armazenamento.listarCaminhos().length, 0, "o arquivo orfao deveria ter sido removido");
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("falha na persistencia E na compensacao lanca OrfaoDeArmazenamentoError identificando o caminho", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosComFalhaNaRemocao();
    const provedorKek = kekDeTeste();

    await assert.rejects(
      substituirCertificado(ctx.db, armazenamento, provedorKek, {
        estabelecimentoId: "00000000-0000-0000-0000-000000000000",
        ambiente: "homologacao",
        cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
        pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
        senha: SENHA_PFX_FICTICIO,
      }),
      (erro: unknown) => {
        assert.ok(erro instanceof OrfaoDeArmazenamentoError);
        assert.match((erro as OrfaoDeArmazenamentoError).caminho, /^certificados\//);
        return true;
      },
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("homologacao e producao mantem certificados ativos independentes para o mesmo estabelecimento", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();

    const homolog = await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });
    const producao = await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "producao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });

    assert.notEqual(homolog.id, producao.id);
    assert.equal((await consultarCertificadoAtivo(ctx.db, ctx.seed.estabelecimentoId, "homologacao"))?.id, homolog.id);
    assert.equal((await consultarCertificadoAtivo(ctx.db, ctx.seed.estabelecimentoId, "producao"))?.id, producao.id);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("isolamento multiempresa: certificado de um estabelecimento nao aparece para outro", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const outro = await semearSegundoEstabelecimento(ctx.db);
    const armazenamento = new ArmazenamentoCertificadosMemoria();
    const provedorKek = kekDeTeste();

    await substituirCertificado(ctx.db, armazenamento, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });

    const ativoDoOutro = await consultarCertificadoAtivo(ctx.db, outro.estabelecimentoId, "homologacao");
    assert.equal(ativoDoOutro, null);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("falha de download na RECUPERACAO (obterCertificadoAtivoDecifrado) propaga o erro sem tocar o certificado ativo", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const provedorKek = kekDeTeste();
    const armazenamentoComArquivo = new ArmazenamentoCertificadosMemoria();
    const cadastrado = await substituirCertificado(ctx.db, armazenamentoComArquivo, provedorKek, {
      estabelecimentoId: ctx.seed.estabelecimentoId,
      ambiente: "homologacao",
      cnpjEstabelecimento: ctx.seed.cnpjEstabelecimento,
      pfx: gerarPfxFicticio({ cnpj: ctx.seed.cnpjEstabelecimento }),
      senha: SENHA_PFX_FICTICIO,
    });

    // obterCertificadoAtivoDecifrado e somente leitura (nenhum UPDATE/INSERT no caminho) -
    // uma falha no download do Storage deve apenas propagar o erro, nunca alterar a linha
    // 'ativo' ja persistida.
    await assert.rejects(
      obterCertificadoAtivoDecifrado(
        ctx.db,
        new ArmazenamentoCertificadosComFalhaNaLeitura(),
        provedorKek,
        ctx.seed.estabelecimentoId,
        "homologacao",
      ),
    );

    const aindaAtivo = await consultarCertificadoAtivo(ctx.db, ctx.seed.estabelecimentoId, "homologacao");
    assert.equal(aindaAtivo?.id, cadastrado.id);
    assert.equal(aindaAtivo?.situacao, "ativo");

    // E a recuperacao continua funcionando normalmente depois, com um Storage que de fato
    // tem o arquivo: a falha de download anterior (outra instancia de armazenamento) nao
    // deixou nenhum estado inconsistente nos metadados persistidos.
    const recuperado = await obterCertificadoAtivoDecifrado(
      ctx.db,
      armazenamentoComArquivo,
      provedorKek,
      ctx.seed.estabelecimentoId,
      "homologacao",
    );
    assert.equal(recuperado?.senha, SENHA_PFX_FICTICIO);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
