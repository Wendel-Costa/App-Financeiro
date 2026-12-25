# Home consolidada — C32

A Home abre no ciclo financeiro atual e utiliza uma leitura única do motor
financeiro (`FinancialSummaryRepository.dashboard(today, selectedDate)`).
Não há tabela ou migração nova, dados de exemplo nem novos cálculos de posição
na interface. O dashboard é local e não depende de rede.

## Ciclo atual

- Caixa, dinheiro disponível após reservas, crédito livre e capacidade de compra
  conjunta são identificados separadamente. Saldo desconhecido não é zero.
  Saldo transportado, inclusive déficit, é mostrado com o sinal real.
- Receitas recebidas, salário previsto, consumo, aportes, resgates e saídas de
  caixa ficam separados. A composição detalhada pode ser aberta sob demanda.
- Categorias agrupam somente consumo efetivo, à vista ou no crédito, por data
  da compra e categoria vigente (inclusive arquivada). Cancelamentos, aportes
  e quitações não entram no agrupamento. As três maiores aparecem primeiro,
  com expansão da lista completa.
- Fixos mostram previsto, pago, pendente e atrasado; a reserva aparece na
  composição do dinheiro disponível.
- Crédito mostra limite ativo, dívida inclusive arquivada, faturas pendentes
  do ciclo e vencidas, com acesso à primeira fatura pendente por vencimento.
- Investimentos mostram principal líquido, alocações, patrimônio acompanhado e
  até três metas ativas com progresso; a lista completa está na aba respectiva.
  Não se estima rentabilidade nem se trata classificação como despesa.
- Atalhos abrem os editores existentes e favoritos usam o mesmo fluxo de
  registro, prevenção de duplicidade e desfazer da aba Gastos.

## Ciclos encerrados

As setas percorrem os ciclos anteriores, sem permitir ciclos futuros.
O retorno ao atual é explícito. A consulta usa a data limite do ciclo,
com os movimentos realizados e corrigidos no SQLite. O saldo de fechamento
é caixa, não uma reconstrução histórica de reservas. Previsões, posição
de crédito, fixos pendentes, investimentos e metas atuais não são exibidos
como se existissem historicamente. As [consultas de relatórios (C33)](relatorios.md) ampliam a cobertura dos
períodos. A interface e os gráficos ficam para o C34.

## Atualização

No foco, a Home solicita a reconciliação central do C31, lê a posição e os
favoritos; recebe notificações de reconciliações posteriores enquanto ativa.
Mudanças de ciclo, retornos de editores e registro/desfazer favoritos disparam
nova leitura. Resultados fora de ordem ou de uma tela desmontada são ignorados.
Falha nas automações é informada separadamente da falha de leitura, com
nova tentativa; os dados podem estar desatualizados quando a automação falha.
