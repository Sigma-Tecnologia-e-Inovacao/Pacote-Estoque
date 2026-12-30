Switch booleano ("Mostrar inativos", "Somente em alerta"). Area clicavel de 44px inclui trilho + texto. E `type="button"`: dentro de um `<form>`, alternar nao envia o formulario.

```jsx
<Toggle checked={onlyAlert} onChange={setOnlyAlert} label="Somente em alerta"
  description="Projetos com mais de 14 dias sem update." />
```
