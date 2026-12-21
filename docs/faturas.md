# Ciclos de crédito e faturas — C18 e C19

## Regra de calendário

O ciclo de crédito é independente do ciclo financeiro. Exemplo (fechamento dia 20, vencimento dia 25, fechamento inclusivo):

| Compra | Fechamento | Vencimento |
|---|---|---|
| 10/01/2027 | 20/01/2027 | 25/01/2027 |
| 20/01/2027 | 20/01/2027 | 25/01/2027 |
| 21/01/2027 | 20/02/2027 | 25/02/2027 |

Se a configuração inclusiva estiver desligada, a compra de 20/01 vai para a fatura de 20/02. Quando o dia de vencimento configurado for menor ou igual ao dia de fechamento configurado, a fatura vence no mês seguinte; caso contrário, vence no mesmo mês. Dias 29, 30 e 31 são ajustados ao último dia do mês, mantendo o dia configurado para os demais meses. Dois dias diferentes podem resultar no mesmo dia efetivo em fevereiro. Datas são civis, sem conversão de fuso horário.

## Persistência e integridade

O gasto é registrado apenas uma vez em `expenses` e recebe a referência de uma fatura de `credit_invoices`. A conta vinculada ao cartão é preservada como referência histórica, não como pagamento realizado. Desde C19, a compra no crédito aparece na aba Crédito e não entra na lista ou total de Gastos. Isso evita contar a compra e futuramente o pagamento da fatura como duas saídas.

- Uma mesma combinação de cartão e calendário reaproveita a fatura persistida.
- O total da fatura é calculado somando exclusivamente compras ativas vinculadas. Cancelamento lógico não deleta o gasto, mas retira seu valor do total. Troca de forma de pagamento, cartão ou data atualiza a associação na mesma transação.
- A fatura armazena suas datas, sem recálculo retroativo. Por enquanto o calendário do cartão (fechamento, vencimento e inclusão do dia) só pode ser alterado sem compras pendentes; faturas quitadas permanecem imutáveis.
- A proteção transacional e os gatilhos SQLite impedem extrapolar o limite em compras manuais e rápidas, inclusive edição e concorrência; o valor utilizado soma todos os gastos não cancelados de faturas ainda não pagas, independentemente do mês. A edição de limite também não permite reduzi-lo abaixo desse valor.
- Não se cria nenhuma fatura sem compra, salvo snapshots históricos vazios mantidos para referências canceladas. Faturas vazias não são listadas.
- Estados derivados da data: aberta durante o intervalo de compras, aguardando pagamento após o fechamento, vencida a partir do dia seguinte ao vencimento. Paga exige uma data de pagamento persistida (a gravação de pagamentos será implementada no C20). Nenhuma fatura passa a paga apenas pela passagem do tempo.
- Fatura paga não aceita novas compras em seu período ou edição/exclusão de compras associadas sem reconciliação explícita.

## Escopo

O cadastro manual já permite escolher crédito e um cartão ativo, visualizar fechamento e vencimento, conferir o limite e expandir a fatura em Crédito. Os modelos de gastos rápidos também podem lançar crédito, e o limite utilizado e disponível estão visíveis por cartão. Não existe pagamento automático ou manual nesta versão; parcelamento e visão consolidada serão tratados conforme dependências.

## Teste manual

1. Crie cartão com limite R$ 1.000,00, fechamento 20, vencimento 25 e inclusão do dia de fechamento.
2. Em Gastos, registre uma compra de R$ 100,00 num dia 20 já transcorrido. Selecione Crédito e cartão. Confirme o fechamento e vencimento exibidos.
3. Registre outra compra no dia 21 do mesmo mês (já transcorrido). Confira as duas faturas na aba Crédito; expanda para ver compras. Confira que nenhuma compra no crédito é exibida ou somada em Gastos.
4. Edite uma data/valor, mude de cartão ou forma de pagamento, ou cancele uma compra. Verifique a associação e o total após voltar à aba Crédito.
5. Tente ultrapassar o limite ou mudar o calendário com compras pendentes; confira a mensagem de bloqueio. Navegar entre ciclos financeiros não libera limite.
6. Em Gastos rápidos, confira que novos modelos começam sem estrela selecionada, e que tocar no nome/valor do cartão mostra e recolhe as setas de ordenação.
