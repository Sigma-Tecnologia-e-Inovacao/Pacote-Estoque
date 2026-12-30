Campo de busca com lista de opcoes para escolher UM item entre muitos (listas longas ou vindas de busca). Com poucas opcoes fixas use `Select`. O componente e controlado e nao faz rede nem filtra: voce escuta `onQueryChange` (aplique debounce), busca, e passa o resultado em `options`.

Teclado: setas navegam (pulam opcoes `disabled`), Enter seleciona a opcao destacada (com texto digitado a primeira vem destacada; com o campo vazio nada vem destacado ate o usuario usar as setas, e o Enter segue o fluxo normal, ex.: enviar o formulario), Esc fecha e restaura o texto, Tab sai. Apagar o texto chama `onChange(null, null)`. Como `options` muda a cada busca, o rotulo da opcao escolhida e guardado internamente enquanto `value` nao mudar.

```jsx
<Combobox
  label="Item"
  placeholder="Digite codigo, NP ou descricao"
  value={itemId}
  onChange={(v) => setItemId(v)}
  onQueryChange={setBusca}          // debounce e fetch ficam com voce (2o argumento: 'input' ao digitar, 'close' ao fechar a lista)
  loading={isFetching}
  emptyText="Nenhum item encontrado"
  error={erro}
  options={resultados.map(i => ({
    value: i.id,
    label: `${i.codigo} - ${i.descricao}`,
    description: <>Saldo: {i.saldo} un <Badge>{i.status}</Badge></>,
    disabled: i.status === 'BAIXADO',
  }))}
/>
```

A lista fica **sempre visivel na tela**: usa posicao fixa pela mesma regra do `AnchoredPopover` (abre embaixo, vira para cima se nao couber, limita a altura e rola por dentro, acompanha rolagem e redimensionamento). Funciona por teclado: setas, Home/End, Enter, Esc, Tab.

Para "criar o que nao existe": o `Combobox` nao cria nada, mas quem usa pode acrescentar uma opcao como `Criar "texto"` a `options` quando nao ha igual, e tratar a escolha dela (ex.: confirmar e cadastrar).
