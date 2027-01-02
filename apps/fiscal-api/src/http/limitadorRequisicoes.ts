/**
 * Algoritmo de limitacao por janela fixa, em memoria de processo - extraido de rotasV1.ts
 * (Etapa 6) para ser reaproveitado tambem pelo roteador operacional (Etapa 4.2), sem duplicar
 * o algoritmo em dois lugares. Cada roteador instancia o seu PROPRIO limitador (processos
 * fisicos diferentes - simulacao e operacional nunca compartilham estado, nem precisam).
 *
 * Limitacao conhecida, aceita e ja documentada desde a Etapa 6: em memoria de processo -
 * reinicia ao reiniciar o processo e nao e compartilhada entre multiplas instancias.
 */
export interface Limitador {
  permitir(chave: string, limite: number, janelaMs: number): boolean;
  resetar(): void;
}

export function criarLimitador(): Limitador {
  const janelasPorChave = new Map<string, { contagem: number; inicioJanelaMs: number }>();

  return {
    permitir(chave: string, limite: number, janelaMs: number): boolean {
      const agora = Date.now();
      const janela = janelasPorChave.get(chave);
      if (!janela || agora - janela.inicioJanelaMs >= janelaMs) {
        janelasPorChave.set(chave, { contagem: 1, inicioJanelaMs: agora });
        return true;
      }
      if (janela.contagem >= limite) {
        return false;
      }
      janela.contagem += 1;
      return true;
    },
    resetar(): void {
      janelasPorChave.clear();
    },
  };
}
