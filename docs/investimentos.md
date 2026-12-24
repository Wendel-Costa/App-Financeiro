# Investimentos — C25/C26

Um aporte é uma única movimentação de `expenses` com `kind='investment'`.
Não existe uma cópia paralela do gasto. Tanto Gastos quanto Investimentos abrem
o mesmo formulário e chamam `InvestmentRepository.contribute`. O nome, a data,
a categoria, o valor e a forma de pagamento usam as validações de Gastos.
Aportes à vista reduzem o caixa; no crédito, a compra consome limite e integra
a fatura. O caixa é reduzido somente quando a fatura é quitada. O capital
registrado passa a existir na data do aporte, independentemente da quitação.
A operação registra um fato local e não aplica dinheiro em instituições.

## Resgate de capital

A migração 16 acrescenta `investment_redemptions`, com vínculo obrigatório ao
aporte de origem, data civil, centavos, conta opcional de recebimento,
observações, cancelamento lógico, versão e timestamps. Não cria renda ou despesa.
É possível resgatar parcialmente o mesmo aporte várias vezes. Se o valor saiu
de mais de um aporte, registre um resgate para cada origem. O histórico vinculado
permite acompanhar quanto resta de cada aporte e será usado na alocação de metas.

O resgate devolve o principal ao caixa na data informada. Não se pode resgatar
antes da data do aporte, acima do principal remanescente nem em data futura.
O C25 não registra lucros, perdas, taxas nem valores de mercado: não há
rentabilidade estimada. O saldo é contábil, não cotação ou confirmação bancária.
Saldos anteriores ao início do controle só entram no caixa via saldo inicial;
preserve a coerência desse saldo com movimentos retroativos.

Gravar, corrigir ou cancelar um resgate ocorre em transação. O limite de
principal considera todos os resgates ativos, inclusive posteriores à data de
uma correção retroativa. A correção mantém a origem; para trocar a origem,
cancele o resgate e registre outro. Cancelar devolve o principal ao aporte e
retira a entrada de caixa. Não se pode cancelar um aporte com resgates ativos,
reduzir seu valor abaixo do já resgatado ou deslocar a data para depois de um
resgate. Cancelar os resgates primeiro permite cancelar o aporte. Faturas pagas
continuam protegidas. A versão/instante esperado e os gatilhos SQLite protegem
contra alterações desatualizadas e valores inconsistentes. Não há exclusão
física de aportes ou resgates.

## Agregações

- Gastos: total das saídas registradas fora do crédito, separado em consumo
  e aportes. Compras no crédito continuam exclusivamente nas faturas, no que
  diz respeito à aba Gastos. Resgates não diminuem consumo ou saídas brutas.
- Capital líquido registrado = aportes ativos − resgates ativos.
- Caixa = saldo inicial + entradas − saídas à vista − pagamentos de faturas
  + resgates. As reservas ainda pendentes são tratadas separadamente.
- Patrimônio líquido registrado ao custo = caixa + capital líquido investido
  − compras ativas em faturas ainda não pagas. Sem saldo inicial, o patrimônio
  consolidado fica indeterminado. Não representa cotação nem inclui bens ou
  dívidas que não foram registrados.

## Interface consolidada (C26)

O resumo superior mostra os valores acumulados até hoje: capital líquido,
aportes, resgates e patrimônio líquido registrado. A ausência de saldo inicial
não impede a consulta do capital; somente o patrimônio fica indeterminado.
O resumo não muda ao consultar um ciclo passado.

- **Histórico:** abre no ciclo atual, com datas e mês de referência conforme
  as regras vigentes em cada data. Pode navegar até o ciclo do movimento mais
  antigo, voltar ao atual ou consultar todo o histórico. Não há previsão
  de movimentos futuros. Aportes (inclusive no crédito) e resgates aparecem
  juntos, em ordem decrescente de data, com filtros por tipo. Os totais do
  período não mudam com o filtro de tipo; a variação do capital é a diferença
  entre aportes e resgates do período, podendo ser negativa, não rentabilidade.
- **Carteira:** consulta o capital atual de cada aporte, com valor original,
  total resgatado e saldo. Filtre aportes com saldo, integralmente resgatados
  ou todos. A ação Resgatar inicia o formulário com a origem escolhida
  explicitamente e revalida seu saldo; o serviço continua validando a operação
  em transação. O botão geral não pré-seleciona aporte.
- Os itens abrem as telas de detalhes/edição existentes. Ao voltar, a aba
  recarrega o SQLite mantendo a visão, o período e o filtro selecionados.
  Também atualiza ao voltar ao primeiro plano ou mudar a data local enquanto
  está em foco. A lista exibe até 30 itens inicialmente e permite mostrar
  mais, sem alterar os totais. As consultas de período apenas projetam o
  resumo atual; não escrevem no banco.

Não há nova migração, dependências, rentabilidade, metas (C27), alocação (C28)
ou motor único de consolidação (C29). Tudo é local, sem dados financeiros
iniciais fictícios.
