Contador sobreposto (sino de notificacoes, item de menu). Fundo primary-600, anel branco de 2px.

```jsx
<span style={{position:'relative'}}>
  <Icon name="bell" />
  <CountBadge count={7} style={{position:'absolute',top:-4,right:-4}} />
</span>
```

A contagem e `aria-hidden`; coloque o numero no `aria-label` do elemento pai.
