Dropdown nativo para listas longas (ordenacao, prioridade). Com ate 5 opcoes use `Segmented`.

```jsx
<Select label="Ordenar por" value={sort} onChange={e => setSort(e.target.value)}
  options={[{value:'-lastUpdateAt',label:'Mais recentes'},{value:'code',label:'Codigo A-Z'}]} />
```

Props notaveis: `placeholder` (opcao vazia, ex.: "Todas"), `error` (borda danger + texto vermelho xs), `required` (asterisco vermelho no label, como no `Input`).
