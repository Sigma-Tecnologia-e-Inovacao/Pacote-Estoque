Container padrao de conteudo — branco, borda `--color-border`, raio 16px, `--shadow-sm`. Nunca use sombra pesada nem borda colorida na lateral.

```jsx
<Card padding="md">…</Card>
<Card padding="none">
  <div style={{padding:'16px 20px',borderBottom:'1px solid var(--color-border)'}}>Header</div>
  <ol>…</ol>
</Card>
```
