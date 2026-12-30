Abas de primeiro nivel dentro de uma tela (Dashboard: Projetos / Tarefas; Equipe: Equipe / Compliance). Aba ativa: sublinhado `--color-primary` de 2px e texto `--color-primary-600`.

```jsx
<Tabs tabs={[{id:'projetos',label:'Projetos'},{id:'tarefas',label:'Tarefas (Board)'}]}
  renderPanel={id => <div style={{paddingTop:24}}>{id === 'projetos' ? <ProjectsTab/> : <TasksTab/>}</div>} />
```

Os botoes das abas sao `type="button"`: dentro de um `<form>`, trocar de aba nao envia o formulario.

No produto a aba ativa persiste em sessionStorage.
