Campo de texto de uma linha — label sempre visivel acima do campo; placeholder e exemplo, nunca rotulo.

```jsx
<Input label="Buscar" type="search" placeholder="Codigo ou titulo..." value={q} onChange={e => setQ(e.target.value)} />
<Input label="E-mail" type="email" error="E-mail ou senha incorretos." required />
```

Props notaveis: `error` (borda danger + texto vermelho xs), `hint` (texto muted xs), `required` (asterisco vermelho no label).
