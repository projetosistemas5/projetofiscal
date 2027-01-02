"use client";

/**
 * Fase "configuracao" - combina as Telas 3/4/5/6 do roteiro original em uma única tela com
 * seções independentes (ver useFluxoPortal.ts para a justificativa completa da escolha de UX).
 */
import { ProgressoEtapas } from "../ui/ProgressoEtapas";
import { Badge } from "../ui/Badge";
import { SecaoCertificado } from "./SecaoCertificado";
import { SecaoCsc } from "./SecaoCsc";
import { SecaoConclusao } from "./SecaoConclusao";
import { concluirConfiguracao } from "../../lib/apiClient";
import type { ConfiguracaoPortalResposta } from "../../lib/types";

interface PainelConfiguracaoProps {
  config: ConfiguracaoPortalResposta;
  onAtualizarConfiguracao: () => Promise<ConfiguracaoPortalResposta>;
  onConcluido: (config: ConfiguracaoPortalResposta) => void;
  onIndisponivel: (erro: unknown) => boolean;
}

export function PainelConfiguracao({ config, onAtualizarConfiguracao, onConcluido, onIndisponivel }: PainelConfiguracaoProps) {
  async function concluir() {
    const resultado = await concluirConfiguracao();
    onConcluido(resultado);
  }

  return (
    <div>
      <ProgressoEtapas etapaAtual={2} />
      <div className="mb-6 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-neutral-900">{config.configuracaoFiscal.uf} · IE {config.configuracaoFiscal.inscricaoEstadual}</p>
          <p className="text-xs text-neutral-500">Série fiscal {config.configuracaoFiscal.seriePadrao}</p>
        </div>
        <Badge tom="neutro">Ambiente: {config.ambiente === "producao" ? "Produção" : "Homologação"}</Badge>
      </div>

      <div className="space-y-4">
        <SecaoCertificado certificado={config.certificado} onAtualizado={onAtualizarConfiguracao} onIndisponivel={onIndisponivel} />
        <SecaoCsc cscAtivos={config.cscAtivos} onAtualizado={onAtualizarConfiguracao} onIndisponivel={onIndisponivel} />
        <SecaoConclusao
          prontoParaEmissao={config.prontoParaEmissao}
          pendencias={config.pendencias}
          onConcluir={concluir}
          onIndisponivel={onIndisponivel}
        />
      </div>
    </div>
  );
}
