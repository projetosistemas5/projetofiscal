/**
 * Conversao binario <-> base64 no navegador (sem Buffer, que nao existe no runtime do
 * navegador). `String.fromCharCode(...array)` estoura a pilha para arrays grandes (limite de
 * argumentos de uma chamada de funcao, ~65536 em navegadores comuns) - por isso em blocos.
 */
const TAMANHO_BLOCO = 32 * 1024;

export function arrayBufferParaBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binario = "";
  for (let i = 0; i < bytes.length; i += TAMANHO_BLOCO) {
    const bloco = bytes.subarray(i, i + TAMANHO_BLOCO);
    binario += String.fromCharCode(...bloco);
  }
  return btoa(binario);
}

/**
 * Le um arquivo como base64 via FileReader, nao `File.arrayBuffer()` - este ultimo nao e
 * implementado pelo jsdom (usado nos testes), e FileReader e suportado tanto em navegadores
 * reais quanto no jsdom.
 */
export function arquivoParaBase64(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(arrayBufferParaBase64(leitor.result as ArrayBuffer));
    leitor.onerror = () => reject(leitor.error ?? new Error("Falha ao ler o arquivo."));
    leitor.readAsArrayBuffer(arquivo);
  });
}
