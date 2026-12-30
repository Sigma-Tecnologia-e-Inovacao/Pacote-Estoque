Filtro de selecao multipla ancorado — usado para "Estágio específico" na lista de projetos. Substitui listas de checkbox que deslocam o layout.

```jsx
<MultiSelectPopover label="Estágio específico" options={STAGES} selected={codes} onChange={setCodes} searchable />
```

Com selecao ativa o gatilho fica `--color-primary-subtle` com borda vermelha e mostra a contagem numa bolha.

Com `rotuloSelecionarTodas="Exibir todas"` (lista de colunas), quando falta alguma opcao marcada o botao do cabecalho vira "Exibir todas" e volta a marcar todas; com todas marcadas ele e "Limpar".
