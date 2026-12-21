# Cartões de crédito — C17 a C20

Na aba Crédito ou em Configurações > Cartões de crédito é possível cadastrar, editar, arquivar e reativar cartões. Os registros são locais, sem dados de exemplo e sem número de cartão ou código de segurança.

- Nome único (ignorando maiúsculas e espaços redundantes), conta vinculada e conta que pagará a fatura.
- Limite total em centavos inteiros não negativos; zero representa um cartão sem limite disponível para uso.
- Dias do fechamento e vencimento de 1 a 31. A convenção de incluir compras no dia do fechamento é configurável e começa ligada.
- O registro automático requer a opção global e a do cartão ligadas, com cartão e conta de pagamento ativos. Inclui vencimentos anteriores pendentes. Não há integração bancária.
- Cor opcional e arquivamento lógico. Contas novas/alteradas devem estar ativas; uma referência existente arquivada é exibida como tal. Para reativar um cartão ambas as contas precisam estar ativas.
- A partir do C18, compras manuais no crédito são vinculadas à fatura. O calendário não pode mudar enquanto houver compras pendentes, para preservar as associações; outros dados podem ser editados, respeitando o limite comprometido. Cada cartão exibe limite utilizado, disponível e barra de utilização na aba Crédito. Compras manuais e rápidas compartilham a mesma disponibilidade, independentemente do mês ou ciclo financeiro. O C20 permite registrar a quitação integral, corrigir e desfazer. A visão consolidada está prevista para o C21. Não há movimentação de saldo ao cadastrar cartões. Consulte [ciclos de crédito e faturas](faturas.md).

## Conferência manual

1. Cadastre duas contas ativas; crie cartão com limite R$ 1.250,00, fechamento 20 e vencimento 28. Escolha a conta de pagamento.
2. Edite dados, confirme que permanecem após reabrir o aplicativo. Tente limite negativo, dia 32 e nome duplicado.
3. Arquive e reative; verifique o grupo Arquivados.
4. Confira um modelo antigo de gasto rápido, edite o nome único e alterne o favorito. Abra outro ciclo e retorne pelo botão discreto.
