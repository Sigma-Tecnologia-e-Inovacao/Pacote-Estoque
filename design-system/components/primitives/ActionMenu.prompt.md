Menu kebab de acoes por linha de tabela (inativar pessoa, criar acesso). Gatilho de 44x44.

```jsx
<ActionMenu ariaLabel="Ações de Ana Souza" items={[
  { label: 'Criar acesso', onSelect: createAccess },
  { label: 'Inativar pessoa', onSelect: deactivate, variant: 'danger' },
]} />
```
