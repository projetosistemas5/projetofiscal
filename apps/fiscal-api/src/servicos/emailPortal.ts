/**
 * Abstracao de envio de e-mail do portal de configuracao fiscal (Etapa 4.3.1) - injetavel,
 * sem nenhum provedor real integrado nesta etapa (restricao explicita: "nao enviar e-mails
 * reais"). O runtime operacional usa exclusivamente a implementacao simulada abaixo ate que
 * um provedor real seja contratado e autorizado (fora do escopo desta etapa).
 *
 * O codigo OTP nunca deve aparecer em log, arquivo ou resposta HTTP - a implementacao
 * simulada so guarda as mensagens em memoria, nunca em console.log/console.error nem em
 * disco. Em teste, o codigo so e obtido lendo `mensagensEnviadas` do proprio objeto que o
 * teste instanciou e injetou (mecanismo controlado, nunca exposto a um ambiente operacional).
 */
export interface EnviadorDeEmail {
  enviar(destinatario: string, assunto: string, corpo: string): Promise<void>;
}

export interface EmailSimuladoRegistrado {
  destinatario: string;
  assunto: string;
  corpo: string;
  enviadoEm: Date;
}

export interface EnviadorDeEmailSimulado extends EnviadorDeEmail {
  /** Uso EXCLUSIVO de teste/desenvolvimento local - nunca lido por codigo de producao. */
  readonly mensagensEnviadas: EmailSimuladoRegistrado[];
}

export function criarEnviadorDeEmailSimulado(): EnviadorDeEmailSimulado {
  const mensagensEnviadas: EmailSimuladoRegistrado[] = [];
  return {
    mensagensEnviadas,
    async enviar(destinatario, assunto, corpo) {
      mensagensEnviadas.push({ destinatario, assunto, corpo, enviadoEm: new Date() });
    },
  };
}
