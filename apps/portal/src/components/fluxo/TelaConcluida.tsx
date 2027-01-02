/** Tela final (pós-conclusão). A liberação para produção continua sendo exclusiva do administrador. */
import { CheckCircle2 } from "lucide-react";
import { ProgressoEtapas } from "../ui/ProgressoEtapas";
import { Card } from "../ui/Card";

export function TelaConcluida() {
  return (
    <div>
      <ProgressoEtapas etapaAtual={3} />
      <Card titulo="Configuração enviada">
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CheckCircle2 className="size-10 text-brand-600" strokeWidth={1.5} />
          <p className="text-sm text-neutral-600">
            A configuração fiscal foi enviada para homologação junto ao Motor Fiscal. A liberação para emissão em produção
            é realizada pela administração da sua empresa.
          </p>
        </div>
      </Card>
    </div>
  );
}
