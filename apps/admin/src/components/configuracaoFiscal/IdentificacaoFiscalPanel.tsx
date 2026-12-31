import Link from "next/link";
import type { Estabelecimento } from "@/lib/cadastros/types";
import { LABEL_AMBIENTE_FISCAL, LABEL_REGIME_TRIBUTARIO } from "@/lib/cadastros/types";
import type { SituacaoConfiguracaoFiscal } from "@/lib/configuracaoFiscal/types";
import { nomeDaUf } from "@/lib/cadastros/ufs";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { apresentarSituacaoConfiguracaoFiscal } from "./apresentacao";

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="text-sm text-neutral-900">{valor}</p>
    </div>
  );
}

interface IdentificacaoFiscalPanelProps {
  estabelecimento: Estabelecimento;
  situacaoConfiguracaoFiscal: SituacaoConfiguracaoFiscal;
}

/**
 * Exibe (sem duplicar) os campos fiscais que ja pertencem ao Estabelecimento
 * desde a Etapa 2 - modelo, UF de emissao, IE, regime tributario e ambiente.
 * A edicao continua acontecendo so no formulario de estabelecimento, para
 * nao ter dois lugares editando o mesmo dado (ver nota de arquitetura no
 * relatorio desta etapa).
 */
export function IdentificacaoFiscalPanel({ estabelecimento, situacaoConfiguracaoFiscal }: IdentificacaoFiscalPanelProps) {
  const apresentacao = apresentarSituacaoConfiguracaoFiscal(situacaoConfiguracaoFiscal);

  return (
    <Panel
      titulo="Identificação fiscal"
      acao={
        <Link href={`/estabelecimentos/${estabelecimento.id}/editar`} className="text-xs font-medium text-brand-700 hover:underline">
          Editar no cadastro do estabelecimento
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Campo label="Modelo de documento fiscal" valor="NFC-e (modelo 65)" />
        <Campo label="UF de emissão" valor={`${estabelecimento.ufEmissao} — ${nomeDaUf(estabelecimento.ufEmissao)}`} />
        <Campo label="Inscrição estadual" valor={estabelecimento.inscricaoEstadual} />
        <Campo label="Regime tributário" valor={LABEL_REGIME_TRIBUTARIO[estabelecimento.regimeTributario]} />
        <Campo label="Ambiente de emissão" valor={LABEL_AMBIENTE_FISCAL[estabelecimento.ambiente]} />
        <div>
          <p className="text-xs text-neutral-500">Situação da configuração fiscal</p>
          <div className="mt-1">
            <StatusPill label={apresentacao.label} tom={apresentacao.tom} />
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs text-neutral-400">
        Modelo, UF, inscrição estadual, regime tributário e ambiente pertencem ao cadastro do estabelecimento (Etapa 2) — exibidos aqui
        só para consulta, sem duplicar o dado.
      </p>
    </Panel>
  );
}
