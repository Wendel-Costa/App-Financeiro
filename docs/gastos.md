# Gastos — C15 a C20

A aba Gastos consulta o total e os registros do ciclo selecionado. A lista é virtualizada e permite navegar entre ciclos anteriores e o atual.

## Cadastro e edição

- Novo gasto e Editar abrem uma rota própria no Stack, sem exibir o histórico nem a barra de abas por trás. A data inicial é hoje e nenhuma forma de pagamento é selecionada inicialmente.
- Salvar usa a persistência transacional existente. Ao salvar um novo gasto, retorna à aba; a edição retorna aos detalhes. A listagem recarrega ao ganhar foco e mostra o ciclo da última gravação.
- O botão Cancelar, a seta do cabeçalho e a navegação de volta usam a mesma proteção de saída do Expo Router. Se houver mudança em algum campo, inclusive texto de uma nova categoria/conta ainda não salvo, a saída solicita confirmação. Um rascunho intacto não solicita confirmação. Durante gravações, a remoção da tela é bloqueada.
- Categorias e contas aparecem como linhas de uma única caixa de seleção. É possível criar e selecionar um novo item ali; editar um gasto com categoria/conta arquivada mantém a referência existente. Categorias/contas já salvas são cadastros independentes e não são excluídas ao descartar o gasto.
- O valor usa centavos inteiros. Datas futuras são rejeitadas. Dinheiro admite conta opcional; Pix, débito e boleto exigem conta. Crédito exige um cartão ativo, cujas contas vinculada e de pagamento estejam ativas. Selecionar crédito oculta a conta e exibe o cartão e a previsão da fatura.
- Nos detalhes, editar e excluir são permitidos para gastos comuns ativos de origem manual ou de modelo, incluindo crédito em fatura não paga. É possível criar modelo a partir de compra no crédito em fatura não paga. Excluir requer confirmação e cancela logicamente o registro; não apaga a linha do SQLite. Registros cancelados ficam fora da lista e do total.
- Se a consulta ou gravação falhar, o aplicativo exibe o erro sem abandonar a edição.

## Pesquisa e filtros

A busca considera nome, descrição, categoria, conta e forma de pagamento, sem distinguir acentos ou maiúsculas. Filtros combináveis: categoria, conta (incluindo sem conta), pagamento; ordenação por data e valor. Categorias/contas arquivadas podem ser usadas para pesquisar o histórico. Todos os filtros se restringem ao ciclo exibido. O total do ciclo continua integral; o contador mostra a quantidade encontrada. Limpar filtros restaura a consulta padrão.

O C15 não alterou o esquema. O C16 acrescenta a migração 8 para [gastos rápidos](gastos-rapidos.md), sem nova dependência. O C18 acrescenta a migração 11 e o vínculo de crédito a faturas. Gastos fixos e investimentos foram implementados nos C22–C25, conforme suas documentações. Desde C19, compras no crédito aparecem exclusivamente nas faturas da aba Crédito, sem entrar na lista, total ou filtros por forma de pagamento de Gastos. Os registros anteriores continuam no banco. O pagamento integral é registrado separadamente em Crédito e gera uma única saída de caixa na data efetiva.

## Validação no celular

1. Abra Novo gasto: somente o formulário deve aparecer. Cancele intacto e confira que retorna sem aviso.
2. Digite um nome, pressione voltar pelo celular, escolha Continuar e confira o nome; tente novamente e escolha Sair. Repita pela seta do cabeçalho e pelo botão Cancelar.
3. Abra categoria e conta: as opções devem aparecer dentro do seletor, sem cartões individuais. Crie uma opção e salve um gasto.
4. Abra os detalhes, edite valor/data, salve e confira o histórico/ciclo. Cancele uma edição antes de salvar.
5. Exclua um gasto, recusando a primeira confirmação; confirme a segunda e confira o total.
6. Pesquise, combine filtros e altere a ordenação. Limpe os filtros. Navegue para um ciclo anterior e use o botão Voltar ao ciclo atual.

## C25 — aportes

A ação + Aporte abre o mesmo formulário de Investimentos e registra
`kind='investment'` pelo serviço de investimentos, sem duplicar movimentações.
O resumo mantém as saídas do ciclo fora do crédito e separa consumo de
aportes. Aportes no crédito ficam nas faturas e em Investimentos, e não na
lista de Gastos. Aportes não são modelos de gastos rápidos. Resgates são
devolução de capital, registrados em Investimentos. Veja
[investimentos](investimentos.md).
