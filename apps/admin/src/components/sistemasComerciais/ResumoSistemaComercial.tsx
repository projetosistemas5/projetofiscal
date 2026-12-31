import type { Empresa } from "@/lib/cadastros/types";
import { BadgeSituacao } from "@/components/ui/BadgeSituacao";
import { StatusPill } from "@/components/ui/StatusPill";
import type { CredencialAcesso, SistemaComercial } from "@/lib/sistemasComerciais/types";
import { LABEL_AMBIENTE_PERMITIDO_SISTEMA } from "@/lib/sistemasComerciais/types";
import { calcularSituacaoCredencial } from "@/lib/sistemasComerciais/derivacoes";
import { apresentarSituacaoIntegracao } from "./apresentacao";

interface ResumoSistemaComercialProps {
  sistema: SistemaComercial;
  empresa: Empresa | null;
  quantidadeEstabelecimentosAutorizados: number;
  credenciais: CredencialAcesso[];
}

export function ResumoSistemaComercial({ sistema, empresa, quantidadeEstabelecimentosAutorizados, credenciais }: ResumoSistemaComercialProps) {
  const apresentacaoIntegracao = apresentarSituacaoIntegracao(sistema.situacaoIntegracao);
  const quantidadeCredenciaisAtivas = credenciais.filter((c) => calcularSituacaoCredencial(c) === "ativa").length;

  const itens: { label: string; valor: React.ReactNode }[] = [
    { label: "Situação do sistema", valor: <BadgeSituacao situacao={sistema.situacao} /> },
    { label: "Empresa responsável", valor: empresa ? empresa.razaoSocial : "—" },
    { label: "Estabelecimentos autorizados", valor: String(quantidadeEstabelecimentosAutorizados) },
    { label: "Ambiente permitido", valor: LABEL_AMBIENTE_PERMITIDO_SISTEMA[sistema.ambientePermitido] },
    { label: "Situação da integração", valor: <StatusPill label={apresentacaoIntegracao.label} tom={apresentacaoIntegracao.tom} /> },
    { label: "Credenciais ativas", valor: String(quantidadeCredenciaisAtivas) },
  ];

  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5">
      <h2 className="mb-4 text-sm font-semibold text-neutral-900">Resumo</h2>
      <dl className="grid grid-cols-1 gap-3">
        {itens.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-3">
            <dt className="text-xs text-neutral-500">{item.label}</dt>
            <dd className="text-sm text-neutral-900">{item.valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
