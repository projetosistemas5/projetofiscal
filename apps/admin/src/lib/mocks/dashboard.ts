import type { DashboardResumo } from "@/lib/types";

/**
 * Dados FICTICIOS de demonstracao (Etapa 1 do painel administrativo).
 *
 * Nenhum valor aqui vem de uma chamada real a API/Supabase/SEFAZ - a
 * estrutura (DashboardResumo, em src/lib/types.ts) e que foi pensada para
 * ser preenchida, no futuro, por uma chamada real ao backend fiscal
 * (apps/fiscal-api), sem precisar mudar os componentes que consomem este
 * modulo.
 *
 * Datas sao strings fixas (nunca `new Date()`/`Math.random()`) de proposito:
 * mantem a renderizacao determinista entre servidor e cliente (evita
 * divergencia de hidratacao do Next.js) e deixa claro, so pelo conteudo, que
 * estes dados nao mudam sozinhos - sao uma amostra estatica de demonstracao.
 */
export const dashboardMock: DashboardResumo = {
  totalEmpresas: 3,
  totalEstabelecimentos: 5,
  documentosNoMes: 1284,
  autorizados: 1198,
  rejeitados: 54,
  pendentes: 32,
  taxaSucesso: 93.3,

  serieEmissoes: [
    { data: "01/12", autorizados: 68, rejeitados: 3, erros: 1 },
    { data: "02/12", autorizados: 74, rejeitados: 2, erros: 0 },
    { data: "03/12", autorizados: 81, rejeitados: 4, erros: 2 },
    { data: "04/12", autorizados: 77, rejeitados: 1, erros: 1 },
    { data: "05/12", autorizados: 92, rejeitados: 5, erros: 0 },
    { data: "06/12", autorizados: 58, rejeitados: 2, erros: 1 },
    { data: "07/12", autorizados: 49, rejeitados: 1, erros: 0 },
    { data: "08/12", autorizados: 88, rejeitados: 3, erros: 2 },
    { data: "09/12", autorizados: 95, rejeitados: 6, erros: 1 },
    { data: "10/12", autorizados: 101, rejeitados: 4, erros: 0 },
    { data: "11/12", autorizados: 87, rejeitados: 2, erros: 1 },
    { data: "12/12", autorizados: 93, rejeitados: 3, erros: 0 },
    { data: "13/12", autorizados: 79, rejeitados: 5, erros: 2 },
    { data: "14/12", autorizados: 86, rejeitados: 3, erros: 1 },
  ],

  distribuicaoStatus: [
    { status: "autorizado", total: 1198 },
    { status: "rejeitado", total: 54 },
    { status: "pendente_retorno", total: 21 },
    { status: "erro_comunicacao", total: 9 },
    { status: "cancelado", total: 17 },
    { status: "situacao_desconhecida", total: 2 },
  ],

  ultimasEmissoes: [
    {
      id: "e-1001",
      chaveAcesso: "35241200000000000000650010000001234123456789",
      estabelecimento: "Matriz - Belo Horizonte/MG",
      status: "autorizado",
      valor: 284.9,
      emitidoEm: "14/12 18:42",
    },
    {
      id: "e-1002",
      chaveAcesso: "35241200000000000000650010000001233987654321",
      estabelecimento: "Filial - Contagem/MG",
      status: "autorizado",
      valor: 59.0,
      emitidoEm: "14/12 18:35",
    },
    {
      id: "e-1003",
      chaveAcesso: "35241200000000000000650010000001232456789123",
      estabelecimento: "Matriz - Belo Horizonte/MG",
      status: "pendente_retorno",
      valor: 132.5,
      emitidoEm: "14/12 18:21",
    },
    {
      id: "e-1004",
      chaveAcesso: "35241200000000000000650010000001231321654987",
      estabelecimento: "Filial - Betim/MG",
      status: "rejeitado",
      valor: 410.0,
      emitidoEm: "14/12 18:09",
    },
    {
      id: "e-1005",
      chaveAcesso: "35241200000000000000650010000001230789123456",
      estabelecimento: "Matriz - Belo Horizonte/MG",
      status: "autorizado",
      valor: 76.3,
      emitidoEm: "14/12 17:58",
    },
  ],

  rejeicoesRecentes: [
    {
      id: "r-501",
      chaveAcesso: "35241200000000000000650010000001231321654987",
      estabelecimento: "Filial - Betim/MG",
      codigo: "781",
      motivo: "Emissor não habilitado",
      ocorridoEm: "14/12 18:09",
    },
    {
      id: "r-502",
      chaveAcesso: "35241200000000000000650010000001228741852963",
      estabelecimento: "Matriz - Belo Horizonte/MG",
      codigo: "781",
      motivo: "Emissor não habilitado",
      ocorridoEm: "14/12 15:47",
    },
    {
      id: "r-503",
      chaveAcesso: "35241200000000000000650010000001227369258147",
      estabelecimento: "Filial - Contagem/MG",
      codigo: "9999",
      motivo: "Rejeição de demonstração (código fictício)",
      ocorridoEm: "13/12 21:12",
    },
  ],

  indicadoresSaude: [
    {
      label: "Backend fiscal (fiscal-api)",
      estado: "operacional",
      detalhe: "Ambiente de homologação — última verificação há 2 min",
    },
    {
      label: "Banco de dados",
      estado: "operacional",
      detalhe: "Conexões estáveis — sem erros nas últimas 24h",
    },
    {
      label: "Fila de reprocessamento",
      estado: "atencao",
      detalhe: "4 itens pendentes de nova tentativa",
    },
    {
      label: "Certificado digital (demonstração)",
      estado: "operacional",
      detalhe: "Válido até 30/06/2026 (dado fictício)",
    },
  ],
};
