Botao de acao do BR Inova — use `primary` para a acao principal da tela (no maximo uma por bloco), `secondary` para acoes de apoio e `ghost` dentro de headers/toolbars.

```jsx
<Button variant="primary" size="sm" onClick={save}>Capturar snapshot</Button>
<Button variant="secondary" size="sm">Atualizar</Button>
<Button variant="ghost" size="sm">Limpar filtros</Button>
```

Variantes: `primary` (fundo #B5141B, texto branco), `secondary` (branco + borda), `ghost`, `danger`. Tamanhos `sm | md | lg`. `loading` insere spinner e desabilita. Icones entram como filhos antes do texto (24x24 outline, w-16px).
