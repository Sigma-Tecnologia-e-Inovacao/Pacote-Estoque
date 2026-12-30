# Pacote Estoque

Módulo de estoque extraído do app do laboratório (`main`, commit `4101125`), sem o catálogo, as TVs e o modelo 3D.
O guia completo está em `Pacote-Estoque.pdf`.

## Antes de começar

Crie o banco com os scripts da pasta `banco/` (ver `banco/README.md`). Sem as tabelas, o app abre, mas o login não funciona.
O banco deve ser **novo**, separado do laboratório. Peça a revisão do DBA antes de usar em produção.

## Rodar o pacote sozinho

Exige Node 22.9 ou mais novo.

```bash
npm ci
cp .env.example .env        # preencher com os dados do banco novo
npm run banco:verificar     # só leitura: lista o que falta no banco
npm run admin:criar         # pede nome, e-mail e senha do primeiro administrador
npm run dev
```

Abrir `http://localhost:3000/estoque`. O endereço `/` não tem página.

## Levar para o outro app

1. Copiar `app/(estoque)`, `app/v1`, `app/api/saude`, `estoque-web`, `lib/server`, `design-system`, `public/estoque`, `scripts` e `instrumentation.ts`.
2. Juntar as bibliotecas e os comandos do `package.json`, sem substituir o do outro app.
3. Juntar as opções do `next.config.ts`.
4. Se existir um `app/layout.tsx`, mover as telas do outro app para um grupo, como `app/(principal)/`: o estoque tem layout raiz próprio.
5. Conferir se o outro app já usa `/v1`, `/estoque`, `lib/server` ou `instrumentation.ts`.

O estoque traz o login dele. Para unificar com o do outro app, ver "Login" no guia.
