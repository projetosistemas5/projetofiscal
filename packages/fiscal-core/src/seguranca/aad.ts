/**
 * Construcao canonica de AAD (Additional Authenticated Data) para vincular um texto
 * cifrado ao contexto a que ele pertence (ex.: registro, estabelecimento, ambiente, tipo
 * de conteudo) - ver aesGcm.ts. Usa JSON.stringify de um objeto com ordem de chaves fixa
 * (decidida por quem chama, nunca ordenada automaticamente) para serializar os campos sem
 * ambiguidade: ao contrario de concatenar strings com um separador manual, JSON escapa
 * corretamente qualquer valor que contenha o proprio separador.
 */
export function construirAad(campos: Record<string, string>): Buffer {
  return Buffer.from(JSON.stringify(campos), "utf8");
}
