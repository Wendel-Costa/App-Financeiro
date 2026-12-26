# Home do ciclo atual — C40

A Home mostra o período atual. A engrenagem à esquerda abre Configurações e o gráfico à direita abre [Relatórios](relatorios.md), onde é possível consultar ciclos anteriores. Ao voltar, a Home atualiza o resumo e os favoritos. O estado de falha oferece nova tentativa.

## Como conferir o cartão verde

| Indicador | Critério |
| --- | --- |
| Disponível em dinheiro | Caixa após as reservas aplicáveis. A ausência de saldo inicial é distinta de zero. |
| Salário | Recebimentos de salário registrados no ciclo. |
| Gastos fixos | Cobranças pagas e pendentes com vencimento no ciclo, inclusive no crédito. |
| Total gasto | Gastos comuns fora do crédito, todos os fixos ativos pelo vencimento (pagos ou pendentes) e a parte não fixa das faturas quitadas pela data efetiva de pagamento. |
| Total investido | Soma dos aportes do ciclo. Um resgate altera o capital líquido, sem apagar o aporte. |
| Crédito livre | Limite disponível dos cartões ativos. |

Os indicadores se sobrepõem. Um fixo de R$ 100 entra em Gastos fixos e em Total gasto mesmo enquanto pendente. A baixa não o conta novamente: se for fixo no crédito, sua parte é retirada do total da fatura para o indicador. Uma compra de R$ 200 no crédito só entra em Total gasto ao pagar a fatura. Com essas duas saídas e um aporte de R$ 50, o total gasto é R$ 300 e o investido é R$ 50.

O consumo por categoria segue a data da compra e exclui aportes e quitações. Os blocos de fixos e crédito detalham os compromissos. O bloco de investimentos mostra o capital líquido. Os vínculos e o progresso ficam em Investir → Metas.

O motor mantém o transporte de saldo, inclusive déficits. O histórico de entradas, os editores e as ações de favoritos usam os mesmos repositórios das demais telas.
