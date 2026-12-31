import { MapPin } from "lucide-react";
import { obterParametrosEstaduais } from "@/lib/configuracaoFiscal/parametrosEstaduais";
import { nomeDaUf } from "@/lib/cadastros/ufs";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";

/**
 * Secao preparatoria para configuracoes tecnicas por UF (Etapa 3). Nao
 * inventa nenhum parametro: mostra apenas que o assunto existe e esta
 * pendente, para quando houver definicao tecnica real (muito provavelmente
 * no backend, nao aqui).
 */
export function ParametrosEstaduaisPanel({ uf }: { uf: string }) {
  const parametros = obterParametrosEstaduais(uf);

  return (
    <Panel titulo="Parâmetros estaduais">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-neutral-100">
          <MapPin className="size-4.5 text-neutral-500" strokeWidth={1.75} />
        </div>
        <div>
          <p className="text-sm font-medium text-neutral-900">
            {parametros.uf} — {nomeDaUf(parametros.uf)}
          </p>
          <p className="mt-1 text-sm text-neutral-600">{parametros.observacao}</p>
          <div className="mt-2">
            <StatusPill label="Pendente de configuração" tom="neutro" />
          </div>
        </div>
      </div>
    </Panel>
  );
}
