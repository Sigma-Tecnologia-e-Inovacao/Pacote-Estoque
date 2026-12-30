Indicador de carregamento. Centralize num bloco com `aria-live="polite"` enquanto a secao carrega.

```jsx
<div style={{display:'flex',justifyContent:'center',padding:'48px 0'}} aria-live="polite">
  <Spinner size="lg" label="Carregando indicadores..." />
</div>
```
