Painel flutuante preso a um elemento (linha de tabela, botao), sempre dentro da tela. Use para um mini formulario ou
detalhes junto ao item clicado. Nao e modal. Para menu de acoes simples por linha use `ActionMenu`.

```jsx
const [open, setOpen] = React.useState(null) // { row, el, x }

<DataTable
  columns={cols} rows={rows} rowKey="id"
  onRowClick={(row, e) => setOpen({ row, el: e.currentTarget, x: e.clientX })}
/>
<AnchoredPopover
  open={!!open} anchor={open?.el ?? null} anchorX={open?.x}
  onClose={() => setOpen(null)} ariaLabel={`Acoes de ${open?.row.codigo}`}
>
  ...conteudo do formulario...
</AnchoredPopover>
```

Comportamento: abre embaixo e vira para cima se nao couber; desloca para dentro perto das bordas; se o conteudo for
mais alto que a tela, rola por dentro. Fecha com Esc e com clique fora (clicar no ancorador nao fecha: quem usa
decide se alterna). O foco vai para o primeiro controle ao abrir e volta ao ancorador ao fechar. O pai controla `open`.

`computePopoverPosition` e a regra de posicionamento, exportada para teste.
