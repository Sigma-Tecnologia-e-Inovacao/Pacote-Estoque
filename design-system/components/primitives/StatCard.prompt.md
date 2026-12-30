Cartao de indicador do Dashboard. O valor e o unico numero grande do card; o rotulo vai embaixo, em 14px.

```jsx
<StatCard icon={<Icon name="check-circle" size={24} />} tone="success"
  label="Atualizados nos últimos 14 dias" value="86,4%" subLabel="19 / 22 projetos"
  ariaLabel="86,4% dos projetos atualizados nos últimos 14 dias" />
```

Regra de tom no produto: >= 80% success, >= 50% warning, senao danger.
