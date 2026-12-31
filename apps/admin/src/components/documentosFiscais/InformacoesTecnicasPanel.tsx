import type { DocumentoFiscal } from "@/lib/documentosFiscais/types";
import { LABEL_CENARIO_SIMULADO, LABEL_ORIGEM_REJEICAO } from "@/lib/documentosFiscais/apresentacao";

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="mt-0.5 font-mono text-sm break-all text-neutral-800">{valor}</p>
    </div>
  );
}

/**
 * Informações técnicas do documento (seção 6). Mostra só o que existe no
 * modelo - nunca certificado, token de CSC ou qualquer segredo (esses
 * pertencem à Configuração Fiscal do estabelecimento, Etapa 3, e nunca são
 * exibidos aqui).
 */
export function InformacoesTecnicasPanel({ documento }: { documento: DocumentoFiscal }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Campo label="Identificador da solicitação" valor={documento.solicitacaoId} />
      <Campo label="Identificador de idempotência" valor={documento.identificadorIdempotencia} />
      <Campo label="Tentativas de transmissão" valor={String(documento.tentativasTransmissao)} />
      <Campo label="Protocolo" valor={documento.protocolo ?? "—"} />
      {documento.codigoRejeicao && <Campo label="Código de rejeição" valor={documento.codigoRejeicao} />}
      {documento.origemRejeicao && <Campo label="Origem da rejeição" valor={LABEL_ORIGEM_REJEICAO[documento.origemRejeicao]} />}
      {documento.cenarioSimulado && (
        <Campo label="Cenário simulado (motor fiscal)" valor={LABEL_CENARIO_SIMULADO[documento.cenarioSimulado]} />
      )}
      {documento.motivoErroComunicacao && <Campo label="Mensagem de retorno" valor={documento.motivoErroComunicacao} />}
    </div>
  );
}
