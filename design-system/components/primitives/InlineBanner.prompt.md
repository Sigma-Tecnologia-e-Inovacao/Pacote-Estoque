Aviso inline de resultado de acao (snapshot capturado, sync com erro, sessao expirada). Nao use toast flutuante — o produto nao tem um.

```jsx
<InlineBanner tone="success" onDismiss={close}>Snapshot capturado às 14:02 · 22 registros gravados.</InlineBanner>
<InlineBanner tone="warning" action={<Button variant="ghost" size="sm">Forçar</Button>}>Intervalo mínimo de 6h não cumprido.</InlineBanner>
```

`danger` vira `role="alert"`; os demais `role="status"`.
