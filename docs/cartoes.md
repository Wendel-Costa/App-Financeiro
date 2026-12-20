# Cartões de crédito — C17 e C18

Na aba Crédito ou em Configurações > Cartões de crédito é possível cadastrar, editar, arquivar e reativar cartões. Os registros são locais, sem dados de exemplo e sem número de cartão ou código de segurança.

- Nome único (ignorando maiúsculas e espaços redundantes), conta vinculada e conta que pagará a fatura.
- Limite total em centavos inteiros não negativos; zero representa um cartão sem limite disponível para uso.
- Dias do fechamento e vencimento de 1 a 31. A convenção de incluir compras no dia do fechamento é configurável e começa ligada.
- Pagamento automático por cartão é uma preferência armazenada; a execução dependerá do fluxo de faturas e da configuração global, que serão integrados posteriormente.
- Cor opcional e arquivamento lógico. Contas novas/alteradas devem estar ativas; uma referência existente arquivada é exibida como tal. Para reativar um cartão ambas as contas precisam estar ativas.
- A partir do C18, compras manuais no crédito são vinculadas à fatura. O calendário não pode mudar enquanto houver compras pendentes, para preservar as associações; outros dados podem ser editados, respeitando o limite comprometido. A visualização completa de indicadores e o pagamento serão concluídos nos próximos commits. Não há movimentação de saldo ao cadastrar cartões. Consulte [ciclos de crédito e faturas](faturas.md).

## Conferência manual

1. Cadastre duas contas ativas; crie cartão com limite R$ 1.250,00, fechamento 20 e vencimento 28. Escolha a conta de pagamento.
2. Edite dados, confirme que permanecem após reabrir o aplicativo. Tente limite negativo, dia 32 e nome duplicado.
3. Arquive e reative; verifique o grupo Arquivados.
4. Confira um modelo antigo de gasto rápido, edite o nome único e alterne o favorito. Abra outro ciclo e retorne pelo botão discreto.
