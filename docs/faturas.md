# Ciclos de crédito e faturas — C18 a C21

## Regra de calendário

O ciclo de crédito é independente do ciclo financeiro. Exemplo (fechamento dia 20, vencimento dia 25, fechamento inclusivo):

| Compra | Fechamento | Vencimento |
|---|---|---|
| 10/01/2027 | 20/01/2027 | 25/01/2027 |
| 20/01/2027 | 20/01/2027 | 25/01/2027 |
| 21/01/2027 | 20/02/2027 | 25/02/2027 |

Se a configuração inclusiva estiver desligada, a compra de 20/01 vai para a fatura de 20/02. Quando o dia de vencimento configurado for menor ou igual ao dia de fechamento configurado, a fatura vence no mês seguinte; caso contrário, vence no mesmo mês. Dias 29, 30 e 31 são ajustados ao último dia do mês, mantendo o dia configurado para os demais meses. Dois dias diferentes podem resultar no mesmo dia efetivo em fevereiro. Datas são civis, sem conversão de fuso horário.

## Persistência e integridade

O gasto é registrado apenas uma vez em `expenses` e recebe a referência de uma fatura de `credit_invoices`. A conta vinculada ao cartão é preservada como referência histórica, não como pagamento realizado. Desde C19, a compra no crédito aparece na aba Crédito e não entra na lista ou total de Gastos. Isso evita contar a compra e o pagamento da fatura como duas saídas.

- Uma mesma combinação de cartão e calendário reaproveita a fatura persistida.
- O total da fatura é calculado somando exclusivamente compras ativas vinculadas. Cancelamento lógico não deleta o gasto, mas retira seu valor do total. Troca de forma de pagamento, cartão ou data atualiza a associação na mesma transação.
- A fatura armazena suas datas, sem recálculo retroativo. Por enquanto o calendário do cartão (fechamento, vencimento e inclusão do dia) só pode ser alterado sem compras pendentes; faturas quitadas permanecem imutáveis.
- A proteção transacional e os gatilhos SQLite impedem extrapolar o limite em compras manuais e rápidas, inclusive edição e concorrência; o valor utilizado soma todos os gastos não cancelados de faturas ainda não pagas, independentemente do mês. A edição de limite também não permite reduzi-lo abaixo desse valor.
- Não se cria nenhuma fatura sem compra, salvo snapshots históricos vazios mantidos para referências canceladas. Faturas vazias não são listadas.
- Estados derivados da data: aberta durante o intervalo de compras, aguardando pagamento após o fechamento, vencida a partir do dia seguinte ao vencimento. Paga exige uma data de pagamento persistida. Nenhuma fatura passa a paga apenas pela passagem do tempo.
- Fatura paga não aceita novas compras em seu período ou edição/exclusão de compras associadas sem reconciliação explícita.

## Escopo

O cadastro manual já permite escolher crédito e um cartão ativo, visualizar fechamento e vencimento, conferir o limite e abrir os detalhes em Crédito. Os modelos de gastos rápidos também podem lançar crédito, e o limite utilizado e disponível estão visíveis por cartão. A quitação integral está disponível na própria fatura. Os limites consolidados seguem as regras de [cartões](cartoes.md).

## Consulta de faturas

**Pendentes** mostra as faturas em ordem de vencimento, com as vencidas primeiro. Se houver mais de uma situação, o botão de filtro permite escolher abertas, fechadas ou vencidas. Toque novamente na situação ou feche o filtro para limpar a seleção. **Pagas** ordena pela data efetiva do pagamento, da mais recente para a mais antiga.

**Faturas por ciclo** usa o vencimento de cada fatura pendente, independentemente do dia da compra. A previsão considera a regra financeira vigente em cada intervalo. Mostra o ciclo atual, o próximo e o total dos ciclos futuros, que já inclui o próximo. Não se somam essas duas últimas linhas. Vencimentos de ciclos anteriores permanecem na lista de pendentes. O valor em atraso considera todas as faturas vencidas da seleção.

Exemplo para início do ciclo no dia 20 e consulta em 24/01. Um vencimento em 25/01 pertence ao ciclo de 20/01 a 19/02. Outro em 25/02 entra no ciclo seguinte. Se a segunda fatura for paga em 18/02, sai das pendências e a saída de caixa fica no ciclo de 20/01 a 19/02.

A tela de detalhes identifica fechamento, vencimento, situação e ciclo previsto ou efetivo. A lista de compras tem data, nome, categoria e valor. Cada linha leva ao lançamento original. Voltar mantém o cartão e a seleção de faturas. A consulta inicial agrega os totais no SQLite e a tela de detalhes carrega apenas as compras ativas daquela fatura. Nenhuma migração ou dependência foi adicionada no C21.

## Pagamento manual e automático

Em Crédito, abra a fatura e toque em **Registrar pagamento**. O formulário usa a data atual e sugere a conta de pagamento do cartão. É possível trocar ambas antes de salvar. O registro pode ser antecipado ou atrasado. A data não pode ser futura nem anterior à última compra ativa. O valor é o total integral da fatura. Uma fatura aberta quitada fica protegida contra novas compras no mesmo período até desfazer a quitação.

O registro é exclusivamente local. Nenhuma transferência ou consulta bancária é feita. A preferência geral de pagamento automático vem ligada e a de cada novo cartão permanece desligada por padrão. Ative ambas para registrar automaticamente faturas de cartões ativos, usando a conta de pagamento ativa. A verificação ocorre na inicialização, ao retornar ao primeiro plano, ao abrir Crédito e periodicamente enquanto o app está ativo. A automação considera também pendências já vencidas quando habilitada. Sempre usa o vencimento da respectiva fatura, ainda que o aplicativo só reabra meses depois.

O app libera o limite das compras quitadas e registra uma saída separada na data efetiva. Por exemplo, com ciclo iniciado dia 20, uma quitação antecipada em 18/01 fica no ciclo iniciado em 20/12. Corrigi-la para 22/01 transfere a saída integral para o ciclo iniciado em 20/01. As compras continuam fora da aba Gastos. O pagamento também fica fora desse histórico, pois tem uma consulta de caixa própria.

Em **Corrigir**, altere a data ou a conta. Em **Desfazer**, confirme o retorno da fatura ao estado pendente. A automação não registra novamente uma fatura desfeita. Para quitá-la outra vez, use o registro manual. Se o limite já tiver sido reutilizado, desfazer pode revelar um excesso. Nesse caso o disponível fica em zero e novas compras ficam bloqueadas. **Histórico** mostra a sequência de registros por fatura, incluindo correções e reversões.

O aviso de déficit na aba Crédito usa o caixa consolidado estimado até hoje a partir do saldo inicial, das entradas, das despesas comuns e dos pagamentos vigentes desde o início do controle. Ele não representa saldo bancário por conta. Sem saldo inicial, o caixa fica indisponível e a quitação é preservada. A consolidação com os demais módulos virá no C29.

## Teste manual

1. Crie cartão com limite R$ 1.000,00, fechamento 20, vencimento 25 e inclusão do dia de fechamento.
2. Em Gastos, registre uma compra de R$ 100,00 num dia 20 já transcorrido. Selecione Crédito e cartão. Confirme o fechamento e vencimento exibidos.
3. Registre outra compra no dia 21 do mesmo mês (já transcorrido). Confira as duas faturas na aba Crédito. Toque em cada uma para ver suas compras. Confira que nenhuma compra no crédito é exibida ou somada em Gastos.
4. Edite uma data/valor, mude de cartão ou forma de pagamento, ou cancele uma compra. Verifique a associação e o total após voltar à aba Crédito.
5. Tente ultrapassar o limite ou mudar o calendário com compras pendentes; confira a mensagem de bloqueio. Navegar entre ciclos financeiros não libera limite.
6. Em Gastos rápidos, confira que novos modelos começam sem estrela selecionada, e que tocar no nome/valor do cartão mostra e recolhe as setas de ordenação.

7. Registre uma quitação manual, corrija a data e a conta, depois desfaça. Confira o histórico, o limite, a ausência de duplicatas em Gastos e a persistência após reabrir.
8. Com as duas preferências ligadas, abra uma fatura de teste vencida. Confirme o registro único na data de vencimento. Desfaça e reabra o aplicativo. A fatura deve continuar pendente.

Desde o C31, o [coordenador central](automacoes-financeiras.md) reúne a
reconciliação de faturas com salários, cobranças e reservas em uma única
transação SQLite. Registro manual, correção e reversão permanecem independentes.
