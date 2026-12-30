# Certificado de teste (ficticio)

Este diretorio contem um certificado **autoassinado e ficticio**, gerado localmente com `openssl` nesta rodada (Etapa E), usado apenas para validar tecnicamente o fluxo de assinatura digital XML-DSig (Etapa 4 do `PLANO_DE_EXECUCAO.md`).

**Nao e um certificado ICP-Brasil real. Nao pertence a nenhum cliente. Nunca deve ser usado para transmitir qualquer documento a SEFAZ.**

Arquivos (gerados, nao versionados - ver `.gitignore`):
- `chave-teste.key` / `certificado-teste.crt`: par chave/certificado gerado por `openssl req -x509`.
- `certificado-teste.pfx`: mesmo par empacotado em PKCS#12, senha `teste1234`, para simular o formato de entrega de um certificado A1 real e exercitar a extracao via `node-forge`.

Para reproduzir:
```
openssl req -x509 -newkey rsa:2048 -keyout chave-teste.key -out certificado-teste.crt -days 365 -nodes -subj "/C=BR/ST=MG/O=EMPRESA FICTICIA DE TESTES LTDA/CN=11111111000191"
openssl pkcs12 -export -out certificado-teste.pfx -inkey chave-teste.key -in certificado-teste.crt -passout pass:teste1234
```
