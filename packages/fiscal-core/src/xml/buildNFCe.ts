/**
 * Geracao de XML ficticio de NFC-e (modelo 65), Etapa 3 do PLANO_DE_EXECUCAO.md.
 *
 * Estrutura dos grupos (ide/emit/det/total/transp/pag) levantada por leitura direta
 * do schema oficial baixado nesta rodada (pacote 010i v1.03, arquivo NFe/leiauteNFe_v4.00.xsd).
 * Dados de entrada sao SEMPRE ficticios (ver @motor-fiscal/shared). Nenhuma assinatura,
 * nenhuma transmissao, nenhum certificado real neste modulo.
 */
import { create } from "xmlbuilder2";
import type { NFCeFicticia } from "@motor-fiscal/shared";
import { gerarCNFAleatorio, montarChaveAcesso } from "./chaveAcesso.js";

const CUF_MG = "31";
const CMUN_FG_PADRAO = "3106200"; // Belo Horizonte/MG - so para o exemplo ficticio

export interface ResultadoBuildNFCe {
  xml: string;
  chaveAcesso: string;
}

export function buildNFCeXml(dados: NFCeFicticia): ResultadoBuildNFCe {
  const agora = new Date();
  const aamm =
    String(agora.getFullYear()).slice(2) + String(agora.getMonth() + 1).padStart(2, "0");
  const cNF = gerarCNFAleatorio();
  const tpEmis = "1"; // emissao normal (online) - fluxo de contingencia (tpEmis=9) e' etapa 9, fora desta rodada

  const chaveAcesso = montarChaveAcesso({
    cUF: CUF_MG,
    aamm,
    cnpj: dados.emitente.cnpj,
    modelo: "65",
    serie: String(dados.serie),
    numero: String(dados.numero),
    tpEmis,
    cNF,
  });

  // dhEmi/dhSaiEnt no formato TDateTimeUTC (AAAA-MM-DDTHH:MM:SS-03:00)
  const dhEmi = formatarDataHoraUTC(agora);

  let vProdTotal = 0;
  let vIcmsTotal = 0;
  let vBcTotal = 0;

  const detsXml = dados.itens.map((item, idx) => {
    const vICMS = round2((item.vProd * item.pIcms) / 100);
    vProdTotal += item.vProd;
    vIcmsTotal += vICMS;
    vBcTotal += item.vProd;

    return {
      "@nItem": String(idx + 1),
      prod: {
        cProd: item.cProd,
        cEAN: "SEM GTIN",
        xProd: item.xProd,
        NCM: item.NCM,
        CFOP: item.CFOP,
        uCom: item.uCom,
        qCom: item.qCom.toFixed(4),
        vUnCom: item.vUnCom.toFixed(10),
        vProd: item.vProd.toFixed(2),
        cEANTrib: "SEM GTIN",
        uTrib: item.uCom,
        qTrib: item.qCom.toFixed(4),
        vUnTrib: item.vUnCom.toFixed(10),
        indTot: "1",
      },
      imposto: {
        ICMS: {
          ICMS00: {
            orig: item.origem,
            CST: item.cst,
            modBC: "3",
            vBC: item.vProd.toFixed(2),
            pICMS: item.pIcms.toFixed(4),
            vICMS: vICMS.toFixed(2),
          },
        },
        PIS: {
          PISNT: {
            CST: "07", // operacao isenta/nao tributada - simplificacao ficticia para teste local
          },
        },
        COFINS: {
          COFINSNT: {
            CST: "07",
          },
        },
      },
    };
  });

  const vNF = round2(vProdTotal);

  const infNFeObj = {
    "@versao": "4.00",
    "@Id": `NFe${chaveAcesso}`,
    ide: {
      cUF: CUF_MG,
      cNF,
      natOp: "VENDA DE MERCADORIA",
      mod: "65",
      serie: String(dados.serie),
      nNF: String(dados.numero),
      dhEmi,
      tpNF: "1", // saida
      idDest: "1", // operacao interna
      cMunFG: CMUN_FG_PADRAO,
      tpImp: "4", // DANFE NFC-e
      tpEmis,
      cDV: chaveAcesso.slice(-1),
      tpAmb: "2", // homologacao - NUNCA 1 (producao) nesta fase
      finNFe: "1", // normal
      indFinal: "1", // consumidor final
      indPres: "1", // operacao presencial
      procEmi: "0",
      verProc: "motorfiscal-0.0.0", // maxLength=20 no schema oficial (NFe/leiauteNFe_v4.00.xsd)
    },
    emit: {
      CNPJ: dados.emitente.cnpj,
      xNome: dados.emitente.xNome,
      enderEmit: {
        xLgr: dados.emitente.endereco.xLgr,
        nro: dados.emitente.endereco.nro,
        xBairro: dados.emitente.endereco.xBairro,
        cMun: dados.emitente.endereco.cMun,
        xMun: dados.emitente.endereco.xMun,
        UF: dados.emitente.endereco.uf,
        CEP: dados.emitente.endereco.cep,
        cPais: "1058",
        xPais: "BRASIL",
      },
      IE: dados.emitente.ie,
      CRT: dados.emitente.crt,
    },
    det: detsXml,
    total: {
      ICMSTot: {
        vBC: vBcTotal.toFixed(2),
        vICMS: vIcmsTotal.toFixed(2),
        vICMSDeson: "0.00",
        vFCP: "0.00",
        vBCST: "0.00",
        vST: "0.00",
        vFCPST: "0.00",
        vFCPSTRet: "0.00",
        vProd: vProdTotal.toFixed(2),
        vFrete: "0.00",
        vSeg: "0.00",
        vDesc: "0.00",
        vII: "0.00",
        vIPI: "0.00",
        vIPIDevol: "0.00",
        vPIS: "0.00",
        vCOFINS: "0.00",
        vOutro: "0.00",
        vNF: vNF.toFixed(2),
      },
    },
    transp: {
      modFrete: "9", // sem transporte - padrao para venda de balcao via NFC-e
    },
    pag: {
      detPag: {
        indPag: "0", // pagamento a vista
        tPag: "01", // dinheiro
        vPag: vNF.toFixed(2),
      },
    },
  };

  const doc = create({ version: "1.0", encoding: "UTF-8" }).ele(
    "NFe",
    { xmlns: "http://www.portalfiscal.inf.br/nfe" },
  );
  buildElement(doc, "infNFe", infNFeObj);

  const xml = doc.end({ prettyPrint: false });

  return { xml, chaveAcesso };
}

/** Helper recursivo minimo para montar elementos a partir de objetos simples (sem lib de mapeamento extra). */
function buildElement(parent: any, nome: string, valor: any): void {
  if (Array.isArray(valor)) {
    for (const item of valor) {
      buildElement(parent, nome, item);
    }
    return;
  }
  const node = parent.ele(nome);
  if (typeof valor === "object" && valor !== null) {
    for (const [chave, sub] of Object.entries(valor)) {
      if (chave.startsWith("@")) {
        node.att(chave.slice(1), String(sub));
      } else {
        buildElement(node, chave, sub);
      }
    }
  } else {
    node.txt(String(valor));
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatarDataHoraUTC(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  // Horario de Brasilia fixo (-03:00) - simplificacao para dados ficticios de teste local.
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}-03:00`
  );
}
