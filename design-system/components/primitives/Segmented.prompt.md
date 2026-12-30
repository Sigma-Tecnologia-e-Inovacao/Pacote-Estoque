Alternador de filtro/visao com poucas opcoes — substitui `<select>` quando ha ate 5 escolhas.

```jsx
<Segmented ariaLabel="Ordenação do ranking" value={order} onChange={setOrder}
  options={[{value:'top',label:'Melhores'},{value:'bottom',label:'Atenção'}]} />
```

Trilho `--color-surface-2` com borda; opcao ativa fica branca com `--shadow-sm`. Os botoes sao `type="button"`: dentro de um `<form>`, trocar a opcao nao envia o formulario. Navegacao por setas ←/→, Home, End.
