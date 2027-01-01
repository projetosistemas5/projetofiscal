import type { GrupoEmpresarial, HistoricoControladoraGrupo } from "./types";

/**
 * Dados FICTICIOS de demonstracao. O grupo abaixo reune os dois
 * estabelecimentos de "Fiscal Demo MG" (matriz e filial Contagem, ver
 * src/lib/cadastros/seed.ts) - um exemplo deliberado de grupo que coincide
 * com uma unica Empresa/CNPJ-raiz, so para mostrar que o conceito e
 * independente: o mesmo grupo poderia reunir estabelecimentos de Empresas
 * diferentes.
 */
export const GRUPOS_EMPRESARIAIS_SEED: GrupoEmpresarial[] = [
  {
    id: "grupo-demo-1",
    nome: "Grupo Fiscal Demo MG",
    descricao: "Agrupamento administrativo da matriz (Belo Horizonte) e da filial de Contagem.",
    estabelecimentoControladorId: "estab-demo-1",
    situacao: "ativo",
    criadoEm: "2025-04-18T13:25:00.000Z",
    atualizadoEm: "2025-04-18T13:25:00.000Z",
  },
];

export const HISTORICO_CONTROLADORA_SEED: HistoricoControladoraGrupo[] = [
  {
    id: "historico-controladora-demo-1",
    grupoEmpresarialId: "grupo-demo-1",
    controladoraAnteriorId: null,
    novaControladoraId: "estab-demo-1",
    alteradoEm: "2025-04-18T13:25:00.000Z",
  },
];
