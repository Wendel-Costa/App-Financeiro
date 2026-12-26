# Cartões de crédito — C17 a C21

Na aba Crédito ou em Configurações > Cartões de crédito é possível cadastrar, editar, arquivar e reativar cartões. Os registros são locais, sem dados de exemplo e sem número de cartão ou código de segurança.

- Nome único (ignorando maiúsculas e espaços redundantes), conta vinculada e conta que pagará a fatura.
- Limite total em centavos inteiros não negativos; zero representa um cartão sem limite disponível para uso.
- Dias do fechamento e vencimento de 1 a 31. A convenção de incluir compras no dia do fechamento é configurável e começa ligada.
- O registro automático requer a opção de faturas ligada em Configurações, com cartão e conta de pagamento ativos. Inclui vencimentos anteriores pendentes. Não há integração bancária.
- Cor opcional e arquivamento lógico. Contas novas/alteradas devem estar ativas; uma referência existente arquivada é exibida como tal. Para reativar um cartão ambas as contas precisam estar ativas.
- A partir do C18, compras manuais no crédito são vinculadas à fatura. O calendário não pode mudar enquanto houver compras pendentes, para preservar as associações; outros dados podem ser editados, respeitando o limite comprometido. Cada cartão exibe limite utilizado, disponível e barra de utilização na aba Crédito. Compras manuais e rápidas compartilham a mesma disponibilidade, independentemente do mês ou ciclo financeiro. O C20 permite registrar a quitação integral, corrigir e desfazer. Com vários cartões, a aba Crédito começa em Todos e permite selecionar um cartão na faixa horizontal. Não há movimentação de saldo ao cadastrar cartões. Consulte [ciclos de crédito e faturas](faturas.md).

## Aba Crédito

Com um cartão, a aba abre diretamente o resumo dele. Com mais de um, **Todos** reúne os cartões ativos. Um toque no nome de um cartão seleciona seus limites e suas faturas. O ícone de lápis abre a edição e o de ajustes, ao lado de **Novo cartão**, leva ao gerenciamento, onde também é possível arquivar e reativar.

O percentual consolidado é a soma dos valores utilizados dividida pela soma dos limites ativos. O disponível é a soma da disponibilidade individual, limitada a zero no mínimo por cartão. Assim, um excesso em um cartão após desfazer um pagamento não reduz artificialmente o limite de outro. Exemplo com limites de R$ 1.000 e R$ 3.000 e utilização de R$ 200 e R$ 1.800. O resumo mostra R$ 4.000 de limite, R$ 2.000 utilizados (50%) e R$ 2.000 disponíveis. Com limite zero não se calcula percentual.

Os cartões arquivados permanecem acessíveis para consulta. Seus limites saem do consolidado e suas dívidas continuam nas faturas e na previsão, identificadas separadamente. Um cartão arquivado com pendência ainda permite registrar a quitação com uma conta ativa.

## Conferência manual

1. Cadastre duas contas ativas; crie cartão com limite R$ 1.250,00, fechamento 20 e vencimento 28. Escolha a conta de pagamento.
2. Edite dados, confirme que permanecem após reabrir o aplicativo. Tente limite negativo, dia 32 e nome duplicado.
3. Arquive e reative; verifique o grupo Arquivados.
4. Confira um modelo antigo de gasto rápido, edite o nome único e alterne o favorito. Abra outro ciclo e retorne pelo botão discreto.

5. Compare os limites de dois cartões com a soma em Todos. Selecione um cartão, abra uma fatura e volte. Confira a seleção e os valores.
6. Arquive um cartão com fatura pendente e confira que ela continua visível, sem somar o limite do cartão arquivado ao disponível.
