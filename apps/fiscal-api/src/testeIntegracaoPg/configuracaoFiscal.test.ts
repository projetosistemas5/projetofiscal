import { test } from "node:test";
import assert from "node:assert/strict";
import { montarContextoCertificadosPgReal, encerrarContextoCertificadosPgReal } from "./apoioCertificadosPg.js";
import {
  consultarConfiguracaoFiscal,
  atualizarConfiguracaoFiscal,
  SerieInexistenteError,
} from "../servicos/configuracaoFiscal.js";

test("consultarConfiguracaoFiscal traz UF/IE/regime/serie com a numeracao atual (0) por ambiente", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const configuracao = await consultarConfiguracaoFiscal(ctx.db, ctx.seed.estabelecimentoId);
    assert.ok(configuracao);
    assert.equal(configuracao!.uf, "SP");
    assert.equal(configuracao!.regimeTributario, 3);
    assert.equal(configuracao!.seriePadrao, 1);
    assert.equal(configuracao!.series.length, 1);
    assert.equal(configuracao!.series[0].serie, 1);
    const numeracaoHomolog = configuracao!.series[0].numeracao.find((n) => n.ambiente === "homologacao");
    assert.equal(numeracaoHomolog?.ultimoNumero, 0);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("atualizarConfiguracaoFiscal atualiza so os campos informados, sem tocar numeracao_controle", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    const antesNumeracao = (
      await ctx.db.query<{ ultimo_numero: string }>(
        `SELECT ultimo_numero FROM numeracao_controle WHERE serie_id = $1 AND ambiente = 'homologacao'`,
        [ctx.seed.serieId],
      )
    ).rows[0].ultimo_numero;

    const atualizada = await atualizarConfiguracaoFiscal(ctx.db, ctx.seed.estabelecimentoId, {
      ambienteAtivo: "producao",
    });

    assert.equal(atualizada.ambienteAtivo, "producao");
    assert.equal(atualizada.versaoQrcode, "2.00"); // nao informado, permanece o anterior

    const depoisNumeracao = (
      await ctx.db.query<{ ultimo_numero: string }>(
        `SELECT ultimo_numero FROM numeracao_controle WHERE serie_id = $1 AND ambiente = 'homologacao'`,
        [ctx.seed.serieId],
      )
    ).rows[0].ultimo_numero;
    assert.equal(depoisNumeracao, antesNumeracao);
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});

test("definir seriePadrao para uma serie inexistente e rejeitado", async () => {
  const ctx = await montarContextoCertificadosPgReal();
  try {
    await assert.rejects(
      atualizarConfiguracaoFiscal(ctx.db, ctx.seed.estabelecimentoId, { seriePadrao: 999 }),
      SerieInexistenteError,
    );
  } finally {
    await encerrarContextoCertificadosPgReal(ctx);
  }
});
