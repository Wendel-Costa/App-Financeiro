# Gastos — C14

A aba Gastos permite consultar o total e os registros do ciclo financeiro selecionado, navegar entre ciclos anteriores e o atual, cadastrar despesas comuns e abrir seus detalhes. O período é resolvido pelas regras versionadas existentes; não há mês digitado manualmente. A consulta exclui gastos cancelados e usa ordenação cronológica decrescente. A interface utiliza FlatList para virtualizar os itens.

## Cadastro

- O formulário inicia fechado. Ao escolher Novo gasto, a data inicial é a data civil local atual, o meio de pagamento inicial é Pix e os demais campos ficam vazios.
- A data aceita DD/MM/AAAA e pode ser selecionada pelo calendário. Datas futuras são rejeitadas pelo domínio. A conversão mantém o formato YYYY-MM-DD no banco.
- O valor aceita notação brasileira e é formatado ao perder o foco. A persistência usa centavos inteiros.
- Categorias e contas ativas podem ser escolhidas ou criadas no próprio seletor. Após criar, o item é selecionado automaticamente. Esses cadastros são independentes: cancelar o gasto não exclui uma categoria ou conta recém-criada.
- Dinheiro admite conta opcional; débito, Pix e boleto exigem uma conta ativa. Crédito fica visível, porém desabilitado até a integração com cartões e faturas. O tipo inicial é gasto comum; investimento será integrado ao módulo de aportes.
- Salvar usa ExpenseRepository.create, com validação e transação existentes. Um bloqueio por referência evita gravações simultâneas por múltiplos toques. Após salvar, a listagem passa a mostrar o ciclo da data registrada. Cancelar fecha o formulário sem salvar a despesa.
- Sem ciclo configurado, a aba oferece um atalho para configurações, sem exibir um total fictício.

## Histórico e detalhes

A lista apresenta nome, valor, data, categoria, forma de pagamento e conta, quando aplicável. A página de detalhes exibe também tipo, origem, descrição e limites do ciclo. Categorias e contas arquivadas permanecem consultáveis nos registros históricos. A interface recarrega ao ganhar foco.

A versão do esquema permanece 7. Não há migração ou dependência nova. Edição, exclusão, busca, filtros e ordenações adicionais ficam no C15; modelos rápidos no C16. Crédito, gastos fixos e investimentos serão integrados nas etapas correspondentes.

## Validação

Execute o bloco de verificações do projeto e teste a tela em um Android físico: configure um ciclo, cadastre uma despesa em dinheiro sem conta, cadastre uma despesa Pix criando categoria e conta no seletor, confirme os totais e os detalhes, alterne entre ciclos e reabra o aplicativo. Confira que cancelar não registra uma despesa e que crédito não pode ser escolhido nesta etapa.
