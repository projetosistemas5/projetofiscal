import { describe, expect, it } from "vitest";
import { arrayBufferParaBase64, arquivoParaBase64 } from "../lib/base64";

function paraArrayBuffer(bytes: number[]): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

describe("arrayBufferParaBase64", () => {
  it("codifica um buffer pequeno corretamente", () => {
    const buffer = paraArrayBuffer([72, 101, 108, 108, 111]); // "Hello"
    expect(arrayBufferParaBase64(buffer)).toBe(btoa("Hello"));
  });

  it("codifica um buffer vazio", () => {
    expect(arrayBufferParaBase64(paraArrayBuffer([]))).toBe("");
  });

  it("codifica um buffer maior que o tamanho do bloco sem estourar a pilha", () => {
    const bytes = Array.from({ length: 100_000 }, (_, i) => i % 256);
    // String.fromCharCode(...bytes) direto estouraria a pilha para 100_000 argumentos - por
    // isso o binario esperado tambem e montado byte a byte, nao via spread.
    let binarioEsperado = "";
    for (const byte of bytes) binarioEsperado += String.fromCharCode(byte);
    expect(arrayBufferParaBase64(paraArrayBuffer(bytes))).toBe(btoa(binarioEsperado));
  });
});

describe("arquivoParaBase64", () => {
  it("le um File via FileReader e produz o mesmo resultado que a codificação direta do buffer", async () => {
    const arquivo = new File([new Uint8Array([72, 101, 108, 108, 111])], "teste.pfx");
    await expect(arquivoParaBase64(arquivo)).resolves.toBe(btoa("Hello"));
  });
});
