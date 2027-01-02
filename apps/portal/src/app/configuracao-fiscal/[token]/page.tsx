import { FluxoConfiguracao } from "../../../components/fluxo/FluxoConfiguracao";

export default async function PaginaConfiguracaoFiscal({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FluxoConfiguracao token={token} />;
}
