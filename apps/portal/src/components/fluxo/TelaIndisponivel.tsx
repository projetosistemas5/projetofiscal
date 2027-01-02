/** Estado global para sessão expirada/inválida/revogada - nunca diferencia o motivo exato, igual ao backend (401/404 idênticos). */
import { Card } from "../ui/Card";
import { Alert } from "../ui/Alert";

export function TelaIndisponivel({ mensagem }: { mensagem: string }) {
  return (
    <Card titulo="Link indisponível">
      <Alert tipo="erro">{mensagem}</Alert>
      <p className="mt-4 text-sm text-neutral-600">
        Solicite um novo link de configuração fiscal à sua empresa para continuar.
      </p>
    </Card>
  );
}
